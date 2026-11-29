"""Spec payment-routing: áp dụng trừ đúng Quỹ theo quyền, Lời dặn, ví đệm đề xuất, LLM lô, API."""

import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.api import routes
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import (
    WALLET_ID,
    AutonomyLevel,
    AutonomySettings,
    Category,
    Direction,
    Fund,
    FundType,
    PaymentChannel,
    RouteResult,
    RoutingOverride,
    Transaction,
    UserState,
)
from app.rules import routing_llm
from app.rules.payment import UNDO_WINDOW, candidates, process_payment, vnd
from app.rules.routing import (
    LLM_CONFIDENCE,
    find_override,
    match_key,
    route_payment,
    suggest_wallet_float,
)
from app.store import get_store
from app.store.personas import PERSONA_DIR, persona_transactions

client = TestClient(app)
NOW = datetime(2026, 11, 2, 9, 30, tzinfo=timezone(timedelta(hours=7)))
TODAY = date(2026, 11, 2)


@pytest.fixture(autouse=True)
def _clean_cache():
    routing_llm.clear_cache()
    yield
    routing_llm.clear_cache()


def tx(desc="GrabFood - đơn đồ ăn", amount=85_000, merchant="Grab",
       channel=PaymentChannel.LINKED, tid="t1", day=TODAY) -> Transaction:
    return Transaction(id=tid, date=day, amount=amount, direction=Direction.OUT,
                       merchant=merchant, raw_desc=desc, channel=channel)


FUNDS = [
    Fund(id="an-uong", name="Quỹ Ăn uống", emoji="🍜", type=FundType.SPENDING, balance=200_000,
         categories=[Category.FOOD]),
    Fund(id="di-chuyen", name="Quỹ Di chuyển", emoji="🛵", type=FundType.SPENDING, balance=30_000,
         categories=[Category.TRANSPORT]),
    Fund(id="vui-choi", name="Quỹ Vui chơi tự do", emoji="🎈", type=FundType.SPENDING,
         balance=100_000, categories=[Category.SHOPPING, Category.ENTERTAINMENT]),
    Fund(id="nha", name="Quỹ Nhà & Hóa đơn", emoji="🏠", type=FundType.BILLS, balance=2_800_000,
         categories=[Category.HOUSING, Category.SUBSCRIPTION]),
    Fund(id="da-lat", name="Quỹ Đà Lạt", emoji="🎯", type=FundType.GOAL, balance=1_000_000),
    Fund(id="du-phong", name="Quỹ Dự phòng", emoji="🛟", type=FundType.BUFFER, balance=500_000),
]


def state(wallet=100_000, level=AutonomyLevel.AUTO_NOTIFY, funds=FUNDS, **autonomy) -> UserState:
    return UserState(
        user_id="sinhvien:test", today=TODAY, funds=funds, wallet_balance=wallet, rules=[],
        autonomy=AutonomySettings(per_action={"payment_routing": level}, **autonomy),
    )


def total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


def bal(st: UserState, fid: str) -> int:
    return st.wallet_balance if fid == WALLET_ID else next(f.balance for f in st.funds
                                                           if f.id == fid)


# ---------- route_payment: phần mở rộng ----------


def test_category_routing_never_uses_goal_saving_or_buffer():
    odd = [Fund(id="du-phong", name="Quỹ Dự phòng", type=FundType.BUFFER, balance=900_000,
                categories=[Category.FOOD]),
           Fund(id="da-lat", name="Quỹ Đà Lạt", type=FundType.GOAL, balance=900_000,
                categories=[Category.FOOD])]
    d = route_payment(tx(), odd, wallet_balance=100_000)
    assert d.sources == [(WALLET_ID, 85_000)]


def test_override_to_buffer_is_ignored_but_goal_allowed():
    to_buffer = [RoutingOverride(match="vietjet", fund_id="du-phong")]
    trip = tx("Vé máy bay", 500_000, merchant="Vietjet", channel=PaymentChannel.CONFIRM)
    assert route_payment(trip, FUNDS, to_buffer, 0).shortfall == 500_000
    to_goal = [RoutingOverride(match="vietjet", fund_id="da-lat")]
    assert route_payment(trip, FUNDS, to_goal, 0).sources == [("da-lat", 500_000)]


def test_shortfall_never_taken_from_bills_goal_buffer():
    d = route_payment(tx("GrabBike - chuyến xe", 45_000), FUNDS, wallet_balance=0)
    assert {fid for fid, _ in d.sources} == {"di-chuyen", WALLET_ID}
    assert d.shortfall == 15_000


def test_classification_argument_overrides_keywords():
    unknown = tx("thanh toan", 60_000, merchant="Tiệm Cô Ba")
    d = route_payment(unknown, FUNDS, classification=(Category.FOOD, LLM_CONFIDENCE))
    assert d.sources == [("an-uong", 60_000)] and not d.needs_confirmation


# ---------- suggest_wallet_float ----------


def test_wallet_float_75th_percentile_rounded_up():
    days = [10_000, 20_000, 40_000, 120_000]  # 75% của 4 ngày → ngày thứ 3 = 40k → 50k
    txs = [tx(amount=a, tid=f"t{i}", day=TODAY - timedelta(days=i)) for i, a in enumerate(days)]
    assert suggest_wallet_float(txs) == 50_000
    # cùng ngày thì cộng dồn; kênh khác và khoản thu không tính
    txs += [tx(amount=70_000, tid="x1", day=TODAY - timedelta(days=2)),
            tx(amount=900_000, tid="x2", channel=PaymentChannel.CONFIRM),
            tx(amount=900_000, tid="x3").model_copy(update={"direction": Direction.IN})]
    assert suggest_wallet_float(txs) == 150_000  # [10k,20k,110k,120k] → 110k → 150k


def test_wallet_float_minimum_and_personas():
    assert suggest_wallet_float([]) == 50_000
    assert suggest_wallet_float([tx(amount=1_000)]) == 50_000
    # khớp ví đệm 100k trong fixture state của sinhvien / vanphong
    assert suggest_wallet_float(persona_transactions("sinhvien")) == 100_000
    assert suggest_wallet_float(persona_transactions("vanphong")) == 100_000


# ---------- process_payment: mức tự động "tự làm, báo sau" ----------


def test_auto_refill_after_moves_cost_to_right_fund_and_logs():
    st = state(wallet=100_000)
    r = process_payment(st, tx(), NOW)
    assert r.status == "applied" and r.decision.timing == "refill_after"
    assert bal(r.state, "an-uong") == 115_000 and r.state.wallet_balance == 100_000
    assert total(r.state) == total(st) - 85_000
    assert r.transaction.fund_id == "an-uong" and r.transaction.category == Category.FOOD
    assert r.action.action == "payment_routing"
    assert r.action.undo_until == NOW + UNDO_WINDOW == NOW + timedelta(hours=24)
    assert r.action.payload["amount"] == 85_000 and r.action.payload["refill_after"] == 85_000
    assert r.proposals == [] and r.rescue is None
    assert "Quỹ Ăn uống −85k" in r.message


def test_auto_topup_before_when_float_too_small():
    st = state(wallet=30_000)
    r = process_payment(st, tx(amount=120_000), NOW)
    assert r.decision.timing == "topup_before"
    assert (r.decision.topup_before, r.decision.refill_after) == (90_000, 30_000)
    assert bal(r.state, "an-uong") == 80_000 and r.state.wallet_balance == 30_000
    assert total(r.state) == total(st) - 120_000


def test_auto_fund_short_wallet_covers_rest():
    st = state(wallet=100_000)
    r = process_payment(st, tx("GrabBike - chuyến xe", 45_000), NOW)
    assert r.status == "applied"
    assert bal(r.state, "di-chuyen") == 0 and r.state.wallet_balance == 85_000
    for fid in ("nha", "da-lat", "du-phong"):
        assert bal(r.state, fid) == bal(st, fid)


def test_confirm_channel_pays_from_fund_even_with_empty_wallet():
    st = state(wallet=0)
    r = process_payment(st, tx("Thanh toán QR", 60_000, merchant="Phở Hòa",
                               channel=PaymentChannel.CONFIRM), NOW)
    assert r.status == "applied" and r.decision.timing == "pay_from_fund"
    assert bal(r.state, "an-uong") == 140_000 and r.state.wallet_balance == 0


def test_shortfall_fails_without_moving_money_and_suggests_rescue():
    st = state(wallet=0)
    r = process_payment(st, tx("GrabBike - chuyến xe", 45_000), NOW)
    assert r.status == "failed" and r.transaction is None and r.action is None
    assert r.state == st
    # Cần tiền gấp lo TOÀN BỘ hóa đơn và mang theo giao dịch gốc
    assert r.rescue.amount == 45_000 and r.rescue.is_need
    pay = r.rescue.payment
    assert (pay.tx_id, pay.merchant, pay.raw_desc, pay.channel, pay.category) == (
        "t1", "Grab", "GrabBike - chuyến xe", PaymentChannel.LINKED, Category.TRANSPORT)
    assert "Cần tiền gấp" in r.message


def test_shopping_shortfall_is_a_want():
    st = state(wallet=0)
    r = process_payment(st, tx("Đơn hàng", 300_000, merchant="Shopee"), NOW)
    assert r.status == "failed" and not r.rescue.is_need


def test_locked_fund_is_skipped():
    locked = [f.model_copy(update={"ai_locked": f.id == "an-uong"}) for f in FUNDS]
    st = state(wallet=100_000, funds=locked)
    r = process_payment(st, tx(), NOW)
    assert r.status == "applied" and r.action is None
    assert bal(r.state, "an-uong") == 200_000 and r.state.wallet_balance == 15_000


def test_needs_confirmation_auto_charges_guess_and_asks():
    st = state(wallet=100_000)
    r = process_payment(st, tx("GrabMart - đơn tạp hóa", 156_000), NOW)
    assert r.status == "applied" and r.decision.needs_confirmation
    assert bal(r.state, "an-uong") == 44_000
    [p] = r.proposals
    assert p.kind == "routing_confirm"
    assert p.payload["candidates"] == ["an-uong", "di-chuyen", "vui-choi"]
    assert p.payload["charged_fund"] == "an-uong"
    assert p.payload["remember_match"] == "grabmart"
    assert "156k" in p.reason and p.if_not


# ---------- process_payment: mức thấp hơn → Lời dặn ----------


@pytest.mark.parametrize("level", [AutonomyLevel.ASK_FIRST, AutonomyLevel.SUGGEST_ONLY])
def test_lower_level_wallet_pays_and_transfer_is_proposed(level):
    st = state(wallet=100_000, level=level)
    r = process_payment(st, tx(), NOW)
    assert r.status == "pending" and r.action is None
    assert bal(r.state, "an-uong") == 200_000 and r.state.wallet_balance == 15_000
    assert r.transaction.fund_id is None
    [p] = r.proposals
    assert p.kind == "transfer"
    assert p.payload == {"from_fund": "an-uong", "to_fund": WALLET_ID, "amount": 85_000,
                         "tx_id": "t1", "merchant": "Grab"}
    assert p.reason and p.if_not


def test_lower_level_wallet_too_small_fails_with_topup_proposal():
    st = state(wallet=30_000, level=AutonomyLevel.ASK_FIRST)
    r = process_payment(st, tx(amount=120_000), NOW)
    assert r.status == "failed" and r.state == st and r.rescue is None
    [p] = r.proposals
    # Duyệt = Quỹ chịu cả khoản (fund_part) và chạy lại thanh toán gốc từ payload.payment.
    assert p.kind == "transfer" and p.payload["amount"] == 120_000
    assert p.payload["payment"]["amount"] == 120_000 and p.payload["payment"]["id"] == "t1"
    r2 = process_payment(st, tx(amount=120_000), NOW, approved=True)
    assert r2.status == "applied" and r2.proposals == [] and r2.transaction.fund_id == "an-uong"
    assert bal(r2.state, "an-uong") == 80_000 and r2.state.wallet_balance == 30_000


def test_lower_level_ambiguous_asks_which_fund():
    st = state(wallet=200_000, level=AutonomyLevel.ASK_FIRST)
    r = process_payment(st, tx("GrabMart - đơn tạp hóa", 156_000), NOW)
    assert r.status == "pending"
    assert [p.kind for p in r.proposals] == ["routing_confirm"]
    assert r.proposals[0].payload["charged_fund"] is None


def test_over_auto_limit_and_paused_become_proposals():
    big = process_payment(state(wallet=100_000, max_auto_amount=50_000), tx(), NOW)
    assert big.status == "pending" and "hạn mức" in big.message
    paused = process_payment(state(wallet=100_000, paused=True), tx(), NOW)
    assert paused.status == "pending" and paused.proposals[0].kind == "transfer"


@pytest.mark.parametrize("level", list(AutonomyLevel))
@pytest.mark.parametrize("wallet", [0, 30_000, 100_000, 500_000])
@pytest.mark.parametrize(("desc", "amount", "merchant", "channel"), [
    ("GrabFood - đơn đồ ăn", 85_000, "Grab", PaymentChannel.LINKED),
    ("GrabFood - đơn đồ ăn", 260_000, "Grab", PaymentChannel.LINKED),
    ("GrabBike - chuyến xe", 45_000, "Grab", PaymentChannel.LINKED),
    ("GrabMart - đơn tạp hóa", 156_000, "Grab", PaymentChannel.LINKED),
    ("Thanh toán QR", 60_000, "Phở Hòa", PaymentChannel.CONFIRM),
    ("Gói tháng", 260_000, "Netflix", PaymentChannel.CONFIRM),
    ("thanh toan", 70_000, "Tiệm Cô Ba", PaymentChannel.LINKED),
])
def test_money_is_conserved(level, wallet, desc, amount, merchant, channel):
    """Không tạo/mất tiền: tổng giảm đúng số đã trả; không Quỹ nào âm; Mục tiêu/Dự phòng nguyên."""
    st = state(wallet=wallet, level=level)
    r = process_payment(st, tx(desc, amount, merchant, channel), NOW)
    paid = amount if r.transaction else 0
    assert total(r.state) == total(st) - paid
    assert r.state.wallet_balance >= 0 and all(f.balance >= 0 for f in r.state.funds)
    for fid in ("da-lat", "du-phong"):
        assert bal(r.state, fid) == bal(st, fid)
    assert (r.status == "failed") == (r.transaction is None)


def test_candidates_and_vnd():
    assert candidates(FUNDS, None) == ["an-uong", "di-chuyen", "vui-choi"]
    assert candidates(FUNDS, "nha")[0] == "nha"
    assert (vnd(85_000), vnd(1_500_000), vnd(85_500)) == ("85k", "1,5tr", "85.500đ")


# ---------- LLM phân loại lô (MockLLM) ----------


def _reply(items):
    return LLMResponse(text="", tool_calls=[
        {"name": "classify_transactions", "input": {"items": items}}])


UNKNOWN = [tx("thanh toan", 60_000, "Tiệm Cô Ba", tid="u1"),
           tx("thanh toan lan 2", 80_000, "tiệm cô ba", tid="u2"),
           tx("don hang", 99_000, "Cửa hàng XYZ", tid="u3"),
           tx(tid="k1")]  # GrabFood: từ khóa đã chắc, không gửi LLM


def test_llm_batch_only_unknown_grouped_by_merchant_and_cached():
    llm = MockLLM([_reply([{"key": 0, "category": "an_uong"}, {"key": 1, "category": "khac"}])])
    got = routing_llm.classify_unknown(UNKNOWN, llm=llm)
    assert len(llm.calls) == 1
    prompt = llm.calls[0]["messages"][0]["content"][0]["text"]
    assert "Tiệm Cô Ba" in prompt and "Cửa hàng XYZ" in prompt and "GrabFood" not in prompt
    assert got == {"u1": (Category.FOOD, LLM_CONFIDENCE), "u2": (Category.FOOD, LLM_CONFIDENCE),
                   "u3": (Category.OTHER, 0.0)}
    again = routing_llm.classify_unknown([tx("khác", 10_000, "TIỆM CÔ BA", tid="u9")], llm=llm)
    assert again == {"u9": (Category.FOOD, LLM_CONFIDENCE)} and len(llm.calls) == 1


def test_llm_skips_overrides_and_keyword_matches():
    llm = MockLLM()
    overrides = [RoutingOverride(match="cô ba", fund_id="an-uong")]
    assert routing_llm.classify_unknown(UNKNOWN[:2] + [UNKNOWN[3]], overrides, llm=llm) == {}
    assert llm.calls == []


def test_llm_broken_output_retries_then_cached_as_other():
    llm = MockLLM([LLMResponse(text="không phải json")] * 3)
    got = routing_llm.classify_unknown(UNKNOWN[:1], llm=llm)
    assert len(llm.calls) == 3 and got == {"u1": (Category.OTHER, 0.0)}
    routing_llm.classify_unknown(UNKNOWN[:1], llm=llm)
    assert len(llm.calls) == 3


def test_llm_transport_error_not_cached():
    class Boom:
        calls = 0

        def converse(self, *a, **k):
            Boom.calls += 1
            raise RuntimeError("ThrottlingException")

    assert routing_llm.classify_unknown(UNKNOWN[:1], llm=Boom()) == {}
    assert routing_llm.classify_unknown(UNKNOWN[:1], llm=Boom()) == {}
    assert Boom.calls == 2


# ---------- API ----------


def _seed(persona="sinhvien", **update) -> tuple[dict, str]:
    session = str(uuid.uuid4())
    path = PERSONA_DIR.parent / "fixtures" / persona / "state.json"
    st = UserState.model_validate_json(path.read_text(encoding="utf-8"))
    uid = f"{persona}:{session}"
    get_store().save_state(st.model_copy(update={"user_id": uid, **update}))
    return {"X-Demo-Session": session}, uid


def _state(h) -> UserState:
    return UserState.model_validate(client.get("/api/users/sinhvien/state", headers=h).json())


GRABFOOD_85 = {"merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn", "amount": 85_000,
               "channel": "linked"}


def test_simulate_payment_grabfood_85k_updates_state_and_logs():
    h, uid = _seed()
    before = _state(h)
    r = client.post("/api/users/sinhvien/simulate-payment", json=GRABFOOD_85, headers=h)
    assert r.status_code == 200, r.text
    res = RouteResult.model_validate(r.json())
    assert res.status == "applied" and res.decision.timing == "refill_after"
    after = _state(h)
    assert after == res.state
    assert bal(after, "chi-tieu") == bal(before, "chi-tieu") - 85_000
    assert after.wallet_balance == before.wallet_balance
    store = get_store()
    [saved] = [t for t in store.list_appended_transactions(uid)]
    assert saved.id.startswith("sim-") and saved.date == before.today
    assert saved.fund_id == "chi-tieu"
    [action] = store.list_actions(uid)
    assert action.undo_until - action.at == timedelta(hours=24)
    assert action.at.date() == before.today


def test_route_duplicate_id_409_and_income_422():
    h, uid = _seed()
    body = tx().model_dump(mode="json")
    assert client.post("/api/users/sinhvien/route", json=body, headers=h).status_code == 200
    snapshot = _state(h)
    assert client.post("/api/users/sinhvien/route", json=body, headers=h).status_code == 409
    assert _state(h) == snapshot  # không trừ hai lần
    income = {**body, "id": "t-in", "direction": "in"}
    assert client.post("/api/users/sinhvien/route", json=income, headers=h).status_code == 422


def test_route_ask_first_creates_transfer_proposal():
    h, uid = _seed()
    st = _state(h)
    autonomy = st.autonomy.model_copy(update={"per_action": {}})  # về mặc định "Hỏi trước"
    get_store().save_state(st.model_copy(update={"autonomy": autonomy}))
    res = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/simulate-payment", json=GRABFOOD_85, headers=h).json())
    assert res.status == "pending"
    assert [p.kind for p in get_store().list_proposals(uid)] == ["transfer"]
    assert get_store().list_actions(uid) == []


def test_shortfall_via_api_suggests_rescue():
    h, uid = _seed(wallet_balance=0)
    body = {**GRABFOOD_85, "amount": 900_000}
    res = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/simulate-payment", json=body, headers=h).json())
    assert res.status == "failed" and res.rescue.amount == 900_000
    assert res.rescue.payment.tx_id == res.decision.tx_id
    assert get_store().list_appended_transactions(uid) == []


def test_override_learned_then_used_for_next_payment():
    h, uid = _seed()
    grabmart = {**GRABFOOD_85, "raw_desc": "GrabMart - đơn tạp hóa", "amount": 30_000}
    first = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/simulate-payment", json=grabmart, headers=h).json())
    assert first.decision.needs_confirmation
    [p] = first.proposals
    choice = {"match": p.payload["remember_match"], "fund_id": "vui-choi"}
    r = client.post("/api/users/sinhvien/routing-overrides", json=choice, headers=h)
    assert r.status_code == 200 and r.json() == [{"match": "grabmart", "fund_id": "vui-choi"}]
    assert _state(h).overrides == [RoutingOverride(**choice)]
    # thay cùng match (không phân biệt hoa thường)
    r = client.post("/api/users/sinhvien/routing-overrides",
                    json={"match": "GrabMart", "fund_id": "chi-tieu"}, headers=h)
    assert r.json() == [{"match": "GrabMart", "fund_id": "chi-tieu"}]
    client.post("/api/users/sinhvien/routing-overrides", json=choice, headers=h)
    second = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/simulate-payment", json=grabmart, headers=h).json())
    assert not second.decision.needs_confirmation
    assert second.decision.sources == [("vui-choi", 30_000)]


@pytest.mark.parametrize(("body", "why"), [
    ({"match": "grabmart", "fund_id": "khong-co"}, "Không có Quỹ"),
    ({"match": "grabmart", "fund_id": "du-phong"}, "Dự phòng"),
    ({"match": "grabmart", "fund_id": "nha"}, "khóa"),
    ({"match": " x ", "fund_id": "chi-tieu"}, "2 ký tự"),
])
def test_override_rejected(body, why):
    h, uid = _seed()
    st = _state(h)
    funds = [f.model_copy(update={"ai_locked": f.id == "nha"}) for f in st.funds]
    get_store().save_state(st.model_copy(update={"funds": funds}))
    r = client.post("/api/users/sinhvien/routing-overrides", json=body, headers=h)
    assert r.status_code == 422 and why in r.text


def test_initial_state_without_funds_wallet_pays():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    res = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/simulate-payment", json=GRABFOOD_85, headers=h).json())
    assert res.status == "applied" and res.state.wallet_balance == 1_200_000 - 85_000


def test_unknown_merchant_goes_through_llm(monkeypatch):
    llm = MockLLM([_reply([{"key": 0, "category": "an_uong"}])])
    monkeypatch.setattr(routes, "get_llm", lambda: llm)  # /route: BudgetedLLM(routes.get_llm())
    h, uid = _seed()
    body = {"merchant": "Tiệm Cô Ba", "raw_desc": "thanh toan", "amount": 40_000,
            "channel": "confirm"}
    res = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/simulate-payment", json=body, headers=h).json())
    assert len(llm.calls) == 1
    assert res.decision.category == Category.FOOD
    assert res.decision.sources == [("chi-tieu", 40_000)] and not res.decision.needs_confirmation


# ---------- Sửa lỗi review: CONFIRM, override, idempotent ----------


@pytest.mark.parametrize("level", list(AutonomyLevel))
def test_confirm_pays_from_fund_regardless_of_autonomy_and_wallet(level):
    st = state(wallet=50_000, level=level)
    qr = tx("Thanh toán QR", 60_000, merchant="Phở Hòa", channel=PaymentChannel.CONFIRM)
    r = process_payment(st, qr, NOW)
    assert r.status == "applied" and r.decision.timing == "pay_from_fund"
    assert bal(r.state, "an-uong") == 140_000 and r.state.wallet_balance == 50_000
    assert r.transaction.fund_id == "an-uong" and r.action is not None
    assert total(r.state) == total(st) - 60_000


def test_confirm_over_max_auto_amount_still_applied_with_low_wallet():
    rich = [f.model_copy(update={"balance": 900_000}) if f.id == "an-uong" else f for f in FUNDS]
    st = state(wallet=10_000, level=AutonomyLevel.ASK_FIRST, funds=rich, max_auto_amount=300_000)
    bill = tx("Hóa đơn tiệc", 600_000, merchant="Nhà hàng Sen", channel=PaymentChannel.CONFIRM)
    r = process_payment(st, bill, NOW, classification=(Category.FOOD, 0.9))
    assert r.status == "applied" and r.transaction.fund_id == "an-uong"
    assert bal(r.state, "an-uong") == 300_000 and r.state.wallet_balance == 10_000
    paused = process_payment(st.model_copy(update={
        "autonomy": st.autonomy.model_copy(update={"paused": True})}), bill, NOW,
        classification=(Category.FOOD, 0.9))
    assert paused.status == "applied" and bal(paused.state, "an-uong") == 300_000


def test_confirm_wallet_part_still_needs_wallet():
    st = state(wallet=0)  # Quỹ Di chuyển chỉ còn 30k, 15k phần thiếu ví phải chịu
    r = process_payment(st, tx("Chuyến xe", 45_000, merchant="Xanh SM",
                               channel=PaymentChannel.CONFIRM), NOW)
    assert r.status == "failed" and r.rescue.amount == 45_000 and r.state == st


def test_match_key_never_returns_generic_keyword():
    assert match_key(tx("GrabMart - đơn tạp hóa")) == "grabmart"
    assert match_key(tx("GrabFood - đơn đồ ăn")) == "grabfood"
    generic = tx("đơn hàng", merchant="Grab")  # chỉ thấy "Grab", confidence 0.4
    key = match_key(generic)
    assert key not in {"grab", "shopee"} and key == "grab đơn hàng"
    assert match_key(tx("Đơn hàng", merchant="Shopee")) == "shopee đơn hàng"
    assert match_key(tx("thanh toan", merchant="Tiệm Cô Ba")) == "tiệm cô ba"
    # khóa trả về không được kéo GrabFood / GrabBike cùng về một Quỹ
    override = [RoutingOverride(match=key, fund_id="vui-choi")]
    assert find_override(tx("GrabFood - đơn đồ ăn"), override) is None
    assert find_override(tx("GrabBike - chuyến xe"), override) is None


def test_find_override_picks_most_specific():
    t = tx("GrabMart - đơn tạp hóa")
    generic_first = [RoutingOverride(match="grab", fund_id="di-chuyen"),
                     RoutingOverride(match="grabmart", fund_id="vui-choi")]
    assert find_override(t, generic_first).fund_id == "vui-choi"
    assert find_override(t, generic_first[::-1]).fund_id == "vui-choi"
    d = route_payment(t, FUNDS, generic_first, wallet_balance=200_000)
    assert d.sources == [("vui-choi", 85_000)]


@pytest.mark.parametrize("match", ["grab", "Grab", " shopee "])
def test_override_rejects_generic_keyword(match):
    h, uid = _seed()
    r = client.post("/api/users/sinhvien/routing-overrides",
                    json={"match": match, "fund_id": "chi-tieu"}, headers=h)
    assert r.status_code == 422 and "quá chung" in r.text
    assert _state(h).overrides == []
    ok = client.post("/api/users/sinhvien/routing-overrides",
                     json={"match": "grabmart", "fund_id": "chi-tieu"}, headers=h)
    assert ok.status_code == 200


def test_ambiguous_with_small_wallet_asks_which_fund_instead_of_transfer():
    st = state(wallet=30_000, level=AutonomyLevel.ASK_FIRST)
    r = process_payment(st, tx("GrabMart - đơn tạp hóa", 156_000), NOW)
    assert r.status == "failed" and r.state == st and r.transaction is None
    [p] = r.proposals
    assert p.kind == "routing_confirm" and p.payload["charged_fund"] is None
    assert p.payload["candidates"][0] == "an-uong"
    assert p.payload["remember_match"] == "grabmart"


def test_pending_confirm_puts_guessed_bills_fund_first_but_charges_nothing():
    st = state(wallet=300_000, level=AutonomyLevel.ASK_FIRST)
    t = tx("thanh toan", 100_000, merchant="Tiệm Cô Ba")
    r = process_payment(st, t, NOW, classification=(Category.SUBSCRIPTION, 0.5))
    assert r.status == "pending" and r.decision.sources == [("nha", 100_000)]
    [p] = r.proposals
    assert p.kind == "routing_confirm"
    assert p.payload["candidates"] == ["nha", "an-uong", "di-chuyen"]
    assert p.payload["charged_fund"] is None
    assert bal(r.state, "nha") == bal(st, "nha")


def test_proposal_ids_are_deterministic_per_transaction():
    st = state(wallet=100_000, level=AutonomyLevel.ASK_FIRST)
    a = process_payment(st, tx(), NOW)
    b = process_payment(st, tx(), NOW)
    assert [p.id for p in a.proposals] == [p.id for p in b.proposals] == ["p-t1-transfer"]
    c = process_payment(st, tx("GrabMart - đơn tạp hóa", 156_000, tid="t9"), NOW)
    assert [p.id for p in c.proposals] == ["p-t9-confirm"]


def test_client_cannot_set_fund_id():
    st = state(wallet=100_000, level=AutonomyLevel.ASK_FIRST)
    r = process_payment(st, tx().model_copy(update={"fund_id": "du-phong"}), NOW)
    assert r.status == "pending" and r.transaction.fund_id is None
    auto = process_payment(state(wallet=100_000), tx().model_copy(update={"fund_id": "du-phong"}),
                           NOW)
    assert auto.transaction.fund_id == "an-uong"


def test_route_same_pending_tx_twice_is_409_and_adds_nothing():
    h, uid = _seed()
    st = _state(h)
    autonomy = st.autonomy.model_copy(update={"per_action": {}})  # "Hỏi trước"
    get_store().save_state(st.model_copy(update={"autonomy": autonomy}))
    body = tx().model_dump(mode="json")
    first = RouteResult.model_validate(client.post(
        "/api/users/sinhvien/route", json=body, headers=h).json())
    assert first.status == "pending"
    store = get_store()
    proposals, snapshot = store.list_proposals(uid), _state(h)
    assert len(proposals) == 1
    assert client.post("/api/users/sinhvien/route", json=body, headers=h).status_code == 409
    assert store.list_proposals(uid) == proposals
    assert store.list_actions(uid) == [] and _state(h) == snapshot


def test_route_duplicate_does_not_call_llm(monkeypatch):
    h, uid = _seed()
    body = {**tx("thanh toan", 40_000, merchant="Tiệm Cô Ba").model_dump(mode="json")}
    llm = MockLLM([_reply([{"key": 0, "category": "an_uong"}])])
    monkeypatch.setattr(routes, "get_llm", lambda: llm)  # /route: BudgetedLLM(routes.get_llm())
    assert client.post("/api/users/sinhvien/route", json=body, headers=h).status_code == 200
    routing_llm.clear_cache()
    assert client.post("/api/users/sinhvien/route", json=body, headers=h).status_code == 409
    assert len(llm.calls) == 1
