"""Sổ tiền Nhà Mình (app/family_ledger.py): backend từ chối lưu khi tiền của con không khớp sổ,
lịch sử bị sửa, hay tài khoản con tự cộng tiền / tự duyệt. Phía frontend có bản phản chiếu:
frontend/tests/lib/familyLedger.test.ts chạy mọi luồng tiền và kiểm sổ luôn khớp."""

import copy
import uuid

import pytest
from fastapi.testclient import TestClient

from app import family_ledger
from app.api import auth_routes, routes
from app.family_ledger import LedgerError, check, ledger_gap
from app.main import app
from app.store.memory import MemoryStore

client = TestClient(app)


def _kid(**extra) -> dict:
    """Con nhỏ đã nhận 50k thưởng, tiêu 10k, đang để dành 20k cho mục tiêu."""
    base = {
        "id": "c1", "name": "Bin", "age": 9, "scenario": "kid", "invite": "X",
        "pockets": [{"id": "spend", "name": "Tiêu dần", "balance": 20_000},
                    {"id": "goal", "name": "Mục tiêu", "balance": 20_000, "locked": True},
                    {"id": "save", "name": "Để dành", "balance": 0, "locked": True}],
        "incoming": [{"id": "i1", "date": "2026-11-02", "from": "Ba mẹ", "amount": 50_000,
                      "message": "Giỏi lắm", "to": "spend", "kind": "reward"}],
        "txns": [{"id": "t1", "date": "2026-11-02", "merchant": "Kem", "category": "food",
                  "amount": 10_000, "from": [{"pocket": "spend", "amount": 10_000}]}],
        "receipts": [], "asks": [{"id": "a1", "status": "pending", "amount": 5_000}],
        "kid": {"weeklyCap": 100_000, "threshold": 50_000, "blocked": [], "goalShare": 100},
        "chores": [{"id": "h1", "title": "Rửa xe", "reward": {"kind": "money", "amount": 20_000},
                    "repeat": "daily", "extra": True}],
        "choreRuns": [{"id": "r1", "choreId": "h1", "period": "2026-11-03",
                       "date": "2026-11-03", "status": "done_by_child"}],
        "stars": 2,
        "goals": [{"id": "g1", "title": "Lego", "price": 60_000, "image": "box",
                   "status": "active", "date": "2026-11-02"}],
    }
    return {**base, **extra}


def _fam(*kids: dict, today: str = "2026-11-03") -> dict:
    return {"today": today, "children": list(kids), "notices": [], "seq": 9}


def _edit(fam: dict, fn) -> dict:
    new = copy.deepcopy(fam)
    fn(new["children"][0])
    return new


def _pocket(c: dict, pid: str) -> dict:
    return next(p for p in c["pockets"] if p["id"] == pid)


def _reward(c: dict, rid: str, amount: int, day: str = "2026-11-03") -> None:
    c["incoming"].append({"id": rid, "date": day, "from": "Ba mẹ", "amount": amount,
                          "message": "Giỏi lắm", "to": "spend", "kind": "reward"})
    _pocket(c, "spend")["balance"] += amount


OLD = _fam(_kid())


# ---------- ba mẹ ghi ----------


def test_balanced_family_saves():
    assert ledger_gap(OLD["children"][0]) == 0
    check(None, OLD)
    check(OLD, OLD)


def test_legacy_fields_missing_are_fine():
    check(None, _fam({"id": "c1", "name": "Lan", "pockets": []}))


def test_money_from_nowhere_is_rejected():
    def cheat(c):
        _pocket(c, "spend")["balance"] += 1_000_000
    with pytest.raises(LedgerError, match="không khớp"):
        check(OLD, _edit(OLD, cheat))


def test_new_child_with_unbacked_balance_is_rejected():
    rich = _kid(id="c2", incoming=[], txns=[])
    with pytest.raises(LedgerError):
        check(OLD, _fam(_kid(), rich))


def test_moves_between_pockets_keep_ledger():
    def to_goal(c):
        _pocket(c, "spend")["balance"] -= 20_000
        _pocket(c, "goal")["balance"] += 20_000
    check(OLD, _edit(OLD, to_goal))


@pytest.mark.parametrize("bad", [-1, 1.5, "100", True, None, family_ledger.MAX_AMOUNT + 1])
def test_amounts_must_be_whole_non_negative(bad):
    def set_bad(c):
        _pocket(c, "save")["balance"] = bad
    with pytest.raises(LedgerError):
        check(OLD, _edit(OLD, set_bad))


def test_txn_parts_must_add_up():
    def split_wrong(c):
        c["txns"][0]["from"][0]["amount"] = 5_000
    with pytest.raises(LedgerError):
        check(OLD, _edit(OLD, split_wrong))


def test_history_is_append_only():
    def erase(c):
        c["txns"].pop()
        _pocket(c, "spend")["balance"] += 10_000  # giữ sổ khớp: chỉ còn lỗi xóa lịch sử
    with pytest.raises(LedgerError, match="Lịch sử"):
        check(OLD, _edit(OLD, erase))

    def reword(c):
        c["incoming"][0]["from"] = "Bà ngoại"
    with pytest.raises(LedgerError, match="Lịch sử"):
        check(OLD, _edit(OLD, reword))


def test_legacy_gap_is_kept_but_cannot_grow():
    # Dữ liệu cũ đã lệch 5k (lỗi cũ làm mất tiền): vẫn lưu được nếu không lệch thêm.
    old = _edit(OLD, lambda c: _pocket(c, "save").__setitem__("balance", 0) or
                _pocket(c, "spend").__setitem__("balance", 15_000))
    assert ledger_gap(old["children"][0]) == -5_000
    check(old, _edit(old, lambda c: c.__setitem__("stars", 3)))

    # Trả lại đúng phần đã mất thì sổ khớp: được.
    check(old, _edit(old, lambda c: _pocket(c, "spend").__setitem__("balance", 20_000)))

    def cheat(c):
        _pocket(c, "spend")["balance"] += 10_000
    with pytest.raises(LedgerError):
        check(old, _edit(old, cheat))


def test_reward_cap_per_week():
    ok = _edit(OLD, lambda c: _reward(c, "i2", 50_000))  # 50k + 50k = 100k = trần
    check(OLD, ok)
    with pytest.raises(LedgerError, match="trần"):
        check(ok, _edit(ok, lambda c: _reward(c, "i3", 10_000)))
    # Tuần sau: tính lại từ đầu.
    check(ok, _edit(ok, lambda c: _reward(c, "i3", 10_000, day="2026-11-09")))


def test_lowering_cap_does_not_block_old_rewards():
    def lower(c):
        c["kid"]["weeklyCap"] = 20_000
    check(OLD, _edit(OLD, lower))


# ---------- con ghi ----------


def test_child_can_spend_move_and_propose():
    def child_day(c):
        c["txns"].append({"id": "t2", "date": "2026-11-03", "merchant": "Bánh", "category": "food",
                          "amount": 5_000, "from": [{"pocket": "spend", "amount": 5_000}]})
        _pocket(c, "spend")["balance"] -= 5_000
        c["choreRuns"].append({"id": "r2", "choreId": "h1", "period": "2026-11-04",
                               "date": "2026-11-04", "status": "done_by_child"})
        c["asks"].append({"id": "a2", "status": "pending", "amount": 70_000})
        c["goals"][0]["status"] = "dropped"
        c["goals"].append({"id": "g2", "title": "Sách", "price": 50_000, "image": "book",
                           "status": "proposed", "date": "2026-11-03"})
    check(OLD, _edit(OLD, child_day), child_id="c1")


def test_child_can_receive_relative_lixi_demo():
    def lixi(c):
        c["pockets"].append({"id": "lixi", "name": "Quỹ Lì Xì", "balance": 100_000})
        c["incoming"].append({"id": "i9", "date": "2026-11-03", "from": "Bà ngoại",
                              "amount": 100_000, "message": "Ngoan nha", "to": "lixi"})
    check(OLD, _edit(OLD, lixi), child_id="c1")


def test_child_cannot_credit_self_from_parents():
    with pytest.raises(LedgerError, match="tự thêm tiền"):
        check(OLD, _edit(OLD, lambda c: _reward(c, "i2", 10_000)), child_id="c1")


@pytest.mark.parametrize("decide", [
    lambda c: c["asks"][0].__setitem__("status", "approved"),
    lambda c: c["choreRuns"][0].__setitem__("status", "approved"),
    lambda c: c["goals"][0].__setitem__("status", "declined"),
    lambda c: c["goals"].append({"id": "g2", "title": "X", "price": 1, "image": "box",
                                 "status": "active", "date": "2026-11-03"}),
    lambda c: c.__setitem__("stars", 9),
])
def test_child_cannot_decide_for_parents(decide):
    with pytest.raises(LedgerError, match="ba mẹ quyết"):
        check(OLD, _edit(OLD, decide), child_id="c1")


@pytest.mark.parametrize("field", ["kid", "chores"])
def test_child_cannot_change_parent_settings(field):
    def change(c):
        c[field] = None
    with pytest.raises(LedgerError, match="Thiết lập"):
        check(OLD, _edit(OLD, change), child_id="c1")


def test_child_cannot_move_family_day():
    new = copy.deepcopy(OLD)
    new["today"] = "2026-11-10"
    with pytest.raises(LedgerError):
        check(OLD, new, child_id="c1")


def test_parent_can_decide_and_reward():
    def parent(c):
        c["asks"][0]["status"] = "approved"
        c["choreRuns"][0]["status"] = "approved"
        _reward(c, "i2", 20_000)
        c["stars"] = 3
    check(OLD, _edit(OLD, parent))


# ---------- qua API ----------


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    return s


def _guest(persona: str) -> dict:
    return {"X-Demo-Session": uuid.uuid4().hex[:12]}, persona


def test_api_rejects_unbalanced_save_with_422(store):
    h, p = _guest("vanphong")
    url = f"/api/users/{p}/family"
    r = client.put(url, headers=h, json={"data": OLD, "version": 0})
    assert r.status_code == 200, r.text
    v = r.json()
    cheat = _edit(v["data"], lambda c: _pocket(c, "spend").__setitem__("balance", 9_000_000))
    r = client.put(url, headers=h, json={"data": cheat, "version": v["version"]})
    assert r.status_code == 422
    assert "không khớp" in r.json()["detail"]
    # Không ghi gì: bản trên backend giữ nguyên.
    assert client.get(url, headers=h).json()["version"] == v["version"]


def test_api_child_account_cannot_credit_itself(store):
    h, p = _guest("vanphong")
    v = client.put(f"/api/users/{p}/family", headers=h, json={"data": OLD, "version": 0}).json()
    kh, kp = _guest("sinhvien")
    kurl = f"/api/users/{kp}/family"
    kv = client.post(f"{kurl}/join", headers=kh,
                     json={"code": v["data"]["children"][0]["invite"]}).json()
    assert kv["role"] == "child"
    cheat = _edit(kv["data"], lambda c: _reward(c, "i2", 10_000))
    r = client.put(kurl, headers=kh, json={"data": cheat, "version": kv["version"]})
    assert r.status_code == 422
    # Ba mẹ thưởng đúng thì được.
    ok = _edit(v["data"], lambda c: _reward(c, "i2", 10_000))
    r = client.put(f"/api/users/{p}/family", headers=h, json={"data": ok, "version": kv["version"]})
    assert r.status_code == 200, r.text


# ---------- ba mẹ chuyển tiền cho con: POST …/family/pay ----------
# Dùng store mặc định (memory) như các test thanh toán khác: cần kế hoạch đã duyệt để có Quỹ.

P = "vanphong"


def _parent_with_funds() -> dict:
    h = {"X-Demo-Session": uuid.uuid4().hex[:12]}
    plan = client.post(f"/api/users/{P}/plan", headers=h, json={}).json()
    r = client.post(f"/api/users/{P}/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    return h


def _funds(h: dict) -> dict:
    st = client.get(f"/api/users/{P}/state", headers=h).json()
    return {f["id"]: f for f in st["funds"]}


def _spending(h: dict) -> dict:
    return max((f for f in _funds(h).values() if f["type"] == "spending"),
               key=lambda f: f["balance"])


def _family_with_kid(h: dict) -> dict:
    r = client.put(f"/api/users/{P}/family", headers=h, json={"data": OLD, "version": 0})
    assert r.status_code == 200, r.text
    return r.json()


def _with_gift(data: dict, amount: int = 30_000, iid: str = "i-pay") -> dict:
    def gift(c):
        c["incoming"].append({"id": iid, "date": "2026-11-03", "from": "Ba mẹ", "amount": amount,
                              "message": "Ba gửi nè", "to": "spend"})
        _pocket(c, "spend")["balance"] += amount
    return _edit(data, gift)


def _pay(h: dict, v: dict, data: dict, fund_id: str, amount: int = 30_000, **extra):
    body = {"data": data, "version": v["version"], "child_id": "c1", "incoming_id": "i-pay",
            "fund_id": fund_id, "amount": amount, **extra}
    return client.post(f"/api/users/{P}/family/pay", headers=h, json=body)


def test_pay_deducts_parent_fund_and_credits_child_together():
    h = _parent_with_funds()
    v = _family_with_kid(h)
    fund = _spending(h)
    r = _pay(h, v, _with_gift(v["data"]), fund["id"])
    assert r.status_code == 200, r.text
    out = r.json()
    entry = next(m for m in out["family"]["data"]["children"][0]["incoming"] if m["id"] == "i-pay")
    assert entry["paid"].startswith("fam-")
    assert out["family"]["version"] == v["version"] + 1
    assert _funds(h)[fund["id"]]["balance"] == fund["balance"] - 30_000
    txs = client.get(f"/api/users/{P}/transactions", headers=h).json()
    tx = next(t for t in txs if t["id"] == entry["paid"])
    assert tx["amount"] == 30_000 and tx["merchant"] == "Nhà Mình · Bin"


def test_pay_on_stale_family_deducts_nothing():
    h = _parent_with_funds()
    v = _family_with_kid(h)
    fund = _spending(h)
    stale = {**v, "version": v["version"] - 1}
    r = _pay(h, stale, _with_gift(v["data"]), fund["id"])
    assert r.status_code == 409
    assert _funds(h)[fund["id"]]["balance"] == fund["balance"]


def test_pay_when_fund_cannot_cover_keeps_family_unchanged():
    h = _parent_with_funds()
    v = _family_with_kid(h)
    fund = _spending(h)
    too_much = fund["balance"] + 1_000_000
    r = _pay(h, v, _with_gift(v["data"], too_much), fund["id"], too_much)
    assert r.status_code == 422
    assert client.get(f"/api/users/{P}/family", headers=h).json()["version"] == v["version"]
    assert _funds(h)[fund["id"]]["balance"] == fund["balance"]


@pytest.mark.parametrize("bad", [{"amount": 40_000}, {"incoming_id": "i1"}, {"child_id": "c9"}])
def test_pay_must_match_the_new_credit(bad):
    h = _parent_with_funds()
    v = _family_with_kid(h)
    fund = _spending(h)
    r = _pay(h, v, _with_gift(v["data"]), fund["id"], **bad)
    assert r.status_code == 422
    assert _funds(h)[fund["id"]]["balance"] == fund["balance"]


def test_pay_from_buffer_fund_is_refused():
    h = _parent_with_funds()
    v = _family_with_kid(h)
    buffer = next(f for f in _funds(h).values() if f["type"] == "buffer")
    assert _pay(h, v, _with_gift(v["data"]), buffer["id"]).status_code == 422


def test_plain_save_cannot_forge_paid_mark():
    h = _parent_with_funds()
    v = _family_with_kid(h)
    data = _with_gift(v["data"])
    data["children"][0]["incoming"][-1]["paid"] = "fam-forged"
    body = {"data": data, "version": v["version"]}
    r = client.put(f"/api/users/{P}/family", headers=h, json=body)
    assert r.status_code == 422
    assert "trừ từ Quỹ" in r.json()["detail"]
