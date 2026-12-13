"""Rule engine: áp dụng 8 loại quy tắc Quỹ lên UserState theo từng ngày (spec rule-engine).

Một ngày có 3 pha:
- **sáng**: `wallet_float` (nạp ví lên mức đệm từ `top_up_from`) → `daily_allowance` → nhắc
  `restock_reserve` (Lời dặn `restock_reminder`).
- **trong ngày**: từng giao dịch. Khoản thu vào ví → `repay_first` (hoàn khoản ứng hạn gần nhất) →
  `sweep_surplus` (gom phần vượt mức cần của các Quỹ chi tiêu về Quỹ để dành) →
  `on_income_split` trên phần còn lại. Khoản chi → `route_payment` trừ đúng Quỹ, Quỹ thiếu thì ví
  chịu (`low_balance`), ví âm thì `shortfall` (tối đa 1 lần/ngày). Không bỏ qua khoản chi nào.
- **tối**: `bill_reserve` → `goal_contribution` → `restock_reserve` (góp tuần) → `sweep_leftover`
  (mỗi ngày / tối chủ nhật / tối ngày cuối tháng).

Cổng quyền `_Run.gate`: trước MỖI hành động gọi `AutonomySettings.level_for(action)`.
Mức `auto_notify` và số tiền ≤ `max_auto_amount` (việc trong `UNCAPPED_AUTO` không tính hạn mức)
→ làm + ghi ActionLog (hoàn tác 24h); ngược lại
→ Lời dặn `transfer`. Hành động trong `NEVER_AUTO` luôn là Lời dặn. Quỹ `ai_locked` không bao giờ
bị chạm; không lấy tiền tự động từ Quỹ Nhà & Hóa đơn / Mục tiêu / Dự phòng.

Id ActionLog/Proposal xác định theo ngày + quy tắc (`a-<key>` / `p-<key>`) → truyền `seen` (id đã có
trong store) để chạy lại cùng ngày không làm hai lần.

Tiền chỉ chuyển giữa ví và các Quỹ: tổng sau = tổng trước + thu − chi. Thuần, deterministic.
"""

from __future__ import annotations

import calendar
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Literal, get_args

from app.analyzer.patterns import expected_spend, restock_reminder, weekly_saving_for
from app.models import (
    NEVER_AUTO,
    UNCAPPED_AUTO,
    WALLET_ID,
    ActionLog,
    ActionType,
    AutonomyLevel,
    AutonomySettings,
    BillReserve,
    Category,
    DailyAllowance,
    Direction,
    Fund,
    FundType,
    GoalContribution,
    InternalAdvance,
    OnIncomeSplit,
    PaymentChannel,
    Proposal,
    RepayFirst,
    RestockCycle,
    RestockReserve,
    Rule,
    SimEvent,
    SpendingRhythm,
    SweepLeftover,
    SweepSurplus,
    Transaction,
    UserState,
    WalletFloat,
)
from app.rules.payment import UNDO_WINDOW, vnd
from app.rules.routing import classify, route_payment

# "none": chỉ áp giao dịch truyền vào (VD người dùng tự ghi khoản thu), không chạy sáng / tối.
Phase = Literal["morning", "evening", "all", "none"]
FundStatus = Literal["ok", "watch", "tight"]

SET_ASIDE_TYPES = frozenset({FundType.SAVING, FundType.BUFFER, FundType.GOAL})
# Momchi không bao giờ tự rút tiền từ các loại Quỹ này (chỉ qua "Cần tiền gấp" + user duyệt).
PROTECTED_SOURCE_TYPES = frozenset({FundType.BILLS, FundType.GOAL, FundType.BUFFER})
WEEKLY_CONTRIB_WEEKDAY = 0  # góp tuần (Mục tiêu, Đồ dùng): tối thứ 2
WEEKLY_SWEEP_WEEKDAY = 6  # quét phần dư theo tuần: tối chủ nhật
REMIND_MAX_LATE_DAYS = 5  # nhắc đồ dùng tới tối đa 5 ngày sau ngày dự kiến hết
NO_NEED_COVERAGE = 10.0  # SimulationResult.coverage: không có nhu cầu (JSON không có inf)

# Gom tiền dư khi có lương dùng chung quyền với "cất tiền thừa".
ACTION_OF = {"on_income_split": "income_split", "repay_first": "repay_advance",
             "sweep_surplus": "sweep_leftover"}
NEED_GAP_DAYS = 30  # không biết lần có tiền kế tiếp thì coi như 30 ngày nữa (như simulator)


@dataclass(frozen=True)
class NeedBasis:
    """Dữ liệu để ước mức cần của Quỹ chi tiêu (như độ phủ): nhịp chi của analyzer + chi trung
    bình/ngày theo danh mục. Không có thì `sweep_surplus` chỉ gom Quỹ có `restock_reserve`."""

    rhythms: list[SpendingRhythm] = field(default_factory=list)
    daily_by_category: dict[Category, int] = field(default_factory=dict)

# Simulator: mọi việc coi như user đã cho Momchi tự làm, không giới hạn số tiền.
FULL_AUTO = AutonomySettings(
    per_action={a: AutonomyLevel.AUTO_NOTIFY for a in get_args(ActionType)},
    max_auto_amount=10**15,
)


def done_sentence(description: str) -> str:
    """Việc đã làm đọc như một lời kể: "Cất 1k tiền thừa …" → "Đã cất 1k tiền thừa …." (Lời dặn còn
    chờ giữ nguyên câu hỏi "Cất 1k …?"). Gọi lại trên câu đã có "Đã" thì giữ nguyên."""
    text = description.strip().rstrip("?.!").strip()
    if not text:
        return text
    if not text.startswith("Đã "):
        text = f"Đã {text[0].lower()}{text[1:]}"
    return f"{text}."


@dataclass
class DayResult:
    state: UserState
    actions: list[ActionLog] = field(default_factory=list)
    proposals: list[Proposal] = field(default_factory=list)
    events: list[SimEvent] = field(default_factory=list)
    set_aside: int = 0  # tiền đã chuyển vào Quỹ Dự phòng / Sinh lời / Mục tiêu
    # id Lời dặn hóa đơn (p-bill-…) còn đúng sau lượt kiểm tra tối nay; None = chưa kiểm tra.
    # Lời dặn p-bill-… đang chờ mà không có ở đây thì đã hết cần (đủ tiền / đã trả / qua hạn).
    bill_active: set[str] | None = None


def round_down(amount: int, step: int = 1_000) -> int:
    return amount - amount % step


def split_income(base: int, split: OnIncomeSplit, bal: dict[str, int],
                 usable: Callable[[str], bool]) -> dict[str, int]:
    """Phần của mỗi Quỹ từ khoản `base`: bù `fill_to` trước (theo thứ tự, tới mức sàn), phần còn
    lại chia theo `allocations`. Làm tròn xuống bội 1.000đ; tổng ≤ `base` (phần lẻ ở lại ví).
    `fill_to` rỗng → đúng như chia % cũ."""
    out: dict[str, int] = {}
    rest = base
    for fid, floor in split.fill_to.items():
        if not usable(fid):
            continue
        got = min(rest, round_down(max(0, floor - bal.get(fid, 0))))
        if got > 0:
            out[fid] = got
            rest -= got
    for fid, ratio in split.allocations.items():
        part = round_down(int(rest * ratio)) if usable(fid) and ratio > 0 else 0
        if part > 0:
            out[fid] = out.get(fid, 0) + part
    return out


def is_active(rule: Rule, day: date) -> bool:
    """Bỏ qua quy tắc tạm thời đã hết hạn (`expires_on < hôm nay`)."""
    expires = getattr(rule, "expires_on", None)
    return expires is None or expires >= day


def next_due(day: date, day_of_month: int, strictly_after: bool = True) -> date:
    """Lần đến hạn kế tiếp của khoản hằng tháng (ngày 31 ở tháng 30 ngày → ngày cuối tháng)."""
    y, m = day.year, day.month
    for _ in range(3):
        due = date(y, m, min(day_of_month, calendar.monthrange(y, m)[1]))
        if due > day or (due == day and not strictly_after):
            return due
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    raise AssertionError("unreachable")


PAID_AMOUNT_TOL = 0.25  # khớp tên: số tiền ±25% (tiền điện dao động)
PAID_FUND_TOL = 0.10  # chỉ khớp Quỹ (không khớp tên): ±10% và phải là hóa đơn gần số tiền nhất


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.casefold()).strip()


def _prev_due(due: date, day_of_month: int) -> date:
    y, m = (due.year - 1, 12) if due.month == 1 else (due.year, due.month - 1)
    return date(y, m, min(day_of_month, calendar.monthrange(y, m)[1]))


def bill_paid(rule: BillReserve, due: date, today: date, history: Iterable[Transaction],
              siblings: Iterable[BillReserve] = ()) -> bool:
    """Hóa đơn kỳ `due` đã trả chưa: có khoản chi (≤ hôm nay, sau điểm giữa kỳ trước và kỳ này,
    nên khoản trả trễ của kỳ trước không bị tính nhầm) khớp tên (tên quy tắc ⊂ người nhận/nội
    dung hoặc ngược lại, số tiền ±25%), hoặc trừ từ đúng Quỹ với số tiền ±10% mà không hóa đơn
    nào khác của Quỹ gần số tiền hơn (gym 500k không bị coi là tiền điện 527k).
    VD "Tiền nhà" khớp "Chủ nhà anh Tuấn — Tiền nhà"; "Gửi Mẹ" khớp "Mẹ"."""
    name = _norm(rule.name)
    prev = _prev_due(due, rule.day_of_month)
    start = prev + (due - prev) // 2 + timedelta(days=1)
    others = [r for r in siblings if r.fund_id == rule.fund_id and r is not rule
              and r.name != rule.name]
    for t in history:
        if t.direction != Direction.OUT or not start <= t.date <= today:
            continue
        diff = abs(t.amount - rule.amount)
        merchant = _norm(t.merchant)
        text = f"{merchant} {_norm(t.raw_desc)}"
        named = name in text or bool(merchant and merchant in name)
        if named and diff <= PAID_AMOUNT_TOL * rule.amount:
            return True
        if (t.fund_id == rule.fund_id and diff <= PAID_FUND_TOL * rule.amount
                and all(abs(t.amount - o.amount) > diff for o in others)):
            return True
    return False


def next_unpaid_due(rule: BillReserve, day: date, history: Iterable[Transaction],
                    strictly_after: bool = True, siblings: Iterable[BillReserve] = ()) -> date:
    """Hạn kế tiếp của hóa đơn mà chưa trả (kỳ đã trả sớm thì nhảy sang kỳ sau)."""
    due = next_due(day, rule.day_of_month, strictly_after)
    if bill_paid(rule, due, day, list(history), list(siblings)):
        due = next_due(due, rule.day_of_month)
    return due


def income_credit(rules: list[Rule], fund_id: str, bal: dict[str, int],
                  incomes: Iterable[tuple[date, int]], before: date,
                  usable: Callable[[str], bool], after: date | None = None,
                  advances: Iterable[InternalAdvance] = ()) -> int:
    """Tiền các khoản thu CHẮC CHẮN về trong (`after`, `before`) sẽ vào Quỹ `fund_id`, đúng như
    engine: hoàn khoản ứng trước (repay_first; phần hoàn cho chính Quỹ cũng tính), rồi
    `split_income` (bù `fill_to` tới mức rồi chia %), tính dần theo số dư dự kiến.
    `after` = hôm nay ở lượt kiểm tra tối: khoản dự kiến về hôm nay mà tới tối chưa về thì không
    tính nữa (lương trễ → vẫn kịp cảnh báo trước hạn)."""
    proj = dict(bal)
    repay = any(isinstance(r, RepayFirst) for r in rules)
    owed = [[a.from_fund, a.amount - a.repaid]
            for a in sorted(advances, key=lambda a: (a.repay_by, a.id)) if usable(a.from_fund)]
    got = 0
    for d, amount in sorted(incomes):
        if d >= before or (after is not None and d <= after):
            continue
        left = amount
        if repay:
            for item in owed:
                pay = min(item[1], left)
                if pay <= 0:
                    continue
                item[1] -= pay
                left -= pay
                proj[item[0]] = proj.get(item[0], 0) + pay
                if item[0] == fund_id:
                    got += pay
        splits = [(i, r) for i, r in enumerate(rules) if isinstance(r, OnIncomeSplit)
                  and is_active(r, d) and amount >= r.min_income]
        if not splits or left <= 0:
            continue
        _, split = min(splits, key=lambda p: (p[1].expires_on is None, p[0]))
        shares = split_income(left, split, proj, usable)
        for fid, part in shares.items():
            proj[fid] = proj.get(fid, 0) + part
        got += shares.get(fund_id, 0)
    return got


def _pending_into(p: Proposal, fund_id: str) -> int:
    """Tiền một Lời dặn chuyển tiền đang chờ sẽ đưa từ ví vào Quỹ `fund_id` khi duyệt."""
    if p.kind != "transfer":
        return 0
    moves = p.payload.get("moves") or [p.payload]
    return sum(int(m.get("amount") or 0) for m in moves
               if m.get("from_fund") == WALLET_ID and m.get("to_fund") == fund_id)


def _wallet_amount(p: Proposal) -> int:
    """Tiền ví một Lời dặn chuyển tiền đang chờ sẽ lấy khi duyệt."""
    if p.kind != "transfer":
        return 0
    moves = p.payload.get("moves") or [p.payload]
    return sum(int(m.get("amount") or 0) for m in moves if m.get("from_fund") == WALLET_ID)


def restock_merchant(rule: RestockReserve) -> str:
    """"Đồ dùng cá nhân (Hasaki)" → "Hasaki"."""
    m = re.search(r"\(([^)]+)\)", rule.name)
    return m.group(1).strip() if m else rule.name


def restock_cycle(rule: RestockReserve, amount: int | None = None) -> RestockCycle:
    return RestockCycle(
        merchant=restock_merchant(rule), category=Category.PERSONAL_CARE,
        interval_days=rule.interval_days,
        typical_amount=rule.expected_amount if amount is None else amount,
        last_date=rule.next_date - timedelta(days=rule.interval_days),
        next_date=rule.next_date, occurrences=3, confidence=1.0,
    )


class _Run:
    """Bản sao làm việc cho một lượt chạy engine."""

    def __init__(self, state: UserState, now: datetime, seen: Iterable[str] = (),
                 sales: list[dict] | None = None, history: Iterable[Transaction] = (),
                 pending: Iterable[Proposal] = (), incomes: Iterable[tuple[date, int]] = (),
                 basis: NeedBasis | None = None):
        self.base = state
        self.basis = basis
        self.history = list(history)
        self.incomes = list(incomes)
        self.pending = [p for p in pending if p.status == "pending"]
        self.pending_wallet = {p.id: _wallet_amount(p) for p in self.pending}
        self.bill_active: set[str] | None = None
        self.order = [f.id for f in state.funds]
        self.funds = {f.id: f for f in state.funds}
        self.bal = {f.id: f.balance for f in state.funds}
        self.wallet = state.wallet_balance
        self.rules: list[Rule] = list(state.rules)
        self.advances: list[InternalAdvance] = [a.model_copy() for a in state.advances]
        self.autonomy = state.autonomy
        self.now = now
        self.seen = set(seen)
        self.sales = sales
        # Tiền ví đã hứa cho Lời dặn đang chờ (cả các lượt trước, VD chia lương chờ duyệt) và
        # trong lượt này: sweep / bù hóa đơn không lấy phần này.
        # Tiền đã gom về ví cho khoản sắp chi (WalletHold) cũng là tiền đã hứa: không ai lấy.
        self.reserved = sum(self.pending_wallet.values()) + state.held
        self.actions: list[ActionLog] = []
        self.proposals: list[Proposal] = []
        self.events: list[SimEvent] = []
        self.set_aside = 0
        self.shortfall_days: set[date] = set()

    # ---------- tiện ích ----------

    def name(self, fid: str) -> str:
        return "ví" if fid == WALLET_ID else self.funds[fid].name

    def balance(self, fid: str) -> int:
        return self.wallet if fid == WALLET_ID else self.bal[fid]

    def usable(self, fid: str | None, as_source: bool = False) -> bool:
        f = self.funds.get(fid) if fid else None
        if f is None or f.ai_locked:
            return False
        if as_source and f.locked_on(self.now.date()):
            return False  # khóa để dành: tiền chỉ vào, không ra
        return not (as_source and f.type in PROTECTED_SOURCE_TYPES)

    def keep_in_wallet(self) -> int:
        keeps = [r.target for r in self.rules if isinstance(r, WalletFloat)]
        keeps += [r.keep_in_wallet for r in self.rules if isinstance(r, SweepLeftover)]
        return max(keeps, default=0)

    def free_wallet(self) -> int:
        return max(0, self.wallet - self.keep_in_wallet() - self.reserved)

    def _move(self, src: str, dst: str, amount: int) -> None:
        if src == WALLET_ID:
            self.wallet -= amount
        else:
            self.bal[src] -= amount
        if dst == WALLET_ID:
            self.wallet += amount
        else:
            self.bal[dst] += amount
            src_aside = src != WALLET_ID and self.funds[src].type in SET_ASIDE_TYPES
            if self.funds[dst].type in SET_ASIDE_TYPES and not src_aside:
                self.set_aside += amount

    def event(self, day: date, kind: str, fund_id: str, amount: int, note: str = "") -> None:
        self.events.append(SimEvent(date=day, kind=kind, fund_id=fund_id, amount=amount, note=note))

    # ---------- cổng quyền ----------

    def is_auto(self, rule_type: str, total: int) -> bool:
        action = ACTION_OF.get(rule_type, rule_type)
        return (action not in NEVER_AUTO
                and self.autonomy.level_for(action) == AutonomyLevel.AUTO_NOTIFY
                and (action in UNCAPPED_AUTO or total <= self.autonomy.max_auto_amount))

    def gate(self, day: date, key: str, rule_type: str, moves: list[tuple[str, str, int]],
             description: str, reason: str, if_not: str) -> bool:
        """Làm (True) hoặc tạo Lời dặn (False). Đã làm / đã đề xuất trước đó → bỏ qua (False).

        Lời dặn có id theo ngày còn mang `payload.key` (quy tắc + nơi chuyển): key đó nằm trong
        `seen` (người dùng vừa bỏ qua, xem `proposals.snoozed_keys`) thì không hỏi lại. Lời dặn
        hóa đơn có id theo hạn nên không lặp, không snooze để không che mất nhắc thiếu tiền."""
        moves = [m for m in moves if m[2] > 0]
        aid, pid = f"a-{key}", f"p-{key}"
        if not moves or aid in self.seen or pid in self.seen:
            return False
        action = ACTION_OF.get(rule_type, rule_type)
        total = sum(m[2] for m in moves)
        auto = self.is_auto(rule_type, total)
        snooze_key = (f"engine:{rule_type}:" + ",".join(f"{s}>{d}" for s, d, _ in moves)
                      if key.startswith(f"{day:%Y%m%d}-") else None)
        if not auto and snooze_key in self.seen:
            return False
        self.seen.update({aid, pid})
        payload = ({"from_fund": moves[0][0], "to_fund": moves[0][1], "amount": total}
                   if len(moves) == 1 else
                   {"moves": [{"from_fund": s, "to_fund": d, "amount": a} for s, d, a in moves],
                    "amount": total})
        payload |= {"rule_type": rule_type, "date": day.isoformat()}
        if not auto:
            self.reserved += sum(a for s, _, a in moves if s == WALLET_ID)
            # `why` = lý do không kèm câu hỏi: lúc duyệt, Nhật ký ghi lại lý do này, không ghi "…?".
            asked = payload | {"why": reason} | ({"key": snooze_key} if snooze_key else {})
            self.proposals.append(Proposal(id=pid, kind="transfer", payload=asked,
                                           reason=f"{description}? {reason}".strip(),
                                           if_not=if_not))
            return False
        for src, dst, amount in moves:
            self._move(src, dst, amount)
            fid = dst if dst != WALLET_ID else src
            self.event(day, action, fid, amount, f"{self.name(src)} → {self.name(dst)}")
        self.actions.append(ActionLog(
            id=aid, at=self.now, action=action, description=done_sentence(description),
            reason=reason, rule_type=rule_type, undo_until=self.now + UNDO_WINDOW, payload=payload,
        ))
        return True

    # ---------- sáng ----------

    def roll_restock(self, day: date) -> None:
        """Đẩy chu kỳ `restock_reserve` sang kỳ sau khi đã quá hạn nhắc: neo theo lần mua thật gần
        nhất (≤ hôm nay) ở danh mục của Quỹ nếu có, rồi cộng `interval_days` cho tới khi
        `day ≤ next_date + REMIND_MAX_LATE_DAYS`. Rule mới nằm trong `self.rules` (được lưu)."""
        for i, r in enumerate(self.rules):
            if not isinstance(r, RestockReserve) or r.fund_id not in self.funds:
                continue
            nxt = r.next_date
            last = self.last_purchase(r, day)
            if last is not None and last + timedelta(days=r.interval_days) > nxt:
                nxt = last + timedelta(days=r.interval_days)
            while day > nxt + timedelta(days=REMIND_MAX_LATE_DAYS):
                nxt += timedelta(days=r.interval_days)
            if nxt != r.next_date:
                self.rules[i] = r.model_copy(update={"next_date": nxt})

    def last_purchase(self, rule: RestockReserve, day: date) -> date | None:
        cats = set(self.funds[rule.fund_id].categories) or {Category.PERSONAL_CARE}
        dates = [t.date for t in self.history
                 if t.direction == Direction.OUT and t.date <= day
                 and classify(t)[0] in cats and 2 * t.amount >= rule.expected_amount]
        return max(dates, default=None)

    def morning(self, day: date) -> None:
        stamp = f"{day:%Y%m%d}"
        self.roll_restock(day)
        for idx, r in enumerate(self.rules):
            if isinstance(r, WalletFloat) and self.usable(r.top_up_from, as_source=True):
                need = r.target - (self.wallet - self.base.held)
                got = min(need, self.bal[r.top_up_from])
                if got > 0:
                    src = self.name(r.top_up_from)
                    self.gate(day, f"{stamp}-{idx}-{r.type}", r.type,
                              [(r.top_up_from, WALLET_ID, got)],
                              f"Nạp {vnd(got)} từ {src} về ví",
                              f"Giữ {vnd(r.target)} tiền sẵn trong ví cho Grab, Shopee… tự trừ.",
                              "Nếu không nạp, đơn tự trừ ví có thể không thành công.")
        for idx, r in enumerate(self.rules):
            if (isinstance(r, DailyAllowance) and is_active(r, day)
                    and self.usable(r.from_fund, as_source=True)):
                got = min(r.amount, self.bal[r.from_fund])
                self.gate(day, f"{stamp}-{idx}-{r.type}", r.type,
                          [(r.from_fund, WALLET_ID, got)],
                          f"Chuyển {vnd(got)} từ {self.name(r.from_fund)} về ví",
                          f"Tiền tiêu hôm nay là {vnd(r.amount)}.",
                          "Nếu không chuyển, ví chỉ còn mức tiền sẵn cho hôm nay.")
        if self.sales is not None:
            self.restock_reminders(day)

    def restock_reminders(self, day: date) -> None:
        for r in self.rules:
            if not isinstance(r, RestockReserve) or not self.usable(r.fund_id):
                continue
            if day > r.next_date + timedelta(days=REMIND_MAX_LATE_DAYS):
                continue
            pid = f"p-restock-{r.fund_id}-{r.next_date:%Y%m%d}"
            if pid in self.seen:
                continue
            info = restock_reminder(restock_cycle(r), day, self.sales or [], r.remind_days_before)
            if info is None:
                continue
            self.seen.add(pid)
            fund, have = self.funds[r.fund_id], self.bal[r.fund_id]
            enough = have >= r.expected_amount
            saved = (f"{fund.name} đã để dành đủ {vnd(r.expected_amount)}." if enough else
                     f"{fund.name} đang có {vnd(have)}/{vnd(r.expected_amount)}.")
            sale = info["sale"]
            sale_text = (f" {sale['date'].day}/{sale['date'].month} có {sale['name']}, nếu còn "
                         "dùng được thêm vài ngày thì đợi tới hôm đó nha." if sale else "")
            self.proposals.append(Proposal(
                id=pid, kind="restock_reminder",
                payload={**info, "expected_date": info["expected_date"].isoformat(),
                         "sale": ({"date": sale["date"].isoformat(), "name": sale["name"]}
                                  if sale else None),
                         "fund_id": r.fund_id, "fund_balance": have, "enough": enough},
                reason=(f"Đồ dùng ở {info['merchant']} của bạn chắc sắp hết rồi (thường "
                        f"~{r.interval_days} ngày, dự kiến {r.next_date.day}/"
                        f"{r.next_date.month}). {saved}{sale_text}"),
                if_not="Nếu chưa cần mua, Momchi để yên, khoản để dành vẫn nằm trong Quỹ.",
            ))

    # ---------- trong ngày ----------

    def income(self, tx: Transaction) -> None:
        day = tx.date
        self.wallet += tx.amount
        self.event(day, "income", WALLET_ID, tx.amount, tx.merchant)
        left = tx.amount
        if any(isinstance(r, RepayFirst) for r in self.rules):
            idx = next(i for i, r in enumerate(self.rules) if isinstance(r, RepayFirst))
            for adv in sorted(self.advances, key=lambda a: (a.repay_by, a.id)):
                owed = adv.amount - adv.repaid
                pay = min(owed, left, max(0, self.wallet - self.reserved))
                if pay <= 0 or not self.usable(adv.from_fund):
                    continue
                done = self.gate(
                    day, f"{tx.id}-{idx}-repay-{adv.id}", "repay_first",
                    [(WALLET_ID, adv.from_fund, pay)],
                    f"Trả lại {vnd(pay)} cho {self.name(adv.from_fund)} đã mượn",
                    f"Khoản mượn còn {vnd(owed)}, hạn {adv.repay_by.day}/{adv.repay_by.month}.",
                    f"Nếu không trả lại, {self.name(adv.from_fund)} có thể thiếu tới hạn.")
                if done:
                    adv.repaid += pay
                    left -= pay
        splits = [(i, r) for i, r in enumerate(self.rules)
                  if isinstance(r, OnIncomeSplit) and is_active(r, day)
                  and tx.amount >= r.min_income]
        # Quy tắc tạm thời (có expires_on, VD tăng % dự phòng sau sự cố) được ưu tiên.
        chosen = min(splits, key=lambda p: (p[1].expires_on is None, p[0])) if splits else None
        self.sweep_surplus(tx, chosen[1] if chosen else None)
        if chosen is None:
            return
        idx, split = chosen
        base = min(left, max(0, self.wallet - self.reserved))
        # Làm tròn xuống bội 1.000đ; phần lẻ ở lại ví (sweep_leftover xử lý).
        shares = split_income(base, split, self.bal, self.usable)
        moves = [(WALLET_ID, fid, a) for fid, a in shares.items()]
        parts = ", ".join(f"{vnd(a)} vào {self.name(d)}" for _, d, a in moves if a > 0)
        first = [self.name(f) for f in split.fill_to if f in shares]
        lead = f"bù trước cho {', '.join(first)} đủ mức cần; " if first else ""
        self.gate(day, f"{tx.id}-{idx}-{split.type}", split.type, moves,
                  f"Chia {vnd(base)} từ {tx.merchant} vào các Quỹ",
                  f"Theo kế hoạch: {lead}{parts}.",
                  "Nếu không chia, tiền nằm ở ví và có thể bị cất sang Quỹ khác lúc cất tiền thừa.")

    def need_until_next_income(self, fund: Fund, day: date) -> int | None:
        """Mức cần của Quỹ chi tiêu tới lần có tiền kế tiếp, đúng như độ phủ (`fund_need`). None =
        không ước được (chưa có dữ liệu chi, Quỹ không có danh mục): khi đó không gom Quỹ này."""
        restock = any(isinstance(r, RestockReserve) and r.fund_id == fund.id for r in self.rules)
        if not restock and (self.basis is None or not fund.categories):
            return None
        nxt = min((d for d, _ in self.incomes if d > day),
                  default=day + timedelta(days=NEED_GAP_DAYS))
        b = self.basis or NeedBasis()
        return fund_need(fund, self.rules, b.rhythms, day, nxt, b.daily_by_category, self.history)

    def sweep_surplus(self, tx: Transaction, split: OnIncomeSplit | None) -> None:
        """Có tiền về: mỗi Quỹ chi tiêu giữ lại mức cần (và mức sàn `fill_to` của lần chia này, để
        không gom ra rồi lại bù vào), phần vượt (làm tròn xuống 1.000đ) chuyển sang Quỹ để dành.
        Chỉ chuyển giữa các Quỹ: tổng không đổi. Quỹ khóa / được bảo vệ không bị lấy."""
        day = tx.date
        for idx, r in enumerate(self.rules):
            if (not isinstance(r, SweepSurplus) or tx.amount < r.min_income
                    or not self.usable(r.to_fund)):
                continue
            moves: list[tuple[str, str, int]] = []
            for fid in self.order:
                f = self.funds[fid]
                if (f.type != FundType.SPENDING or fid == r.to_fund
                        or not self.usable(fid, as_source=True)):
                    continue
                need = self.need_until_next_income(f, day)
                if need is None:
                    continue
                keep = max(need, split.fill_to.get(fid, 0) if split else 0)
                extra = round_down(self.bal[fid] - keep)
                if extra > 0:
                    moves.append((fid, r.to_fund, extra))
            total = sum(a for _, _, a in moves)
            parts = ", ".join(f"{vnd(a)} từ {self.name(s)}" for s, _, a in moves)
            self.gate(day, f"{tx.id}-{idx}-{r.type}", r.type, moves,
                      f"Gom {vnd(total)} tiền dư từ các Quỹ chi tiêu sang {self.name(r.to_fund)}",
                      f"Có {tx.merchant} về: mỗi Quỹ giữ đủ mức cần tới lần có tiền sau, phần "
                      f"dư là {parts}.",
                      "Nếu không gom, tiền dư nằm yên ở các Quỹ chi tiêu.")
            break  # một khoản thu chỉ gom một lần

    def payment(self, tx: Transaction) -> None:
        """Phát lại một khoản chi đã xảy ra: luôn trừ (ví được âm), trừ đúng Quỹ qua
        route_payment."""
        day = tx.date
        view = [self.funds[fid].model_copy(update={"balance": max(0, self.bal[fid])})
                for fid in self.order]
        d = route_payment(tx, view, self.base.overrides, self.wallet)
        for fid, amount in d.sources:
            if fid == WALLET_ID:
                self.wallet -= amount
            else:
                self.bal[fid] -= amount
        # Quỹ "dự định" độc lập với sources: Quỹ trống (0đ) không có trong sources nhưng vẫn là
        # Quỹ phải chịu khoản này → vẫn phải báo low_balance.
        intended = d.fund_id if d.fund_id in self.funds else None
        fund_src = intended or WALLET_ID
        self.event(day, "payment", fund_src, tx.amount,
                   f"{tx.merchant}: {tx.raw_desc}" if tx.raw_desc else tx.merchant)
        wallet_part = sum(a for fid, a in d.sources if fid == WALLET_ID)
        if intended and wallet_part > 0:
            self.event(day, "low_balance", intended, wallet_part,
                       f"{self.name(intended)} không đủ, ví trả phần còn lại {vnd(wallet_part)}")
        if self.wallet < 0 and day not in self.shortfall_days:
            self.shortfall_days.add(day)
            self.event(day, "shortfall", WALLET_ID, -self.wallet,
                       "Ví âm: ngoài đời Momchi sẽ gợi ý \"Cần tiền gấp\"")
        # Lần mua thật ở Quỹ có restock_reserve → chu kỳ tự cập nhật theo ngày mua.
        if fund_src != WALLET_ID:
            for i, r in enumerate(self.rules):
                if (isinstance(r, RestockReserve) and r.fund_id == fund_src
                        and 2 * tx.amount >= r.expected_amount):
                    nxt = tx.date + timedelta(days=r.interval_days)
                    self.rules[i] = r.model_copy(update={"next_date": nxt})

    # ---------- tối ----------

    def evening(self, day: date) -> None:
        stamp = f"{day:%Y%m%d}"
        self.roll_restock(day)
        self.bill_reserves(day, stamp)
        for idx, r in enumerate(self.rules):
            if not isinstance(r, GoalContribution) or not self.usable(r.fund_id):
                continue
            due = (day.weekday() == WEEKLY_CONTRIB_WEEKDAY if r.period == "weekly"
                   else day.day == 1)
            if not due:
                continue
            room = self.funds[r.fund_id].target
            room = r.amount if room is None else max(0, room - self.bal[r.fund_id])
            got = min(r.amount, room, self.free_wallet())
            self.gate(day, f"{stamp}-{idx}-{r.type}", r.type, [(WALLET_ID, r.fund_id, got)],
                      f"Góp {vnd(got)} cho {self.name(r.fund_id)}",
                      f"Lịch góp {vnd(r.amount)}/{'tuần' if r.period == 'weekly' else 'tháng'}.",
                      f"Nếu không góp, {self.name(r.fund_id)} chậm hơn lịch {vnd(got)}.")
        if day.weekday() == WEEKLY_CONTRIB_WEEKDAY:
            for idx, r in enumerate(self.rules):
                if not isinstance(r, RestockReserve) or not self.usable(r.fund_id):
                    continue
                missing = r.expected_amount - self.bal[r.fund_id]
                if missing <= 0:
                    continue
                weekly = weekly_saving_for(restock_cycle(r, missing), day)
                got = min(weekly, missing, self.free_wallet())
                self.gate(day, f"{stamp}-{idx}-{r.type}", r.type, [(WALLET_ID, r.fund_id, got)],
                          f"Để dành {vnd(got)} cho {r.name}",
                          f"Lần mua tới ~{r.next_date.day}/{r.next_date.month}, khoảng "
                          f"{vnd(r.expected_amount)}; Quỹ còn thiếu {vnd(missing)}.",
                          "Nếu không để dành, tới đợt mua sẽ phải chi một khoản lớn cùng lúc.")
        for idx, r in enumerate(self.rules):
            if not isinstance(r, SweepLeftover) or not self.usable(r.to_fund):
                continue
            if r.period == "weekly" and day.weekday() != WEEKLY_SWEEP_WEEKDAY:
                continue
            if r.period == "monthly" and day.day != calendar.monthrange(day.year, day.month)[1]:
                continue
            got = self.free_wallet()
            self.gate(day, f"{stamp}-{idx}-{r.type}", r.type, [(WALLET_ID, r.to_fund, got)],
                      f"Cất {vnd(got)} tiền thừa trong ví sang {self.name(r.to_fund)}",
                      f"Ví vẫn giữ lại {vnd(self.keep_in_wallet())} tiền sẵn cho Grab, Shopee… "
                      "tự trừ.",
                      "Nếu không cất, tiền thừa nằm yên trong ví.")

    def bill_reserves(self, day: date, stamp: str) -> None:
        """Giữ đủ tiền cho hóa đơn sắp đến hạn. Bỏ kỳ đã trả (`bill_paid`); trừ phần các khoản
        thu chắc chắn về trước hạn sẽ chia vào Quỹ (`income_credit`), như lúc duyệt kế hoạch.
        Ghi `bill_active` = Lời dặn hóa đơn còn đúng để route cho Lời dặn cũ hết hạn."""
        self.bill_active = set()
        rules = [(i, r) for i, r in enumerate(self.rules) if isinstance(r, BillReserve)]
        bills = [r for _, r in rules]
        for fid in dict.fromkeys(r.fund_id for _, r in rules):
            if not self.usable(fid):
                # Quỹ đang khóa: không kiểm tra được, giữ nguyên Lời dặn cũ (không cho hết hạn).
                self.bill_active.update(pid for pid in self.pending_wallet
                                        if pid.startswith(f"p-bill-{fid}-"))
                continue
            window = [(i, r, next_unpaid_due(r, day, self.history, siblings=bills))
                      for i, r in rules if r.fund_id == fid]
            window = [(i, r, due) for i, r, due in window
                      if (due - day).days <= r.remind_days_before]
            if not window:
                continue
            idx, first, due = min(window, key=lambda w: w[2])
            need = sum(r.amount for _, r, _ in window)
            last_due = max(w[2] for w in window)
            credit = income_credit(self.rules, fid, self.bal, self.incomes, last_due, self.usable,
                                   after=day, advances=self.advances)
            wallet_key = f"bill-{fid}-{due:%Y%m%d}-wallet"
            # Lời dặn khác đang chờ sẽ đưa tiền ví vào Quỹ (VD chia lương ở mức hỏi trước): tính
            # như đã có, không báo thiếu sai.
            coming = sum(_pending_into(p, fid) for p in self.pending if p.id != f"p-{wallet_key}")
            short = need - self.bal[fid] - credit - coming
            if short <= 0:
                continue
            names = ", ".join(r.name for _, r, _ in window)
            got = min(short, self.free_wallet())
            # Tự làm: key theo ngày (hôm sau ví có thêm tiền thì nạp tiếp). Hỏi trước: key theo hóa
            # đơn + hạn để không hỏi lại mỗi ngày.
            auto = self.is_auto(first.type, got)
            key = f"{stamp}-{idx}-{first.type}" if auto else wallet_key
            created = got > 0 and not {f"p-{key}", f"a-{key}"} & self.seen
            done = got > 0 and self.gate(
                day, key, first.type, [(WALLET_ID, fid, got)],
                f"Chuyển {vnd(got)} vào {self.name(fid)}",
                f"Giữ đủ {vnd(need)} cho {names} trước ngày {due.day}/{due.month}.",
                f"Nếu không chuyển, {self.name(fid)} sẽ thiếu {vnd(short)}.")
            # Phần đã đề xuất chuyển từ ví (Lời dặn đang chờ: vừa tạo hoặc từ trước) không tính là
            # "còn thiếu" nữa.
            if created and not done:
                pending = got
            else:
                pending = self.pending_wallet.get(f"p-{wallet_key}", 0)
            if pending:
                self.bill_active.add(f"p-{wallet_key}")
            missing = short - (got if done else 0) - pending
            if missing <= 0:
                continue
            key = f"bill-{fid}-{due:%Y%m%d}-short"
            self.bill_active.add(f"p-{key}")
            if f"p-{key}" in self.seen:
                continue
            self.seen.add(f"p-{key}")
            # Nhắc trước hạn (chưa phải thiếu thật): kind bill_reserve; thiếu thật lúc trả hóa đơn
            # mới là low_balance (payment).
            self.event(day, "bill_reserve", fid, 0,
                       f"{self.name(fid)} còn thiếu {vnd(missing)} cho {names} ngày "
                       f"{due.day}/{due.month}")
            self.proposals.append(Proposal(
                id=f"p-{key}", kind="transfer",
                payload={"from_fund": None, "to_fund": fid, "amount": missing,
                         "rule_type": first.type, "date": day.isoformat(),
                         "due": due.isoformat()},
                reason=(f"{self.name(fid)} còn thiếu {vnd(missing)} cho {names} ngày "
                        f"{due.day}/{due.month}. Bạn muốn chuyển từ Quỹ nào?"),
                if_not=(f"Nếu không chuyển, {self.name(fid)} sẽ thiếu {vnd(missing)} "
                        f"vào ngày {due.day}/{due.month}."),
            ))

    # ---------- kết quả ----------

    def result(self, today: date) -> DayResult:
        funds = [self.funds[fid].model_copy(update={"balance": self.bal[fid]})
                 for fid in self.order]
        state = self.base.model_copy(update={
            "today": today, "funds": funds, "wallet_balance": self.wallet, "rules": self.rules,
            "advances": self.advances,
        })
        return DayResult(state=state, actions=self.actions, proposals=self.proposals,
                         events=self.events, set_aside=self.set_aside,
                         bill_active=self.bill_active)


def run_day(
    state: UserState,
    day: date,
    transactions: list[Transaction] = (),
    now: datetime | None = None,
    seen: Iterable[str] = (),
    sales: list[dict] | None = None,
    phase: Phase = "all",
    history: Iterable[Transaction] = (),
    pending: Iterable[Proposal] = (),
    incomes: Iterable[tuple[date, int]] = (),
    basis: NeedBasis | None = None,
) -> DayResult:
    """Chạy một ngày: sáng → các giao dịch của ngày (theo thứ tự) → tối.

    `transactions`: giao dịch đã xảy ra trong ngày (phát lại; khoản chi luôn được trừ).
    `sales`: lịch sale để nhắc đồ dùng; None = không tạo nhắc (simulator).
    `history`: giao dịch đã có (≤ hôm nay) để neo chu kỳ restock theo lần mua thật gần nhất và
    biết hóa đơn kỳ này đã trả chưa.
    `pending`: Lời dặn đang chờ duyệt (tiền ví đã hứa cho chúng không bị quét / dùng lại).
    `incomes`: khoản thu CHẮC CHẮN sắp về (ngày, số tiền), để không báo thiếu hóa đơn khi lương
    về trước hạn sẽ bù đủ; lần có tiền kế tiếp cũng là cuối cửa sổ mức cần của `sweep_surplus`.
    `basis`: nhịp chi + chi trung bình/ngày để `sweep_surplus` ước mức cần của Quỹ chi tiêu.
    """
    run = _Run(state, now or datetime.combine(day, datetime.min.time()), seen, sales, history,
               pending, incomes, basis)
    if phase in ("morning", "all"):
        run.morning(day)
    for tx in transactions:
        if tx.channel == PaymentChannel.CASH:  # tiền mặt ngoài MoMo: chỉ ghi, không trừ Quỹ
            continue
        if tx.direction == Direction.IN:
            run.income(tx)
        else:
            run.payment(tx)
    if phase in ("evening", "all"):
        run.evening(day)
    return run.result(day)


def tick(state: UserState, now: datetime, seen: Iterable[str] = (),
         sales: list[dict] | None = None, phase: Phase = "all",
         history: Iterable[Transaction] = (), pending: Iterable[Proposal] = (),
         incomes: Iterable[tuple[date, int]] = ()) -> DayResult:
    """Chạy engine cho "hôm nay" của user (POST /tick). Khoản chi trong ngày đã được trừ lúc thanh
    toán qua /route nên không phát lại ở đây (chỉ dùng `history` để neo chu kỳ restock)."""
    return run_day(state, state.today, [], now=now, seen=seen, sales=sales or [], phase=phase,
                   history=history, pending=pending, incomes=incomes)


# ---------- Độ phủ (design.md §5) ----------


AVERAGE_DAYS = 90  # chi trung bình/ngày của danh mục: tính trên 90 ngày gần nhất


def category_daily_average(transactions: Iterable[Transaction], end: date,
                           days: int = AVERAGE_DAYS) -> dict[Category, int]:
    """Chi trung bình/ngày theo danh mục trong `days` ngày tới `end` (bỏ khoản định kỳ, chuyển
    tiền). Dùng cho Quỹ chi tiêu có danh mục mà analyzer không có nhịp chi."""
    start = end - timedelta(days=days - 1)
    sums: dict[Category, int] = {}
    for t in transactions:
        if (t.direction != Direction.OUT or t.is_recurring or not start <= t.date <= end):
            continue
        cat = classify(t)[0]
        if cat != Category.TRANSFER:
            sums[cat] = sums.get(cat, 0) + t.amount
    return {c: round(v / days) for c, v in sums.items()}


def coverage_end(today: date, next_income: date) -> date:
    """Ngày cuối cửa sổ nhu cầu: hôm trước lần có tiền kế tiếp, không bao giờ trước `today`."""
    return max(next_income - timedelta(days=1), today)


def fund_need(fund: Fund, rules: list[Rule], rhythms: list[SpendingRhythm], today: date,
              next_income: date, daily_by_category: dict[Category, int] | None = None,
              history: Iterable[Transaction] = ()) -> int:
    """Nhu cầu dự kiến của Quỹ theo nhịp chi thật (KHÔNG chia đều theo ngày).
    Danh mục không có nhịp chi → chi trung bình/ngày của danh mục đó (`daily_by_category`).
    0 = không có nhu cầu."""
    if fund.type == FundType.SPENDING:
        restock = [r for r in rules if isinstance(r, RestockReserve) and r.fund_id == fund.id]
        if restock:
            return sum(r.expected_amount for r in restock)
        end = coverage_end(today, next_income)
        days = (end - today).days + 1
        by_cat = {r.category: r for r in rhythms}
        need = 0
        for c in fund.categories:
            if c in by_cat:
                need += expected_spend(by_cat[c], today, end)
            else:
                need += (daily_by_category or {}).get(c, 0) * days
        return need
    if fund.type == FundType.BILLS:
        # Hóa đơn đến hạn TRƯỚC lần có tiền kế tiếp (design.md §5); hóa đơn sau đó do phần chia
        # từ khoản tiền về lo, không làm Quỹ "Cần vun vén" sai.
        # Kỳ đã trả (`history`, kể cả trả sớm) không tính nữa, như bill_reserves.
        end = coverage_end(today, next_income)
        bills = [r for r in rules if isinstance(r, BillReserve)]
        history = list(history)
        return sum(r.amount for r in bills if r.fund_id == fund.id
                   and next_unpaid_due(r, today, history, strictly_after=False,
                                       siblings=bills) <= end)
    if fund.type in (FundType.BUFFER, FundType.GOAL):
        return fund.target or 0
    return 0


def fund_coverage(fund: Fund, rules: list[Rule], rhythms: list[SpendingRhythm], today: date,
                  next_income: date, daily_by_category: dict[Category, int] | None = None,
                  history: Iterable[Transaction] = ()) -> float:
    need = fund_need(fund, rules, rhythms, today, next_income, daily_by_category, history)
    if need <= 0:
        # Quỹ chi tiêu có danh mục mà trống: không báo "Ổn" giả.
        if fund.type == FundType.SPENDING and fund.categories and fund.balance <= 0:
            return 0.0
        return NO_NEED_COVERAGE
    return round(min(NO_NEED_COVERAGE, max(0, fund.balance) / need), 2)


def fund_status(coverage: float) -> FundStatus:
    """Mirror `fundStatus()` ở frontend/src/lib/types.ts: ≥ 1 ok · ≥ 0.75 watch · còn lại tight."""
    if coverage >= 1:
        return "ok"
    if coverage >= 0.75:
        return "watch"
    return "tight"


__all__ = [
    "FULL_AUTO", "NO_NEED_COVERAGE", "SET_ASIDE_TYPES", "DayResult", "NeedBasis",
    "category_daily_average",
    "coverage_end", "fund_coverage", "fund_need",
    "fund_status", "is_active", "round_down", "next_due", "restock_cycle", "run_day",
    "split_income", "tick",
]
