"""Bốn lỗi quanh Quỹ Nhà & Hóa đơn của An (demo 2/11, lương 15tr ngày 5, nhà 4,5tr + Mẹ 2tr ngày 6):

1. Lời dặn "Quỹ Nhà còn thiếu …" phải tự hết hạn khi không còn cần.
2. Ở mức "hỏi trước", quét phần dư cuối ngày không được lấy tiền lương đang chờ chia.
3. Kiểm tra hóa đơn hằng tối tính cả lương chắc chắn về trước hạn (như lúc duyệt kế hoạch).
4. Hóa đơn kỳ này đã trả (kể cả trả sớm) thì không giữ / nạp tiền cho nó nữa.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    BillReserve,
    Direction,
    OnIncomeSplit,
    PaymentChannel,
    Proposal,
    ProposalStatus,
    Transaction,
    UserState,
)
from app.planner.approve import bill_holds
from app.rules.engine import FULL_AUTO, bill_paid, run_day
from app.state import expire_bill_proposals
from app.store import get_store

client = TestClient(app)
U = "/api/users/vanphong"
RENT = BillReserve(fund_id="nha", name="Tiền nhà", amount=4_500_000, day_of_month=6)
MOM = BillReserve(fund_id="nha", name="Gửi Mẹ", amount=2_000_000, day_of_month=6)


def _tx(day: date, amount: int, merchant: str, raw: str = "", fund_id: str | None = None,
        direction: Direction = Direction.OUT) -> Transaction:
    return Transaction(id=f"t-{uuid.uuid4().hex[:6]}", date=day, amount=amount,
                       direction=direction, merchant=merchant, raw_desc=raw,
                       channel=PaymentChannel.LINKED, fund_id=fund_id)


def _approved(autonomy: dict | None = None) -> tuple[dict, dict]:
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = client.post(f"{U}/plan", headers=h, json={}).json()
    body = {"plan": plan} | ({"autonomy": autonomy} if autonomy else {})
    r = client.post(f"{U}/plan/approve", headers=h, json=body)
    assert r.status_code == 200, r.text
    return h, r.json()


def _pending(h: dict) -> list[dict]:
    return client.get(f"{U}/proposals", headers=h, params={"status": "pending"}).json()


def _clock(h: dict, day: str) -> None:
    assert client.post(f"{U}/clock", headers=h, json={"date": day}).status_code == 200


def _tick(h: dict) -> dict:
    r = client.post(f"{U}/tick", headers=h, json={"phase": "all"})
    assert r.status_code == 200, r.text
    return r.json()


def _nha(state: dict) -> int:
    return next(f["balance"] for f in state["funds"] if f["id"] == "nha")


# ---------- 4. hóa đơn đã trả ----------


def test_bill_paid_matches_name_or_fund_and_amount():
    due = date(2026, 11, 6)
    today = date(2026, 11, 5)
    assert bill_paid(RENT, due, today, [_tx(today, 4_500_000, "Chủ nhà anh Tuấn", "Tiền nhà")])
    assert bill_paid(MOM, due, today, [_tx(today, 2_000_000, "Mẹ", "Gửi tiền về nhà")])
    assert bill_paid(RENT, due, today, [_tx(today, 4_400_000, "Ai đó", fund_id="nha")])
    # sai số tiền, khoản của kỳ trước (6/10), hay khoản sau hôm nay: chưa trả
    assert not bill_paid(RENT, due, today, [_tx(today, 450_000, "Chủ nhà", "Tiền nhà")])
    assert not bill_paid(RENT, due, today, [_tx(date(2026, 10, 6), 4_500_000, "Chủ nhà",
                                                "Tiền nhà")])
    assert not bill_paid(RENT, due, today, [_tx(due, 4_500_000, "Chủ nhà", "Tiền nhà")])


def test_approve_on_due_day_after_paying_holds_nothing_for_that_bill():
    """Duyệt kế hoạch đúng ngày 6/10 khi đã trả nhà + gửi Mẹ sáng nay: kỳ 6/10 xong, không giữ."""
    h, _ = _approved()
    plan = client.post(f"{U}/plan", headers={"X-Demo-Session": str(uuid.uuid4())},
                       json={}).json()
    from app.models import Plan
    plan = Plan.model_validate(plan)
    day = date(2026, 10, 6)
    paid = [_tx(day, 4_500_000, "Chủ nhà anh Tuấn", "Tiền nhà"),
            _tx(day, 2_000_000, "Mẹ", "Gửi tiền về nhà")]
    before = {fid: hold for _, fid, hold in bill_holds(plan, day, day, None)}
    after = {fid: hold for _, fid, hold in bill_holds(plan, day, day, None, paid)}
    assert before.get("nha", 0) >= 6_500_000
    assert after.get("nha", 0) == 0


def test_engine_does_not_refill_after_early_payment():
    """Trả nhà + Mẹ sớm 5/11 (trước hạn 6/11), ví còn dư: tối đó không nạp lại 6,5tr."""
    state = UserState(
        user_id="t", today=date(2026, 11, 5), wallet_balance=5_000_000, plan_approved=True,
        autonomy=FULL_AUTO, rules=[RENT, MOM],
        funds=[{"id": "nha", "name": "Quỹ Nhà", "emoji": "", "type": "bills", "balance": 0}],
    )
    day = date(2026, 11, 5)
    paid = [_tx(day, 4_500_000, "Chủ nhà anh Tuấn", "Tiền nhà"),
            _tx(day, 2_000_000, "Mẹ", "Gửi tiền về nhà")]
    unpaid = run_day(state, day, [], now=datetime(2026, 11, 5, 21), phase="evening")
    assert unpaid.state.funds[0].balance > 0  # chưa trả: nạp từ ví như cũ
    res = run_day(state, day, [], now=datetime(2026, 11, 5, 21), phase="evening", history=paid)
    assert res.state.funds[0].balance == 0
    assert res.state.wallet_balance == 5_000_000
    assert res.proposals == [] and res.bill_active == set()


# ---------- 3. lương sắp về ----------


def test_no_false_shortage_when_salary_arrives_before_due():
    """3/11 (hỏi trước): Quỹ Nhà 0đ, nhà + Mẹ 6/11, lương 15tr về 5/11 bù Quỹ Nhà tới 8,2tr →
    không có Lời dặn "còn thiếu"."""
    h, _ = _approved()
    _clock(h, "2026-11-03")
    _tick(h)
    shortage = [p for p in _pending(h) if p["id"].startswith("p-bill-")]
    assert shortage == []


def test_engine_still_warns_without_certain_income():
    state = UserState(
        user_id="t", today=date(2026, 11, 3), wallet_balance=100_000, plan_approved=True,
        rules=[RENT, MOM],
        funds=[{"id": "nha", "name": "Quỹ Nhà", "emoji": "", "type": "bills", "balance": 0}],
    )
    res = run_day(state, date(2026, 11, 3), [], now=datetime(2026, 11, 3, 21), phase="evening")
    ids = {"p-bill-nha-20261106-wallet", "p-bill-nha-20261106-short"}  # 100k từ ví + phần thiếu
    assert {p.id for p in res.proposals} == ids
    assert res.bill_active == ids


# ---------- 1. Lời dặn hết hạn ----------


def test_expire_bill_proposals_only_closes_stale_bill_ones():
    store = get_store()
    uid = f"vanphong:{uuid.uuid4()}"
    stale = Proposal(id="p-bill-nha-20261106-short", kind="transfer",
                     payload={"to_fund": "nha", "amount": 1}, reason="r", if_not="n")
    live = stale.model_copy(update={"id": "p-bill-nha-20261206-short"})
    other = stale.model_copy(update={"id": "p-20261103-0-on_income_split"})
    for p in (stale, live, other):
        store.save_proposal(uid, p)
    expire_bill_proposals(store, uid, None, date(2026, 11, 7))  # chưa kiểm tra: không đổi
    assert all(p.status == ProposalStatus.PENDING for p in store.list_proposals(uid))
    expire_bill_proposals(store, uid, {live.id}, date(2026, 11, 7))
    status = {p.id: p.status for p in store.list_proposals(uid)}
    assert status == {stale.id: ProposalStatus.EXPIRED, live.id: ProposalStatus.PENDING,
                      other.id: ProposalStatus.PENDING}


def test_shortage_proposal_expires_once_rent_is_paid():
    """Lời dặn thiếu tiền nhà còn treo; trả xong nhà + Mẹ 6/11 thì tối đó nó hết hạn."""
    h, _ = _approved(FULL_AUTO.model_dump(mode="json"))
    uid = f"vanphong:{h['X-Demo-Session']}"
    store = get_store()
    store.save_proposal(uid, Proposal(
        id="p-bill-nha-20261106-short", kind="transfer",
        payload={"from_fund": None, "to_fund": "nha", "amount": 5_058_000, "due": "2026-11-06"},
        reason="Quỹ Nhà còn thiếu", if_not="n"))
    _clock(h, "2026-11-05")
    client.post(f"{U}/transactions", headers=h,
                json={"amount": 15_000_000, "direction": "in", "merchant": "Cty TNHH ABC"})
    _clock(h, "2026-11-06")
    for amount, merchant in ((4_500_000, "Chủ nhà anh Tuấn"), (2_000_000, "Mẹ")):
        r = client.post(f"{U}/transactions", headers=h,
                        json={"amount": amount, "direction": "out", "merchant": merchant,
                              "fund_id": "nha"})
        assert r.status_code == 200, r.text
    _tick(h)
    assert not any(p["id"].startswith("p-bill-") for p in _pending(h))
    [p] = [p for p in store.list_proposals(uid) if p.id == "p-bill-nha-20261106-short"]
    assert p.status == ProposalStatus.EXPIRED


# ---------- 2. quét phần dư không lấy tiền lương đang chờ chia ----------


def test_sweep_leaves_pending_salary_split_alone():
    h, state = _approved()  # mức mặc định: hỏi trước
    total = state["wallet_balance"] + sum(f["balance"] for f in state["funds"])
    _clock(h, "2026-11-05")
    r = client.post(f"{U}/transactions", headers=h,
                    json={"amount": 15_000_000, "direction": "in", "merchant": "Cty TNHH ABC"})
    assert r.status_code == 200, r.text
    [split] = [p for p in _pending(h) if p["payload"].get("rule_type") == "on_income_split"]
    _tick(h)
    sweeps = [p for p in _pending(h) if p["payload"].get("rule_type") == "sweep_leftover"]
    assert sum(p["payload"]["amount"] for p in sweeps) < 1_000_000  # không đụng 15tr lương
    # Duyệt quét trước rồi mới duyệt chia lương: chia lương vẫn chạy, Quỹ Nhà lên 8,2tr.
    for p in sweeps:
        assert client.post(f"{U}/proposals/{p['id']}/approve", headers=h,
                           json={}).status_code == 200
    r = client.post(f"{U}/proposals/{split['id']}/approve", headers=h, json={})
    assert r.status_code == 200, r.text
    after = client.get(f"{U}/state", headers=h).json()
    assert _nha(after) == 8_200_000
    assert after["wallet_balance"] + sum(f["balance"] for f in after["funds"]) == \
        total + 15_000_000  # bảo toàn tiền


# ---------- review lần 2 ----------


def test_pending_salary_split_counts_as_coming_money():
    """Hỏi trước: lương 5/11 về, Lời dặn chia lương đang chờ (8,2tr vào Quỹ Nhà) → tối đó không
    có Lời dặn "Quỹ Nhà còn thiếu"."""
    h, _ = _approved()
    _clock(h, "2026-11-05")
    client.post(f"{U}/transactions", headers=h,
                json={"amount": 15_000_000, "direction": "in", "merchant": "Cty TNHH ABC"})
    _tick(h)
    assert not any(p["id"].endswith("-short") for p in _pending(h))


def test_late_salary_still_warns_on_last_evening():
    """Lương dự kiến 5/11 mà tới tối 5/11 chưa về: không còn tính, phải nhắc thiếu tiền nhà 6/11."""
    state = UserState(
        user_id="t", today=date(2026, 11, 5), wallet_balance=0, plan_approved=True,
        rules=[RENT, MOM, OnIncomeSplit(allocations={}, fill_to={"nha": 8_200_000})],
        funds=[{"id": "nha", "name": "Quỹ Nhà", "emoji": "", "type": "bills", "balance": 0}],
    )
    salary = [(date(2026, 11, 5), 15_000_000)]
    eve4 = run_day(state.model_copy(update={"today": date(2026, 11, 4)}), date(2026, 11, 4), [],
                   now=datetime(2026, 11, 4, 21), phase="evening", incomes=salary)
    assert eve4.proposals == []  # 4/11: lương ngày mai sẽ bù đủ
    eve5 = run_day(state, date(2026, 11, 5), [], now=datetime(2026, 11, 5, 21),
                   phase="evening", incomes=salary)
    assert [p.id for p in eve5.proposals] == ["p-bill-nha-20261106-short"]


def test_expired_warning_is_raised_again_when_short_again():
    h, _ = _approved()
    uid = f"vanphong:{h['X-Demo-Session']}"
    store = get_store()
    store.save_proposal(uid, Proposal(
        id="p-bill-nha-20261106-short", kind="transfer", status=ProposalStatus.EXPIRED,
        payload={"to_fund": "nha", "amount": 1}, reason="r", if_not="n"))
    _clock(h, "2026-11-05")  # tối 5/11, lương chưa về: thiếu thật
    _tick(h)
    [p] = [p for p in store.list_proposals(uid) if p.id == "p-bill-nha-20261106-short"]
    assert p.status == ProposalStatus.PENDING


def test_gym_payment_does_not_mark_electricity_paid():
    gym = BillReserve(fund_id="nha", name="California Fitness", amount=500_000, day_of_month=1)
    power = BillReserve(fund_id="nha", name="Tiền điện", amount=527_000, day_of_month=12)
    paid_gym = [_tx(date(2026, 12, 1), 500_000, "California Fitness", fund_id="nha")]
    assert bill_paid(gym, date(2026, 12, 1), date(2026, 12, 10), paid_gym, [gym, power])
    assert not bill_paid(power, date(2026, 12, 12), date(2026, 12, 10), paid_gym, [gym, power])
    # Tiền điện trả từ Quỹ Nhà, tên lạ: vẫn nhận ra (gần số tiền nhất trong các hóa đơn của Quỹ)
    other = [_tx(date(2026, 12, 9), 530_000, "Thanh toán", fund_id="nha")]
    assert bill_paid(power, date(2026, 12, 12), date(2026, 12, 10), other, [gym, power])


def test_late_payment_of_last_month_is_not_this_months():
    """Tiền nhà hạn 6/10 trả trễ 12/10 không được tính là đã trả kỳ 6/11."""
    late = [_tx(date(2026, 10, 12), 4_500_000, "Chủ nhà anh Tuấn", "Tiền nhà")]
    assert not bill_paid(RENT, date(2026, 11, 6), date(2026, 11, 4), late)
    early = [_tx(date(2026, 10, 25), 4_500_000, "Chủ nhà anh Tuấn", "Tiền nhà")]
    assert bill_paid(RENT, date(2026, 11, 6), date(2026, 11, 4), early)


def test_income_credit_repays_advance_first():
    from app.models import InternalAdvance, RepayFirst
    from app.rules.engine import income_credit
    split = OnIncomeSplit(allocations={}, fill_to={"nha": 6_500_000})
    adv = InternalAdvance(id="a1", from_fund="du-phong", amount=10_000_000, repaid=0,
                          repay_by=date(2026, 11, 30))
    got = income_credit([RepayFirst(), split], "nha", {"nha": 0, "du-phong": 0},
                        [(date(2026, 11, 5), 15_000_000)], date(2026, 11, 6),
                        lambda _f: True, advances=[adv])
    assert got == 5_000_000  # 10tr hoàn ứng trước, còn 5tr bù Quỹ Nhà


def test_coverage_ignores_bill_already_paid():
    from app.models import Fund
    from app.rules.engine import fund_need
    nha = Fund(id="nha", name="Quỹ Nhà", emoji="", type="bills", balance=700_000)
    paid = [_tx(date(2026, 11, 3), 4_500_000, "Chủ nhà", "Tiền nhà", fund_id="nha")]
    args = (nha, [RENT], [], date(2026, 11, 3), date(2026, 12, 5))
    assert fund_need(*args) == 4_500_000
    assert fund_need(*args, history=paid) == 0
