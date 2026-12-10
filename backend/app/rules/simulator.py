"""Mô phỏng "nếu áp dụng kế hoạch từ tháng trước" (spec rule-engine).

Chạy lại 30 ngày lịch sử gần nhất qua rule engine (`engine.run_day`, mọi việc coi như đã cho phép
tự làm). Nguyên tắc bảo toàn tiền (giống scripts/build_sim_fixtures.py):
- quy tắc chỉ CHUYỂN tiền giữa ví và các Quỹ, không tạo ra tiền, không bỏ qua khoản chi nào;
- `plan_end_balance == baseline_end_balance` (baseline = không có quy tắc, mọi tiền ở ví; không mô
  phỏng lãi Sinh lời);
- Quỹ không bao giờ âm; Quỹ thiếu thì ví trả phần còn lại (`low_balance`); ví âm thì `shortfall`.
Lợi ích của kế hoạch thể hiện ở `set_aside`, hóa đơn luôn đủ (không có `low_balance` ở Quỹ Nhà) và
độ phủ cuối kỳ theo nhịp chi thật.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta

from app.models import (
    WALLET_ID,
    BillReserve,
    Direction,
    FundType,
    OnIncomeSplit,
    PaymentChannel,
    Plan,
    RoutingOverride,
    SimulationResult,
    SpendingRhythm,
    Transaction,
    UserState,
    WalletFloat,
)
from app.rules.engine import (
    FULL_AUTO,
    NeedBasis,
    category_daily_average,
    fund_coverage,
    next_due,
    run_day,
    split_income,
)

SIM_DAYS = 30
DEFAULT_INCOME_GAP = 30  # không biết lần có tiền kế tiếp thì coi như 30 ngày nữa


def simulation_window(today: date, days: int = SIM_DAYS) -> tuple[date, date]:
    """`days` ngày tính tới hôm qua (hôm nay còn dở dang)."""
    end = today - timedelta(days=1)
    return end - timedelta(days=days - 1), end


def _net(tx: Transaction) -> int:
    if tx.channel == PaymentChannel.CASH:  # tiền mặt ngoài MoMo: không đổi số dư trong app
        return 0
    return tx.amount if tx.direction == Direction.IN else -tx.amount


def start_total(current_total: int, transactions: list[Transaction], start: date) -> int:
    """Tổng tiền sáng ngày `start` = tổng hiện tại − dòng tiền ròng của MỌI giao dịch đã lưu có ngày
    ≥ `start` (kể cả sau "hôm nay" khi đồng hồ demo bị lùi: số dư hiện tại đã gồm chúng); ≥ 0."""
    net = sum(_net(t) for t in transactions if t.date >= start)
    return max(0, current_total - net)


def _first_income(transactions: list[Transaction], start: date, end: date) -> date | None:
    return min((t.date for t in transactions
                if t.direction == Direction.IN and start <= t.date <= end), default=None)


def initial_balances(total: int, plan: Plan, start: date | None = None,
                     transactions: list[Transaction] = (), end: date | None = None
                     ) -> dict[str, int]:
    """Chia `total` lúc đầu kỳ như ngoài đời: ví đệm → Quỹ Nhà & Hóa đơn giữ trước các hóa đơn đến
    hạn TRƯỚC khoản thu đầu tiên trong cửa sổ [start, end] (không có khoản thu → mọi hóa đơn đến
    hạn trong cửa sổ; không có `start` → cả tháng) → phần còn lại chia theo `on_income_split` như
    một khoản thu bình thường (bù `fill_to` trước, không chuẩn hóa) → phần lẻ / không chia về ví.
    Tổng luôn bằng `total`."""
    bal = {item.fund.id: 0 for item in plan.funds}
    rest = total
    float_target = max((r.target for r in plan.rules if isinstance(r, WalletFloat)), default=0)
    bal[WALLET_ID] = min(rest, float_target)
    rest -= bal[WALLET_ID]
    funds = {item.fund.id: item.fund for item in plan.funds}
    if start is not None:
        last = end or start + timedelta(days=SIM_DAYS - 1)
        income = _first_income(list(transactions), start, last)
        cutoff = income or last + timedelta(days=1)
    for r in plan.rules:
        f = funds.get(getattr(r, "fund_id", None) or "")
        if not isinstance(r, BillReserve) or f is None or f.type != FundType.BILLS or f.ai_locked:
            continue
        if start is not None and next_due(start, r.day_of_month, strictly_after=False) >= cutoff:
            continue  # đến hạn sau khoản thu đầu tiên: để quy tắc chia tiền lo
        got = min(r.amount, rest)
        bal[f.id] += got
        rest -= got
    split = next((r for r in plan.rules if isinstance(r, OnIncomeSplit) and r.expires_on is None),
                 next((r for r in plan.rules if isinstance(r, OnIncomeSplit)), None))
    if split and rest > 0:
        def usable(fid: str) -> bool:
            return fid in funds and not funds[fid].ai_locked

        for fid, part in split_income(rest, split, bal, usable).items():
            bal[fid] += part
            rest -= part
    bal[WALLET_ID] += rest
    return bal


def simulate(
    plan: Plan,
    transactions: list[Transaction],
    start: date,
    end: date,
    total_at_start: int,
    rhythms: list[SpendingRhythm] | None = None,
    next_income: date | None = None,
    user_id: str = "sim",
    overrides: list[RoutingOverride] | None = None,
) -> SimulationResult:
    """Phát lại giao dịch trong [start, end] với kế hoạch `plan`.

    `rhythms`, `next_income` (lần có tiền đầu tiên SAU `end`) dùng cho độ phủ cuối kỳ; danh mục
    không có nhịp chi dùng chi trung bình/ngày từ lịch sử ≤ `end`.
    `overrides`: RoutingOverride của user (trừ đúng Quỹ như ngoài đời).
    """
    txs = sorted((t for t in transactions if start <= t.date <= end
                  and t.channel != PaymentChannel.CASH), key=lambda t: t.date)
    bal = initial_balances(total_at_start, plan, start, txs, end)
    funds = [item.fund.model_copy(update={"balance": bal[item.fund.id]}) for item in plan.funds]
    state = UserState(user_id=user_id, today=start, funds=funds, wallet_balance=bal[WALLET_ID],
                      rules=plan.rules, autonomy=FULL_AUTO, plan_approved=True,
                      overrides=list(overrides or []))
    days: list[date] = []
    series: dict[str, list[int]] = {f.id: [] for f in funds} | {WALLET_ID: []}
    events = []
    set_aside = 0
    seen: set[str] = set()  # id việc đã làm / Lời dặn đã tạo, để không cảnh báo lặp qua các ngày
    # Gom tiền dư khi có lương cần mức cần của Quỹ chi tiêu: nhịp chi + chi trung bình trước kỳ.
    basis = (NeedBasis(rhythms or [], category_daily_average(
        [t for t in transactions if t.date < start], start - timedelta(days=1)))
        if any(r.type == "sweep_surplus" for r in plan.rules) else None)
    day = start
    while day <= end:
        res = run_day(state, day, [t for t in txs if t.date == day],
                      now=datetime.combine(day, time(7)), seen=seen, basis=basis)
        seen |= {a.id for a in res.actions} | {p.id for p in res.proposals}
        state = res.state
        events += res.events
        set_aside += res.set_aside
        days.append(day)
        for f in state.funds:
            series[f.id].append(f.balance)
        series[WALLET_ID].append(state.wallet_balance)
        day += timedelta(days=1)

    baseline = total_at_start + sum(_net(t) for t in txs)
    plan_end = state.wallet_balance + sum(f.balance for f in state.funds)
    if plan_end != baseline or any(f.balance < 0 for f in state.funds):
        raise RuntimeError(f"Mô phỏng lệch tiền: {plan_end} != {baseline}")  # lỗi lập trình

    after = end + timedelta(days=1)
    # Khoản thu đầu tiên SAU ngày bắt đầu tính độ phủ → cửa sổ nhu cầu không bao giờ rỗng.
    nxt = next_income if next_income and next_income > after else (
        after + timedelta(days=DEFAULT_INCOME_GAP))
    daily = category_daily_average([t for t in transactions if t.date <= end], end)
    coverage = {f.id: fund_coverage(f, state.rules, rhythms or [], after, nxt, daily)
                for f in state.funds}
    return SimulationResult(
        days=days, balances=series, events=events, baseline_end_balance=baseline,
        plan_end_balance=plan_end, set_aside=set_aside, coverage=coverage,
    )


__all__ = ["SIM_DAYS", "initial_balances", "simulate", "simulation_window", "start_total"]
