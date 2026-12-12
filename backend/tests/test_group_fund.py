"""Quỹ nhóm tạm (Cần tiền gấp → nhờ gia đình góp): tạo khi duyệt gợi ý, ghi góp, rút về ví,
đóng. Bảo toàn tiền: ghi góp không đổi tiền của người dùng; rút thì ví tăng đúng bằng số Quỹ nhóm
giảm."""

import json
import uuid
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.models import RescueSource
from app.rules import group_fund as G
from app.state import initial_state
from app.store import get_store

client = TestClient(app)
DATA = Path(__file__).resolve().parents[1] / "data"


def _scenario(persona: str) -> dict:
    return json.loads((DATA / "personas" / f"{persona}.json").read_text("utf-8"))["rescue_scenario"]


def _total(s) -> int:
    return s.wallet_balance + sum(f.balance for f in s.funds)


def _src(amount=1_000_000) -> RescueSource:
    return RescueSource(kind="group_fund", label="Nhờ gia đình", amount=amount,
                        available_on=date(2026, 11, 10), certainty=0.5)


def _state():
    return initial_state("vanphong:" + uuid.uuid4().hex, today=date(2026, 11, 2))


def test_create_is_idempotent_per_plan():
    st = _state()
    st2, g = G.create_from_rescue(st, "plan-1", _src(), st.today)
    assert g.target == 1_000_000 and g.balance == 0 and len(st2.group_funds) == 1
    st3, g2 = G.create_from_rescue(st2, "plan-1", _src(), st.today)
    assert g2.id == g.id and len(st3.group_funds) == 1
    assert _total(st3) == _total(st)  # tạo Quỹ nhóm không đụng tiền của người dùng


def test_contribute_withdraw_close_conserves_money():
    st = _state()
    st, g = G.create_from_rescue(st, "plan-1", _src(), st.today)
    before = _total(st)
    st = G.contribute(st, g.id, 600_000, "Mẹ", st.today)
    st = G.contribute(st, g.id, 300_000, "Anh Hai", st.today)
    assert _total(st) == before  # tiền người thân góp chưa phải của người dùng
    grp = st.group_funds[0]
    assert grp.collected == 900_000 and grp.balance == 900_000
    st, tx = G.withdraw(st, g.id, 500_000, st.today, "t1")
    assert _total(st) == before + 500_000 and st.group_funds[0].balance == 400_000
    assert tx.amount == 500_000 and tx.direction == "in"
    # ví + Quỹ nhóm: bất biến khi rút
    st, _ = G.withdraw(st, g.id, None, st.today, "t2")
    assert _total(st) == before + 900_000 and st.group_funds[0].balance == 0
    st = G.close(st, g.id)
    assert st.group_funds[0].status == "closed"


def test_errors():
    st = _state()
    st, g = G.create_from_rescue(st, "plan-1", _src(), st.today)
    for fn, status in [
        (lambda: G.withdraw(st, g.id, None, st.today, "t"), 409),  # chưa có tiền
        (lambda: G.contribute(st, "nope", 1000, "", st.today), 404),
        (lambda: G.contribute(st, g.id, 0, "", st.today), 422),
    ]:
        try:
            fn()
            raise AssertionError("phải lỗi")
        except G.GroupFundError as exc:
            assert exc.status == status
    st = G.contribute(st, g.id, 100_000, "", st.today)
    try:
        G.withdraw(st, g.id, 200_000, st.today, "t")
        raise AssertionError("phải lỗi")
    except G.GroupFundError as exc:
        assert exc.status == 409
    try:
        G.close(st, g.id)  # còn tiền thì không đóng
        raise AssertionError("phải lỗi")
    except G.GroupFundError as exc:
        assert exc.status == 409


def test_api_flow_from_rescue_proposal():
    persona = "freelancer"
    sc = _scenario(persona)
    h = {"X-Demo-Session": str(uuid.uuid4())}
    assert client.post(f"/api/users/{persona}/reset", headers=h).status_code == 200
    assert client.post(f"/api/users/{persona}/clock", headers=h,
                       json={"date": sc["date"]}).status_code == 200
    plan = client.post(f"/api/users/{persona}/rescue", headers=h,
                       json={"amount": sc["amount"], "reason": sc["reason"],
                             "is_need": sc["is_need"]}).json()
    assert any(s["kind"] == "group_fund" for s in plan["sources"]), plan["sources"]
    r = client.post(f"/api/users/{persona}/rescue/{plan['id']}/confirm", headers=h,
                    json={"adjustments": {}})
    assert r.status_code == 200, r.text
    props = client.get(f"/api/users/{persona}/proposals", headers=h).json()
    gp = next(p for p in props if p["kind"] == "rescue"
              and p["payload"].get("source", {}).get("kind") == "group_fund")
    r = client.post(f"/api/users/{persona}/proposals/{gp['id']}/approve", headers=h, json={})
    assert r.status_code == 200, r.text
    uid = f"{persona}:{h['X-Demo-Session']}"
    st = get_store().get_state(uid)
    [g] = st.group_funds
    assert g.plan_id == plan["id"] and g.target > 0 and g.status == "active"
    before = _total(st)

    base = f"/api/users/{persona}/group-funds/{g.id}"
    r = client.post(f"{base}/contribute", headers=h, json={"amount": 400_000, "who": "Mẹ"})
    assert r.status_code == 200, r.text
    assert r.json()["group_funds"][0]["contributions"][0]["who"] == "Mẹ"
    r = client.post(f"{base}/withdraw", headers=h, json={})
    assert r.status_code == 200, r.text
    after = get_store().get_state(uid)
    assert _total(after) == before + 400_000
    txs = client.get(f"/api/users/{persona}/transactions", headers=h).json()
    assert any(t["merchant"] == g.name and t["direction"] == "in" for t in txs)
    assert client.post(f"{base}/close", headers=h).status_code == 200
    assert client.post(f"{base}/contribute", headers=h, json={"amount": 1000}).status_code == 409


def test_borrow_message_for_credit_source():
    from app.rules.rescue import BORROW_VERIFY, borrow_message
    msg = borrow_message(1_300_000, "Sửa xe", date(2026, 11, 5))
    assert "1,3tr" in msg and "sửa xe" in msg and "5/11" in msg and BORROW_VERIFY in msg
    assert "Có tiền về" in borrow_message(500_000, "", None)
