"""Sửa lỗi kiểm tra cuối (end-to-end): mỗi lỗi một nhóm test. MockLLM, không gọi mạng."""

import json
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agent.proposals import ApplyError, apply_proposal
from app.agent.tools import AgentContext, log_cash_expense, propose_fund
from app.analyzer import analyze, label_transactions
from app.main import app
from app.models import (
    BillReserve,
    Category,
    DailyAllowance,
    Direction,
    Fund,
    FundPlanItem,
    FundType,
    GoalContribution,
    OnIncomeSplit,
    PaymentChannel,
    Plan,
    ProposalDecision,
    RescuePlan,
    RestockReserve,
    RouteResult,
    Transaction,
    UserState,
    WalletFloat,
)
from app.planner import approve_plan
from app.planner.approve import distribute
from app.planner.validator import structural_errors
from app.rules import rescue as R
from app.rules.engine import category_daily_average
from app.rules.payment import process_payment
from app.state import initial_state
from app.store import get_store
from app.store.personas import persona_transactions

DATA = Path(__file__).resolve().parents[1] / "data"
client = TestClient(app)
TODAY = date(2026, 11, 2)
NOW = datetime(2026, 11, 2, 9, 30, tzinfo=timezone(timedelta(hours=7)))


@pytest.fixture(autouse=True)
def _clear_cache():
    R.clear_cache()
    yield
    R.clear_cache()


def total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


def bal(st: UserState, fid: str) -> int:
    return next(f.balance for f in st.funds if f.id == fid)


FUNDS = [
    Fund(id="an-uong", name="Quỹ Ăn uống", emoji="🍜", type=FundType.SPENDING, balance=200_000,
         categories=[Category.FOOD]),
    Fund(id="vui-choi", name="Quỹ Vui chơi tự do", emoji="🎈", type=FundType.SPENDING,
         balance=100_000, categories=[Category.SHOPPING, Category.ENTERTAINMENT]),
    Fund(id="nha", name="Quỹ Nhà & Hóa đơn", emoji="🏠", type=FundType.BILLS, balance=2_000_000,
         categories=[Category.HOUSING]),
    Fund(id="du-phong", name="Quỹ Dự phòng", emoji="🛟", type=FundType.BUFFER, balance=500_000),
]


def state(wallet: int = 30_000, funds=FUNDS, rules=()) -> UserState:
    return UserState(user_id="sinhvien:t", today=TODAY, funds=list(funds),
                     wallet_balance=wallet, rules=list(rules))


def odd_tx(amount: int = 150_000, tid: str = "t1") -> Transaction:
    return Transaction(id=tid, date=TODAY, amount=amount, direction=Direction.OUT,
                       merchant="Tiệm Lạ", raw_desc="đơn hàng", channel=PaymentChannel.LINKED)


def seeded(persona: str = "sinhvien", **update) -> tuple[str, dict]:
    session = str(uuid.uuid4())
    uid = f"{persona}:{session}"
    st = UserState.model_validate_json(
        (DATA / "fixtures" / persona / "state.json").read_text("utf-8"))
    get_store().save_state(st.model_copy(update={"user_id": uid, **update}))
    return uid, {"X-Demo-Session": session}


def api_state(persona: str, h: dict) -> UserState:
    return UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())


# ---------- 1. Cần tiền gấp từ thanh toán thất bại: lo toàn bộ hóa đơn, ghi đúng giao dịch ----


def test_failed_payment_rescue_pays_full_bill_and_records_original_tx():
    uid, h = seeded(wallet_balance=0)
    before = api_state("sinhvien", h)
    pay = RouteResult.model_validate(client.post("/api/users/sinhvien/simulate-payment", headers=h,
        json={"merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn", "amount": 900_000}).json())
    assert pay.status == "failed" and pay.rescue is not None
    assert pay.rescue.amount == 900_000 and pay.rescue.payment.tx_id == pay.decision.tx_id
    r = client.post("/api/users/sinhvien/rescue", headers=h,
                    json=pay.rescue.model_dump(mode="json"))
    assert r.status_code == 200, r.text
    plan = RescuePlan.model_validate(r.json())
    assert plan.need == 900_000 and plan.payment.tx_id == pay.decision.tx_id
    assert plan.pay_now
    r = client.post(f"/api/users/sinhvien/rescue/{plan.id}/confirm", headers=h)
    assert r.status_code == 200, r.text
    after = UserState.model_validate(r.json())
    assert total(after) == total(before) - 900_000
    [tx] = get_store().list_appended_transactions(uid)
    assert (tx.id, tx.amount, tx.merchant, tx.raw_desc, tx.channel, tx.category) == (
        pay.decision.tx_id, 900_000, "Grab", "GrabFood - đơn đồ ăn", PaymentChannel.LINKED,
        Category.FOOD)
    # Đã ghi rồi thì không lập lại phương án cho chính giao dịch đó
    again = client.post("/api/users/sinhvien/rescue", headers=h,
                        json=pay.rescue.model_dump(mode="json"))
    assert again.status_code == 409


# ---------- 2. Không có Quỹ khớp: hỏi chọn Quỹ, duyệt = chạy lại thanh toán ----------


def test_no_matching_fund_asks_which_fund_then_pays_from_it():
    st = state(wallet=30_000)
    r = process_payment(st, odd_tx(), NOW, classification=(Category.OTHER, 0.0))
    assert r.status == "failed" and r.rescue is None and r.state == st
    assert "Bạn chọn Quỹ trả khoản này nha" in r.message and "chưa đủ cho" not in r.message
    [p] = r.proposals
    assert p.kind == "routing_confirm" and p.payload["payment"]["amount"] == 150_000
    assert p.payload["candidates"] == ["an-uong"]  # vui-choi 100k + ví 30k chưa đủ
    res = apply_proposal(st, p, NOW)
    assert res.new_tx is not None and res.new_tx.fund_id == "an-uong"
    assert res.new_tx.amount == 150_000
    assert total(res.state) == total(st) - 150_000
    assert bal(res.state, "an-uong") == 50_000  # Quỹ chịu cả khoản, ví giữ 30k
    assert res.state.wallet_balance == 30_000
    assert any(o.fund_id == "an-uong" for o in res.state.overrides)
    assert res.proposal.status == "approved"


def test_no_fund_and_nothing_enough_suggests_rescue_with_full_amount():
    st = state(wallet=30_000)
    r = process_payment(st, odd_tx(400_000), NOW, classification=(Category.OTHER, 0.0))
    assert r.status == "failed" and r.proposals == []
    assert r.rescue.amount == 400_000 and r.rescue.payment.tx_id == "t1"
    assert "Cần tiền gấp" in r.message


def test_wallet_float_is_kept_when_picking_candidates():
    rules = [WalletFloat(target=30_000, top_up_from="an-uong")]
    st = state(wallet=40_000, rules=rules)  # chỉ 10k trên mức đệm
    r = process_payment(st, odd_tx(110_000), NOW, classification=(Category.OTHER, 0.0))
    # vui-choi 100k + 10k phần dư ví = 110k: vừa đủ, không đụng mức đệm
    assert r.proposals[0].payload["candidates"] == ["an-uong", "vui-choi"]


# ---------- 3. Quỹ chọn không đủ → 422, không rút ví, không nhớ ----------


def test_routing_confirm_chosen_fund_too_small_is_422():
    st = state(wallet=30_000)
    r = process_payment(st, odd_tx(), NOW, classification=(Category.OTHER, 0.0))
    [p] = r.proposals
    with pytest.raises(ApplyError) as e:
        apply_proposal(st, p, NOW, ProposalDecision(fund_id="vui-choi"))
    assert e.value.status == 422
    assert e.value.message == ("Quỹ Vui chơi tự do chỉ còn 100k, chưa đủ 120k — chọn Quỹ khác "
                               "nha")


# ---------- 4. Duyệt Lời dặn "tằn tiện" (daily_allowance tạm) ----------


def _rescue_inputs(persona: str):
    sc = json.loads((DATA / "personas" / f"{persona}.json").read_text("utf-8"))["rescue_scenario"]
    day = date.fromisoformat(sc["date"])
    txs = [t for t in persona_transactions(persona) if t.date <= day]
    labeled, _ = label_transactions(txs, day)
    st = UserState.model_validate_json(
        (DATA / "fixtures" / persona / "state-rescue.json").read_text("utf-8"))
    return st, analyze(txs, day), category_daily_average(labeled, day), day, sc


@pytest.mark.parametrize("persona", ["vanphong", "freelancer"])
def test_frugal_rule_from_rescue_can_be_approved(persona):
    st, analysis, daily, day, sc = _rescue_inputs(persona)
    plan = R.plan_rescue(st, analysis, sc["amount"], sc["reason"], sc["is_need"], day,
                         plan_id=f"rescue-{persona}", daily_by_category=daily)
    st = R.remember_plan(st, plan)
    res = R.confirm_rescue(st, plan.id, {}, datetime.combine(day, datetime.min.time()))
    [p] = [p for p in res.proposals if p.kind == "add_rule"]
    rule = DailyAllowance.model_validate(p.payload["rule"])
    assert rule.expires_on is not None
    applied = apply_proposal(res.state, p, datetime.combine(day, datetime.min.time()))
    assert rule in applied.state.rules
    assert total(applied.state) == total(res.state)


def test_temporary_allowance_validated_over_its_own_days():
    funds = [Fund(id="an", name="Quỹ Ăn", type=FundType.SPENDING, balance=300_000),
             Fund(id="dp", name="Quỹ Dự phòng", type=FundType.BUFFER)]
    def errors(rule, income=3_000_000):
        plan = Plan(summary="x", funds=[FundPlanItem(fund=f, reason="") for f in funds],
                    rules=[OnIncomeSplit(allocations={"an": 0.3}), rule],
                    expected_monthly_income=income)
        return structural_errors(plan, today=TODAY)

    # 5 ngày × 80k = 400k ≤ 300k số dư + 900k × 5/30
    assert errors(DailyAllowance(from_fund="an", amount=80_000,
                                 expires_on=TODAY + timedelta(days=4))) == []
    # 20 ngày × 100k = 2tr > 300k + 600k
    assert errors(DailyAllowance(from_fund="an", amount=100_000,
                                 expires_on=TODAY + timedelta(days=19)))
    # quy tắc thường vẫn tính cả tháng
    assert errors(DailyAllowance(from_fund="an", amount=100_000))


# ---------- 5. Tiền mặt chỉ ghi, không bao giờ thất bại ----------


def test_cash_tool_only_records():
    st = state(wallet=0)
    recorded = []
    ctx = AgentContext(state=st, proposals=[], now=NOW, user_text="Cơm trưa 900k",
                       save_proposal=[].append, route=lambda tx: pytest.fail("không route"),
                       simulate=lambda: None, analysis=lambda: None, record=recorded.append)
    out = log_cash_expense(ctx, {"description": "Cơm trưa", "amount": 900_000,
                                 "category": "an_uong"})
    assert out["status"] == "recorded" and ctx.state == st and ctx.created == []
    [tx] = recorded
    assert tx.channel == PaymentChannel.CASH and tx.fund_id == "an-uong"
    with pytest.raises(ValueError):
        process_payment(st, tx, NOW)


# ---------- 6. propose_fund không tạo Quỹ trùng ----------


def _ctx_with_da_lat(text: str) -> AgentContext:
    funds = [*FUNDS, Fund(id="da-lat", name="Quỹ Đà Lạt", emoji="🎯", type=FundType.GOAL,
                          balance=500_000, target=3_000_000, deadline=date(2026, 12, 1))]
    rules = [GoalContribution(fund_id="da-lat", amount=630_000, period="weekly")]
    st = state(wallet=100_000, funds=funds, rules=rules)
    return AgentContext(state=st, proposals=[], now=NOW, user_text=text, save_proposal=[].append,
                        route=lambda tx: None, simulate=lambda: None, analysis=lambda: None,
                        new_id=lambda prefix: f"{prefix}-{uuid.uuid4().hex[:6]}")


def test_propose_fund_existing_same_target_returns_existing():
    ctx = _ctx_with_da_lat("Mình muốn đi Đà Lạt 3 triệu")
    out = propose_fund(ctx, {"name": "Quỹ Đà Lạt", "type": "goal", "target": 3_000_000,
                             "reason": "r", "if_not": "n"})
    assert out["status"] == "exists" and out["fund"]["id"] == "da-lat"
    assert ctx.created == []


def test_propose_fund_existing_new_target_proposes_update():
    ctx = _ctx_with_da_lat("Đà Lạt giờ cần 4 triệu")
    out = propose_fund(ctx, {"name": "Đà Lạt", "type": "goal", "target": 4_000_000,
                             "reason": "r", "if_not": "n"})
    assert out["status"] == "pending" and out["existing"]
    kinds = [p.kind for p in ctx.created]
    assert kinds == ["update_fund", "update_rule"]
    assert "create_fund" not in kinds
    upd = ctx.created[0]
    assert upd.payload == {"key": "update_fund:da-lat", "fund_id": "da-lat",
                           "changes": {"target": 4_000_000}}
    st = apply_proposal(ctx.state, upd, NOW).state
    assert next(f for f in st.funds if f.id == "da-lat").target == 4_000_000


def test_propose_fund_separate_adds_suffix():
    ctx = _ctx_with_da_lat("Mình muốn thêm một Quỹ Đà Lạt riêng 3 triệu")
    out = propose_fund(ctx, {"name": "Quỹ Đà Lạt", "type": "goal", "target": 3_000_000,
                             "reason": "r", "if_not": "n", "separate": True})
    assert out["fund"]["id"] == "da-lat-2" and ctx.created[0].kind == "create_fund"


# ---------- 7. Tin nhắn gia đình: số liệu nhất quán ----------


def test_family_message_numbers_are_consistent():
    st, analysis, daily, day, sc = _rescue_inputs("freelancer")
    # số đủ lớn để các cách lớp 2 khác không đủ → có nguồn nhờ gia đình
    plan = R.plan_rescue(st, analysis, 5_000_000, sc["reason"], sc["is_need"], day,
                         daily_by_category=daily)
    group = next(s for s in plan.sources if s.kind == "group_fund")
    need, food, l1, short = R.family_numbers(plan)
    assert need == plan.need and need + food == l1 + short
    assert short == plan.shortfall
    # Tin gọn (demo 30/11): khoản cần, tiền ăn, đã gom, số nhờ góp; không nhắc lại tổng / còn thiếu.
    for v in (need, food, l1, group.amount):
        assert R.money(v) in group.message
    allowed = {R.money(v) for v in (need, food, l1, short, need + food, group.amount)}
    found = re.findall(r"\d+(?:[.,]\d+)?(?:tr|k)\b", group.message)
    assert found and set(found) <= allowed
    bad = R.RescueTexts(question="Còn bảo hành không?", summary="x" * 30,
                        family_message="Con cần 3,5tr, đã gom 2,2tr, còn thiếu 1,3tr nha.")
    assert any("family_message" in e for e in R.texts_errors(bad, plan))


# ---------- 8. Duyệt kế hoạch: ưu tiên hóa đơn / đồ dùng đến hạn trước khoản thu kế tiếp ------


def test_vanphong_approve_fills_watsons_before_salary():
    plan = Plan.model_validate_json((DATA / "fixtures" / "vanphong" / "plan.json").read_text())
    restock = next(r for r in plan.rules if isinstance(r, RestockReserve))
    st = initial_state("vanphong", TODAY)
    new, _ = approve_plan(st, plan, NOW, next_income=date(2026, 11, 5))
    assert bal(new, restock.fund_id) >= restock.expected_amount == 513_000
    assert total(new) == total(st)
    assert new.wallet_balance >= next(r.target for r in plan.rules
                                      if isinstance(r, WalletFloat))
    assert all(f.balance % 1000 == 0 and f.balance >= 0 for f in new.funds)
    assert new.expected_monthly_income == plan.expected_monthly_income


def test_vanphong_approve_via_api_fills_watsons():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = json.loads((DATA / "fixtures" / "vanphong" / "plan.json").read_text())
    before = api_state("vanphong", h)
    r = client.post("/api/users/vanphong/plan/approve", json={"plan": plan}, headers=h)
    assert r.status_code == 200, r.text
    after = UserState.model_validate(r.json())
    assert bal(after, "do-dung") >= 513_000
    assert total(after) == total(before)


def test_bills_due_before_next_income_are_filled_first():
    funds = [Fund(id="nha", name="Quỹ Nhà", type=FundType.BILLS),
             Fund(id="an", name="Quỹ Ăn", type=FundType.SPENDING, categories=[Category.FOOD]),
             Fund(id="dp", name="Quỹ Dự phòng", type=FundType.BUFFER)]
    plan = Plan(summary="x", funds=[FundPlanItem(fund=f, reason="") for f in funds],
                rules=[OnIncomeSplit(allocations={"nha": 0.2, "an": 0.6, "dp": 0.2}),
                       BillReserve(fund_id="nha", name="Trọ", amount=800_000, day_of_month=4),
                       WalletFloat(target=100_000, top_up_from="an")],
                expected_monthly_income=5_000_000)
    out = distribute(plan, 1_100_000, TODAY, date(2026, 11, 10))
    assert out["nha"] == 800_000 + 40_000  # trọ 4/11 trước lương 10/11, rồi 20% × 200k
    assert out["an"] == 120_000 and out["dp"] == 40_000
    # trọ đến hạn sau lương: chia theo tỉ lệ như cũ
    out = distribute(plan, 1_100_000, TODAY, date(2026, 11, 3))
    assert out == {"nha": 200_000, "an": 600_000, "dp": 200_000}
