"""Duyệt kế hoạch: tạo Quỹ + quy tắc vào UserState và chia tiền trong ví (thuần, deterministic).

Bảo toàn tiền: tiền chỉ chuyển từ ví vào các Quỹ mới, tổng (ví + Quỹ) không đổi. `balance` trong
kế hoạch gửi lên bị bỏ qua. Ví giữ lại mức ví đệm. Cửa sổ giữ trước = min(khoản thu chắc chắn kế
tiếp, hôm nay + 14 ngày): không có khoản thu chắc chắn thì không giữ trước cả tháng hóa đơn mà bỏ
đói các Quỹ chi tiêu. Phần còn lại chia theo thứ tự:
1. chi thiết yếu (Ăn uống, Di chuyển) của các Quỹ chi tiêu theo nhịp chi thật tới hết cửa sổ
   (hôm trước ngày cuối cửa sổ); thiếu tiền thì chia theo tỉ lệ nhu cầu;
2. đủ tiền các `bill_reserve` đến hạn trong cửa sổ (tính cả ngày cuối); hóa đơn đến hạn sau
   khoản thu chắc chắn nhưng trong 14 ngày thì giữ phần khoản thu đó chưa lấp kịp (`bill_holds`);
3. lấp Quỹ có `restock_reserve` tới `expected_amount` nếu Momchi sẽ nhắc mua (next_date −
   remind_days_before) trong cửa sổ — tiền lương chưa về kịp để dành;
4. phần còn lại chia theo `on_income_split` chính.
Mọi khoản làm tròn xuống nghìn đồng, giới hạn trong tổng tiền; phần lẻ và phần % chưa chia ở lại
ví (quy tắc quét phần dư lo sau).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

from app.analyzer.analyze import analyze
from app.analyzer.patterns import expected_spend
from app.identity import is_account, persona_id
from app.models import (
    ActionLog,
    AutonomySettings,
    BillReserve,
    Category,
    FundType,
    Plan,
    RestockReserve,
    SpendingRhythm,
    Transaction,
    UserState,
    WalletFloat,
)
from app.planner.fallback import approx_vnd
from app.planner.validator import main_split, structural_errors
from app.rules.engine import income_credit, next_unpaid_due
from app.rules.rescue import CERTAIN, pending_income
from app.store.personas import persona_transactions

ROUND = 1_000
HOLD_DAYS = 14  # cửa sổ giữ trước tối đa khi duyệt kế hoạch
ESSENTIAL = (Category.FOOD, Category.TRANSPORT)


class PlanInvalid(ValueError):
    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


class PlanAlreadyApproved(ValueError):
    pass


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _floor(v: int) -> int:
    return max(0, v) // ROUND * ROUND


def _ceil(v: int) -> int:
    return -(-max(0, v) // ROUND) * ROUND


def hold_until(today: date, next_income: date) -> date:
    """Ngày cuối cửa sổ giữ trước: khoản thu chắc chắn kế tiếp, nhưng không quá hôm nay + 14."""
    return max(today, min(next_income, today + timedelta(days=HOLD_DAYS)))


def essential_needs(plan: Plan, rhythms: list[SpendingRhythm], today: date,
                    until: date) -> dict[str, int]:
    """fund_id → chi thiết yếu (Ăn uống, Di chuyển) dự kiến trong [today, until − 1] theo nhịp chi
    thật (làm tròn lên nghìn). Chỉ Quỹ chi tiêu không có `restock_reserve`; mỗi danh mục tính cho
    Quỹ đầu tiên chứa nó."""
    end = max(until - timedelta(days=1), today)
    by_cat = {r.category: r for r in rhythms if r.category in ESSENTIAL}
    restock_ids = {r.fund_id for r in plan.rules if isinstance(r, RestockReserve)}
    seen: set[Category] = set()
    out: dict[str, int] = {}
    for item in plan.funds:
        f = item.fund
        if f.type != FundType.SPENDING or f.id in restock_ids:
            continue
        cats = [c for c in f.categories if c in by_cat and c not in seen]
        seen.update(cats)
        need = _ceil(sum(expected_spend(by_cat[c], today, end) for c in cats))
        if need:
            out[f.id] = need
    return out


def bill_holds(plan: Plan, today: date, until: date,
               incomes: list[tuple[date, int]] | None,
               history: list[Transaction] | None = None,
               next_income: date | None = None) -> list[tuple[date, str, int]]:
    """(hạn sớm nhất, fund_id, số cần giữ ngay) cho từng Quỹ có `bill_reserve`.

    Hóa đơn đến hạn trong cửa sổ (≤ `until`) giữ đủ. `incomes` (khoản thu CHẮC CHẮN: ngày, số
    tiền) không None thì xét thêm hóa đơn tới hôm nay + 14: chỉ giữ phần mà các khoản thu chắc
    chắn về TRƯỚC hạn (chia theo `on_income_split`) không lấp kịp. VD tiền trọ 5/11 2,8tr, mẹ
    chuyển 4,5tr hôm nay, 45% vào Quỹ Nhà → giữ ngay 775k. `history`: kỳ đã trả (kể cả trả sớm,
    trả hôm nay) thì xét kỳ sau. `next_income`: xét cả hóa đơn tới ngày khoản thu chắc chắn kế
    tiếp (Quỹ hóa đơn không nhận % phần dư nữa nên hóa đơn trước kỳ lương phải giữ ngay, VD duyệt
    15/11, gym 1/12, lương 5/12)."""
    horizon = today + timedelta(days=HOLD_DAYS) if incomes is not None else until
    if next_income is not None and any(d == next_income for d, _ in incomes or []):
        # Chỉ khi đó là ngày của một khoản thu CHẮC CHẮN thật (không phải "hôm nay + 30" khi
        # không có khoản nào chắc): không thì giữ trước cả tiền nhà tháng sau, Quỹ ăn bị đói.
        horizon = max(horizon, next_income)
    bills = [r for r in plan.rules if isinstance(r, BillReserve)]
    by_fund: dict[str, list[tuple[date, int]]] = {}
    for r in plan.rules:
        if isinstance(r, BillReserve):
            due = next_unpaid_due(r, today, history or [], strictly_after=False, siblings=bills)
            if due <= max(until, horizon):
                by_fund.setdefault(r.fund_id, []).append((due, r.amount))
    out = []
    for fid, bills in by_fund.items():
        bills.sort()
        cum = hold = 0
        for due, amount in bills:
            cum += amount
            # Phần các khoản thu về trước hạn sẽ chia vào Quỹ (bù fill_to một lần rồi chia %,
            # như engine). Quỹ coi như 0đ: phần giữ ngay không vượt mức bù nên vẫn lên đủ mức.
            credit = income_credit(plan.rules, fid, {}, incomes or [], due, lambda _fid: True)
            hold = max(hold, cum - credit)
        if hold > 0:
            out.append((bills[0][0], fid, hold))
    return sorted(out)


@dataclass
class SplitSteps:
    """Chi tiết từng bước của `distribute` (để giải thích, không dùng để tính lại)."""

    until: date | None = None
    needs: dict[str, int] = field(default_factory=dict)  # bước 1: nhu cầu chi thiết yếu
    essential: dict[str, int] = field(default_factory=dict)  # bước 1: số đã chuyển
    bill_need: dict[str, int] = field(default_factory=dict)  # bước 2: cần giữ cho hóa đơn
    bills: dict[str, int] = field(default_factory=dict)  # bước 2: đã giữ cho hóa đơn
    restocks: dict[str, int] = field(default_factory=dict)  # bước 3: đồ dùng sắp mua
    wants: dict[str, int] = field(default_factory=dict)  # bước 4a: Quỹ chi tiêu khác tới kỳ thu
    buffer: dict[str, int] = field(default_factory=dict)  # bước 4b: bù Dự phòng tới mục tiêu


def _distribute(plan: Plan, pool: int, today: date | None, next_income: date | None,
                rhythms: list[SpendingRhythm] | None, incomes: list[tuple[date, int]] | None,
                history: list[Transaction] | None, exact: bool = False,
                ) -> tuple[dict[str, int], SplitSteps]:
    """`exact` (tài khoản thật): mỗi Quỹ nhận đúng số nó cần tới kỳ thu nhập, phần dư vào Dự phòng
    rồi các Quỹ để dành (bước 4). Không `exact` (khách, demo): phần dư chia theo tỉ lệ chia lương
    như trước."""
    keep = next((r.target for r in plan.rules if isinstance(r, WalletFloat)), 0)
    available = max(0, pool - keep)
    ids = {i.fund.id for i in plan.funds}
    out = dict.fromkeys(ids, 0)
    steps = SplitSteps()
    left = available
    if today is not None and next_income is not None:
        until = hold_until(today, next_income)
        steps.until = until
        # 1. Chi thiết yếu tới hết cửa sổ; thiếu tiền thì chia theo tỉ lệ nhu cầu.
        needs = {f: n for f, n in essential_needs(plan, rhythms or [], today, until).items()
                 if f in ids}
        steps.needs = dict(needs)
        want = sum(needs.values())
        for fid, need in needs.items():
            out[fid] += need if want <= left else _floor(need * left // want)
            steps.essential[fid] = out[fid]
        left -= sum(out.values())
        # 2. Hóa đơn đến hạn trong cửa sổ.
        for _, fid, hold in bill_holds(plan, today, until, incomes, history, next_income):
            if fid in ids:
                got = _floor(min(hold, left))
                out[fid] += got
                steps.bill_need[fid] = steps.bill_need.get(fid, 0) + hold
                steps.bills[fid] = steps.bills.get(fid, 0) + got
                left -= got
        # 3. Đồ dùng Momchi sẽ nhắc mua trong cửa sổ.
        restocks = sorted((r for r in plan.rules
                           if isinstance(r, RestockReserve) and r.fund_id in ids),
                          key=lambda r: r.next_date)
        for r in restocks:
            if r.next_date >= today and r.next_date - timedelta(days=r.remind_days_before) <= until:
                got = _floor(min(r.expected_amount - out[r.fund_id], left))
                out[r.fund_id] += got
                steps.restocks[r.fund_id] = steps.restocks.get(r.fund_id, 0) + got
                left -= got
    split = main_split(plan)
    alloc = dict(split.allocations) if split else {}
    if exact and steps.until is not None:
        # 4. Quỹ chi hằng ngày đã nhận đúng số cần tới kỳ thu nhập (bước 1); lương kỳ tới chia tiếp.
        # 4a. Quỹ chi tiêu khác (Vui chơi...): phần của nó theo tỉ lệ chia lương, tính tới kỳ thu
        # nhập (tỉ lệ × phần thu nhập được chia theo % × số ngày / 30).
        days = max(0, (steps.until - today).days)
        base = max(0, plan.expected_monthly_income - sum(split.fill_to.values())) if split else 0
        spend_ids = {i.fund.id for i in plan.funds if i.fund.type == FundType.SPENDING}
        for fid in sorted(spend_ids - set(steps.needs), key=lambda f: -alloc.get(f, 0)):
            want = _floor(round(base * alloc.get(fid, 0) * days / 30))
            got = _floor(min(want, left))
            if got:
                out[fid] += got
                steps.wants[fid] = got
                left -= got
        # 4b. Phần dư là tiền để dành sẵn có: bù Quỹ Dự phòng tới mục tiêu trước.
        for item in plan.funds:
            f = item.fund
            if f.type == FundType.BUFFER and f.target and left > 0:
                got = _floor(min(max(0, f.target - out[f.id]), left))
                out[f.id] += got
                steps.buffer[f.id] = got
                left -= got
        # 4c. Còn lại: chia theo tỉ lệ giữa các Quỹ không phải chi tiêu (Dự phòng, Mục tiêu...),
        # không có thì vào Dự phòng.
        alloc = {fid: a for fid, a in alloc.items() if fid not in spend_ids}
        total = sum(alloc.values())
        if total > 0:
            alloc = {fid: a / total for fid, a in alloc.items()}
        else:
            buffers = [i.fund.id for i in plan.funds if i.fund.type == FundType.BUFFER]
            alloc = {buffers[0]: 1.0} if buffers else {}
    for fid in ids:
        out[fid] += int(left * alloc.get(fid, 0)) // ROUND * ROUND
    assert sum(out.values()) <= available  # tổng tỉ lệ ≤ 1 (đã kiểm tra / chuẩn hóa)
    return {i.fund.id: out[i.fund.id] for i in plan.funds}, steps


def distribute(plan: Plan, pool: int, today: date | None = None,
               next_income: date | None = None,
               rhythms: list[SpendingRhythm] | None = None,
               incomes: list[tuple[date, int]] | None = None,
               history: list[Transaction] | None = None) -> dict[str, int]:
    """fund_id → số tiền chuyển từ ví vào Quỹ lúc duyệt. `next_income`: ngày khoản thu CHẮC CHẮN
    kế tiếp (analyzer, hoặc hôm nay + 30 nếu không có); `rhythms`: nhịp chi để giữ trước chi
    thiết yếu; `incomes`: các khoản thu chắc chắn sắp về (xem `bill_holds`). `today` hoặc
    `next_income` là None thì chỉ chia theo tỉ lệ."""
    return _distribute(plan, pool, today, next_income, rhythms, incomes, history)[0]


def history_inputs(transactions: list[Transaction], today: date
                   ) -> tuple[list[SpendingRhythm], list[tuple[date, int]]]:
    """Nhịp chi + khoản thu chắc chắn sắp về (chưa về) từ lịch sử ≤ today, đúng như analyzer.
    Phân loại LLM đã cache theo merchant (route duyệt vừa chạy analyzer)."""
    txs = [t for t in transactions if t.date <= today]
    if not txs:
        return [], []
    analysis = pending_income(analyze(txs, today), txs, today)
    incomes = [(i.date, i.amount) for i in analysis.upcoming_income
               if i.date >= today and i.certainty >= CERTAIN]
    return analysis.rhythms, incomes


@dataclass
class InitialSplit:
    """Tiền trong ví chia vào Quỹ lúc duyệt (`moves`) + dữ liệu để giải thích (`split_notes`)."""

    moves: dict[str, int]
    steps: SplitSteps
    today: date
    next_income: date | None
    incomes: list[tuple[date, int]] | None
    history: list[Transaction]


def check_approvable(state: UserState, plan: Plan) -> None:
    """PlanAlreadyApproved nếu đã duyệt / đã có Quỹ; PlanInvalid nếu sai cấu trúc."""
    if state.plan_approved or state.funds:
        raise PlanAlreadyApproved("Kế hoạch đã được duyệt. Đặt lại demo để lập kế hoạch mới.")
    errors = structural_errors(plan)
    if errors:
        raise PlanInvalid(errors)


def initial_split(state: UserState, plan: Plan, next_income: date | None = None,
                  transactions: list[Transaction] | None = None) -> InitialSplit:
    """Cách chia tiền trong ví vào các Quỹ khi duyệt (thuần, không đổi state). Duyệt và xem trước
    (`POST /plan/split-preview`) cùng gọi hàm này nên số xem trước đúng bằng số duyệt chuyển.
    `transactions` None thì dùng lịch sử persona (dữ liệu chỉ đọc đóng gói cùng code)."""
    pool = max(0, state.wallet_balance)
    rhythms: list[SpendingRhythm] = []
    incomes: list[tuple[date, int]] | None = None
    if next_income is not None:
        if transactions is None:
            # Tài khoản thật không có persona: route luôn truyền `transactions` (store.history).
            pid = persona_id(state.user_id)
            try:
                transactions = persona_transactions(pid) if pid else []
            except KeyError:
                transactions = []
        rhythms, incomes = history_inputs(transactions, state.today)
    history = [t for t in transactions or [] if t.date <= state.today]
    moves, steps = _distribute(plan, pool, state.today, next_income, rhythms, incomes, history,
                               exact=is_account(state.user_id))
    return InitialSplit(moves, steps, state.today, next_income, incomes, history)


def initial_moves(state: UserState, plan: Plan, next_income: date | None = None,
                  transactions: list[Transaction] | None = None) -> dict[str, int]:
    """fund_id → số tiền chuyển từ ví vào Quỹ khi duyệt (xem `initial_split`)."""
    return initial_split(state, plan, next_income, transactions).moves


def _dm(d: date) -> str:
    return f"{d.day}/{d.month}"


def _bill_source(plan: Plan, fid: str, amount: int, due: date,
                 incomes: list[tuple[date, int]] | None) -> date | None:
    """Ngày khoản thu chắc chắn (trước hạn) một mình đưa Quỹ lên đủ `amount`: các khoản về trước
    ngày đó không góp gì vào Quỹ, tính cả ngày đó thì đủ (như engine, `income_credit`). Không có
    ngày nào như vậy (VD phải cộng nhiều khoản) thì None: không ghi câu nào."""
    def credit(before: date) -> int:
        return income_credit(plan.rules, fid, {}, incomes or [], before, lambda _: True)

    for d in sorted({d for d, _ in incomes or [] if d < due}):
        if credit(d + timedelta(days=1)) >= amount:
            return d if credit(d) == 0 else None
    return None


def split_notes(plan: Plan, split: InitialSplit) -> dict[str, str]:
    """Câu ngắn giải thích số chuyển của từng Quỹ, chỉ khi đúng chắc theo các bước của
    `distribute`; Quỹ nhận theo % phần còn lại thì không có câu."""
    notes: dict[str, str] = {}
    steps, moves = split.steps, split.moves
    ids = set(moves)
    # Bước 1: đủ chi thiết yếu tới hết cửa sổ.
    if steps.until is not None:
        for fid, need in steps.needs.items():
            if steps.essential.get(fid, 0) >= need:
                notes[fid] = ("Đủ chi hôm nay." if steps.until <= split.today
                              else f"Đủ chi tới {_dm(steps.until)}.")
    # Bước 2: hóa đơn (kỳ chưa trả sớm nhất của mỗi Quỹ).
    bills = [r for r in plan.rules if isinstance(r, BillReserve)]
    first: dict[str, tuple[date, BillReserve]] = {}
    for r in bills:
        if r.fund_id not in ids:
            continue
        due = next_unpaid_due(r, split.today, split.history, strictly_after=False, siblings=bills)
        if r.fund_id not in first or due < first[r.fund_id][0]:
            first[r.fund_id] = (due, r)
    for fid, (due, r) in first.items():
        if fid in notes:
            continue
        need, held = steps.bill_need.get(fid, 0), steps.bills.get(fid, 0)
        if need >= r.amount and held >= need:
            # Giữ đủ cả số cần (không trông vào khoản thu nào): ít nhất đủ hóa đơn sớm nhất.
            one = sum(1 for b in bills if b.fund_id == fid) == 1
            notes[fid] = (f"{r.name} {_dm(due)}: đã giữ đủ." if one
                          else "Giữ đủ cho hóa đơn sắp tới.")
        elif moves[fid] == 0:
            # Không giữ gì: một khoản thu chắc chắn về trước hạn tự lấp đủ hóa đơn.
            src = _bill_source(plan, fid, r.amount, due, split.incomes)
            if src is not None:
                notes[fid] = f"{r.name} {_dm(due)} sẽ lấy từ khoản về ngày {_dm(src)}."
    # Bước 3: đồ dùng sắp mua.
    for r in plan.rules:
        if (isinstance(r, RestockReserve) and r.fund_id in ids and r.fund_id not in notes
                and steps.restocks.get(r.fund_id, 0) > 0
                and moves[r.fund_id] >= r.expected_amount):
            notes[r.fund_id] = f"{r.name}: đủ mua khoảng {_dm(r.next_date)}."
    # Bước 4 (tài khoản thật): Dự phòng nhận tiền dư sau khi các Quỹ đã đủ số cần tới kỳ thu nhập.
    for fid, got in steps.buffer.items():
        if fid not in notes and got > 0 and steps.until is not None:
            notes[fid] = (f"Tiền dư sau khi các Quỹ đủ chi tới {_dm(steps.until)}, "
                          "Momchi để dành ở đây.")
    return notes


def approve_plan(
    state: UserState, plan: Plan, now: datetime, autonomy: AutonomySettings | None = None,
    new_id: Callable[[str], str] = _new_id, next_income: date | None = None,
    transactions: list[Transaction] | None = None,
) -> tuple[UserState, ActionLog]:
    """PlanInvalid nếu sai cấu trúc; PlanAlreadyApproved nếu đã duyệt / đã có Quỹ.
    `next_income`: ngày khoản thu chắc chắn kế tiếp (analyzer), để giữ đủ chi thiết yếu, hóa đơn
    / đồ dùng đến hạn trong cửa sổ (xem `hold_until`). `transactions`: lịch sử để học nhịp chi và
    khoản thu chắc chắn; None thì dùng lịch sử persona (dữ liệu chỉ đọc đóng gói cùng code)."""
    check_approvable(state, plan)
    moved = initial_moves(state, plan, next_income, transactions)
    funds = [i.fund.model_copy(update={"balance": moved[i.fund.id]}) for i in plan.funds]
    total = sum(moved.values())
    new_state = state.model_copy(update={
        "funds": funds, "rules": list(plan.rules),
        "wallet_balance": state.wallet_balance - total, "plan_approved": True,
        "expected_monthly_income": plan.expected_monthly_income,
        "autonomy": autonomy or state.autonomy,
    })
    action = ActionLog(
        id=new_id("a"), at=now, action="create_fund",
        description=(f"Tạo {len(funds)} Quỹ theo kế hoạch bạn duyệt, chuyển {approx_vnd(total)} "
                     "từ ví vào các Quỹ"),
        reason="Bạn đã duyệt kế hoạch Quỹ.",
        payload={"funds": moved, "wallet_after": new_state.wallet_balance},
    )
    return new_state, action
