"""Gom về ví (WalletHold): Cần tiền gấp khi chưa biết trả cho ai, trả bằng tiền đã gom lúc quét
mã, báo "chỉ hết 300k" để phần thừa về lại đúng Quỹ. Mọi bước giữ bảo toàn tiền."""

import uuid
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    WALLET_ID,
    Direction,
    PaymentChannel,
    RescueConfirmResult,
    RescuePlan,
    Transaction,
    UserState,
)
from app.rules import rescue as R
from app.rules.fund_transfer import TransferError, transfer_funds
from app.rules.hold import HoldError, settle_hold
from app.rules.payment import process_payment
from tests.test_rescue import inputs, scenario

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clear_cache():
    R.clear_cache()
    yield
    R.clear_cache()


def now(day: date) -> datetime:
    return datetime.combine(day, datetime.min.time()).replace(hour=9)


def total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


def held_state(persona: str = "sinhvien", amount: int | None = None,
               reason: str = "Hàn răng") -> tuple[UserState, UserState, RescuePlan]:
    """(trước, sau khi "Gom về ví", phương án đã xác nhận)."""
    state, analysis, daily, day, sc = inputs(persona)
    plan = R.plan_rescue(state, analysis, amount or sc["amount"], reason, True, day,
                         plan_id=f"rescue-{persona}", daily_by_category=daily)
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, now(day), mode="hold")
    return state, res.state, res.plan


def fund_bal(st: UserState, fid: str) -> int:
    return next(f.balance for f in st.funds if f.id == fid)


def tx(amount: int, merchant: str = "Nha khoa Kim", day: date | None = None) -> Transaction:
    return Transaction(id=f"t-{uuid.uuid4().hex[:8]}", date=day or date(2026, 10, 30),
                       amount=amount, direction=Direction.OUT, merchant=merchant,
                       channel=PaymentChannel.CONFIRM)


# ---------- Gom về ví ----------


def test_hold_mode_moves_money_into_wallet_without_spending():
    before, after, plan = held_state()
    assert plan.pay_now and plan.status == "confirmed"
    assert total(after) == total(before)  # chưa trả cho ai: tổng không đổi
    [hold] = after.holds
    assert hold.amount == plan.need and hold.remaining == plan.need and hold.used == 0
    assert after.held == plan.need and after.free_wallet >= 0
    assert after.wallet_balance >= plan.need
    taken = {s.fund_id: s.amount for s in hold.sources}
    assert sum(taken.values()) >= plan.need
    # khoản ứng + quy tắc hoàn trả như "Gom & thanh toán"
    assert [a.from_fund for a in after.advances] == ["nha"]
    assert after.rules[0].type == "repay_first"


def test_hold_confirm_writes_no_transaction_and_says_so():
    state, analysis, daily, day, sc = inputs("sinhvien")
    plan = R.plan_rescue(state, analysis, sc["amount"], "Hàn răng", True, day,
                         plan_id="rescue-x", daily_by_category=daily)
    res = R.confirm_rescue(R.remember_plan(state, plan), plan.id, {}, now(day), mode="hold")
    assert res.transaction is None
    assert res.action is not None and res.action.payload["hold_id"] == "hold-rescue-x"
    assert "Gom về ví" in res.action.reason
    assert "Tiền đã gom" in res.message


def test_plan_with_payment_always_pays_even_if_hold_asked():
    from app.models import RescuePayment
    state, analysis, daily, day, sc = inputs("sinhvien")
    pay = RescuePayment(tx_id="sim-qr-1", merchant="Bệnh viện X")
    plan = R.plan_rescue(state, analysis, sc["amount"], "Thanh toán Bệnh viện X", True, day,
                         plan_id="rescue-qr", daily_by_category=daily, payment=pay)
    res = R.confirm_rescue(R.remember_plan(state, plan), plan.id, {}, now(day), mode="hold")
    assert res.transaction is not None and res.transaction.merchant == "Bệnh viện X"
    assert res.state.holds == []
    assert total(res.state) == total(state) - plan.need


def test_held_money_is_not_counted_as_available_for_next_rescue():
    _, after, plan = held_state()
    gap_before = R.compute_gap(after, inputs("sinhvien")[1], 100_000, after.today)
    plain = after.model_copy(update={"holds": []})
    gap_plain = R.compute_gap(plain, inputs("sinhvien")[1], 100_000, after.today)
    assert gap_plain.have - gap_before.have == plan.need


# ---------- Trả bằng tiền đã gom ----------


def test_pay_from_hold_full_uses_only_held_money():
    _, st, plan = held_state()
    hid = st.holds[0].id
    funds_before = {f.id: f.balance for f in st.funds}
    res = process_payment(st, tx(300_000, day=st.today), now(st.today), hold_id=hid)
    assert res.status == "applied"
    assert total(res.state) == total(st) - 300_000
    assert {f.id: f.balance for f in res.state.funds} == funds_before  # không Quỹ nào bị trừ
    assert res.state.holds[0].used == 300_000
    assert res.state.held == plan.need - 300_000
    assert res.transaction is not None and res.transaction.amount == 300_000
    assert res.decision.sources == [(WALLET_ID, 300_000)]
    assert "tiền đã gom" in res.message


def test_pay_from_hold_more_than_held_routes_the_rest():
    _, st, plan = held_state()
    hid = st.holds[0].id
    amount = plan.need + 20_000
    res = process_payment(st, tx(amount, merchant="Highlands Coffee", day=st.today),
                          now(st.today), hold_id=hid)
    assert res.status in ("applied", "pending"), res.message
    assert total(res.state) == total(st) - amount
    assert res.state.holds[0].remaining == 0
    assert res.transaction is not None and res.transaction.amount == amount
    assert (WALLET_ID, plan.need) in res.decision.sources


def test_pay_from_closed_hold_is_refused():
    _, st, _ = held_state()
    st2, *_ = settle_hold(st, st.holds[0].id, None, now(st.today))
    with pytest.raises(ValueError):
        process_payment(st2, tx(10_000, day=st.today), now(st.today), hold_id=st.holds[0].id)


def test_ordinary_payment_cannot_eat_held_money():
    _, st, _ = held_state()
    big = st.free_wallet + sum(f.balance for f in st.funds) + 1
    res = process_payment(st, tx(big, day=st.today), now(st.today))
    assert res.status == "failed"
    assert total(res.state) == total(st)


def test_fund_transfer_from_wallet_skips_held_money():
    _, st, _ = held_state()
    target = st.funds[0].id
    with pytest.raises(TransferError) as e:
        transfer_funds(st, WALLET_ID, target, st.free_wallet + 1_000, None, now(st.today))
    assert "đang giữ" in e.value.message


# ---------- Báo thực tế hết bao nhiêu ----------


def test_settle_less_than_gathered_returns_extra_to_source_funds():
    before, st, plan = held_state()
    hold = st.holds[0]
    new, action, released, kept, msg = settle_hold(st, hold.id, 300_000, now(st.today))
    assert total(new) == total(st) == total(before)
    assert kept == 300_000 and released == plan.need - 300_000
    assert new.held == 300_000 and new.holds[0].status == "active"
    assert new.free_wallet >= 0
    # Quỹ Nhà (lấy sau cùng) nhận lại trước, khoản ứng giảm tương ứng
    nha_back = fund_bal(new, "nha") - fund_bal(st, "nha")
    adv = next(a for a in new.advances if a.from_fund == "nha")
    assert nha_back > 0 and adv.repaid == min(adv.amount, nha_back)
    # không Quỹ nào nhận lại nhiều hơn số đã bị lấy
    for s in new.holds[0].sources:
        assert s.returned <= s.amount
    assert action is not None and action.payload["amount"] == released
    assert "300k" in msg


def test_settle_after_paying_releases_everything_and_closes():
    _, st, plan = held_state()
    hid = st.holds[0].id
    paid = process_payment(st, tx(300_000, day=st.today), now(st.today), hold_id=hid).state
    new, _, released, kept, _ = settle_hold(paid, hid, 300_000, now(st.today))
    assert kept == 0 and released == plan.need - 300_000
    assert new.holds[0].status == "closed" and new.held == 0
    assert total(new) == total(paid)


def test_settle_none_releases_all_and_twice_is_409():
    before, st, _ = held_state()
    new, *_ = settle_hold(st, st.holds[0].id, None, now(st.today))
    assert new.held == 0 and total(new) == total(before)
    with pytest.raises(HoldError) as e:
        settle_hold(new, st.holds[0].id, None, now(st.today))
    assert e.value.status == 409


def test_settle_unknown_hold_404():
    _, st, _ = held_state()
    with pytest.raises(HoldError) as e:
        settle_hold(st, "hold-nope", 1, now(st.today))
    assert e.value.status == 404


# ---------- API + chat ----------


def _session(persona: str = "sinhvien") -> dict:
    h = {"X-Demo-Session": str(uuid.uuid4())}
    assert client.post(f"/api/users/{persona}/reset", headers=h).status_code == 200
    r = client.post(f"/api/users/{persona}/clock", headers=h,
                    json={"date": scenario(persona)["date"]})
    assert r.status_code == 200, r.text
    return h


def _gather(h: dict, amount: int = 1_500_000, reason: str = "Hàn răng"
            ) -> tuple[UserState, RescueConfirmResult]:
    """(trạng thái ngay trước khi gom: POST /rescue đầu tiên nạp trạng thái mẫu, kết quả gom)."""
    plan = client.post("/api/users/sinhvien/rescue", headers=h,
                       json={"amount": amount, "reason": reason}).json()
    before = _state(h)
    r = client.post("/api/users/sinhvien/rescue/confirm", headers=h,
                    json={"plan": plan, "adjustments": {}, "mode": "hold"})
    assert r.status_code == 200, r.text
    return before, RescueConfirmResult.model_validate(r.json())


def _state(h: dict) -> UserState:
    return UserState.model_validate(client.get("/api/users/sinhvien/state", headers=h).json())


def test_api_hold_pay_settle_flow():
    h = _session()
    before, res = _gather(h)
    assert res.transaction is None and res.state.held == 1_500_000
    assert total(_state(h)) == total(before)
    hid = res.state.holds[0].id
    r = client.post("/api/users/sinhvien/simulate-payment", headers=h, json={
        "merchant": "Nha khoa Kim", "amount": 300_000, "channel": "confirm", "hold_id": hid})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "applied"
    r = client.post(f"/api/users/sinhvien/holds/{hid}/settle", headers=h, json={"spent": 300_000})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["released"] == 1_200_000 and body["kept"] == 0
    st = _state(h)
    assert st.held == 0 and total(st) == total(before) - 300_000
    log = client.get("/api/users/sinhvien/actions-log", headers=h).json()
    assert log[0]["action"] == "release_hold"
    again = client.post(f"/api/users/sinhvien/holds/{hid}/settle", headers=h, json={})
    assert again.status_code == 409


def test_api_pay_with_unknown_hold_409():
    h = _session()
    r = client.post("/api/users/sinhvien/simulate-payment", headers=h, json={
        "merchant": "Nha khoa", "amount": 10_000, "channel": "confirm", "hold_id": "hold-x"})
    assert r.status_code == 409


def test_next_day_engine_does_not_sweep_held_money():
    h = _session()
    _, res = _gather(h)
    day = res.state.today
    r = client.post("/api/users/sinhvien/clock", headers=h,
                    json={"date": date.fromordinal(day.toordinal() + 1).isoformat()})
    assert r.status_code == 200, r.text
    st = _state(h)
    assert st.held == 1_500_000
    assert st.wallet_balance >= st.held


def test_chat_only_spent_300k_proposes_release_then_approve():
    h = _session()
    before, _ = _gather(h)
    r = client.post("/api/users/sinhvien/chat", headers=h,
                    json={"text": "hàn răng chỉ hết 300k thôi"})
    assert r.status_code == 200, r.text
    msg = r.json()
    [p] = [p for p in msg["proposals"] if p["kind"] == "release_hold"]
    assert p["payload"]["spent"] == 300_000 and p["payload"]["amount"] == 1_200_000
    assert p["payload"]["kept"] == 300_000
    assert "1,2tr" in msg["text"]
    # chưa duyệt thì chưa đồng nào đi
    assert _state(h).held == 1_500_000
    r = client.post(f"/api/users/sinhvien/proposals/{p['id']}/approve", headers=h, json={})
    assert r.status_code == 200, r.text
    st = _state(h)
    assert st.held == 300_000 and total(st) == total(before)


def test_chat_drop_releases_all():
    h = _session()
    _gather(h)
    msg = client.post("/api/users/sinhvien/chat", headers=h,
                      json={"text": "thôi mình không đi hàn răng nữa"}).json()
    [p] = [p for p in msg["proposals"] if p["kind"] == "release_hold"]
    assert p["payload"]["spent"] is None and p["payload"]["amount"] == 1_500_000


def test_chat_other_spending_is_not_hijacked():
    h = _session()
    _gather(h)
    msg = client.post("/api/users/sinhvien/chat", headers=h,
                      json={"text": "ăn trưa hết 50k"}).json()
    assert not any(p["kind"] == "release_hold" for p in msg["proposals"])


def test_chat_without_hold_is_untouched():
    h = _session()
    msg = client.post("/api/users/sinhvien/chat", headers=h,
                      json={"text": "hàn răng chỉ hết 300k"}).json()
    assert not any(p["kind"] == "release_hold" for p in msg["proposals"])
