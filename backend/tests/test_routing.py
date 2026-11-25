"""Payment routing: Grab đồ ăn → Quỹ Ăn uống, Grab xe → Quỹ Di chuyển, mơ hồ → hỏi user."""

import json
from datetime import date

import pytest

from app.models import (
    WALLET_ID,
    Category,
    Direction,
    Fund,
    FundType,
    PaymentChannel,
    RoutingOverride,
    Transaction,
)
from app.rules.routing import classify, route_payment
from app.store.memory import PERSONA_DIR


def tx(desc: str, amount: int = 50_000, merchant: str = "Grab") -> Transaction:
    return Transaction(id="t1", date=date(2026, 10, 1), amount=amount, direction=Direction.OUT,
                       merchant=merchant, raw_desc=desc, channel=PaymentChannel.LINKED)


FUNDS = [
    Fund(id="an-uong", name="Quỹ Ăn uống", type=FundType.SPENDING, balance=200_000,
         categories=[Category.FOOD]),
    Fund(id="di-chuyen", name="Quỹ Di chuyển", type=FundType.SPENDING, balance=30_000,
         categories=[Category.TRANSPORT]),
    Fund(id="nha", name="Quỹ Nhà & Hóa đơn", type=FundType.BILLS, balance=2_800_000,
         categories=[Category.HOUSING, Category.SUBSCRIPTION]),
]


def test_grabfood_goes_to_food_fund():
    d = route_payment(tx("GrabFood - đơn đồ ăn"), FUNDS)
    assert d.category == Category.FOOD
    assert d.sources == [("an-uong", 50_000)]
    assert not d.needs_confirmation


def test_grabbike_goes_to_transport_and_splits_when_insufficient():
    d = route_payment(tx("GrabBike - chuyến xe", amount=45_000), FUNDS)
    assert d.category == Category.TRANSPORT
    # Quỹ Di chuyển chỉ còn 30k → 15k còn lại lấy từ ví, KHÔNG lấy từ Quỹ Nhà
    assert d.sources == [("di-chuyen", 30_000), (WALLET_ID, 15_000)]
    assert "ví" in d.note


def test_grabmart_is_ambiguous_and_asks_user():
    d = route_payment(tx("GrabMart - đơn tạp hóa"), FUNDS)
    assert d.needs_confirmation


def test_bare_grab_asks_user():
    assert route_payment(tx(""), FUNDS).needs_confirmation


def test_override_learned_from_user_wins():
    d = route_payment(tx("GrabMart - đơn tạp hóa"), FUNDS,
                      [RoutingOverride(match="grabmart", fund_id="an-uong")])
    assert d.sources == [("an-uong", 50_000)]
    assert not d.needs_confirmation


def test_locked_fund_is_never_used():
    locked = [f.model_copy(update={"ai_locked": f.id == "an-uong"}) for f in FUNDS]
    d = route_payment(tx("GrabFood - đơn đồ ăn"), locked)
    assert d.sources == [(WALLET_ID, 50_000)]


def test_income_is_rejected():
    income = tx("Lương").model_copy(update={"direction": Direction.IN})
    with pytest.raises(ValueError):
        route_payment(income, FUNDS)


def test_keyword_classifier_accuracy_on_personas():
    """Bộ từ khóa phải phân loại đúng ≥ 90% khoản chi có độ tin cậy cao trong dữ liệu demo."""
    total = correct = 0
    for path in PERSONA_DIR.glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        for raw in data["transactions"]:
            if raw["direction"] != "out":
                continue
            category, confidence = classify(Transaction(**raw))
            if confidence < 0.7:
                continue
            total += 1
            correct += category == data["labels"][raw["id"]]["category"]
    assert total > 300
    assert correct / total >= 0.9


# ---------- Ví đệm: tiền đã chia hết vào Quỹ thì ví gần như 0đ ----------


def test_linked_with_enough_float_refills_after():
    d = route_payment(tx("GrabFood - đơn đồ ăn", amount=50_000), FUNDS, wallet_balance=200_000)
    assert d.timing == "refill_after"
    assert d.refill_after == 50_000 and d.topup_before == 0 and d.shortfall == 0


def test_linked_with_empty_wallet_tops_up_before_payment():
    d = route_payment(tx("GrabFood - đơn đồ ăn", amount=120_000), FUNDS, wallet_balance=0)
    assert d.timing == "topup_before"
    assert d.topup_before == 120_000 and d.refill_after == 0 and d.shortfall == 0


def test_linked_partial_float_tops_up_difference_then_refills_rest():
    d = route_payment(tx("GrabFood - đơn đồ ăn", amount=120_000), FUNDS, wallet_balance=30_000)
    assert d.topup_before == 90_000  # nạp phần ví thiếu ngay trước khi Grab trừ
    assert d.refill_after == 30_000  # sau đó nạp lại phần ví đệm đã ứng
    assert d.topup_before + d.refill_after == 120_000  # toàn bộ chi phí do Quỹ Ăn uống chịu


def test_confirm_channel_pays_straight_from_fund():
    qr = tx("Thanh toán QR Phở Hòa", amount=60_000, merchant="Phở Hòa").model_copy(
        update={"channel": PaymentChannel.CONFIRM})
    d = route_payment(qr, FUNDS, wallet_balance=0)
    assert d.timing == "pay_from_fund"
    assert d.sources == [("an-uong", 60_000)] and d.shortfall == 0


def test_shortfall_when_fund_and_wallet_both_empty_suggests_rescue():
    d = route_payment(tx("GrabBike - chuyến xe", amount=45_000), FUNDS, wallet_balance=0)
    assert d.topup_before == 30_000  # hết Quỹ Di chuyển
    assert d.shortfall == 15_000  # không lấy từ Quỹ Nhà
    assert "Cần tiền gấp" in d.note


def test_wallet_float_rule_parses():
    from pydantic import TypeAdapter

    from app.models import Rule

    rule = TypeAdapter(Rule).validate_python(
        {"type": "wallet_float", "target": 200_000, "top_up_from": "vui-choi"})
    assert rule.type == "wallet_float" and rule.instant_topup


def test_decision_names_intended_fund_even_when_empty():
    empty = [f.model_copy(update={"balance": 0}) for f in FUNDS]
    d = route_payment(tx("GrabFood - đơn đồ ăn"), empty)
    assert d.sources == [(WALLET_ID, 50_000)]
    assert d.fund_id == "an-uong"
    learned = route_payment(tx("GrabMart - tạp hóa", merchant="GrabMart"), empty,
                            [RoutingOverride(match="grabmart", fund_id="di-chuyen")])
    assert learned.fund_id == "di-chuyen"
    assert route_payment(tx("Quán lạ"), [], wallet_balance=100_000).fund_id is None
