"""Spec accounts: đăng ký / đăng nhập / phiên, tài khoản demo, tài khoản thật (ngày thật, bù
ngày, không TTL), luồng đầy đủ bảo toàn tiền. Chạy trên MemoryStore và DynamoStore (moto)."""

import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from app import auth, identity
from app.analyzer import analyze
from app.api import auth_routes, routes
from app.main import app
from app.models import Account, AuthSession, ProfileSpec, UserState
from app.store.dynamo import DynamoStore
from app.store.memory import MemoryStore

client = TestClient(app)
TODAY = date(2026, 11, 27)
PASSWORD = "matkhau-dai-123"


def _create_table(name: str) -> None:
    boto3.client("dynamodb").create_table(
        TableName=name, BillingMode="PAY_PER_REQUEST",
        AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                              {"AttributeName": "sk", "AttributeType": "S"}],
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                   {"AttributeName": "sk", "KeyType": "RANGE"}],
    )


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY)


@pytest.fixture(params=["memory", "dynamodb"])
def store(request, monkeypatch):
    """Store riêng cho từng test, gắn vào cả routes và auth_routes."""
    def use(s):
        monkeypatch.setattr(routes, "get_store", lambda: s)
        monkeypatch.setattr(auth_routes, "get_store", lambda: s)
        return s

    if request.param == "memory":
        yield use(MemoryStore())
        return
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        _create_table("momchi-acct")
        yield use(DynamoStore("momchi-acct"))


def _name() -> str:
    return f"u{uuid.uuid4().hex[:10]}"


def _signup(username: str | None = None, password: str = PASSWORD, **extra) -> dict:
    r = client.post("/api/auth/signup",
                    json={"username": username or _name(), "password": password, **extra})
    assert r.status_code == 201, r.text
    return r.json()


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _uid(res: dict) -> str:
    return res["account"]["user_id"]


def _total(state: dict) -> int:
    return state["wallet_balance"] + sum(f["balance"] for f in state["funds"])


def _no_secret(resp) -> None:
    assert "password_hash" not in resp.text and "scrypt$" not in resp.text


# ---------- Băm mật khẩu ----------


def test_password_hash_format_and_verify():
    h = auth.hash_password("mot-mat-khau")
    algo, n, r, p, salt, digest = h.split("$")
    assert (algo, n, r, p) == ("scrypt", str(2**14), "8", "1")
    assert h != auth.hash_password("mot-mat-khau")  # salt ngẫu nhiên
    assert auth.verify_password("mot-mat-khau", h)
    assert not auth.verify_password("mot-mat-khaU", h)
    assert not auth.verify_password("x", "rac")


# ---------- Đăng ký / đăng nhập / đăng xuất / me ----------


def test_signup_login_logout_me(store):
    name = _name()
    res = client.post("/api/auth/signup",
                      json={"username": f"  {name.upper()} ", "password": PASSWORD,
                            "display_name": "Hằng"})
    assert res.status_code == 201
    _no_secret(res)
    body = res.json()
    assert body["account"] == {"username": name, "display_name": "Hằng", "kind": "real",
                               "persona": None, "has_profile": False,
                               "user_id": f"acct:{name}"}
    acct = store.get_account(name)
    assert acct.password_hash.startswith("scrypt$") and acct.history_end is None
    # store chỉ lưu sha256(token)
    assert store.get_auth_session(auth.token_hash(body["token"])).username == name

    me = client.get("/api/auth/me", headers=_bearer(body["token"]))
    assert me.status_code == 200 and me.json() == body["account"]
    _no_secret(me)

    login = client.post("/api/auth/login", json={"username": name.upper(), "password": PASSWORD})
    assert login.status_code == 200
    _no_secret(login)
    token2 = login.json()["token"]
    assert token2 != body["token"]

    assert client.post("/api/auth/logout", headers=_bearer(token2)).status_code == 204
    assert client.get("/api/auth/me", headers=_bearer(token2)).status_code == 401
    assert client.get("/api/auth/me", headers=_bearer(body["token"])).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/logout").status_code == 401


def test_display_name_defaults_to_username(store):
    name = _name()
    assert _signup(name)["account"]["display_name"] == name
    r = client.post("/api/auth/signup",
                    json={"username": _name(), "password": PASSWORD, "display_name": "x" * 41})
    assert r.status_code == 422


def test_duplicate_username_any_case_is_409(store):
    name = _name()
    _signup(name)
    r = client.post("/api/auth/signup", json={"username": name.upper(), "password": PASSWORD})
    assert r.status_code == 409
    assert r.json()["detail"] == "Tên đăng nhập này đã có người dùng"


def test_store_create_account_rejects_duplicate(store):
    acct = Account(username="trung", display_name="trung", password_hash="x",
                   created_at=datetime.now(UTC))
    store.create_account(acct)
    with pytest.raises(ValueError):
        store.create_account(acct)
    store.save_account(acct.model_copy(update={"display_name": "Mới"}))
    assert store.get_account("trung").display_name == "Mới"
    assert store.get_account("khong-co") is None


@pytest.mark.parametrize("username,password", [
    ("demo_an", PASSWORD),          # dành cho tài khoản demo
    ("demo_moi", PASSWORD),
    ("ab", PASSWORD),               # quá ngắn
    ("a" * 25, PASSWORD),           # quá dài
    ("tên có dấu", PASSWORD),
    ("ten-gach", PASSWORD),
    ("hople_1.2", "ngan"),          # mật khẩu < 8
    ("hople_1.3", "x" * 129),       # mật khẩu > 128
])
def test_signup_validation_422(store, username, password):
    r = client.post("/api/auth/signup", json={"username": username, "password": password})
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], str)  # câu tiếng Việt, không phải lỗi pydantic


def test_wrong_password_and_unknown_user_same_401(store):
    name = _name()
    _signup(name)
    a = client.post("/api/auth/login", json={"username": name, "password": "sai-mat-khau"})
    b = client.post("/api/auth/login", json={"username": _name(), "password": PASSWORD})
    c = client.post("/api/auth/login", json={"username": "x", "password": PASSWORD})
    assert a.status_code == b.status_code == c.status_code == 401
    assert a.json() == b.json() == c.json() == {
        "detail": "Tên đăng nhập hoặc mật khẩu chưa đúng."}


def test_lockout_after_10_wrong_passwords(store):
    name = _name()
    _signup(name)
    wrong = {"username": name, "password": "sai-mat-khau"}
    for _ in range(9):
        assert client.post("/api/auth/login", json=wrong).status_code == 401
    r = client.post("/api/auth/login", json=wrong)
    assert r.status_code == 429
    assert r.json()["detail"] == "Bạn nhập sai nhiều lần, thử lại sau 10 phút nha."
    ok = {"username": name, "password": PASSWORD}
    assert client.post("/api/auth/login", json=ok).status_code == 429  # đang khóa
    locked = store.get_account(name)
    assert locked.locked_until > datetime.now(UTC) + timedelta(minutes=9)
    # hết 10 phút: đăng nhập đúng được, bộ đếm về 0
    store.save_account(locked.model_copy(
        update={"locked_until": datetime.now(UTC) - timedelta(seconds=1)}))
    assert client.post("/api/auth/login", json=ok).status_code == 200
    acct = store.get_account(name)
    assert acct.failed_logins == 0 and acct.locked_until is None


def test_correct_login_resets_failed_counter(store):
    name = _name()
    _signup(name)
    for _ in range(5):
        client.post("/api/auth/login", json={"username": name, "password": "sai-mat-khau"})
    assert store.get_account(name).failed_logins == 5
    assert client.post("/api/auth/login",
                       json={"username": name, "password": PASSWORD}).status_code == 200
    assert store.get_account(name).failed_logins == 0


def test_parallel_wrong_passwords_still_lock_after_10(store):
    """Regression: bộ đếm sai mật khẩu phải cộng nguyên tử. 10 lần sai gửi cùng lúc → đúng một
    lần 429 (lần thứ 10) và tài khoản bị khóa, không phải mỗi "đợt" song song chỉ cộng 1."""
    name = _name()
    _signup(name)
    wrong = {"username": name, "password": "sai-mat-khau"}
    start = threading.Barrier(10)

    def attempt(_):
        start.wait()
        return client.post("/api/auth/login", json=wrong).status_code

    with ThreadPoolExecutor(max_workers=10) as pool:
        codes = list(pool.map(attempt, range(10)))
    assert sorted(codes) == [401] * 9 + [429]
    ok = {"username": name, "password": PASSWORD}
    assert client.post("/api/auth/login", json=ok).status_code == 429


def test_login_during_profile_save_keeps_profile(store, monkeypatch):
    """Regression: đăng nhập (sai hay đúng) đọc tài khoản trước khi băm, rồi ghi lại. Nếu hồ sơ
    được lưu trong lúc đó, lần đăng nhập không được ghi đè hồ sơ bằng bản đọc cũ."""
    res = _signup()
    name, h = res["account"]["username"], _bearer(res["token"])
    real_verify = auth.verify_password
    saved = []

    def verify_while_profile_saved(password, stored):
        if not saved:  # tab khác lưu hồ sơ đúng lúc đang băm mật khẩu
            saved.append(client.put("/api/auth/me/profile", headers=h,
                                    json={"balance": 3_000_000}).status_code)
        return real_verify(password, stored)

    monkeypatch.setattr(auth, "verify_password", verify_while_profile_saved)
    r = client.post("/api/auth/login", json={"username": name, "password": "sai-mat-khau"})
    assert r.status_code == 401 and saved == [200]
    acct = store.get_account(name)
    assert acct.profile is not None and acct.history_end is not None
    assert acct.failed_logins == 1
    # đăng nhập đúng (đặt lại bộ đếm) cũng không xóa hồ sơ
    saved.clear()
    r = client.post("/api/auth/login", json={"username": name, "password": PASSWORD})
    assert r.status_code == 200 and r.json()["account"]["has_profile"] is True
    acct = store.get_account(name)
    assert acct.profile is not None and acct.failed_logins == 0
    me = client.get("/api/auth/me", headers=h).json()
    assert me["has_profile"] is True


def test_profile_save_keeps_failed_login_counter(store):
    name = _name()
    res = _signup(name)
    for _ in range(3):
        client.post("/api/auth/login", json={"username": name, "password": "sai-mat-khau"})
    r = client.put("/api/auth/me/profile", headers=_bearer(res["token"]), json={})
    assert r.status_code == 200
    assert store.get_account(name).failed_logins == 3


@pytest.mark.parametrize("path,username", [
    ("/api/auth/login", "demo_an"), ("/api/auth/login", "chua_co_ai"),
    ("/api/auth/signup", "nguoi_moi"),
])
def test_lone_surrogate_password_is_not_500(store, path, username):
    """Regression: mật khẩu có surrogate lẻ (JSON hợp lệ) không mã hóa UTF-8 được → 401/422 có
    câu tiếng Việt, không 500."""
    body = '{"username": "' + username + '", "password": "\\ud800abcdefgh"}'
    r = client.post(path, content=body.encode("ascii"),
                    headers={"Content-Type": "application/json"})
    if path.endswith("login"):
        assert r.status_code == 401
        assert r.json()["detail"] == "Tên đăng nhập hoặc mật khẩu chưa đúng."
    else:
        assert r.status_code == 422
        assert "Mật khẩu" in r.json()["detail"]


def test_expired_token_401(store):
    res = _signup()
    th = auth.token_hash(res["token"])
    session = store.get_auth_session(th)
    store.save_auth_session(session.model_copy(
        update={"expires_at": datetime.now(UTC) - timedelta(seconds=1)}))
    assert store.get_auth_session(th) is None
    r = client.get("/api/auth/me", headers=_bearer(res["token"]))
    assert r.status_code == 401
    assert r.json()["detail"] == "Phiên đăng nhập đã hết, bạn đăng nhập lại nha."
    r = client.get(f"/api/users/{_uid(res)}/state", headers=_bearer(res["token"]))
    assert r.status_code == 401


def test_store_auth_session_roundtrip(store):
    now = datetime.now(UTC)
    s = AuthSession(token_hash="abc", username="an", created_at=now,
                    expires_at=now + timedelta(days=30))
    store.save_auth_session(s)
    assert store.get_auth_session("abc") == s
    store.delete_auth_session("abc")
    assert store.get_auth_session("abc") is None
    store.delete_auth_session("abc")  # xóa lần nữa không lỗi


def test_account_data_requires_own_token(store):
    a, b = _signup(), _signup()
    url_b = f"/api/users/{_uid(b)}/state"
    assert client.get(url_b).status_code == 401
    assert client.get(url_b, headers=_bearer("rac")).status_code == 401
    r = client.get(url_b, headers=_bearer(a["token"]))
    assert r.status_code == 403
    ok = client.get(url_b, headers={**_bearer(b["token"]), "X-Demo-Session": "bo-qua"})
    assert ok.status_code == 200
    assert ok.json()["user_id"] == _uid(b)
    # encodeURIComponent phía frontend: "acct%3A<u>"
    enc = client.get(url_b.replace("acct:", "acct%3A"), headers=_bearer(b["token"]))
    assert enc.status_code == 200
    # token demo không mở được tài khoản thật
    demo = client.post("/api/auth/login", json={"username": "demo_an", "password": "momchi2026"})
    assert client.get(url_b, headers=_bearer(demo.json()["token"])).status_code == 403


# ---------- Tài khoản demo ----------


@pytest.mark.parametrize("username,persona", [
    ("demo_binh", "sinhvien"), ("demo_an", "vanphong"), ("DEMO_CHI", "freelancer")])
def test_demo_login(store, username, persona):
    r = client.post("/api/auth/login", json={"username": username, "password": "momchi2026"})
    assert r.status_code == 200
    acct = r.json()["account"]
    assert acct["kind"] == "demo" and acct["persona"] == persona
    assert acct["user_id"] == persona and acct["has_profile"] is True
    assert acct["username"] == username.lower()
    assert store.get_account(username.lower()) is None  # không lưu trong store
    me = client.get("/api/auth/me", headers=_bearer(r.json()["token"]))
    assert me.json() == acct
    prof = client.put("/api/auth/me/profile", headers=_bearer(r.json()["token"]), json={})
    assert prof.status_code == 403
    bad = client.post("/api/auth/login", json={"username": username, "password": "momchi2025"})
    assert bad.status_code == 401


# ---------- Câu trả lời hồ sơ ----------


def test_profile_sets_history_ending_yesterday(store):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    assert client.get(f"/api/users/{uid}/transactions", headers=h).json() == []
    assert client.get(f"/api/users/{uid}/analysis", headers=h).status_code == 200
    state = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert state["wallet_balance"] == 0 and state["today"] == TODAY.isoformat()

    spec = {"monthly_income": 12_000_000, "rent": 3_500_000, "balance": 4_200_000,
            "subscriptions": ["spotify"]}
    r = client.put("/api/auth/me/profile", headers=h, json=spec)
    assert r.status_code == 200
    _no_secret(r)
    assert r.json()["has_profile"] is True
    acct = store.get_account(res["account"]["username"])
    assert acct.history_end == TODAY - timedelta(days=1)
    assert acct.profile.balance == 4_200_000 and acct.profile.seed >= 0

    # Tài khoản mới tinh: người dùng không thấy giao dịch nào; nền ước tính chỉ dùng để tính.
    assert client.get(f"/api/users/{uid}/transactions", headers=h).json() == []
    txs = [t.model_dump(mode="json") for t in store.history(uid)]
    assert txs and all(t["id"].startswith("h-") for t in txs)
    assert max(t["date"] for t in txs) <= (TODAY - timedelta(days=1)).isoformat()
    assert min(t["date"] for t in txs) >= "2026-05-01"
    months = {t["date"][:7] for t in txs}
    assert months == {f"2026-{m:02d}" for m in range(5, 12)}  # 6 tháng trọn + tháng 11
    assert sum(1 for t in txs if t["merchant"] == "Spotify") == 7  # 5–10/2026 + 22/11 ≤ 26/11

    state = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert state["wallet_balance"] == 4_200_000 and state["funds"] == []
    assert state["today"] == TODAY.isoformat()


def test_profile_409_after_plan_approved_and_reset_keeps_profile(store):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    client.put("/api/auth/me/profile", headers=h, json={"balance": 5_000_000})
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={}).json()
    assert client.post(f"/api/users/{uid}/plan/approve", headers=h,
                       json={"plan": plan}).status_code == 200
    r = client.put("/api/auth/me/profile", headers=h, json={})
    assert r.status_code == 409
    assert r.json()["detail"] == "Bạn đã có kế hoạch. Muốn làm lại thì vào Bắt đầu lại nha."

    before = client.get(f"/api/users/{uid}/transactions", headers=h).json()
    state = client.post(f"/api/users/{uid}/reset", headers=h).json()
    assert state["funds"] == [] and not state["plan_approved"]
    assert state["wallet_balance"] == 5_000_000 and state["today"] == TODAY.isoformat()
    assert client.get(f"/api/users/{uid}/transactions", headers=h).json() == before
    assert client.get("/api/auth/me", headers=h).json()["has_profile"] is True
    assert client.put("/api/auth/me/profile", headers=h, json={}).status_code == 200


def test_clock_forbidden_for_real_account(store):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    r = client.post(f"/api/users/{uid}/clock", headers=h, json={"date": "2026-11-01"})
    assert r.status_code == 403
    assert r.json()["detail"] == "Tài khoản thật đi theo ngày thật nha."
    guest = {"X-Demo-Session": str(uuid.uuid4())}
    ok = client.post("/api/users/sinhvien/clock", headers=guest, json={"date": "2026-10-28"})
    assert ok.status_code == 200 and ok.json()["today"] == "2026-10-28"


def test_real_account_without_scenario_does_not_crash(store):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    assert client.post(f"/api/users/{uid}/simulate", headers=h).status_code == 422
    r = client.post(f"/api/users/{uid}/rescue", headers=h,
                    json={"amount": 500_000, "reason": "Hỏng xe", "is_need": True,
                          "scenario": True})
    assert r.status_code == 422
    assert client.post(f"/api/users/{uid}/tick", headers=h).status_code == 200


# ---------- Luồng đầy đủ ----------


def _spending_fund(state: dict, amount: int) -> dict:
    return next(f for f in state["funds"]
                if f["type"] == "spending" and not f["ai_locked"] and f["balance"] >= amount)


def test_full_real_account_flow_conserves_money(store):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    spec = {"monthly_income": 15_000_000, "rent": 4_000_000, "daily_spend": 150_000,
            "balance": 6_000_000, "subscriptions": ["netflix"]}
    assert client.put("/api/auth/me/profile", headers=h, json=spec).status_code == 200
    assert client.get(f"/api/users/{uid}/analysis", headers=h).status_code == 200
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={})
    assert plan.status_code == 200, plan.text
    plan = plan.json()
    sim = client.post(f"/api/users/{uid}/simulate", headers=h, json={"plan": plan})
    assert sim.status_code == 200, sim.text

    before = client.get(f"/api/users/{uid}/state", headers=h).json()
    autonomy = {"per_action": {"payment_routing": "auto_notify", "income_split": "auto_notify",
                               "wallet_float": "auto_notify"},
                "max_auto_amount": 100_000_000}
    st = client.post(f"/api/users/{uid}/plan/approve", headers=h,
                     json={"plan": plan, "autonomy": autonomy})
    assert st.status_code == 200, st.text
    st = st.json()
    assert _total(st) == _total(before) == 6_000_000

    # Ghi chi (qua MoMo, Quỹ tự chọn): trừ đúng Quỹ, tổng giảm đúng amount
    fund = _spending_fund(st, 85_000)
    r = client.post(f"/api/users/{uid}/transactions", headers=h,
                    json={"direction": "out", "amount": 85_000, "merchant": "Quán cơm",
                          "note": "Cơm trưa", "fund_id": fund["id"]})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "applied" and out["transaction"]["fund_id"] == fund["id"]
    assert out["transaction"]["id"].startswith("m-")
    assert out["transaction"]["date"] == TODAY.isoformat()
    after_out = out["state"]
    assert _total(after_out) == _total(st) - 85_000
    got = next(f for f in after_out["funds"] if f["id"] == fund["id"])
    assert got["balance"] == fund["balance"] - 85_000

    # Ghi thu: tổng tăng đúng amount, quy tắc chia chạy
    r = client.post(f"/api/users/{uid}/transactions", headers=h,
                    json={"direction": "in", "amount": 5_000_000, "merchant": "Khách hàng",
                          "note": "Tiền dự án"})
    assert r.status_code == 200, r.text
    inc = r.json()
    assert inc["status"] == "applied" and inc["actions"]
    assert any(a["action"] == "income_split" for a in inc["actions"])
    assert inc["message"].startswith("Đã ghi +5.000.000 đ vào ví, Momchi chia vào")
    assert _total(inc["state"]) == _total(after_out) + 5_000_000
    assert inc["state"]["wallet_balance"] < after_out["wallet_balance"] + 5_000_000

    # Ghi tiền mặt: tổng không đổi, giao dịch vẫn được ghi
    r = client.post(f"/api/users/{uid}/transactions", headers=h,
                    json={"direction": "out", "amount": 30_000, "merchant": "Bánh mì",
                          "cash": True})
    assert r.status_code == 200, r.text
    cash = r.json()
    assert cash["transaction"]["channel"] == "cash"
    assert _total(cash["state"]) == _total(inc["state"])
    state_now = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert _total(state_now) == _total(inc["state"])
    ids = {t["id"] for t in client.get(f"/api/users/{uid}/transactions", headers=h).json()}
    assert {out["transaction"]["id"], inc["transaction"]["id"],
            cash["transaction"]["id"]} <= ids

    # Cần tiền gấp chạy được trên tài khoản thật
    r = client.post(f"/api/users/{uid}/rescue", headers=h,
                    json={"amount": 1_000_000, "reason": "Hỏng điện thoại", "is_need": True})
    assert r.status_code == 200, r.text
    assert client.get(f"/api/users/{uid}/actions-log", headers=h).status_code == 200


# ---------- Bù ngày ----------


def _approved_account_with_allowance(store) -> tuple[dict, str, int]:
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    client.put("/api/auth/me/profile", headers=h,
               json={"monthly_income": 20_000_000, "balance": 10_000_000})
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={}).json()
    spending = next(f["fund"]["id"] for f in plan["funds"] if f["fund"]["type"] == "spending")
    plan["rules"] = [r for r in plan["rules"] if r["type"] != "daily_allowance"]
    plan["rules"].append({"type": "daily_allowance", "from_fund": spending, "amount": 10_000})
    autonomy = {"per_action": {"daily_allowance": "auto_notify"}, "max_auto_amount": 1_000_000}
    st = client.post(f"/api/users/{uid}/plan/approve", headers=h,
                     json={"plan": plan, "autonomy": autonomy})
    assert st.status_code == 200, st.text
    return h, uid, _total(st.json())


def _allowance_runs(h: dict, uid: str) -> int:
    log = client.get(f"/api/users/{uid}/actions-log", headers=h).json()
    return sum(1 for a in log if a["action"] == "daily_allowance")


def test_catch_up_runs_missed_days_once(store, monkeypatch):
    h, uid, total = _approved_account_with_allowance(store)
    assert _allowance_runs(h, uid) == 0

    monkeypatch.setattr(identity, "today_vn", lambda: TODAY + timedelta(days=3))
    st = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert st["today"] == (TODAY + timedelta(days=3)).isoformat()
    assert st["last_run"] == (TODAY + timedelta(days=2)).isoformat()
    assert _allowance_runs(h, uid) == 3  # 27, 28, 29/11
    assert _total(st) == total
    # gọi lại: không chạy thêm
    st2 = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert _allowance_runs(h, uid) == 3 and _total(st2) == total

    # tiến thêm 30 ngày: chỉ bù 7 ngày gần nhất
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY + timedelta(days=33))
    st3 = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert st3["today"] == (TODAY + timedelta(days=33)).isoformat()
    assert _allowance_runs(h, uid) == 3 + 7
    assert _total(st3) == total


def test_catch_up_actions_can_be_undone_for_24h(store, monkeypatch):
    """Regression: việc bù cho ngày đã lỡ có hạn hoàn tác 24 giờ tính từ lúc bù (lúc mở app),
    không phải từ 21:00 của ngày đã lỡ (hạn đó đã qua)."""
    h, uid, total = _approved_account_with_allowance(store)
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY + timedelta(days=4))
    st = client.get(f"/api/users/{uid}/state", headers=h).json()
    log = client.get(f"/api/users/{uid}/actions-log", headers=h).json()
    runs = [a for a in log if a["action"] == "daily_allowance"]
    assert len(runs) == 4
    now = datetime.now(identity.VN_TZ)
    for a in runs:
        until = datetime.fromisoformat(a["undo_until"])
        assert until > datetime.combine(TODAY + timedelta(days=4), now.timetz())
    oldest = min(runs, key=lambda a: a["at"])
    r = client.post(f"/api/users/{uid}/actions-log/{oldest['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    st = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert _total(st) == total


def test_catch_up_without_plan_only_moves_today(store, monkeypatch):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    client.put("/api/auth/me/profile", headers=h, json={"balance": 2_000_000})
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY + timedelta(days=2))
    st = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert st["today"] == (TODAY + timedelta(days=2)).isoformat()
    assert st["wallet_balance"] == 2_000_000
    assert client.get(f"/api/users/{uid}/actions-log", headers=h).json() == []


def test_guest_clock_unaffected_by_real_date(store, monkeypatch):
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY + timedelta(days=40))
    guest = {"X-Demo-Session": str(uuid.uuid4())}
    st = client.get("/api/users/vanphong/state", headers=guest).json()
    assert st["today"] == "2026-11-02"


# ---------- Dynamo: không TTL cho tài khoản thật ----------


def test_dynamo_no_ttl_for_real_accounts(monkeypatch):
    from app.models import ActionLog, ChatMessage, Transaction

    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        _create_table("momchi-ttl")
        store = DynamoStore("momchi-ttl")
        for uid in ("acct:an", "sinhvien:s1"):
            store.save_state(UserState(user_id=uid, today=TODAY, funds=[], rules=[]))
            store.append_transaction(uid, Transaction(
                id="m-1", date=TODAY, amount=10_000, direction="out", merchant="Phở"))
            store.append_action(uid, ActionLog(id="a1", at=datetime.now(UTC), action="x",
                                               description="d", reason="r"))
            store.append_chat(uid, ChatMessage(role="user", text="chào"))
            store.add_llm_calls(uid, TODAY, 1)
        now = datetime.now(UTC)
        store.create_account(Account(username="an", display_name="An", password_hash="x",
                                     created_at=now, profile=ProfileSpec()))
        store.save_auth_session(AuthSession(token_hash="h1", username="an", created_at=now,
                                            expires_at=now + timedelta(days=30)))
        items = boto3.resource("dynamodb").Table("momchi-ttl").scan()["Items"]
        acct = [i for i in items if i["pk"] == "user#acct:an"]
        guest = [i for i in items if i["pk"] == "user#sinhvien:s1"]
        assert len(acct) == len(guest) == 5
        assert all("ttl" not in i for i in acct)
        assert all("ttl" in i for i in guest)
        account_item = next(i for i in items if i["pk"] == "account#an")
        assert account_item["sk"] == "profile" and "ttl" not in account_item
        session_item = next(i for i in items if i["pk"] == "auth#h1")
        assert session_item["sk"] == "session"
        assert int(session_item["ttl"]) == int((now + timedelta(days=30)).timestamp())
        # reset tài khoản thật không đụng tới account / phiên đăng nhập
        store.reset("acct:an")
        assert store.get_account("an") is not None
        assert store.get_auth_session("h1") is not None
        assert store.get_state("acct:an") is None


# ---------- Planner dự phòng: thu nhập sát hóa đơn ----------


def test_fallback_split_never_exceeds_income_when_rent_near_income():
    """Lương 5tr, nhà 4tr: trước đây tổng chia > 100% với một số seed (plan bị /simulate từ chối).
    Giờ cắt cả Đồ dùng / Nhà để tổng ≤ 1."""
    for seed in range(12):
        pid = f"u_f5000_5_4000_5_0_150_0_{seed}"
        h = {"X-Demo-Session": str(uuid.uuid4())}
        plan = client.post(f"/api/users/{pid}/plan", headers=h, json={}).json()
        split = next(r for r in plan["rules"] if r["type"] == "on_income_split")
        assert sum(split["allocations"].values()) <= 1 + 1e-9, seed
        assert client.post(f"/api/users/{pid}/simulate", headers=h,
                           json={"plan": plan}).status_code == 200


# ---------- Khoản trả hằng tháng tự thêm ----------


def test_custom_subscriptions_in_history_and_analysis(store):
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    spec = {"monthly_income": 12_000_000, "rent": 3_000_000, "balance": 3_000_000,
            "subscriptions": [],
            "custom_subscriptions": [
                {"name": "  Học   tiếng Anh ", "amount": 1_200_500, "day": 3,
                 "category": "hoc_tap"},
                {"name": "ChatGPT Plus", "amount": 500_000, "day": 27},
            ]}
    r = client.put("/api/auth/me/profile", headers=h, json=spec)
    assert r.status_code == 200, r.text
    acct = store.get_account(res["account"]["username"])
    eng = acct.profile.custom_subscriptions[0]
    assert (eng.name, eng.amount) == ("Học tiếng Anh", 1_200_000)  # chuẩn hóa tên + tiền

    txs = [t.model_dump(mode="json") for t in store.history(uid)]
    eng_tx = [t for t in txs if t["merchant"] == "Học tiếng Anh"]
    gpt_tx = [t for t in txs if t["merchant"] == "ChatGPT Plus"]
    assert len(eng_tx) == 7 and all(t["date"].endswith("-03") for t in eng_tx)  # 5–11/2026
    assert len(gpt_tx) == 6  # ngày 27: tháng 11 chưa tới (lịch sử dừng 26/11)
    assert all(t["amount"] == 1_200_000 for t in eng_tx)

    analysis = client.get(f"/api/users/{uid}/analysis", headers=h).json()
    recurring = {r["merchant"]: r["category"] for r in analysis["recurring"]}
    # Loại người dùng chọn được giữ (không bị analyzer đoán lại theo tên)
    assert recurring["Học tiếng Anh"] == "hoc_tap"
    assert recurring["ChatGPT Plus"] == "dang_ky"

    # Kế hoạch + duyệt vẫn bảo toàn tiền
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={}).json()
    # Khoản tự thêm được giữ trước trong Quỹ hóa đơn, không trôi ra ví
    bills = next(f["fund"] for f in plan["funds"] if f["fund"]["type"] == "bills")
    assert {"hoc_tap", "dang_ky"} <= set(bills["categories"])
    before = client.get(f"/api/users/{uid}/state", headers=h).json()
    after = client.post(f"/api/users/{uid}/plan/approve", headers=h, json={"plan": plan})
    assert after.status_code == 200, after.text
    assert _total(after.json()) == _total(before)


def test_history_without_custom_subscriptions_unchanged():
    """Thêm field mới không đổi lịch sử của hồ sơ cũ (cùng seed)."""
    from app.store.synth import account_history
    spec = ProfileSpec(monthly_income=9_000_000, seed=42)
    a = account_history(spec, date(2026, 11, 26))
    b = account_history(ProfileSpec(**spec.model_dump()), date(2026, 11, 26))
    assert [t.model_dump() for t in a] == [t.model_dump() for t in b]
    with_custom = account_history(
        spec.model_copy(update={"custom_subscriptions": [
            {"name": "Báo Tuổi Trẻ", "amount": 50_000, "day": 9}]}), date(2026, 11, 26))
    assert sum(1 for t in with_custom if t.merchant == "Báo Tuổi Trẻ") == 7


@pytest.mark.parametrize("bad", [
    {"name": "", "amount": 100_000},
    {"name": "   ", "amount": 100_000},
    {"name": "x" * 41, "amount": 100_000},
    {"name": "Gói", "amount": 500},
    {"name": "Gói", "amount": 60_000_000},
    {"name": "Gói", "amount": 100_000, "day": 29},
    {"name": "Gói", "amount": 100_000, "category": "an_uong"},
])
def test_custom_subscription_validation(store, bad):
    res = _signup()
    r = client.put("/api/auth/me/profile", headers=_bearer(res["token"]),
                   json={"custom_subscriptions": [bad]})
    assert r.status_code == 422


def test_custom_subscriptions_limit_10(store):
    res = _signup()
    items = [{"name": f"Gói {i}", "amount": 10_000} for i in range(11)]
    r = client.put("/api/auth/me/profile", headers=_bearer(res["token"]),
                   json={"custom_subscriptions": items})
    assert r.status_code == 422


def test_guest_profile_rejects_custom_subscriptions():
    r = client.post("/api/profiles", json={"custom_subscriptions": [
        {"name": "Gói", "amount": 100_000}]})
    assert r.status_code == 422


DEMO_STORY = {"Hasaki", "Tiệm sửa xe Hùng", "Bánh mì Huỳnh Hoa", "Circle K", "EVN HCMC",
              "Cty TNHH Của Bạn", "Grab", "Shopee"}


@pytest.mark.parametrize("kind", ["fixed", "variable", "lump"])
def test_new_account_baseline_only_from_answers(kind):
    """Nền ước tính chỉ có những gì người dùng khai: không cửa hàng / khoản bất ngờ / chu kỳ mua
    sắm của hồ sơ demo."""
    from app.store.synth import BASELINE_DESC, account_history
    spec = ProfileSpec(income_kind=kind, monthly_income=15_000_000, rent=4_000_000,
                       subscriptions=["netflix"], cooks=kind == "variable", seed=7)
    txs = account_history(spec, date(2026, 11, 26))
    assert txs and not {t.merchant for t in txs} & DEMO_STORY
    assert all(t.raw_desc == BASELINE_DESC and t.category is not None for t in txs)
    analysis = analyze(txs, date(2026, 11, 27), allow_llm=False)
    assert analysis.unexpected == [] and analysis.restock_cycles == []
    assert {r.merchant for r in analysis.recurring} == {"Tiền nhà", "Netflix"}


def test_new_account_sees_only_what_they_log(store):
    """Màn người dùng (giao dịch, Nhìn lại) chỉ có khoản tự ghi; kế hoạch vẫn lập được từ câu trả
    lời, câu chữ không nói "N tháng qua", duyệt bảo toàn tiền."""
    res = _signup()
    h, uid = _bearer(res["token"]), _uid(res)
    spec = {"monthly_income": 15_000_000, "rent": 4_000_000, "balance": 3_000_000,
            "subscriptions": []}
    assert client.put("/api/auth/me/profile", headers=h, json=spec).status_code == 200

    observed = client.get(f"/api/users/{uid}/analysis?observed=1", headers=h).json()
    assert observed["income_by_month"] == {} and observed["recurring"] == []
    full = client.get(f"/api/users/{uid}/analysis", headers=h).json()
    assert {r["merchant"] for r in full["recurring"]} == {"Tiền nhà"}

    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={}).json()
    reasons = " ".join(f["reason"] for f in plan["funds"])
    assert "tháng qua" not in reasons and "Theo câu trả lời" in reasons
    before = client.get(f"/api/users/{uid}/state", headers=h).json()
    after = client.post(f"/api/users/{uid}/plan/approve", headers=h, json={"plan": plan})
    assert after.status_code == 200 and _total(after.json()) == _total(before)

    r = client.post(f"/api/users/{uid}/transactions", headers=h,
                    json={"amount": 55_000, "direction": "out", "merchant": "Cơm trưa"})
    assert r.status_code in (200, 201), r.text
    txs = client.get(f"/api/users/{uid}/transactions", headers=h).json()
    assert [t["merchant"] for t in txs] == ["Cơm trưa"]
