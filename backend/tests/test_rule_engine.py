"""Spec rule-engine: 8 loại quy tắc theo ngày, cổng quyền, độ phủ theo nhịp chi, simulator
bảo toàn tiền.

Số liệu kỳ vọng tính tay trong comment.
"""

import json
import uuid
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    WALLET_ID,
    AutonomyLevel,
    AutonomySettings,
    BillReserve,
    Category,
    DailyAllowance,
    Direction,
    Fund,
    FundPlanItem,
    FundType,
    GoalContribution,
    InternalAdvance,
    OnIncomeSplit,
    PaymentChannel,
    Plan,
    RepayFirst,
    RestockReserve,
    RoutingOverride,
    SimulationResult,
    SpendingRhythm,
    SweepLeftover,
    TickResult,
    Transaction,
    UserState,
    WalletFloat,
)
from app.rules.engine import (
    FULL_AUTO,
    NO_NEED_COVERAGE,
    _Run,
    category_daily_average,
    fund_coverage,
    fund_status,
    next_due,
    run_day,
    tick,
)
from app.rules.simulator import initial_balances, simulate, simulation_window, start_total
from app.store import get_store
from app.store.personas import persona_transactions
from app.store.personas import starting_balance as persona_start

client = TestClient(app)
MON = date(2026, 11, 2)  # thứ 2
NOW = datetime(2026, 11, 2, 7, 0)
FIXTURES = __import__("pathlib").Path(__file__).resolve().parents[1] / "data" / "fixtures"


def fund(fid: str, ftype: FundType, balance: int = 0, **kw) -> Fund:
    return Fund(id=fid, name=kw.pop("name", f"Quỹ {fid}"), type=ftype, balance=balance, **kw)


def mkstate(funds, rules, wallet=0, autonomy=FULL_AUTO, today=MON, advances=()) -> UserState:
    return UserState(user_id="t", today=today, funds=funds, wallet_balance=wallet, rules=rules,
                     autonomy=autonomy, advances=list(advances), plan_approved=True)


def total(s: UserState) -> int:
    return s.wallet_balance + sum(f.balance for f in s.funds)


def bal(s: UserState, fid: str) -> int:
    return s.wallet_balance if fid == WALLET_ID else next(f.balance for f in s.funds if f.id == fid)


def tx(tid, amount, direction="out", merchant="Grab", desc="GrabFood - đơn đồ ăn", day=MON,
       channel=PaymentChannel.LINKED, category=None) -> Transaction:
    return Transaction(id=tid, date=day, amount=amount, direction=Direction(direction),
                       merchant=merchant, raw_desc=desc, channel=channel, category=category)


FOOD = fund("an-uong", FundType.SPENDING, categories=[Category.FOOD], name="Quỹ Ăn uống")


# ---------- Độ phủ theo nhịp chi thật ----------


def test_an_shops_sunday_monday_still_ok():
    """An đi chợ chủ nhật ~600k, trong tuần ăn trưa ~50k/ngày. Thứ 2 còn 400k, thứ 6 có lương.
    Nhu cầu thứ 2→thứ 5 = 4 × 50k = 200k → độ phủ 2.0 → "ok" (chia đều sẽ ra ~543k → "tight")."""
    rhythm = SpendingRhythm(category=Category.FOOD, cadence="weekly_lump", daily_baseline=50_000,
                            typical_lump=600_000, lump_weekday=6, lumps_per_week=1)
    f = FOOD.model_copy(update={"balance": 400_000})
    friday = MON + timedelta(days=4)
    cov = fund_coverage(f, [], [rhythm], MON, friday)
    assert cov == 2.0
    assert fund_status(cov) == "ok"
    naive = (600_000 + 7 * 50_000) / 7 * 4  # chia đều theo ngày: ~542.857đ
    assert fund_status(400_000 / naive) == "tight"
    # Chủ nhật (ngày đi chợ) nằm trong kỳ thì nhu cầu có thêm một đợt lớn: 200k + 600k + 2×50k.
    cov_sat = fund_coverage(f, [], [rhythm], MON - timedelta(days=2), friday)
    assert cov_sat == round(400_000 / (6 * 50_000 + 600_000), 2)


def test_coverage_bills_buffer_saving_restock():
    rules = [BillReserve(fund_id="nha", name="Trọ", amount=2_000_000, day_of_month=5),
             RestockReserve(fund_id="do-dung", name="Đồ dùng (Watsons)", expected_amount=500_000,
                            next_date=date(2026, 11, 20), interval_days=31)]
    nxt = MON + timedelta(days=4)
    assert fund_coverage(fund("nha", FundType.BILLS, 1_500_000), rules, [], MON, nxt) == 0.75
    assert fund_coverage(fund("dp", FundType.BUFFER, 250_000, target=1_000_000), rules, [], MON,
                         nxt) == 0.25
    assert fund_coverage(fund("sl", FundType.SAVING, 5), rules, [], MON, nxt) == NO_NEED_COVERAGE
    assert fund_coverage(fund("do-dung", FundType.SPENDING, 250_000), rules, [], MON, nxt) == 0.5
    assert fund_status(0.75) == "watch"


def test_next_due_clamps_month_end():
    assert next_due(date(2026, 11, 2), 5) == date(2026, 11, 5)
    assert next_due(date(2026, 11, 5), 5) == date(2026, 12, 5)
    assert next_due(date(2026, 2, 1), 31) == date(2026, 2, 28)


# ---------- Sáng: ví đệm, hạn mức ngày ----------


def test_wallet_float_tops_up_with_default_autonomy():
    s = mkstate([FOOD.model_copy(update={"balance": 500_000})],
                [WalletFloat(target=200_000, top_up_from="an-uong")], wallet=30_000,
                autonomy=AutonomySettings())  # mặc định: wallet_float auto_notify
    r = run_day(s, MON, now=NOW, phase="morning")
    assert bal(r.state, WALLET_ID) == 200_000 and bal(r.state, "an-uong") == 330_000
    [a] = r.actions
    assert a.action == "wallet_float" and a.undo_until == NOW + timedelta(hours=24)
    assert a.payload["amount"] == 170_000 and not r.proposals


def test_daily_allowance_ask_first_becomes_proposal():
    s = mkstate([FOOD.model_copy(update={"balance": 500_000})],
                [DailyAllowance(from_fund="an-uong", amount=150_000)], wallet=0,
                autonomy=AutonomySettings())  # daily_allowance → mặc định ask_first
    r = run_day(s, MON, now=NOW, phase="morning")
    assert total(r.state) == 500_000 and bal(r.state, "an-uong") == 500_000  # chưa chuyển gì
    [p] = r.proposals
    assert p.kind == "transfer" and p.payload["amount"] == 150_000
    assert p.payload["from_fund"] == "an-uong" and p.payload["to_fund"] == WALLET_ID


def test_over_limit_and_paused_become_proposals():
    auto = AutonomySettings(per_action={"daily_allowance": AutonomyLevel.AUTO_NOTIFY},
                            max_auto_amount=100_000)
    s = mkstate([FOOD.model_copy(update={"balance": 500_000})],
                [DailyAllowance(from_fund="an-uong", amount=150_000)], autonomy=auto)
    assert run_day(s, MON, phase="morning").proposals  # 150k > hạn mức 100k
    paused = s.model_copy(update={"autonomy": FULL_AUTO.model_copy(update={"paused": True})})
    r = run_day(paused, MON, phase="morning")
    assert not r.actions and len(r.proposals) == 1


def test_expired_rule_skipped():
    s = mkstate([FOOD.model_copy(update={"balance": 500_000})],
                [DailyAllowance(from_fund="an-uong", amount=150_000,
                                expires_on=MON - timedelta(days=1))])
    r = run_day(s, MON, phase="morning")
    assert not r.actions and not r.proposals
    s2 = s.model_copy(update={"rules": [DailyAllowance(from_fund="an-uong", amount=150_000,
                                                       expires_on=MON)]})
    assert bal(run_day(s2, MON, phase="morning").state, WALLET_ID) == 150_000


def test_never_takes_from_protected_or_locked_funds():
    s = mkstate([fund("nha", FundType.BILLS, 1_000_000),
                 FOOD.model_copy(update={"balance": 500_000, "ai_locked": True})],
                [WalletFloat(target=200_000, top_up_from="nha"),
                 DailyAllowance(from_fund="an-uong", amount=100_000)])
    r = run_day(s, MON, phase="morning")
    assert not r.actions and not r.proposals and total(r.state) == 1_500_000


def test_never_auto_action_is_always_proposal():
    s = mkstate([FOOD.model_copy(update={"balance": 500_000})], [],
                autonomy=AutonomySettings(per_action={"credit": AutonomyLevel.AUTO_NOTIFY}))
    run = _Run(s, NOW)
    assert run.gate(MON, "k", "credit", [("an-uong", WALLET_ID, 1_000)], "x", "y", "z") is False
    assert run.proposals and run.bal["an-uong"] == 500_000


# ---------- Trong ngày: thu nhập, thanh toán ----------


def test_income_repay_first_then_split():
    """Lương 2tr, đang ứng 800k từ Quỹ Nhà → hoàn 800k trước, 1,2tr còn lại chia 60/20/20."""
    funds = [fund("nha", FundType.BILLS, 0), fund("chi", FundType.SPENDING),
             fund("dp", FundType.BUFFER), fund("dalat", FundType.GOAL)]
    rules = [RepayFirst(), OnIncomeSplit(min_income=500_000,
                                         allocations={"chi": 0.6, "dp": 0.2, "dalat": 0.2})]
    adv = InternalAdvance(id="adv1", from_fund="nha", amount=800_000,
                          repay_by=date(2026, 12, 19))
    s = mkstate(funds, rules, advances=[adv])
    r = run_day(s, MON, [tx("in1", 2_000_000, "in", "Cty ABC", "Lương")], phase="all")
    st = r.state
    assert (bal(st, "nha"), bal(st, "chi"), bal(st, "dp"), bal(st, "dalat"), st.wallet_balance) \
        == (800_000, 720_000, 240_000, 240_000, 0)
    assert st.advances[0].repaid == 800_000
    assert r.set_aside == 480_000
    assert [a.action for a in r.actions] == ["repay_advance", "income_split"]


def test_split_threshold_and_temporary_rule_preferred():
    funds = [fund("chi", FundType.SPENDING), fund("dp", FundType.BUFFER)]
    rules = [OnIncomeSplit(min_income=500_000, allocations={"chi": 0.8, "dp": 0.2}),
             OnIncomeSplit(min_income=500_000, allocations={"chi": 0.5, "dp": 0.5},
                           expires_on=MON + timedelta(days=30))]
    s = mkstate(funds, rules)
    small = run_day(s, MON, [tx("in1", 100_000, "in", "Bạn", "trả")], phase="morning")
    assert small.state.wallet_balance == 100_000  # < min_income: không chia
    big = run_day(s, MON, [tx("in2", 1_000_000, "in", "Cty", "Lương")], phase="morning")
    assert bal(big.state, "chi") == 500_000 and bal(big.state, "dp") == 500_000


def test_payment_routed_low_balance_and_shortfall_once_per_day():
    """Quỹ Ăn uống 30k, ví 20k: GrabFood 45k → Quỹ 30k + ví 15k (low_balance); đơn 2 làm ví âm."""
    s = mkstate([FOOD.model_copy(update={"balance": 30_000})], [], wallet=20_000)
    r = run_day(s, MON, [tx("o1", 45_000), tx("o2", 25_000), tx("o3", 10_000)], phase="morning")
    assert bal(r.state, "an-uong") == 0 and r.state.wallet_balance == -30_000
    kinds = [e.kind for e in r.events]
    assert kinds.count("payment") == 3
    assert kinds.count("shortfall") == 1
    low = next(e for e in r.events if e.kind == "low_balance")
    assert (low.fund_id, low.amount) == ("an-uong", 15_000)
    assert total(r.state) == 50_000 - 80_000


# ---------- Tối: hóa đơn, mục tiêu, đồ dùng, quét phần dư ----------


def test_bill_reserve_tops_up_from_free_wallet_then_asks():
    """2/11, trọ 2,8tr hạn ngày 5 (nhắc trước 3 ngày). Quỹ Nhà 2,5tr, ví 500k (giữ 200k ví đệm)
    → chuyển 300k. Ví chỉ 300k → chuyển 100k, còn thiếu 200k thành Lời dặn."""
    funds = [fund("nha", FundType.BILLS, 2_500_000)]
    rules = [BillReserve(fund_id="nha", name="Tiền trọ", amount=2_800_000, day_of_month=5),
             WalletFloat(target=200_000, top_up_from="nha")]
    r = run_day(mkstate(funds, rules, wallet=500_000), MON, phase="evening")
    assert bal(r.state, "nha") == 2_800_000 and r.state.wallet_balance == 200_000
    assert not r.proposals
    r2 = run_day(mkstate(funds, rules, wallet=300_000), MON, phase="evening")
    assert bal(r2.state, "nha") == 2_600_000
    [p] = r2.proposals
    assert p.payload == {"from_fund": None, "to_fund": "nha", "amount": 200_000,
                         "rule_type": "bill_reserve", "date": "2026-11-02",
                         "due": "2026-11-05"}
    # Còn 4 ngày tới hạn → chưa tới lúc giữ tiền.
    r3 = run_day(mkstate(funds, rules, wallet=500_000), MON - timedelta(days=2), phase="evening")
    assert not r3.actions and not r3.proposals


def test_goal_weekly_monday_partial_and_target_cap():
    funds = [fund("dalat", FundType.GOAL, 0, target=3_000_000)]
    rules = [GoalContribution(fund_id="dalat", amount=200_000, period="weekly"),
             SweepLeftover(to_fund="dalat", keep_in_wallet=0, period="weekly")]
    r = run_day(mkstate(funds, rules, wallet=150_000), MON, phase="evening")
    assert bal(r.state, "dalat") == 150_000  # chỉ có 150k rảnh
    nearly = [funds[0].model_copy(update={"balance": 2_950_000})]
    r2 = run_day(mkstate(nearly, rules, wallet=500_000), MON, phase="evening")
    assert bal(r2.state, "dalat") == 3_000_000 and r2.state.wallet_balance == 450_000
    tue = run_day(mkstate(funds, rules, wallet=500_000), MON + timedelta(days=1), phase="evening")
    assert not tue.actions  # góp tuần chỉ tối thứ 2, quét tuần chỉ tối chủ nhật


def test_sweep_keeps_wallet_float():
    funds = [FOOD, fund("sl", FundType.SAVING)]
    rules = [WalletFloat(target=200_000, top_up_from="an-uong"),
             SweepLeftover(to_fund="sl", period="daily", keep_in_wallet=0)]
    r = run_day(mkstate(funds, rules, wallet=350_000), MON, phase="evening")
    assert bal(r.state, "sl") == 150_000 and r.state.wallet_balance == 200_000
    assert r.set_aside == 150_000


def test_sweep_wording_executed_is_statement_proposal_is_question():
    """Việc đã làm đọc như lời kể ("Đã cất …."); Lời dặn chờ duyệt mới có dấu hỏi. Duyệt xong,
    Nhật ký cũng không còn câu hỏi."""
    from app.agent.proposals import apply_proposal

    funds = [FOOD, fund("sl", FundType.SAVING)]
    rules = [SweepLeftover(to_fund="sl", period="daily", keep_in_wallet=0)]
    done = run_day(mkstate(funds, rules, wallet=150_000), MON, phase="evening")
    [a] = done.actions
    assert a.description == "Đã cất 150k tiền thừa trong ví sang Quỹ sl."
    assert "?" not in a.description and "?" not in a.reason

    asked = run_day(mkstate(funds, rules, wallet=150_000, autonomy=AutonomySettings()), MON,
                    phase="evening")
    [p] = asked.proposals
    assert p.reason.startswith("Cất 150k tiền thừa trong ví sang Quỹ sl? ")
    res = apply_proposal(mkstate(funds, rules, wallet=150_000, autonomy=AutonomySettings()), p, NOW)
    [log] = res.actions
    assert "?" not in log.reason and log.reason.startswith("Ví vẫn giữ lại")


def test_restock_weekly_saving_and_reminder_once():
    """Watsons ~513k, lần tới 30/11 (28 ngày → 4 tuần) → góp ⌈513k/4⌉ = 128.250đ tối thứ 2."""
    rule = RestockReserve(fund_id="do-dung", name="Đồ dùng cá nhân (Watsons)",
                          expected_amount=513_000, next_date=date(2026, 11, 30), interval_days=31)
    funds = [fund("do-dung", FundType.SPENDING, 0, categories=[Category.PERSONAL_CARE])]
    r = run_day(mkstate(funds, [rule], wallet=1_000_000), MON, phase="evening")
    assert bal(r.state, "do-dung") == 128_250

    soon = rule.model_copy(update={"next_date": date(2026, 11, 7)})
    sales = [{"date": date(2026, 11, 11), "name": "Sale 11.11"}]
    full = [funds[0].model_copy(update={"balance": 513_000})]
    s = mkstate(full, [soon], autonomy=AutonomySettings())
    res = tick(s, NOW, sales=sales, phase="morning")  # 2/11 = 7/11 − 5 ngày
    [p] = res.proposals
    assert p.kind == "restock_reminder" and p.payload["enough"] is True
    assert p.payload["sale"] == {"date": "2026-11-11", "name": "Sale 11.11"}
    assert "Watsons" in p.reason and "513k" in p.reason
    again = tick(s, NOW, seen={p.id}, sales=sales, phase="morning")
    assert not again.proposals
    early = tick(s.model_copy(update={"today": date(2026, 11, 1)}), NOW, sales=sales)
    assert not [q for q in early.proposals if q.kind == "restock_reminder"]


def test_restock_cycle_moves_with_real_purchase():
    rule = RestockReserve(fund_id="do-dung", name="Đồ dùng (Watsons)", expected_amount=500_000,
                          next_date=date(2026, 11, 7), interval_days=31)
    funds = [fund("do-dung", FundType.SPENDING, 500_000, categories=[Category.PERSONAL_CARE])]
    buy = tx("w1", 480_000, merchant="Watsons", desc="Watsons", channel=PaymentChannel.CONFIRM)
    r = run_day(mkstate(funds, [rule]), MON, [buy], phase="morning")
    assert r.state.rules[0].next_date == MON + timedelta(days=31)


def test_rerun_same_day_is_idempotent():
    funds = [FOOD.model_copy(update={"balance": 500_000}), fund("sl", FundType.SAVING)]
    rules = [WalletFloat(target=200_000, top_up_from="an-uong"),
             GoalContribution(fund_id="sl", amount=50_000, period="weekly")]
    s = mkstate(funds, rules, wallet=400_000)
    first = tick(s, NOW)
    seen = {a.id for a in first.actions} | {p.id for p in first.proposals}
    assert first.actions
    second = tick(first.state.model_copy(update={"wallet_balance": 400_000}), NOW, seen=seen)
    assert not second.actions and not second.proposals


# ---------- Simulator ----------


def test_initial_balances_hand_computed():
    """1tr, không có cửa sổ: ví đệm 100k → Quỹ Nhà giữ 300k → 600k còn lại chia như một khoản
    thu bình thường (không chuẩn hóa): chi 300k, sl 150k, nha 150k."""
    plan = Plan(summary="", expected_monthly_income=0, funds=[
        FundPlanItem(fund=fund("nha", FundType.BILLS), reason=""),
        FundPlanItem(fund=fund("chi", FundType.SPENDING), reason=""),
        FundPlanItem(fund=fund("sl", FundType.SAVING), reason="")],
        rules=[WalletFloat(target=100_000, top_up_from="chi"),
               BillReserve(fund_id="nha", name="Trọ", amount=300_000, day_of_month=5),
               OnIncomeSplit(allocations={"chi": 0.5, "sl": 0.25, "nha": 0.25})])
    assert initial_balances(1_000_000, plan) == {"nha": 450_000, "chi": 300_000, "sl": 150_000,
                                                 WALLET_ID: 100_000}


def test_initial_balances_only_bills_due_before_first_income():
    """Cửa sổ 1/10–30/10, lương về 3/10. Trọ hạn ngày 2 (trước lương) được giữ trước; điện hạn
    ngày 20 (sau lương) để quy tắc chia tiền lo. Phần còn lại chia 0.5/0.25/0.25, lẻ về ví."""
    start = date(2026, 10, 1)
    plan = Plan(summary="", expected_monthly_income=0, funds=[
        FundPlanItem(fund=fund("nha", FundType.BILLS), reason=""),
        FundPlanItem(fund=fund("chi", FundType.SPENDING), reason=""),
        FundPlanItem(fund=fund("sl", FundType.SAVING), reason="")],
        rules=[WalletFloat(target=100_000, top_up_from="chi"),
               BillReserve(fund_id="nha", name="Trọ", amount=300_000, day_of_month=2),
               BillReserve(fund_id="nha", name="Điện", amount=2_000_000, day_of_month=20),
               OnIncomeSplit(allocations={"chi": 0.5, "sl": 0.25, "nha": 0.2})])
    txs = [tx("l", 5_000_000, "in", "Cty", "Lương", day=date(2026, 10, 3))]
    got = initial_balances(1_000_000, plan, start, txs, start + timedelta(days=29))
    assert got == {"nha": 300_000 + 120_000, "chi": 300_000, "sl": 150_000, WALLET_ID: 130_000}
    assert sum(got.values()) == 1_000_000
    # Không có khoản thu trong cửa sổ → giữ mọi hóa đơn đến hạn trong cửa sổ.
    none = initial_balances(3_000_000, plan, start, [], start + timedelta(days=29))
    assert none["nha"] >= 2_300_000


def test_simulate_small_case_hand_computed():
    """3 ngày, đầu kỳ 300k: ví đệm 100k, 200k chia như khoản thu (0.5/0.3) → Ăn uống 100k,
    Dự phòng 60k, 40k lẻ ở ví.
    Ngày 1: GrabFood 50k (Quỹ trả) → Ăn uống 50k; tối quét 40k dư sang Sinh lời.
    Ngày 2: lương 1tr → Ăn uống +500k, Dự phòng +300k; 200k dư trong ví quét sang Sinh lời.
    Ngày 3: GrabFood 700k → Quỹ 550k + ví 150k (low_balance) → ví −50k (shortfall).
    Baseline = 300k + 1tr − 750k = 550k = kế hoạch."""
    d1 = date(2026, 10, 1)
    plan = Plan(summary="", expected_monthly_income=1_000_000, funds=[
        FundPlanItem(fund=FOOD, reason=""),
        FundPlanItem(fund=fund("dp", FundType.BUFFER, target=1_000_000), reason=""),
        FundPlanItem(fund=fund("sl", FundType.SAVING), reason="")],
        rules=[WalletFloat(target=100_000, top_up_from="an-uong"),
               OnIncomeSplit(min_income=500_000, allocations={"an-uong": 0.5, "dp": 0.3}),
               SweepLeftover(to_fund="sl", period="daily", keep_in_wallet=100_000)])
    txs = [tx("a", 50_000, day=d1), tx("b", 1_000_000, "in", "Cty", "Lương", day=d1 + timedelta(1)),
           tx("c", 700_000, day=d1 + timedelta(2))]
    res = simulate(plan, txs, d1, d1 + timedelta(days=2), 300_000)
    assert res.balances["an-uong"] == [50_000, 550_000, 0]
    assert res.balances["dp"] == [60_000, 360_000, 360_000]
    assert res.balances["sl"] == [40_000, 240_000, 240_000]
    assert res.balances[WALLET_ID] == [100_000, 100_000, -50_000]
    assert res.baseline_end_balance == res.plan_end_balance == 550_000
    assert res.set_aside == 540_000  # 300k vào Dự phòng + 240k quét sang Sinh lời
    kinds = [e.kind for e in res.events]
    assert kinds.count("low_balance") == 1 and kinds.count("shortfall") == 1


def _plan_for(persona: str) -> Plan:
    path = FIXTURES / persona / "plan.json"
    if path.exists():
        return Plan.model_validate(json.loads(path.read_text(encoding="utf-8")))
    # freelancer chưa có kế hoạch mẫu: kế hoạch dựng tay, thu nhập dồn cục → chia theo %.
    funds = [
        fund("nha", FundType.BILLS, categories=[Category.HOUSING, Category.BILLS,
                                                Category.SUBSCRIPTION, Category.HEALTH]),
        fund("chi-tieu", FundType.SPENDING, categories=[Category.FOOD, Category.TRANSPORT]),
        fund("vui-choi", FundType.SPENDING, categories=[Category.ENTERTAINMENT,
                                                        Category.SHOPPING]),
        fund("do-dung", FundType.SPENDING, categories=[Category.PERSONAL_CARE]),
        fund("du-phong", FundType.BUFFER, target=20_000_000),
        fund("sinh-loi", FundType.SAVING, interest_on=True),
    ]
    return Plan(summary="", expected_monthly_income=20_000_000,
                funds=[FundPlanItem(fund=f, reason="") for f in funds],
                rules=[RepayFirst(),
                       OnIncomeSplit(min_income=1_000_000, allocations={
                           "nha": 0.35, "chi-tieu": 0.3, "vui-choi": 0.1, "do-dung": 0.05,
                           "du-phong": 0.15, "sinh-loi": 0.05}),
                       BillReserve(fund_id="nha", name="Tiền nhà", amount=5_500_000,
                                   day_of_month=1),
                       RestockReserve(fund_id="do-dung", name="Đồ dùng cá nhân (Hasaki)",
                                      expected_amount=539_000, next_date=date(2026, 12, 8),
                                      interval_days=50),
                       WalletFloat(target=150_000, top_up_from="chi-tieu"),
                       SweepLeftover(to_fund="sinh-loi", period="daily", keep_in_wallet=150_000)])


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong", "freelancer"])
def test_simulation_conserves_money_for_all_personas(persona):
    today = date(2026, 11, 2)
    txs = persona_transactions(persona)
    start, end = simulation_window(today)
    total0 = start_total(persona_start(persona), [t for t in txs if t.date <= today], start)
    plan = _plan_for(persona)
    res = simulate(plan, txs, start, end, total0)
    window = [t for t in txs if start <= t.date <= end]
    assert len(res.days) == 30 and res.days[0] == start and res.days[-1] == end
    # không bỏ qua khoản chi nào
    assert sum(e.kind == "payment" for e in res.events) == sum(
        t.direction == Direction.OUT for t in window)
    net = sum(t.amount if t.direction == Direction.IN else -t.amount for t in window)
    assert res.baseline_end_balance == total0 + net
    assert res.plan_end_balance == res.baseline_end_balance
    assert res.plan_end_balance == sum(s[-1] for s in res.balances.values())
    for fid, series in res.balances.items():
        assert len(series) == 30
        if fid != WALLET_ID:
            assert min(series) >= 0, fid
    shortfall_days = [e.date for e in res.events if e.kind == "shortfall"]
    assert len(shortfall_days) == len(set(shortfall_days))  # tối đa 1 lần/ngày
    for day, w in zip(res.days, res.balances[WALLET_ID], strict=True):
        if w < 0:
            assert any(d <= day for d in shortfall_days)
    if persona != "sinhvien":
        # Bình tháng 10 chỉ có ~4,1tr tiền về, ít hơn tiền ăn + tiền trọ: bù tiền ăn rồi Quỹ Nhà
        # trước (fill_to) nên không còn gì để dành; người khác vẫn để dành được.
        assert res.set_aside > 0
    assert set(res.coverage) == {i.fund.id for i in plan.funds}
    # ngày tổng tiền khớp baseline từng ngày (bảo toàn theo ngày, không chỉ cuối kỳ)
    running = total0
    for i, day in enumerate(res.days):
        running += sum(t.amount if t.direction == Direction.IN else -t.amount
                       for t in window if t.date == day)
        assert sum(s[i] for s in res.balances.values()) == running


# ---------- API ----------


def _seeded(persona: str, **update) -> dict[str, str]:
    session = str(uuid.uuid4())
    state = UserState.model_validate(
        json.loads((FIXTURES / persona / "state.json").read_text(encoding="utf-8")))
    get_store().save_state(state.model_copy(update={"user_id": f"{persona}:{session}", **update}))
    return {"X-Demo-Session": session}


def test_api_simulate_with_body_plan_and_default():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = _plan_for("sinhvien").model_dump(mode="json")
    r = client.post("/api/users/sinhvien/simulate", json={"plan": plan}, headers=h)
    assert r.status_code == 200
    sim = SimulationResult.model_validate(r.json())
    assert sim.plan_end_balance == sim.baseline_end_balance
    # baseline cuối kỳ = tổng tiền hiện tại (chưa có giao dịch hôm nay)
    assert sim.baseline_end_balance == persona_start("sinhvien")
    assert client.post("/api/users/sinhvien/simulate", headers=h).status_code == 200
    assert client.post("/api/users/freelancer/simulate", headers=h).status_code == 422


def test_api_tick_applies_and_is_idempotent():
    h = _seeded("sinhvien", wallet_balance=20_000)
    r = client.post("/api/users/sinhvien/tick", json={"phase": "morning"}, headers=h)
    assert r.status_code == 200
    res = TickResult.model_validate(r.json())
    assert res.state.wallet_balance == 100_000  # ví đệm: nạp 80k từ Quỹ Chi tiêu
    assert [a.action for a in res.actions] == ["wallet_float"]
    state = client.get("/api/users/sinhvien/state", headers=h).json()
    assert state["wallet_balance"] == 100_000
    again = TickResult.model_validate(
        client.post("/api/users/sinhvien/tick", headers=h).json())
    assert not again.actions or all(a.action != "wallet_float" for a in again.actions)
    third = TickResult.model_validate(client.post("/api/users/sinhvien/tick", headers=h).json())
    assert not third.actions and not third.proposals
    assert client.post("/api/users/khongco/tick").status_code == 404


# ---------- Sửa lỗi review B3 ----------


def test_empty_category_fund_still_reports_low_balance():
    """Quỹ Ăn uống 0đ: GrabFood 45k do ví trả hết, vẫn phải báo low_balance ở Quỹ Ăn uống."""
    s = mkstate([FOOD], [], wallet=100_000)
    r = run_day(s, MON, [tx("o1", 45_000)], phase="morning")
    pay = next(e for e in r.events if e.kind == "payment")
    low = next(e for e in r.events if e.kind == "low_balance")
    assert pay.fund_id == "an-uong"
    assert (low.fund_id, low.amount) == ("an-uong", 45_000)
    assert r.state.wallet_balance == 55_000
    # Không có Quỹ cho danh mục → không có Quỹ dự định → không low_balance.
    r2 = run_day(mkstate([], [], wallet=100_000), MON, [tx("o1", 45_000)], phase="morning")
    assert not [e for e in r2.events if e.kind == "low_balance"]


def test_restock_cycle_moves_even_when_fund_is_empty():
    rule = RestockReserve(fund_id="do-dung", name="Đồ dùng (Watsons)", expected_amount=500_000,
                          next_date=date(2026, 11, 7), interval_days=31)
    funds = [fund("do-dung", FundType.SPENDING, 0, categories=[Category.PERSONAL_CARE])]
    buy = tx("w1", 480_000, merchant="Watsons", desc="Watsons", channel=PaymentChannel.CONFIRM)
    r = run_day(mkstate(funds, [rule], wallet=600_000), MON, [buy], phase="morning")
    assert r.state.rules[0].next_date == MON + timedelta(days=31)
    assert any(e.kind == "low_balance" and e.fund_id == "do-dung" for e in r.events)


def test_bill_reserve_ask_first_no_double_count_and_no_daily_reask():
    """Quỹ Nhà 2,5tr, cần 2,8tr, ví 300k (giữ 200k). Hỏi trước: Lời dặn chuyển 100k từ ví +
    Lời dặn "còn thiếu" đúng 200k (không phải 300k). Ví 600k: chỉ 1 Lời dặn 300k, không có
    "còn thiếu". Hôm sau không hỏi lại."""
    funds = [fund("nha", FundType.BILLS, 2_500_000)]
    rules = [BillReserve(fund_id="nha", name="Tiền trọ", amount=2_800_000, day_of_month=5),
             WalletFloat(target=200_000, top_up_from="nha")]
    ask = AutonomySettings()
    r = run_day(mkstate(funds, rules, wallet=300_000, autonomy=ask), MON, phase="evening")
    wallet_p = next(p for p in r.proposals if p.payload.get("from_fund") == WALLET_ID)
    short_p = next(p for p in r.proposals if p.payload.get("from_fund") is None)
    assert wallet_p.id == "p-bill-nha-20261105-wallet"
    assert wallet_p.payload["amount"] == 100_000
    assert short_p.payload["amount"] == 200_000
    assert bal(r.state, "nha") == 2_500_000  # chưa duyệt thì chưa chuyển

    r2 = run_day(mkstate(funds, rules, wallet=600_000, autonomy=ask), MON, phase="evening")
    [p] = r2.proposals
    assert p.payload["amount"] == 300_000

    seen = {p.id for p in r.proposals}
    tue = MON + timedelta(days=1)
    r3 = run_day(mkstate(funds, rules, wallet=300_000, autonomy=ask, today=tue), tue,
                 seen=seen, phase="evening")
    assert not r3.proposals


def test_tick_rolls_restock_cycle_and_keeps_it():
    """Lần tới 1/10 đã quá hạn nhắc: /tick ngày 2/11 đẩy sang 1/11 (cộng 31 ngày); có lần mua thật
    20/10 thì neo theo đó → 20/11."""
    rule = RestockReserve(fund_id="do-dung", name="Đồ dùng (Watsons)", expected_amount=500_000,
                          next_date=date(2026, 10, 1), interval_days=31)
    funds = [fund("do-dung", FundType.SPENDING, 500_000, categories=[Category.PERSONAL_CARE])]
    s = mkstate(funds, [rule], autonomy=AutonomySettings())
    sales = [{"date": date(2026, 11, 11), "name": "Sale 11.11"}]
    r = tick(s, NOW, sales=sales, phase="morning")
    assert r.state.rules[0].next_date == date(2026, 11, 1)
    assert [p.kind for p in r.proposals] == ["restock_reminder"]  # nhắc lại cho chu kỳ mới
    buy = tx("w0", 490_000, merchant="Watsons", desc="Watsons", day=date(2026, 10, 20),
             channel=PaymentChannel.CONFIRM)
    r2 = tick(s, NOW, sales=sales, phase="evening", history=[buy])
    assert r2.state.rules[0].next_date == date(2026, 11, 20)


def test_api_tick_saves_rolled_restock_rule():
    h = _seeded("sinhvien")
    state = client.get("/api/users/sinhvien/state", headers=h).json()
    old = UserState.model_validate(state)
    fid = next(f.id for f in old.funds if f.type == FundType.SPENDING)
    rule = RestockReserve(fund_id=fid, name="Đồ dùng (Watsons)", expected_amount=500_000,
                          next_date=old.today - timedelta(days=40), interval_days=30)
    get_store().save_state(old.model_copy(update={"rules": [*old.rules, rule]}))
    r = client.post("/api/users/sinhvien/tick", json={"phase": "morning"}, headers=h)
    assert r.status_code == 200
    saved = UserState.model_validate(client.get("/api/users/sinhvien/state", headers=h).json())
    nxt = next(x for x in saved.rules if isinstance(x, RestockReserve)).next_date
    assert old.today <= nxt + timedelta(days=5)


def test_simulate_uses_user_routing_overrides():
    d1 = date(2026, 10, 1)
    fun = fund("vui-choi", FundType.SPENDING, categories=[Category.SHOPPING])
    plan = Plan(summary="", expected_monthly_income=0, funds=[
        FundPlanItem(fund=FOOD, reason=""), FundPlanItem(fund=fun, reason=""),
        FundPlanItem(fund=fund("dp", FundType.BUFFER), reason="")],
        rules=[OnIncomeSplit(allocations={"an-uong": 0.5, "vui-choi": 0.5})])
    txs = [tx("m", 100_000, merchant="GrabMart", desc="GrabMart - tạp hóa", day=d1)]
    plain = simulate(plan, txs, d1, d1, 400_000)
    learned = simulate(plan, txs, d1, d1, 400_000,
                       overrides=[RoutingOverride(match="grabmart", fund_id="vui-choi")])
    assert next(e for e in plain.events if e.kind == "payment").fund_id == "an-uong"
    assert next(e for e in learned.events if e.kind == "payment").fund_id == "vui-choi"
    assert learned.balances["vui-choi"] == [100_000]


def test_coverage_window_never_empty_and_no_rhythm_uses_daily_average():
    shop = fund("vui-choi", FundType.SPENDING, 0, categories=[Category.SHOPPING])
    # Lần có tiền tiếp theo = chính ngày bắt đầu → vẫn tính nhu cầu cho ít nhất 1 ngày.
    daily = {Category.SHOPPING: 30_000}
    assert fund_coverage(shop, [], [], MON, MON, daily) == 0.0
    funded = shop.model_copy(update={"balance": 60_000})
    assert fund_coverage(funded, [], [], MON, MON + timedelta(days=4), daily) == 0.5  # 4 × 30k
    # Không có lịch sử, Quỹ trống: không báo "Ổn" giả.
    assert fund_status(fund_coverage(shop, [], [], MON, MON + timedelta(days=4))) == "tight"
    avg = category_daily_average(
        [tx("s", 900_000, merchant="Shopee", desc="Shopee", day=MON - timedelta(days=1))], MON)
    assert avg[Category.SHOPPING] == 10_000  # 900k / 90 ngày


def test_simulate_coverage_next_income_must_be_after_start():
    d1 = date(2026, 10, 1)
    plan = Plan(summary="", expected_monthly_income=0, funds=[
        FundPlanItem(fund=FOOD, reason=""), FundPlanItem(fund=fund("dp", FundType.BUFFER),
                                                         reason="")],
        rules=[OnIncomeSplit(allocations={"an-uong": 1.0})])
    txs = [tx("a", 300_000, day=d1)]
    res = simulate(plan, txs, d1, d1, 300_000, next_income=d1 + timedelta(days=1))
    assert res.coverage["an-uong"] == 0.0  # Quỹ trống, không phải 10.0


def test_api_simulate_rejects_invalid_plan():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    good = _plan_for("sinhvien").model_dump(mode="json")
    bad_id = json.loads(json.dumps(good))
    bad_id["funds"][0]["fund"]["id"] = "vi"
    r = client.post("/api/users/sinhvien/simulate", json={"plan": bad_id}, headers=h)
    assert r.status_code == 422 and any("vi" in e for e in r.json()["detail"])
    dup = json.loads(json.dumps(good))
    dup["funds"][1]["fund"]["id"] = dup["funds"][0]["fund"]["id"]
    assert client.post("/api/users/sinhvien/simulate", json={"plan": dup},
                       headers=h).status_code == 422
    over = json.loads(json.dumps(good))
    split = next(x for x in over["rules"] if x["type"] == "on_income_split")
    split["allocations"] = {k: 0.9 for k in split["allocations"]}
    r = client.post("/api/users/sinhvien/simulate", json={"plan": over}, headers=h)
    assert r.status_code == 422 and any("allocations" in e for e in r.json()["detail"])


def test_api_simulate_after_clock_rewind_counts_all_stored_transactions():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    rewound = date(2026, 10, 25)
    assert client.post("/api/users/sinhvien/clock", json={"date": rewound.isoformat()},
                       headers=h).status_code == 200
    state = UserState.model_validate(client.get("/api/users/sinhvien/state", headers=h).json())
    current = total(state)
    plan = _plan_for("sinhvien").model_dump(mode="json")
    r = client.post("/api/users/sinhvien/simulate", json={"plan": plan}, headers=h)
    assert r.status_code == 200
    sim = SimulationResult.model_validate(r.json())
    end = sim.days[-1]
    assert end == rewound - timedelta(days=1)
    after = sum(t.amount if t.direction == Direction.IN else -t.amount
                for t in persona_transactions("sinhvien") if t.date > end)
    assert after != 0
    assert sim.baseline_end_balance == current - after
    assert sim.plan_end_balance == sim.baseline_end_balance
