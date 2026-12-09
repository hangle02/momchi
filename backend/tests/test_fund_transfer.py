"""Chuyển quỹ: người dùng tự chuyển giữa Quỹ / ví (POST /funds/transfer). Code quyết, bảo toàn tiền
(tổng ví + Quỹ không đổi), Quỹ khóa để dành không rút được, Dự phòng chỉ rút phần vượt mức,
`ai_locked` không chặn người dùng, hoàn tác khôi phục đúng từng đồng."""

import uuid
from datetime import timedelta

from fastapi.testclient import TestClient

from app.main import app
from app.models import SavingLock
from app.rules.fund_transfer import ACTION
from app.store import get_store

client = TestClient(app)
P = "vanphong"
A, B = "an-uong", "vui-choi"  # hai Quỹ chi tiêu của An (1.784.000 và 290.000)
BUFFER = "du-phong"


def _guest(approve: bool = True):
    session = str(uuid.uuid4())
    h = {"X-Demo-Session": session}
    if approve:
        plan = client.post(f"/api/users/{P}/plan", headers=h, json={}).json()
        r = client.post(f"/api/users/{P}/plan/approve", headers=h, json={"plan": plan})
        assert r.status_code == 200, r.text
    return f"{P}:{session}", h


def _total(st: dict) -> int:
    return st["wallet_balance"] + sum(f["balance"] for f in st["funds"])


def _bal(st: dict, fid: str) -> int:
    return st["wallet_balance"] if fid == "vi" else next(
        f["balance"] for f in st["funds"] if f["id"] == fid)


def _state(uid) -> dict:
    return get_store().get_state(uid).model_dump(mode="json")


def _post(uid, h, src, dst, amount, note=None):
    body = {"from_fund": src, "to_fund": dst, "amount": amount}
    if note is not None:
        body["note"] = note
    return client.post(f"/api/users/{uid}/funds/transfer", headers=h, json=body)


def _patch_fund(uid, fid, **update):
    st = get_store().get_state(uid)
    funds = [f.model_copy(update=update) if f.id == fid else f for f in st.funds]
    get_store().save_state(st.model_copy(update={"funds": funds}))


def _ok(uid, h, src, dst, amount, **kw):
    before = _state(uid)
    r = _post(uid, h, src, dst, amount, **kw)
    assert r.status_code == 200, r.text
    out = r.json()
    after = out["state"]
    assert _total(after) == _total(before), "tổng tiền phải bảo toàn"
    assert _bal(after, src) == _bal(before, src) - amount
    assert _bal(after, dst) == _bal(before, dst) + amount
    assert _state(uid) == after, "state đã được lưu"
    return before, out


# ---------- Chuyển được ----------


def test_fund_to_fund_logs_action():
    uid, h = _guest()
    _, out = _ok(uid, h, A, B, 500_000, note="Cuối tuần đi chơi")
    act = out["action"]
    assert act["action"] == ACTION
    assert act["description"] == "Bạn chuyển 500k từ Quỹ Ăn uống sang Quỹ Vui chơi tự do."
    assert act["payload"] == {"from_fund": A, "to_fund": B, "amount": 500_000, "manual": True,
                              "note": "Cuối tuần đi chơi"}
    assert act["undo_until"] and not act["undone"]
    logged = client.get(f"/api/users/{uid}/actions-log", headers=h).json()
    assert [a["id"] for a in logged if a["action"] == ACTION] == [act["id"]]


def test_fund_to_wallet_and_wallet_to_fund():
    uid, h = _guest()
    _, out = _ok(uid, h, A, "vi", 300_000)
    assert out["action"]["description"] == "Bạn chuyển 300k từ Quỹ Ăn uống sang Ví MoMo."
    _, out = _ok(uid, h, "vi", B, 100_000)
    assert out["action"]["description"] == "Bạn chuyển 100k từ Ví MoMo sang Quỹ Vui chơi tự do."
    assert "note" not in out["action"]["payload"]


def test_transfer_whole_balance():
    uid, h = _guest()
    have = _bal(_state(uid), B)
    _, out = _ok(uid, h, B, A, have)
    assert _bal(out["state"], B) == 0


# ---------- Bị từ chối ----------


def test_insufficient_422_and_state_unchanged():
    uid, h = _guest()
    before = _state(uid)
    r = _post(uid, h, B, A, _bal(before, B) + 1)
    assert r.status_code == 422 and "chưa đủ" in r.json()["detail"]
    r = _post(uid, h, "vi", A, _bal(before, "vi") + 1)
    assert r.status_code == 422 and "Ví MoMo chỉ còn" in r.json()["detail"]
    assert _state(uid) == before
    log = client.get(f"/api/users/{uid}/actions-log", headers=h).json()
    assert not [a for a in log if a["action"] == ACTION]


def test_same_fund_unknown_fund_and_bad_amount_422():
    uid, h = _guest()
    assert _post(uid, h, A, A, 10_000).status_code == 422
    assert _post(uid, h, "vi", "vi", 10_000).status_code == 422
    assert _post(uid, h, A, "khong-co", 10_000).status_code == 422
    assert _post(uid, h, "khong-co", A, 10_000).status_code == 422
    assert _post(uid, h, A, B, 0).status_code == 422
    assert _post(uid, h, A, B, -5).status_code == 422
    assert _post(uid, h, A, B, 10_000, note="x" * 61).status_code == 422


def test_not_approved_409():
    uid, h = _guest(approve=False)
    r = _post(uid, h, "vi", A, 10_000)
    assert r.status_code == 409


def test_saving_lock_blocks_source_but_not_destination():
    uid, h = _guest()
    st = get_store().get_state(uid)
    until = st.today + timedelta(days=45)
    _patch_fund(uid, B, saving_lock=SavingLock(until=until))
    r = _post(uid, h, B, A, 10_000)
    assert r.status_code == 422
    assert r.json()["detail"] == (
        f"Quỹ Vui chơi tự do đang khóa để dành đến {until.day}/{until.month}.")
    _ok(uid, h, A, B, 100_000)  # tiền vào Quỹ khóa vẫn được
    # Hết hạn khóa thì rút lại được.
    _patch_fund(uid, B, saving_lock=SavingLock(until=st.today))
    _ok(uid, h, B, A, 10_000)


def test_buffer_only_surplus_above_target():
    uid, h = _guest()
    target = _state(uid)["funds"][-1]["target"]
    assert target
    # Chưa vượt mức: không rút được đồng nào.
    r = _post(uid, h, BUFFER, A, 1_000)
    assert r.status_code == 422
    assert r.json()["detail"].startswith('Quỹ Dự phòng chỉ dùng qua "Cần tiền gấp"')
    # Vượt mức 400k: chỉ chuyển được 400k.
    _patch_fund(uid, BUFFER, balance=target + 400_000)
    r = _post(uid, h, BUFFER, A, 400_001)
    assert r.status_code == 422
    assert r.json()["detail"] == ('Quỹ Dự phòng chỉ dùng qua "Cần tiền gấp"; phần vượt mức dự '
                                  'phòng (400k) bạn chuyển được.')
    _, out = _ok(uid, h, BUFFER, "vi", 400_000)
    assert _bal(out["state"], BUFFER) == target
    # Tiền vào Dự phòng thì không bị chặn.
    _ok(uid, h, A, BUFFER, 50_000)


def test_ai_lock_does_not_block_the_user():
    uid, h = _guest()
    _patch_fund(uid, A, ai_locked=True)
    _ok(uid, h, A, B, 200_000)
    _ok(uid, h, "vi", A, 100_000)


# ---------- Hoàn tác ----------


def test_undo_restores_exactly():
    uid, h = _guest()
    before, out = _ok(uid, h, A, "vi", 250_000)
    r = client.post(f"/api/users/{uid}/actions-log/{out['action']['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["undone"] is True
    after = _state(uid)
    assert after["wallet_balance"] == before["wallet_balance"]
    assert {f["id"]: f["balance"] for f in after["funds"]} == {
        f["id"]: f["balance"] for f in before["funds"]}
    assert _total(after) == _total(before)
    # Hoàn tác hai lần: 409.
    assert client.post(f"/api/users/{uid}/actions-log/{out['action']['id']}/undo",
                       headers=h).status_code == 409


def test_undo_refused_when_money_already_spent():
    uid, h = _guest()
    _, out = _ok(uid, h, A, B, 100_000)
    _patch_fund(uid, B, balance=0)  # tiền ở Quỹ nhận đã được dùng
    before = _state(uid)
    r = client.post(f"/api/users/{uid}/actions-log/{out['action']['id']}/undo", headers=h)
    assert r.status_code == 409
    assert _state(uid) == before


# ---------- Tài khoản thật ----------


def test_real_account_transfer_and_undo():
    name = f"u{uuid.uuid4().hex[:10]}"
    res = client.post("/api/auth/signup", json={"username": name, "password": "matkhau-dai-123"})
    assert res.status_code == 201, res.text
    h = {"Authorization": f"Bearer {res.json()['token']}"}
    uid = res.json()["account"]["user_id"]
    r = client.put("/api/auth/me/profile", headers=h,
                   json={"monthly_income": 20_000_000, "balance": 10_000_000})
    assert r.status_code == 200, r.text
    # Chưa duyệt kế hoạch thì chưa chuyển được.
    assert _post(uid, h, "vi", "an-uong", 10_000).status_code == 409
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={}).json()
    r = client.post(f"/api/users/{uid}/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    st = r.json()
    funds = [f for f in st["funds"] if f["type"] == "spending"]
    assert len(funds) >= 2
    src, dst = funds[0]["id"], funds[1]["id"]
    # Cho Quỹ nguồn có tiền để chuyển (kế hoạch mới có thể chưa chia tiền vào Quỹ).
    if _bal(st, src) < 100_000:
        r = _post(uid, h, "vi", src, 300_000)
        assert r.status_code == 200, r.text
        st = r.json()["state"]
    total = _total(st)
    r = _post(uid, h, src, dst, 100_000)
    assert r.status_code == 200, r.text
    out = r.json()
    assert _total(out["state"]) == total
    assert _bal(out["state"], dst) == _bal(st, dst) + 100_000
    r = client.post(f"/api/users/{uid}/actions-log/{out['action']['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    after = client.get(f"/api/users/{uid}/state", headers=h).json()
    assert _total(after) == total
    assert _bal(after, src) == _bal(st, src) and _bal(after, dst) == _bal(st, dst)
