"""Duyệt kế hoạch giữ đủ tiền ăn (cửa sổ ≤ 14 ngày) và thanh toán thất bại luôn có bước tiếp.

MockLLM, không gọi mạng.
"""

import uuid
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.analyzer import analyze
from app.analyzer.patterns import expected_spend
from app.main import app
from app.models import (
    BillReserve,
    Category,
    Direction,
    PaymentChannel,
    Plan,
    RestockReserve,
    Transaction,
    UserState,
    WalletFloat,
)
from app.planner.approve import HOLD_DAYS, bill_holds, distribute, hold_until
from app.rules.engine import FULL_AUTO, run_day
from app.rules.payment import process_payment
from app.store.personas import persona_transactions

client = TestClient(app)
TODAY = date(2026, 11, 2)
PERSONAS = ["sinhvien", "vanphong", "freelancer"]


def total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


def bal(st: UserState, fid: str) -> int:
    return next(f.balance for f in st.funds if f.id == fid)


def approve(persona: str, autonomy=None) -> tuple[UserState, UserState, Plan, dict]:
    h = {"X-Demo-Session": str(uuid.uuid4())}
    before = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    plan = client.post(f"/api/users/{persona}/plan", headers=h).json()
    body = {"plan": plan}
    if autonomy is not None:
        body["autonomy"] = autonomy.model_dump(mode="json")
    r = client.post(f"/api/users/{persona}/plan/approve", json=body, headers=h)
    assert r.status_code == 200, r.text
    return before, UserState.model_validate(r.json()), Plan.model_validate(plan), h


def rhythm(persona: str, cat: Category):
    txs = [t for t in persona_transactions(persona) if t.date <= TODAY]
    return next(r for r in analyze(txs, TODAY).rhythms if r.category == cat)


# ---------- 1. Duyệt kế hoạch: chi thiết yếu → hóa đơn → đồ dùng trong cửa sổ ≤ 14 ngày ----------


def test_hold_window_is_capped_at_14_days():
    assert hold_until(TODAY, TODAY + timedelta(days=30)) == TODAY + timedelta(days=HOLD_DAYS)
    assert hold_until(TODAY, date(2026, 11, 5)) == date(2026, 11, 5)
    assert hold_until(TODAY, TODAY) == TODAY


@pytest.mark.parametrize("persona", PERSONAS)
def test_approve_conserves_money_and_keeps_float(persona):
    before, after, plan, _ = approve(persona)
    assert total(after) == total(before)
    assert after.wallet_balance >= next(r.target for r in plan.rules
                                        if isinstance(r, WalletFloat))
    assert all(f.balance >= 0 and f.balance % 1000 == 0 for f in after.funds)


def test_freelancer_food_covers_14_days_of_essentials():
    # Không có khoản thu chắc chắn: trước đây giữ cả tiền nhà 1/12 → Quỹ Ăn uống chỉ còn 114k.
    _, after, plan, _ = approve("freelancer")
    end = TODAY + timedelta(days=HOLD_DAYS - 1)  # 14 ngày: 2/11 → 15/11
    food = expected_spend(rhythm("freelancer", Category.FOOD), TODAY, end)
    move = expected_spend(rhythm("freelancer", Category.TRANSPORT), TODAY, end)
    assert food > 1_000_000
    assert bal(after, "an-uong") >= food
    assert bal(after, "di-chuyen") >= move
    # Không có khoản thu chắc chắn: chỉ giữ hóa đơn trong 14 ngày, tiền nhà 1/12 (ngoài cửa sổ)
    # không bị khóa sớm (như chi thiết yếu cũng chỉ giữ 14 ngày).
    rent = max(r.amount for r in plan.rules if isinstance(r, BillReserve))
    assert bal(after, "nha") < rent


def test_vanphong_personal_care_still_ready_for_watsons():
    _, after, plan, _ = approve("vanphong")
    restock = next(r for r in plan.rules if isinstance(r, RestockReserve))
    assert restock.next_date == date(2026, 11, 7)
    assert bal(after, restock.fund_id) >= restock.expected_amount == 513_000


def test_sinhvien_house_fund_has_rent_by_5th_after_mom_transfer():
    _, after, plan, _ = approve("sinhvien", FULL_AUTO)
    rent = next(r for r in plan.rules if isinstance(r, BillReserve) and r.day_of_month == 5)
    mom = Transaction(id="mom-1102", date=TODAY, amount=4_500_000, direction=Direction.IN,
                      merchant="Mẹ", raw_desc="Mẹ chuyển tiền sinh hoạt",
                      channel=PaymentChannel.TRANSFER)
    st = after
    for i in range(3):  # 2/11 (tiền mẹ về) → 4/11, hôm trước hạn trọ
        day = TODAY + timedelta(days=i)
        st = run_day(st.model_copy(update={"today": day}), day, [mom] if i == 0 else []).state
    assert bal(st, rent.fund_id) >= rent.amount
    assert total(st) == total(after) + mom.amount


def test_essentials_come_before_bills_when_money_is_short():
    _, _, plan, _ = approve("freelancer")
    txs = [t for t in persona_transactions("freelancer") if t.date <= TODAY]
    rhythms = analyze(txs, TODAY).rhythms
    out = distribute(plan, 1_000_000, TODAY, TODAY + timedelta(days=30), rhythms)
    keep = next(r.target for r in plan.rules if isinstance(r, WalletFloat))
    spending = out["an-uong"] + out["di-chuyen"]
    assert spending >= 1_000_000 - keep - 2_000  # gần hết vào chi thiết yếu (làm tròn nghìn)
    assert out["nha"] < 10_000 and sum(out.values()) <= 1_000_000 - keep  # chỉ phần lẻ tỉ lệ


def test_bill_after_certain_income_holds_only_the_gap():
    _, _, plan, _ = approve("sinhvien")
    mom = [(TODAY, 4_500_000)]
    holds = {fid: h for _, fid, h in bill_holds(plan, TODAY, TODAY, mom)}
    # trọ 5/11 2,8tr + điện nước 10/11 349k, mẹ chuyển hôm nay 4,5tr: bù Quỹ Chi tiêu 1.417k
    # trước (fill_to), phần còn lại 3.083k bù Quỹ Nhà (mức bù 3,4tr) → chỉ giữ phần thiếu.
    assert holds["nha"] == 2_800_000 + 349_000 - (4_500_000 - 1_417_000)


# ---------- 2. Thanh toán thất bại luôn có bước tiếp ----------


def pay(persona: str, h: dict, merchant: str, desc: str, amount: int, channel: str) -> dict:
    r = client.post(f"/api/users/{persona}/simulate-payment", headers=h,
                    json={"merchant": merchant, "raw_desc": desc, "amount": amount,
                          "channel": channel})
    assert r.status_code == 200, r.text
    return r.json()


def assert_next_step(res: dict, st: UserState, amount: int) -> None:
    if res["status"] != "failed":
        return
    assert res["rescue"] or res["proposals"], res["message"]
    if res["rescue"]:
        assert res["rescue"]["amount"] == amount and res["rescue"]["payment"]
        assert "Cần tiền gấp" in res["message"]
    else:
        p = res["proposals"][0]
        assert p["kind"] in ("routing_confirm", "transfer")
        if p["kind"] == "routing_confirm":
            assert p["payload"]["candidates"] and "chọn" in res["message"]


def test_freelancer_drained_funds_grabmart_fails_with_next_step():
    _, st, _, h = approve("freelancer", FULL_AUTO)
    spend = [("GrabFood", "GrabFood - đơn đồ ăn", bal(st, "an-uong") + st.wallet_balance - 50_000,
              "linked"),
             ("GrabBike", "GrabBike - chuyến xe", bal(st, "di-chuyen"), "linked"),
             ("CGV", "CGV - vé xem phim QR", bal(st, "vui-choi"), "confirm")]
    for m, d, a, ch in spend:
        if a <= 0:  # Quỹ đã 0đ
            continue
        res = pay("freelancer", h, m, d, a, ch)
        assert res["status"] == "applied", res["message"]
    st = UserState.model_validate(client.get("/api/users/freelancer/state", headers=h).json())
    assert bal(st, "an-uong") == bal(st, "di-chuyen") == bal(st, "vui-choi") == 0
    res = pay("freelancer", h, "GrabMart", "GrabMart - đơn hàng", 156_000, "linked")
    assert res["status"] == "failed"
    assert_next_step(res, st, 156_000)
    assert res["rescue"] is not None  # không Quỹ chi tiêu nào đủ 156k (Đồ dùng chỉ ~93k)


@pytest.mark.parametrize("auto", [False, True])
@pytest.mark.parametrize("wallet", [0, 120_000, 205_000])
@pytest.mark.parametrize("merchant,desc,channel", [
    ("GrabFood", "GrabFood - đơn đồ ăn", PaymentChannel.LINKED),
    ("GrabBike", "GrabBike - chuyến xe", PaymentChannel.LINKED),
    ("GrabMart", "GrabMart - đơn hàng", PaymentChannel.LINKED),
    ("Quán cơm", "Thanh toán QR", PaymentChannel.CONFIRM),
    ("Tiệm Lạ", "đơn hàng", PaymentChannel.LINKED),
])
def test_failed_payment_never_without_next_step(auto, wallet, merchant, desc, channel):
    _, st, _, _ = approve("freelancer", FULL_AUTO if auto else None)
    drained = [f.model_copy(update={"balance": 0}) if f.categories and f.type == "spending"
               else f for f in st.funds]
    st = st.model_copy(update={"funds": drained, "wallet_balance": wallet})
    tx = Transaction(id="t-x", date=TODAY, amount=156_000, direction=Direction.OUT,
                     merchant=merchant, raw_desc=desc, channel=channel)
    r = process_payment(st, tx, datetime(2026, 11, 2, 9))
    if r.status == "failed":
        assert r.rescue is not None or r.proposals, r.message
        if r.rescue is not None:
            assert r.rescue.amount == 156_000 and r.rescue.payment.tx_id == "t-x"
        for p in r.proposals:
            if p.kind == "routing_confirm":
                for c in p.payload["candidates"]:
                    again = process_payment(st, tx, datetime(2026, 11, 2, 9), approved=True,
                                            chosen_fund=c)
                    assert again.status == "applied", (c, again.message)
