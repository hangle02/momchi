"""Cần tiền gấp: ứng cứu 2 lớp (spec rescue, design.md §7D, ai-guidelines mục Rescue).

Code tính mọi con số (deterministic, có test); LLM chỉ viết câu hỏi lại, lời tóm tắt và tin nhắn
để NGƯỜI DÙNG TỰ GỬI (`write_texts`, lỗi thì dùng câu mẫu).

1. Khoảng thiếu = cần chi + chi thiết yếu (Ăn uống, Di chuyển, theo nhịp chi thật) đến lần có tiền
   CHẮC CHẮN kế tiếp − tiền đang có (ví + Quỹ chi tiêu thiết yếu). Khoản thu không đều (certainty
   < 0.9) chỉ tính 50% khi xét khả năng hoàn trả.
2. Lớp 1 (ứng nội bộ): phần Quỹ Dự phòng vượt mức dự phòng trước nhất (tiền thừa trong ví dồn
   vào, rút lúc nào cũng được) → Quỹ có `needed_by` xa nhất → phần dư ví / Quỹ thiết yếu (giữ
   tiền ăn tối thiểu) → Quỹ Nhà sau cùng, chỉ khi tiền về trước `needed_by − 2 ngày` ≥ số ứng.
   Quỹ Nhà / Mục tiêu có hạn → `InternalAdvance` + rule `repay_first`; `checkpoint` = D-3 trước
   hạn sớm nhất.
   Mô phỏng tiếp bằng rule engine (như simulator) để xác nhận không ngày nào âm → `risks`.
3. Lớp 2 (còn thiếu): reduce_need → frugal_mode → pause_subscription → collect_receivable →
   group_fund → extra_income; `credit` chỉ khi mọi nguồn trên (kể cả khi đều thành) vẫn không đủ.
4. "Muốn" (`is_need=False`): chỉ dùng phần Quỹ Dự phòng vượt mức dự phòng (phần trong mức giữ
   nguyên), không ứng Quỹ Nhà, không Quỹ nhóm, không vay.

`confirm_rescue`: user bấm "Gom & thanh toán" = đồng ý rõ ràng (kể cả ứng Quỹ Nhà, việc Momchi
không bao giờ TỰ làm). Bảo toàn tiền: tiền rút từ Quỹ vào ví, đủ thì ví trả khoản cần chi, phần cho
tiền ăn vào Quỹ thiết yếu; lớp 2 chỉ thành Lời dặn. Thuần, không đọc store.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from app.analyzer.patterns import expected_spend
from app.llm.client import LLMClient, LLMResponse, get_llm
from app.models import (
    WALLET_ID,
    ActionLog,
    Analysis,
    BillReserve,
    Category,
    DailyAllowance,
    Direction,
    Fund,
    FundType,
    HoldSource,
    IncomeForecast,
    InternalAdvance,
    OnIncomeSplit,
    PaymentChannel,
    Proposal,
    RepayFirst,
    RescuePayment,
    RescuePlan,
    RescueSource,
    RestockReserve,
    SpendingRhythm,
    Transaction,
    UserState,
    WalletHold,
)
from app.rules.engine import FULL_AUTO, next_due, round_down, run_day, split_income
from app.rules.payment import vnd

log = logging.getLogger(__name__)

CERTAIN = 0.9  # certainty ≥ mức này = thu nhập đều, coi là chắc chắn
IRREGULAR_FACTOR = 0.5  # khoản thu không đều chỉ tính một nửa
NO_INCOME_DAYS = 30  # không thấy khoản thu nào thì tính tiền ăn cho 30 ngày
BILLS_MARGIN_DAYS = 2  # tiền phải về trước hạn Quỹ Nhà 2 ngày
CHECKPOINT_DAYS = 3  # D-3
ESSENTIAL = (Category.FOOD, Category.TRANSPORT)
PROJECT_MAX_DAYS = 45

REDUCE_NEED_RATIO = 0.3  # ước tính: chọn cách rẻ hơn bớt được ~30%
REDUCE_NEED_CERTAINTY = 0.3
FRUGAL_KEEP = 0.8  # tằn tiện: tiêu 80% mức thường
FRUGAL_CERTAINTY = 0.8
PAUSE_WINDOW_DAYS = 30
PAUSE_CERTAINTY = 0.9
RECEIVABLE_DAYS = 3
RECEIVABLE_CERTAINTY = 0.6
GROUP_FUND_DAYS = 2
GROUP_FUND_CERTAINTY = 0.6
GROUP_FUND_MAX = 5_000_000  # Quỹ nhóm tạm: nhờ gia đình góp tối đa ~5tr (ước tính hợp lý)
CREDIT_CERTAINTY = 0.9
MAX_DRAFTS = 3  # số phương án nháp giữ trong UserState

ACTION = "rescue_advance"
# Nguồn lớp 2 cần user làm gì → Lời dặn khi xác nhận (reduce_need / extra_income chỉ là thông tin).
PROPOSAL_KINDS = ("frugal_mode", "pause_subscription", "collect_receivable", "group_fund",
                  "credit")
_TYPE_RANK = {FundType.SAVING: 0, FundType.BUFFER: 1, FundType.GOAL: 2, FundType.SPENDING: 3,
              FundType.BILLS: 4}
_FAR = 10**9


class RescueError(Exception):
    """Không xác nhận được. 404 không có phương án · 409 đã xác nhận / đã cũ · 422 nguồn sai."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _d(d: date) -> str:
    return f"{d.day}/{d.month}"


def money(v: int) -> str:
    """Số tiền cho câu chữ: ≥ 1tr làm tròn tới 10k ("1,08tr"), còn lại tới 1k ("747k")."""
    if v >= 1_000_000:
        return f"{round(v / 10_000) / 100:g}tr".replace(".", ",")
    return vnd(round(v / 1_000) * 1_000)


def _ceil_k(v: int) -> int:
    return -(-v // 1_000) * 1_000


# ---------- 1. Khoảng thiếu ----------


def counted_amount(income: IncomeForecast) -> int:
    """Phần khoản thu được tính khi xét hoàn trả: đều = 100%, không đều = 50%."""
    factor = 1.0 if income.certainty >= CERTAIN else IRREGULAR_FACTOR
    return round_down(int(income.amount * factor))


def next_money(analysis: Analysis, day: date) -> tuple[date, IncomeForecast | None]:
    """Lần có tiền CHẮC CHẮN kế tiếp (certainty ≥ CERTAIN, từ `day`). Không có thì `day + 30`:
    khoản thu không chắc không bao giờ làm mốc tính tiền ăn (đã có ở extra_income lớp 2)."""
    certain = sorted((i for i in analysis.upcoming_income
                      if i.date >= day and i.certainty >= CERTAIN),
                     key=lambda i: (i.date, -i.amount))
    if certain:
        return certain[0].date, certain[0]
    return day + timedelta(days=NO_INCOME_DAYS), None


def pending_income(analysis: Analysis, transactions: list[Transaction], day: date) -> Analysis:
    """Bỏ khoản thu dự báo đúng `day` đã về thật (có giao dịch IN cùng nguồn, hoặc ≥ 50% số dự
    báo, trong ngày). Khoản chưa có giao dịch vẫn là "sắp về", không coi là đã nằm trong ví."""
    arrived = [t for t in transactions if t.date == day and t.direction == Direction.IN]
    if not arrived:
        return analysis
    used: set[str] = set()
    keep = []
    for i in analysis.upcoming_income:
        match = None
        if i.date == day:
            match = next((t for t in arrived if t.id not in used and (
                (i.source and t.merchant == i.source) or t.amount * 2 >= i.amount)), None)
        if match is None:
            keep.append(i)
        else:
            used.add(match.id)
    return analysis.model_copy(update={"upcoming_income": keep})


def _daily_amount(cat: Category, rhythms: dict[Category, SpendingRhythm],
                  daily_by_category: dict[Category, int], start: date, end: date) -> int:
    if cat in rhythms:
        return expected_spend(rhythms[cat], start, end)
    days = (end - start).days + 1
    return max(0, days) * daily_by_category.get(cat, 0)


def essential_need(analysis: Analysis, day: date, until: date,
                   daily_by_category: dict[Category, int] | None = None,
                   categories: tuple[Category, ...] = ESSENTIAL) -> int:
    """Chi Ăn uống + Di chuyển dự kiến trong [day, max(until − 1, day)] theo nhịp chi thật, không
    chia đều. Luôn giữ ít nhất chi thiết yếu của hôm nay (tiền về trong ngày chưa chắc về sớm)."""
    end = max(until - timedelta(days=1), day)
    rhythms = {r.category: r for r in analysis.rhythms}
    total = sum(_daily_amount(c, rhythms, daily_by_category or {}, day, end) for c in categories)
    return _ceil_k(total)


def is_essential_fund(f: Fund) -> bool:
    return f.type == FundType.SPENDING and any(c in ESSENTIAL for c in f.categories)


def essential_fund(state: UserState) -> Fund | None:
    """Quỹ nhận tiền ăn còn thiếu / chịu hạn mức tằn tiện: Quỹ có Ăn uống, rồi tới Di chuyển."""
    for cat in ESSENTIAL:
        for f in state.funds:
            if f.type == FundType.SPENDING and cat in f.categories and not f.ai_locked:
                return f
    return None


@dataclass
class Gap:
    day: date
    next_income: date
    income: IncomeForecast | None
    essential: int  # tiền ăn/đi lại cần giữ đến lần có tiền kế tiếp
    have: int  # ví + Quỹ thiết yếu
    need: int

    @property
    def deficit(self) -> int:  # tiền ăn còn thiếu: chỉ cảnh báo, không gom thêm
        return max(0, self.essential - self.have)

    @property
    def surplus(self) -> int:  # phần dư của ví + Quỹ thiết yếu sau khi giữ tiền ăn
        return max(0, self.have - self.essential)

    @property
    def gap(self) -> int:
        return self.need + self.essential - self.have

    @property
    def target(self) -> int:
        """Tổng cần gom: đúng số người dùng cần, không gom thêm tiền ăn (người dùng thấy gom nhiều
        hơn số mình nhập là khó hiểu). Tiền ăn còn thiếu (`deficit`) thành rủi ro "ví có thể
        thiếu" của mô phỏng, Momchi nhắc trước."""
        return self.need


def compute_gap(state: UserState, analysis: Analysis, need: int, day: date,
                daily_by_category: dict[Category, int] | None = None) -> Gap:
    nxt, income = next_money(analysis, day)
    # Tiền đang giữ cho khoản khác (WalletHold) không tính là "đang có".
    have = state.free_wallet + sum(f.balance for f in state.funds
                                   if is_essential_fund(f) and not f.ai_locked)
    return Gap(day=day, next_income=nxt, income=income, need=need, have=max(0, have),
               essential=essential_need(analysis, day, nxt, daily_by_category))


# ---------- 2. Lớp 1 ----------


def fund_due(fund: Fund, state: UserState, day: date) -> date | None:
    """Hạn Quỹ cần đủ tiền: `needed_by`, Mục tiêu → `deadline`, Quỹ Nhà → hóa đơn gần nhất."""
    if fund.type == FundType.GOAL:
        return fund.deadline or fund.needed_by
    if fund.needed_by and fund.needed_by >= day:
        return fund.needed_by
    if fund.type == FundType.BILLS:
        dues = [next_due(day, r.day_of_month, strictly_after=False) for r in state.rules
                if isinstance(r, BillReserve) and r.fund_id == fund.id]
        return min(dues, default=None)
    if fund.type == FundType.SPENDING:
        dates = [r.next_date for r in state.rules
                 if isinstance(r, RestockReserve) and r.fund_id == fund.id]
        return min(dates, default=fund.needed_by)
    return fund.needed_by


def _bills_allowance(fund: Fund, state: UserState, analysis: Analysis, day: date,
                     due: date | None) -> tuple[int, date | None, IncomeForecast | None]:
    """Số tối đa được ứng từ Quỹ Nhà: chỉ tiền CHẮC CHẮN (certainty ≥ CERTAIN) về trong
    [day, due − 2] trừ các khoản ứng đang mở; không có khoản chắc chắn nào thì 0. Giữ nguyên tiền
    hóa đơn đến hạn trước khoản thu đầu tiên đó."""
    if due is None:
        return 0, None, None
    cutoff = due - timedelta(days=BILLS_MARGIN_DAYS)
    incomes = sorted((i for i in analysis.upcoming_income
                      if day <= i.date <= cutoff and i.certainty >= CERTAIN),
                     key=lambda i: i.date)
    if not incomes:
        return 0, cutoff, None
    capacity = sum(round_down(i.amount) for i in incomes)
    capacity -= sum(a.amount - a.repaid for a in state.advances)
    if capacity <= 0:
        return 0, cutoff, None
    first = incomes[0].date
    keep = sum(r.amount for r in state.rules
               if isinstance(r, BillReserve) and r.fund_id == fund.id
               and next_due(day, r.day_of_month, strictly_after=False) < first)
    return max(0, min(capacity, fund.balance - keep)), cutoff, incomes[0]


def buffer_surplus(f: Fund) -> int:
    """Phần Quỹ Dự phòng vượt mức dự phòng (`target`): tiền thừa trong ví dồn vào (Quỹ Sinh lời
    đã gộp vào Dự phòng), rút lúc nào cũng được. Không có mục tiêu thì 0."""
    if f.type != FundType.BUFFER or not f.target:
        return 0
    return max(0, f.balance - f.target)


def _candidates(state: UserState, day: date, is_need: bool
                ) -> list[tuple[int, int, int, Fund, int]]:
    """(tầng, −hạn, hạng loại, Quỹ, trần lấy tới) — sort tăng dần = thứ tự lấy tiền. Phần Dự phòng
    vượt mức dự phòng là nguồn lấy trước nhất (dễ rút nhất); phần trong mức thì như cũ."""
    out = []
    for i, f in enumerate(state.funds):
        if f.ai_locked or f.locked_on(day) or f.balance <= 0:
            continue
        if surplus := buffer_surplus(f):
            out.append((0, -_FAR - 1, i, f, surplus))
        if f.type == FundType.BUFFER and not is_need:
            continue  # "muốn": chỉ phần vượt mức, không đụng phần dự phòng
        if f.type == FundType.BILLS:
            if is_need:
                out.append((2, 0, i, f, f.balance))
            continue
        if is_essential_fund(f):
            out.append((1, 0, i, f, f.balance))
            continue
        due = fund_due(f, state, day)
        if f.type == FundType.SPENDING and due is None:
            due = day  # Quỹ "muốn" không hạn: cần sớm hơn Quỹ để dành
        far = due.toordinal() if due else _FAR
        out.append((0, -far, _TYPE_RANK[f.type] * 1000 + i, f, f.balance))
    return sorted(out, key=lambda c: c[:3])


@dataclass
class Layer1:
    sources: list[RescueSource] = field(default_factory=list)
    advances: list[InternalAdvance] = field(default_factory=list)
    dues: dict[str, date] = field(default_factory=dict)  # Quỹ bị ứng → hạn
    repay_income: IncomeForecast | None = None

    @property
    def total(self) -> int:
        return sum(s.amount for s in self.sources)


def _advance(plan_id: str, fund: Fund, amount: int, repay_by: date, reason: str
             ) -> InternalAdvance:
    return InternalAdvance(id=f"adv-{plan_id}-{fund.id}", from_fund=fund.id, amount=amount,
                           repay_by=repay_by, reason=reason)


def layer1(state: UserState, analysis: Analysis, gap: Gap, is_need: bool, reason: str,
           plan_id: str, bills_cap: int | None = None) -> Layer1:
    """`bills_cap`: trần số ứng từ Quỹ Nhà (mô phỏng thấy không hoàn kịp / Quỹ Nhà thiếu hóa đơn
    thì giảm, phần còn lại chuyển sang lớp 2)."""
    out = Layer1()
    left = gap.target
    surplus = gap.surplus
    day = gap.day

    def take(fund_id: str, label: str, amount: int, max_amount: int) -> None:
        nonlocal left
        same = next((s for s in out.sources if s.fund_id == fund_id), None)
        if same is not None:  # Dự phòng: phần vượt mức đã lấy trước, giờ lấy thêm phần trong mức
            same.amount += amount
            same.max_amount = max(same.amount, max_amount, same.max_amount or 0)
        else:
            out.sources.append(RescueSource(kind="fund", label=label, amount=amount,
                                            available_on=day, certainty=1.0, fund_id=fund_id,
                                            max_amount=max(amount, max_amount)))
        left -= amount

    def take_wallet() -> None:
        nonlocal surplus
        cap = min(max(0, state.free_wallet), surplus)
        got = min(cap, left)
        if got > 0:
            take(WALLET_ID, "Ví MoMo (phần dư)", got, cap)
            surplus -= got

    wallet_done = False
    taken: dict[str, int] = {}
    for tier, _, _, f, cap in _candidates(state, day, is_need):
        if left <= 0:
            break
        if tier >= 1 and not wallet_done:  # phần dư trong ví dùng trước Quỹ thiết yếu
            wallet_done = True
            take_wallet()
        if left <= 0:
            break
        if tier == 0:
            got = min(cap - taken.get(f.id, 0), left)
            if got <= 0:
                continue
            taken[f.id] = taken.get(f.id, 0) + got
            # "muốn" chỉ được kéo thanh tới phần Dự phòng vượt mức
            limit = f.balance if is_need or f.type != FundType.BUFFER else cap
            take(f.id, f.name, got, limit)
            due = fund_due(f, state, day)
            if f.type == FundType.GOAL and due and due - timedelta(days=BILLS_MARGIN_DAYS) > day:
                repay_by = due - timedelta(days=BILLS_MARGIN_DAYS)
                out.advances.append(_advance(plan_id, f, got, repay_by, reason))
                out.dues[f.id] = due
        elif tier == 1:
            cap = min(f.balance, surplus)
            got = min(cap, left)
            if got > 0:
                take(f.id, f"{f.name} (phần dư sau khi giữ tiền ăn)", got, cap)
                surplus -= got
        else:  # Quỹ Nhà & Hóa đơn: chỉ khi tiền chắc chắn về kịp
            due = fund_due(f, state, day)
            allowed, cutoff, income = _bills_allowance(f, state, analysis, day, due)
            if bills_cap is not None:
                allowed = min(allowed, max(0, bills_cap))
            got = min(allowed, left)
            if got > 0 and cutoff is not None and due is not None:
                take(f.id, f"{f.name} (ứng tạm)", got, allowed)
                out.advances.append(_advance(plan_id, f, got, cutoff, reason))
                out.dues[f.id] = due
                out.repay_income = income
    if not wallet_done and left > 0:
        take_wallet()
    return out


def checkpoint_for(dues: dict[str, date], day: date) -> date | None:
    """D-3 trước hạn sớm nhất của các Quỹ bị ứng (không trước hôm nay)."""
    if not dues:
        return None
    return max(day, min(dues.values()) - timedelta(days=CHECKPOINT_DAYS))


# ---------- 3. Lớp 2 ----------


# Lý do "cần tiền gấp" → câu hỏi lại và cách "giảm số tiền cần chi" hợp với lý do. Trước đây luôn là
# "còn bảo hành / sửa tiệm uy tín", kể cả "Đi bệnh viện" (demo 30/11).
_REPAIR_RE = re.compile(r"\b(?:sửa|hỏng|hư|vỡ|bể|bảo hành|thay màn|thay pin)\b", re.IGNORECASE)
_HEALTH_RE = re.compile(
    r"\b(?:bệnh viện|viện phí|khám|ốm|bệnh|thuốc|nha khoa|răng|sốt|cấp cứu|phẫu thuật|mổ|"
    r"sinh con|xét nghiệm|bác sĩ|nằm viện|nhập viện|chữa bệnh)\b", re.IGNORECASE)
_STUDY_RE = re.compile(r"\b(?:học phí|học|thi|trường|khóa học|giáo trình)\b", re.IGNORECASE)
_DEVICE_RE = re.compile(r"\b(?:điện thoại|laptop|máy|xe|tủ lạnh|ống nước)\b", re.IGNORECASE)

# kind → (nhãn cách giảm, câu hỏi lại)
NEED_TEXTS: dict[str, tuple[str, str]] = {
    "repair": ("Chọn cách rẻ hơn (còn bảo hành, sửa tiệm uy tín…)",
               "Món này còn bảo hành không, hay có chỗ sửa uy tín rẻ hơn? Nếu có thì mình cần ít "
               "tiền hơn đó, bạn kiểm tra giúp Momchi nhé?"),
    "health": ("Hỏi BHYT / bảo hiểm sức khỏe chi trả một phần",
               "Bạn có thẻ BHYT hay bảo hiểm sức khỏe không? Hỏi trước xem được chi trả bao nhiêu "
               "thì mình cần ít tiền hơn đó, bạn kiểm tra giúp Momchi nhé?"),
    "study": ("Hỏi trường cho đóng nhiều đợt, miễn giảm hay học bổng",
              "Trường có cho đóng nhiều đợt, miễn giảm hay học bổng không? Nếu có thì mình cần ít "
              "tiền hơn đó, bạn hỏi giúp Momchi nhé?"),
    "other": ("Tìm cách rẻ hơn hoặc trả làm nhiều lần",
              "Khoản này có cách nào rẻ hơn, hay trả làm nhiều lần được không? Nếu có thì mình cần "
              "ít tiền hơn đó, bạn kiểm tra giúp Momchi nhé?"),
    "want": ("Chọn phương án tiết kiệm hơn hoặc dời lịch",
             "Mình có thể chọn phương án tiết kiệm hơn hoặc dời lịch một chút không nhỉ?"),
}


def need_kind(reason: str, is_need: bool) -> str:
    """"repair" | "health" | "study" | "other" | "want" (khoản "muốn")."""
    if not is_need:
        return "want"
    if _HEALTH_RE.search(reason):  # trước sửa chữa: "sửa răng" là chuyện sức khỏe
        return "health"
    if _REPAIR_RE.search(reason):
        return "repair"
    if _STUDY_RE.search(reason):
        return "study"
    return "repair" if _DEVICE_RE.search(reason) else "other"


def layer2(state: UserState, analysis: Analysis, gap: Gap, is_need: bool, missing: int,
           daily_by_category: dict[Category, int] | None = None,
           deadline: date | None = None, reason: str = "") -> list[RescueSource]:
    """Các cách gom thêm, theo mức "ít đau" tăng dần. Quỹ nhóm tạm định cỡ cho phần còn thiếu sau
    kỳ vọng (số tiền × độ chắc chắn) của các cách trước, tối đa GROUP_FUND_MAX. `credit` (vay) là
    phương án cuối: chỉ khi tổng số tiền mọi nguồn khác có thể có trước `deadline` (checkpoint,
    không có thì lần có tiền kế tiếp) vẫn < phần thiếu, hoặc không có Quỹ nhóm / khoản phải thu
    nào và kỳ vọng vẫn chưa đủ."""
    day = gap.day
    out: list[RescueSource] = []
    expected = 0.0

    def add(src: RescueSource) -> None:
        nonlocal expected
        if src.amount > 0:
            out.append(src)
            expected += src.amount * src.certainty

    add(RescueSource(
        kind="reduce_need", amount=round_down(int(gap.need * REDUCE_NEED_RATIO)),
        available_on=day, certainty=REDUCE_NEED_CERTAINTY,
        label=f"{NEED_TEXTS[need_kind(reason, is_need)][0]} — ước tính bớt ~30%"))

    fund = essential_fund(state)
    days = (gap.next_income - day).days
    cats = tuple(c for c in ESSENTIAL if fund is not None and c in fund.categories)
    usual = essential_need(analysis, day, gap.next_income, daily_by_category, cats) if cats else 0
    if fund is not None and usual > 0 and days >= 2:
        daily = usual // days
        allowance = round_down(int(daily * FRUGAL_KEEP))
        saved = round_down(usual - allowance * days)
        if allowance > 0 and saved > 0:
            until = gap.next_income - timedelta(days=1)
            add(RescueSource(
                kind="frugal_mode", amount=saved, available_on=until, certainty=FRUGAL_CERTAINTY,
                fund_id=fund.id,
                label=(f"Tằn tiện tới {_d(until)}: mỗi ngày tiêu {vnd(allowance)} từ "
                       f"{fund.name} (thường ~{vnd(round_down(daily))})"),
                rule=DailyAllowance(from_fund=fund.id, amount=allowance, expires_on=until)))

    subs = []
    for r in analysis.recurring:
        due = next_due(day, r.day_of_month, strictly_after=False)
        if r.category == Category.SUBSCRIPTION and (due - day).days <= PAUSE_WINDOW_DAYS:
            subs.append((due, r))
    if subs:
        subs.sort(key=lambda s: s[0])
        names = ", ".join(r.merchant for _, r in subs)
        add(RescueSource(kind="pause_subscription", amount=sum(r.amount for _, r in subs),
                         available_on=subs[0][0], certainty=PAUSE_CERTAINTY,
                         label=f"Tạm dừng {names} tháng này"))

    for rc in analysis.receivables:
        add(RescueSource(kind="collect_receivable", amount=rc.amount,
                         available_on=day + timedelta(days=RECEIVABLE_DAYS),
                         certainty=RECEIVABLE_CERTAINTY,
                         label=f"Nhắc {rc.who} trả {vnd(rc.amount)} ({rc.note or 'khoản trả hộ'})"))

    if is_need:
        # Làm tròn lên 100k: thẻ hiện "1,3tr" thì tin nhờ cũng là 1,3tr (trước: thẻ 1,2tr mà tin
        # ghi 1,22tr).
        rest = min(GROUP_FUND_MAX, -(-int(missing - expected) // 100_000) * 100_000)
        if rest > 0:
            add(RescueSource(kind="group_fund", amount=rest,
                             available_on=day + timedelta(days=GROUP_FUND_DAYS),
                             certainty=GROUP_FUND_CERTAINTY,
                             label="Quỹ nhóm tạm nhờ gia đình hỗ trợ (có thể ghi \"ứng trước "
                                   "tiền tháng sau\")"))

    extra: dict[str, list[IncomeForecast]] = {}
    for i in analysis.upcoming_income:
        if i.date >= day and i.certainty < CERTAIN:
            extra.setdefault(i.source or "Khoản thu khác", []).append(i)
    for source, items in extra.items():
        add(RescueSource(
            kind="extra_income", amount=sum(counted_amount(i) for i in items),
            available_on=min(i.date for i in items), certainty=max(i.certainty for i in items),
            label=f"Tiền từ {source} có thể về (chưa chắc, chỉ tính 50%)"))

    until = deadline or gap.next_income
    possible = sum(s.amount for s in out if s.available_on <= until)
    external = any(s.kind in ("group_fund", "collect_receivable") for s in out)
    if is_need and (possible < missing or (not external and expected < missing)):
        amount = _ceil_k(int(missing - min(expected, possible)))
        add(RescueSource(
            kind="credit", amount=amount,
            available_on=day,
            certainty=CREDIT_CERTAINTY,
            label="Vay / trả sau: phương án cuối, có phí và lãi — chỉ cân nhắc khi các cách trên "
                  "không đủ",
            message=borrow_message(amount, reason, gap.next_income)))
    return out


BORROW_VERIFY = "Bạn gọi lại cho mình trước khi chuyển nha, nhắn tin thôi thì đừng chuyển."


def borrow_message(amount: int, reason: str, repay_on: date | None) -> str:
    """Tin hỏi mượn bạn thân / người thân (soạn sẵn, người dùng TỰ GỬI): mượn người quen không
    lãi trước khi tính tới vay có phí. Số và ngày do code điền; kèm lời dặn gọi lại để người nhận
    phân biệt với tin mượn tiền giả."""
    why = f" cho {reason.strip().lower()}" if reason.strip() else ""
    back = (f" Tới {repay_on.day}/{repay_on.month} có tiền về là mình trả lại liền."
            if repay_on else " Có tiền về là mình trả lại liền.")
    return (f"Mình đang cần gấp {money(amount)}{why}, bạn cho mình mượn đỡ được không?{back} "
            f"{BORROW_VERIFY}")


# ---------- 4. Mô phỏng tiếp: không ngày nào âm, Quỹ Nhà đủ hóa đơn ----------


def _future_transactions(analysis: Analysis, start: date, end: date,
                         daily_by_category: dict[Category, int]) -> list[Transaction]:
    txs: list[Transaction] = []
    rhythms = {r.category: r for r in analysis.rhythms}
    for i in analysis.upcoming_income:
        if start <= i.date <= end and i.certainty >= CERTAIN:  # chỉ tiền chắc chắn
            txs.append(Transaction(id=f"proj-in-{i.date:%Y%m%d}-{len(txs)}", date=i.date,
                                   amount=i.amount, direction=Direction.IN,
                                   merchant=i.source or "Thu nhập", category=Category.INCOME))
    for r in analysis.recurring:
        due = next_due(start, r.day_of_month)  # hóa đơn hôm nay có thể đã trả: từ mai
        while due <= end:
            txs.append(Transaction(id=f"proj-bill-{due:%Y%m%d}-{len(txs)}", date=due,
                                   amount=r.amount, direction=Direction.OUT, merchant=r.merchant,
                                   category=r.category, is_recurring=True))
            due = next_due(due, r.day_of_month)
    d = start
    while d <= end:
        for c in ESSENTIAL:
            amount = _daily_amount(c, rhythms, daily_by_category, d, d)
            if amount > 0:
                txs.append(Transaction(id=f"proj-{c}-{d:%Y%m%d}", date=d, amount=amount,
                                       direction=Direction.OUT, merchant=f"Dự kiến {c}",
                                       category=c, channel=PaymentChannel.LINKED))
        d += timedelta(days=1)
    return sorted(txs, key=lambda t: (t.date, t.direction != Direction.IN))


@dataclass
class Risk:
    kind: str  # "negative" ví âm · "bill" Quỹ thiếu hóa đơn · "unrepaid" khoản ứng hoàn không kịp
    day: date
    amount: int
    fund_id: str | None
    text: str


def project_detail(state: UserState, analysis: Analysis, start: date, end: date,
                   daily_by_category: dict[Category, int] | None = None) -> list[Risk]:
    """Chạy rule engine (như simulator: mọi quy tắc coi như được duyệt) với tiền chắc chắn sẽ về,
    hóa đơn định kỳ và chi thiết yếu dự kiến. Rủi ro: ngày ví âm, Quỹ thiếu tiền hóa đơn ngay
    trước hạn, khoản ứng hoàn không kịp. Kiểm tra bảo toàn tiền như simulator."""
    txs = _future_transactions(analysis, start, end, daily_by_category or {})
    sim = state.model_copy(update={"autonomy": FULL_AUTO})
    total = sim.wallet_balance + sum(f.balance for f in sim.funds)
    seen: set[str] = set()
    risks: list[Risk] = []
    late = {a.id for a in sim.advances if a.repaid < a.amount}
    names = {f.id: f.name for f in state.funds}
    bills = [r for r in state.rules if isinstance(r, BillReserve)]
    d = start
    while d <= end:
        if d > start:  # hóa đơn hôm nay đã tính trong số dư hiện tại
            due_today: dict[str, list[BillReserve]] = {}
            for r in bills:
                if next_due(d, r.day_of_month, strictly_after=False) == d:
                    due_today.setdefault(r.fund_id, []).append(r)
            bal = {f.id: f.balance for f in sim.funds}
            for fid, rs in due_today.items():
                short = sum(r.amount for r in rs) - bal.get(fid, 0)
                if fid in bal and short > 0:
                    what = ", ".join(r.name for r in rs)
                    risks.append(Risk("bill", d, short, fid,
                                      f"{names.get(fid, fid)} thiếu {money(short)} cho {what} "
                                      f"{_d(d)}."))
        today = [t for t in txs if t.date == d]
        res = run_day(sim, d, today, now=datetime.combine(d, time(7)), seen=seen)
        seen |= {a.id for a in res.actions} | {p.id for p in res.proposals}
        sim = res.state
        total += sum(t.amount if t.direction == Direction.IN else -t.amount for t in today)
        if sim.wallet_balance + sum(f.balance for f in sim.funds) != total:
            raise RuntimeError("Mô phỏng ứng cứu lệch tiền")  # lỗi lập trình
        if sim.wallet_balance < 0 and not any(r.kind == "negative" for r in risks):
            risks.append(Risk("negative", d, -sim.wallet_balance, None,
                              f"Ngày {_d(d)} ví có thể thiếu {vnd(-sim.wallet_balance)} theo chi "
                              "tiêu dự kiến. Momchi sẽ nhắc trước để bạn xoay kịp."))
        for a in sim.advances:
            if a.id not in late:
                continue
            if a.repaid >= a.amount:
                late.discard(a.id)
            elif d >= a.repay_by:
                left = a.amount - a.repaid
                risks.append(Risk("unrepaid", d, left, a.from_fund,
                                  f"Khoản ứng {names.get(a.from_fund, a.from_fund)} có thể còn "
                                  f"thiếu {money(left)} chưa hoàn trước {_d(a.repay_by)}."))
                late.discard(a.id)
        d += timedelta(days=1)
    return risks


def project(state: UserState, analysis: Analysis, start: date, end: date,
            daily_by_category: dict[Category, int] | None = None) -> list[str]:
    """Như `project_detail`, chỉ trả câu rủi ro."""
    return [r.text for r in project_detail(state, analysis, start, end, daily_by_category)]


def beyond_food(risks: list[Risk], food_short: int) -> list[Risk]:
    """Bỏ phần ví âm do tiền ăn vốn đã thiếu: Momchi chỉ gom đúng khoản cần chi, nên chi tiêu dự
    kiến có thể làm ví âm tối đa `food_short`. Phần đó báo bằng một câu (`_food_note`), không coi
    là lỗi của phương án (không giảm ứng Quỹ Nhà, không chặn thanh kéo). Quỹ thiếu tiền hóa đơn
    và khoản ứng hoàn không kịp vẫn là rủi ro thật, giữ nguyên."""
    left = max(0, food_short)
    out = []
    for r in risks:
        if r.kind == "negative" and left > 0:
            absorbed = min(left, r.amount)
            left -= absorbed
            if r.amount - absorbed <= 0:
                continue
            r = Risk(r.kind, r.day, r.amount - absorbed, r.fund_id, r.text)
        out.append(r)
    return out


def _bills_advance(advances: list[InternalAdvance], state: UserState) -> InternalAdvance | None:
    bills = {f.id for f in state.funds if f.type == FundType.BILLS}
    return next((a for a in advances if a.from_fund in bills), None)


def bills_split(state: UserState, analysis: Analysis, advances: list[InternalAdvance],
                day: date, due: date | None, extra: int = 0) -> tuple[OnIncomeSplit | None, int]:
    """Ứng Quỹ Nhà khi đang có OnIncomeSplit: hoàn ứng xong, phần còn lại của khoản thu chỉ chia
    một tỉ lệ vào Quỹ Nhà, nên Quỹ Nhà tại hạn ≈ (số dư sau ứng) + hoàn ứng + tỉ lệ × (thu chắc
    chắn trước hạn − tổng ứng). Thiếu Δ so với hóa đơn đến hạn ≤ `due` → chia tạm thời (expires_on
    = hạn) cho khoản thu chắc chắn kế tiếp, chuyển Δ từ phần Quỹ chi tiêu sang Quỹ Nhà.
    Trả (quy tắc tạm hoặc None, phần Δ không chuyển được)."""
    adv = _bills_advance(advances, state)
    if adv is None or due is None:
        return None, 0
    funds = {f.id: f for f in state.funds}
    base_split = next((r for r in state.rules if isinstance(r, OnIncomeSplit)
                       and r.expires_on is None), None)
    min_income = base_split.min_income if base_split else 0
    incomes = sorted((i for i in analysis.upcoming_income
                      if day <= i.date < due and i.certainty >= CERTAIN
                      and i.amount >= min_income), key=lambda i: i.date)
    total_in = sum(i.amount for i in incomes)
    owed = sum(a.amount - a.repaid for a in state.advances) + sum(a.amount for a in advances)
    ratio = base_split.allocations.get(adv.from_fund, 0.0) if base_split else 0.0
    # Số dư dự kiến của Quỹ sau khoản thu: hoàn ứng trước, rồi phần chia như engine (bù
    # `fill_to` tới mức rồi mới chia %). Quỹ khác coi như 0đ (tới ngày tiền về chúng đã tiêu
    # gần hết, engine bù chúng nhiều hơn) để không đánh giá cao phần còn lại cho Quỹ Nhà.
    bal = {f.id: 0 for f in state.funds}
    bal[adv.from_fund] = funds[adv.from_fund].balance - adv.amount + min(adv.amount, total_in)
    share = (split_income(max(0, total_in - owed), base_split, bal, lambda _fid: True)
             .get(adv.from_fund, 0) if base_split else 0)
    estimate = bal[adv.from_fund] + share
    # Hóa đơn đến hạn hôm nay coi như đã trả / đã tính trong số dư (như project_detail).
    need = sum(r.amount for r in state.rules
               if isinstance(r, BillReserve) and r.fund_id == adv.from_fund
               and next_due(day, r.day_of_month) <= due)
    delta = _ceil_k(max(0, need - estimate)) + max(0, extra)
    if delta <= 0:
        return None, 0
    if base_split is None or not incomes:
        return None, delta
    # Phần chia theo %: khoản thu đầu tiên trừ hoàn ứng và phần bù `fill_to` (engine bù trước).
    first = max(0, incomes[0].amount - owed)
    filled = split_income(first, base_split.model_copy(update={"allocations": {}}), bal,
                          lambda _fid: True)
    base = first - sum(filled.values())
    spend = {fid: r for fid, r in base_split.allocations.items()
             if fid in funds and funds[fid].type == FundType.SPENDING and not funds[fid].ai_locked
             and r > 0}
    room = sum(spend.values())
    if base <= 0 or room <= 0:
        return None, delta
    want = min(1.0, (delta + 1_000 * (len(spend) + 1)) / base)  # bù phần làm tròn của engine
    moved = min(want, room)
    keep = 1 - moved / room
    alloc = dict(base_split.allocations)
    for fid, r in spend.items():
        alloc[fid] = int(r * keep * 10_000) / 10_000
    alloc[adv.from_fund] = round(ratio + sum(spend.values()) - sum(alloc[f] for f in spend), 6)
    uncovered = 0 if moved >= want else _ceil_k(int((want - moved) * base))
    rule = OnIncomeSplit(min_income=max(min_income, round_down(incomes[0].amount // 2)),
                         allocations=alloc, fill_to=dict(base_split.fill_to), expires_on=due)
    return rule, uncovered


def _advance_cut(state: UserState, adv: InternalAdvance, short: int) -> int:
    """Giảm ứng Quỹ Nhà bao nhiêu để bù `short`: mỗi 1đ ứng bớt thì phần chia vào Quỹ Nhà tăng
    `tỉ lệ` đ (hoàn ứng ít hơn, phần chia lớn hơn); không có quy tắc chia thì bớt đúng `short`."""
    base = next((r for r in state.rules if isinstance(r, OnIncomeSplit) and r.expires_on is None),
                None)
    ratio = base.allocations.get(adv.from_fund, 0.0) if base else 0.0
    cut = short / ratio if ratio > 0 else short
    return min(adv.amount, _ceil_k(int(cut) + 1))


# ---------- 5. Lập phương án ----------

MAX_FIX_ROUNDS = 6


def _after_state(state: UserState, plan: RescuePlan) -> UserState:
    return _execute(state, plan, _layer1_amounts(plan)).state


def _project_end(plan: RescuePlan, dues: dict[str, date], day: date) -> date:
    ends = [plan.next_income or day, *dues.values(), *(a.repay_by for a in plan.advances)]
    return min(max(ends) + timedelta(days=1), day + timedelta(days=PROJECT_MAX_DAYS))


def plan_rescue(
    state: UserState, analysis: Analysis, amount: int, reason: str, is_need: bool = True,
    on_date: date | None = None, plan_id: str = "rescue", *,
    daily_by_category: dict[Category, int] | None = None, check: bool = True,
    payment: RescuePayment | None = None,
) -> RescuePlan:
    """Phương án ứng cứu (deterministic, câu chữ mẫu). `write_texts` thay câu chữ bằng LLM.

    Ứng Quỹ Nhà rồi mô phỏng tới sau hạn: Quỹ Nhà thiếu hóa đơn → chia tạm thời khoản thu kế tiếp
    (`income_split`); vẫn thiếu / khoản ứng hoàn không kịp / ví âm → giảm số ứng Quỹ Nhà, phần đó
    chuyển sang lớp 2. Rủi ro còn lại (nếu có) ghi đúng bản chất vào `risks`.
    `payment`: thanh toán gốc bị thất bại (từ RouteResult.rescue) → "Gom & thanh toán" ghi đúng
    giao dịch đó."""
    day = on_date or state.today
    reason = reason.strip() or "Cần tiền gấp"
    gap = compute_gap(state, analysis, amount, day, daily_by_category)
    bills_cap: int | None = None
    extra = 0
    projected = False
    last_uncovered: int | None = None
    for _ in range(MAX_FIX_ROUNDS):
        projected = False
        l1 = layer1(state, analysis, gap, is_need, reason, plan_id, bills_cap)
        shortfall = max(0, gap.target - l1.total)
        sources = list(l1.sources)
        checkpoint = checkpoint_for(l1.dues, day)
        if shortfall > 0:
            sources += layer2(state, analysis, gap, is_need, shortfall, daily_by_category,
                              deadline=checkpoint or gap.next_income, reason=reason)
        adv = _bills_advance(l1.advances, state)
        split, uncovered = bills_split(state, analysis, l1.advances, day,
                                       l1.dues.get(adv.from_fund) if adv else None, extra)
        plan = RescuePlan(
            id=plan_id, need=amount, reason=reason, is_need=is_need, layer=2 if shortfall else 1,
            sources=sources, advances=l1.advances, shortfall=shortfall, checkpoint=checkpoint,
            on_date=day, gap=gap.gap, next_income=gap.next_income, pay_now=l1.total >= amount,
            income_split=split, payment=payment,
        )
        # Chia tạm không đủ bù: ứng Quỹ Nhà ít lại — chỉ khi lần giảm trước có làm phần thiếu nhỏ
        # đi (phần thiếu không do khoản ứng gây ra thì giảm ứng mãi cũng vô ích).
        if adv is not None and uncovered > 0 and (last_uncovered is None
                                                  or uncovered < last_uncovered):
            last_uncovered = uncovered
            bills_cap = adv.amount - _advance_cut(state, adv, uncovered)
            extra = 0
            continue
        if not (check and plan.pay_now):
            break
        risks = beyond_food(project_detail(_after_state(state, plan), analysis, day,
                                           _project_end(plan, l1.dues, day), daily_by_category),
                            gap.deficit)
        plan.risks = [r.text for r in risks]
        projected = True
        if adv is None or not risks:
            break
        bill_short = sum(r.amount for r in risks if r.kind == "bill" and r.fund_id == adv.from_fund)
        if bill_short > 0 and (split is not None or extra == 0):
            # chia tạm (thêm) cho đủ: làm tròn, ví đệm, tiền ăn vốn thiếu kéo theo khoản thu…
            extra += bill_short
            continue
        if bill_short > 0:
            # Không chia tạm được (VD Quỹ Nhà bù tới mức, khoản thu không đủ): ứng Quỹ Nhà ít lại
            # kể cả khi đang ở lớp 2, không để phương án biết trước là thiếu tiền hóa đơn.
            cap = max(0, adv.amount - _advance_cut(state, adv, bill_short))
            if cap == bills_cap:  # không giảm thêm được
                break
            bills_cap = cap
            extra = 0
            continue
        if shortfall > 0:
            # Thiếu thật (lớp 2): ví âm vì tiền ăn còn thiếu, giảm ứng Quỹ Nhà chỉ làm thiếu thêm.
            # Rủi ro giữ nguyên câu chữ; phải gom lớp 2 trước checkpoint.
            break
        cut = (sum(r.amount for r in risks if r.kind in ("unrepaid", "negative"))
               + (_advance_cut(state, adv, bill_short) if bill_short else 0))
        if cut <= 0:
            break
        bills_cap = adv.amount - cut
        extra = 0
    if check and plan.pay_now and not projected:
        plan.risks = [r.text for r in beyond_food(
            project_detail(_after_state(state, plan), analysis, day,
                           _project_end(plan, l1.dues, day), daily_by_category), gap.deficit)]
    texts = fallback_texts(plan, state, gap, l1.repay_income, analysis)
    return _with_texts(plan, texts)


# ---------- 6. Câu chữ (LLM diễn giải, câu mẫu khi lỗi) ----------


class RescueTexts(BaseModel):
    question: str = Field(min_length=5, max_length=200)
    summary: str = Field(min_length=20, max_length=700)
    family_message: str = Field(default="", max_length=500)
    receivable_messages: dict[str, str] = Field(default_factory=dict)


TOOL_NAME = "submit_rescue_text"
MAX_RETRIES = 1
MAX_TOKENS = 1024

SYSTEM_PROMPT = f"""Bạn là Momchi, trợ lý tài chính cá nhân chạy trên Quỹ MoMo, giọng "mẹ tâm lý": \
ấm áp, ngắn gọn, đồng cảm, không cằn nhằn, không phán xét. Xưng "Momchi", gọi người dùng là "bạn". \
Dùng chữ "Quỹ", không dùng "Hũ".

Người dùng vừa bấm "Cần tiền gấp". Code đã tính xong phương án (số liệu trong tin nhắn). Việc của \
bạn là gọi tool {TOOL_NAME} đúng một lần với:
- question: MỘT câu hỏi lại giúp giảm số tiền cần chi, hợp với loai_ly_do (gợi ý ở cuối tin \
nhắn), kết thúc "?". Chỉ nói chuyện sửa chữa / bảo hành khi loai_ly_do là repair.
- summary: 2–4 câu. Nói rõ đây là "chỉ kẹt tiền vài ngày" (situation=timing) hay "thật sự thiếu" \
(situation=shortage); nếu là khoản "muốn" thì nói Momchi không đụng Quỹ Dự phòng và Quỹ Nhà. \
Kết bằng việc để người dùng quyết.
- family_message: tin nhờ gia đình góp vào Quỹ nhóm tạm (chỉ khi có nguồn group_fund), tối đa 3 \
câu, xưng "con", có thể ghi "ứng trước tiền tháng sau". Người dùng TỰ GỬI. Không viết lời dặn gọi \
lại xác minh: code tự gắn câu đó vào cuối tin.
- receivable_messages: {{tên người nợ: tin nhắc nhẹ nhàng}} cho từng khoản collect_receivable. \
Người dùng TỰ GỬI.

Nguyên tắc bắt buộc:
- Chỉ dùng số liệu và ngày được cung cấp, viết số tiền đúng như chuỗi đã định dạng. Không bịa số.
- Có tach_so_can_gom thì summary phải nói rõ ý đó (khoản cần chi + tiền ăn tối thiểu = tổng), \
vì tổng lớn hơn số người dùng nhập. Có khoan_thu_chua_tinh thì nhắc khoản đó chưa được tính.
- Không tư vấn đầu tư. Không gợi ý vay hay trả sau, trừ khi có nguồn credit (khi đó chỉ nói đó là \
phương án cuối).
- Bản nháp đi kèm là câu mẫu cứng của code (nháp question không gửi, đã có gợi ý). Hãy VIẾT LẠI \
question và summary bằng lời của bạn, gắn với lý do cụ thể (ly_do) và số liệu của người dùng; \
không chép nguyên câu nháp. Giữ đúng ý và đúng số liệu."""

# Gợi ý hướng câu hỏi lại theo loai_ly_do: chỉ gửi gợi ý của loại hiện tại, trong tin nhắn user
# (giữ SYSTEM_PROMPT bất biến để prefix cache).
QUESTION_HINTS: dict[str, str] = {
    "repair": "bảo hành, tiệm sửa uy tín",
    "health": "BHYT, bảo hiểm sức khỏe",
    "study": "đóng nhiều đợt, miễn giảm, học bổng",
    "other": "cách rẻ hơn, trả nhiều lần",
    "want": "phương án rẻ hơn, dời lịch",
}


def _tool() -> dict:
    return {"toolSpec": {
        "name": TOOL_NAME,
        "description": "Nộp câu chữ cho phương án Cần tiền gấp. Gọi đúng một lần.",
        "inputSchema": {"json": RescueTexts.model_json_schema()},
    }}


def _facts(plan: RescuePlan, state: UserState) -> dict[str, Any]:
    names = {f.id: f.name for f in state.funds} | {WALLET_ID: "Ví MoMo"}
    return {
        "can_chi": money(plan.need), "ly_do": plan.reason,
        "loai_ly_do": need_kind(plan.reason, plan.is_need),
        "loai": "cần" if plan.is_need else "muốn",
        "situation": "timing" if plan.layer == 1 and plan.advances else (
            "covered" if plan.layer == 1 else "shortage"),
        "khoang_thieu": money(plan.need),
        "tien_an_co_the_thieu": money(food_deficit(plan)) if food_deficit(plan) else None,
        "con_thieu_sau_lop_1": money(plan.shortfall),
        "lan_co_tien_ke_tiep": _d(plan.next_income) if plan.next_income else None,
        "tach_so_can_gom": _need_breakdown(plan).strip() or None,
        "khoan_thu_chua_tinh": _uncertain_note(plan).strip() or None,
        "thanh_toan_ngay": plan.pay_now,
        "nguon": [{"loai": s.kind, "ten": s.label, "so_tien": money(s.amount),
                   "ngay": _d(s.available_on), "chac_chan": s.certainty} for s in plan.sources],
        "khoan_ung": [{"tu_quy": names.get(a.from_fund, a.from_fund), "so_tien": money(a.amount),
                       "han_hoan": _d(a.repay_by)} for a in plan.advances],
        "diem_kiem_tra": _d(plan.checkpoint) if plan.checkpoint else None,
        "chia_tam_quy_nha": _split_note(plan, state) or None,
        "rui_ro": plan.risks,
        "tin_nha": _family_facts(plan),
    }


def _family_amounts(plan: RescuePlan) -> dict[str, int]:
    group = next((s for s in plan.sources if s.kind == "group_fund"), None)
    if group is None:
        return {}
    need, food, l1, short = family_numbers(plan)
    return {"can_chi": need, "tien_an_thieu": food, "tong_can": need + food, "da_gom": l1,
            "con_thieu": short, "nho_gop": group.amount}


def _family_facts(plan: RescuePlan) -> dict[str, str] | None:
    """Số liệu cho tin nhờ gia đình: chỉ dùng đúng các số này (cần chi + tiền ăn = đã gom + còn
    thiếu), không tự cộng trừ ra số khác."""
    amounts = _family_amounts(plan)
    return {k: money(v) for k, v in amounts.items()} or None


_MONEY_RE = re.compile(r"\d+(?:[.,]\d+)?\s*(?:tr|k)\b", re.IGNORECASE)


def _split_ratio(plan: RescuePlan, state: UserState) -> tuple[str, float, float] | None:
    """(Quỹ Nhà, tỉ lệ thường, tỉ lệ tạm) của khoản chia tạm thời trong phương án."""
    split, adv = plan.income_split, _bills_advance(plan.advances, state)
    if split is None or adv is None:
        return None
    base = next((r for r in state.rules if isinstance(r, OnIncomeSplit) and r.expires_on is None),
                None)
    old = base.allocations.get(adv.from_fund, 0.0) if base else 0.0
    return adv.from_fund, old, split.allocations.get(adv.from_fund, 0.0)


def _split_note(plan: RescuePlan, state: UserState) -> str:
    info = _split_ratio(plan, state)
    if info is None or plan.income_split is None or plan.income_split.expires_on is None:
        return ""
    fid, old, new = info
    name = next((f.name for f in state.funds if f.id == fid), fid)
    fill = plan.income_split.fill_to.get(fid, 0)
    if fill > 0 and old <= 0:  # Quỹ Nhà bình thường chỉ được bù tới mức, không nhận %
        return (f"Lần có tiền này, ngoài phần bù cho đủ {money(fill)}, Momchi chia thêm "
                f"{new * 100:.0f}% cho {name} để đủ tiền hóa đơn ngày "
                f"{_d(plan.income_split.expires_on)}. ")
    return (f"Lần có tiền này, Momchi chia cho {name} {new * 100:.0f}% thay vì {old * 100:.0f}% "
            f"để đủ tiền hóa đơn ngày {_d(plan.income_split.expires_on)}. ")


def _need_breakdown(plan: RescuePlan) -> str:
    """Tách "cần gom" thành khoản cần chi + tiền ăn tối thiểu, để người dùng không thấy số lớn hơn
    số mình nhập mà không rõ vì sao. Rỗng khi không phải gom thêm tiền ăn."""
    need, food, _, _ = family_numbers(plan)
    if not food or plan.next_income is None:
        return ""
    return (f"Bạn cần {money(need)} cho {plan.reason.lower()} và khoảng {money(food)} tiền ăn tối "
            f"thiểu tới {_d(plan.next_income)}, tổng {money(need + food)}. ")


def _uncertain_note(plan: RescuePlan) -> str:
    """Khoản thu chưa chắc về trước mốc tiền ăn: nói rõ là chưa tính (Tổng quan có thể vẫn hiện
    "An tâm đến" ngày đó)."""
    if plan.next_income is None:
        return ""
    early = sorted((s for s in plan.sources
                    if s.kind == "extra_income" and s.available_on < plan.next_income),
                   key=lambda s: s.available_on)
    if not early:
        return ""
    return (f"Khoản thu dự kiến ngày {_d(early[0].available_on)} chưa chắc chắn nên Momchi chưa "
            "tính vào, tiền về thì bạn cần gom ít hơn. ")


def fallback_texts(plan: RescuePlan, state: UserState, gap: Gap,
                   repay_income: IncomeForecast | None, analysis: Analysis) -> RescueTexts:
    names = {f.id: f.name for f in state.funds} | {WALLET_ID: "ví"}
    funds = [s for s in plan.sources if s.kind == "fund"]
    l1 = sum(s.amount for s in funds)
    bills_ids = {a.from_fund for a in plan.advances
                 if any(f.id == a.from_fund and f.type == FundType.BILLS for f in state.funds)}
    gathered = [s for s in funds if s.fund_id not in bills_ids]
    from_txt = ", ".join(names.get(s.fund_id or "", s.label) for s in gathered)
    want_note = ("Đây là khoản \"muốn\" nên Momchi giữ nguyên mức dự phòng của Quỹ Dự phòng, "
                 "không ứng Quỹ Nhà. "
                 if not plan.is_need else "")
    nxt = _d(plan.next_income) if plan.next_income else ""
    if plan.layer == 1 and plan.advances and repay_income is not None:
        adv = plan.advances[0]
        due = _d(adv.repay_by + timedelta(days=BILLS_MARGIN_DAYS))
        days = max(1, (repay_income.date - gap.day).days)
        gather = f"Momchi gom {money(l1 - adv.amount)} từ {from_txt}, rồi " if gathered else (
            "Momchi ")
        summary = (f"Bạn chỉ kẹt tiền {days} ngày thôi. {gather}ứng tạm {money(adv.amount)} từ "
                   f"{names.get(adv.from_fund, adv.from_fund)} để lo {plan.reason.lower()}. "
                   f"{repay_income.source or 'Tiền'} chuyển tiền ngày {_d(repay_income.date)} "
                   f"thì Momchi tự hoàn lại, kịp hạn {due} nhé. {_split_note(plan, state)}"
                   f"{_food_note(plan)}"
                   f"Bạn xem lại rồi bấm \"{confirm_button(plan)}\" nha.")
    elif plan.layer == 1:
        food = _food_note(plan) or f"Tiền ăn tới {nxt} vẫn đủ. "
        summary = (f"{want_note}Momchi gom đủ {money(l1)} từ {from_txt or 'các Quỹ'} để lo "
                   f"{plan.reason.lower()}. {food}"
                   f"Bạn chỉnh thanh kéo nếu muốn rồi bấm \"{confirm_button(plan)}\" nha.")
    elif plan.pay_now:
        summary = (f"Tháng này thật sự thiếu {money(plan.shortfall)}. {_need_breakdown(plan)}"
                   f"Momchi ứng trước {money(l1)} để bạn lo {plan.reason.lower()}, mình cần gom "
                   f"thêm trước ngày {nxt}. {_uncertain_note(plan)}{_food_note(plan)}"
                   "Momchi có vài cách bên dưới, bạn chọn cách hợp nhất nhé?")
    elif plan.is_need:
        summary = (f"Tiếc quá! {_need_breakdown(plan)}Các Quỹ hiện gom được {money(l1)}, nên còn "
                   f"thiếu {money(plan.shortfall)}. {_uncertain_note(plan)}{_food_note(plan)}"
                   "Momchi có vài cách gom "
                   "thêm bên dưới, bạn xem thử?")
    else:
        summary = (f"{want_note}Gom từ {from_txt or 'các Quỹ'} được {money(l1)}, vẫn còn thiếu "
                   f"khoảng {money(plan.shortfall)}. Bạn thử dời sang sau ngày có tiền {nxt}, hoặc "
                   "tạo Quỹ Mục tiêu để dành dần nhé?")
    question = NEED_TEXTS[need_kind(plan.reason, plan.is_need)][1]
    family = ""
    group = next((s for s in plan.sources if s.kind == "group_fund"), None)
    if group:
        family = family_message(plan, group)
    recv = {r.who: (f"Hi {r.who}, khoản {r.note or 'mình trả hộ'} {money(r.amount)} hôm "
                    f"{_d(r.since)}, bạn chuyển lại cho mình khi tiện nha. Cảm ơn nhiều!")
            for r in analysis.receivables
            if any(s.kind == "collect_receivable" for s in plan.sources)}
    return RescueTexts(question=question, summary=summary, family_message=family,
                       receivable_messages=recv)


def food_deficit(plan: RescuePlan) -> int:
    """Tiền ăn tới lần có tiền kế tiếp còn thiếu sau khoản cần chi (`gap − need`). Momchi không gom
    thêm phần này, chỉ báo trước."""
    return max(0, plan.gap - plan.need)


def _food_note(plan: RescuePlan) -> str:
    short = food_deficit(plan)
    if not short or plan.next_income is None:
        return ""
    return (f"Tiền ăn tới {_d(plan.next_income)} có thể hụt khoảng {money(short)}, Momchi sẽ nhắc "
            "trước để bạn xoay kịp. ")


def family_numbers(plan: RescuePlan) -> tuple[int, int, int, int]:
    """(cần chi, tiền ăn thiếu kèm theo, đã tự gom, còn thiếu) — cùng lấy từ phương án nên luôn
    khớp: cần chi + tiền ăn thiếu = đã gom + còn thiếu."""
    l1 = sum(s.amount for s in plan.sources if s.kind == "fund")
    food = max(0, l1 + plan.shortfall - plan.need)
    return plan.need, food, l1, plan.shortfall


# "Kiểm trước tin sau" ngay trong lời nhờ thật: dạy người thân nhận ra lời nhờ giả. Code gắn vào
# (kể cả khi LLM viết lại tin), không phụ thuộc LLM.
VERIFY_LINE = ("Nhà mình gọi lại cho con trước khi góp, và chỉ góp vào Quỹ nhóm đứng tên con nha. "
               "Ai nhắn xin tiền mà không gọi được cho con thì đừng chuyển nhé.")


def with_verify_line(message: str) -> str:
    """Thêm VERIFY_LINE vào cuối tin nhờ gia đình (một lần)."""
    text = message.strip()
    if not text or VERIFY_LINE in text:
        return text
    return f"{text} {VERIFY_LINE}"


def family_message(plan: RescuePlan, group: RescueSource) -> str:
    need, food, l1, short = family_numbers(plan)
    nxt = _d(plan.next_income) if plan.next_income else "lần có tiền tới"
    food_txt = f" và {money(food)} tiền ăn tới {nxt}" if food else ""
    ask = (f"Nhà mình góp giúp con {money(group.amount)} vào Quỹ nhóm này nhé"
           + (", phần còn lại con tự xoay thêm" if group.amount < short else ""))
    got = f" Con tự gom được {money(l1)} rồi." if l1 else ""
    return (f"Cả nhà ơi, con đang cần {money(need)} cho {plan.reason.lower()}{food_txt}.{got} "
            f"{ask}, coi như ứng trước tiền tháng sau, con sẽ trừ lại. Con cảm ơn cả nhà!")


def _with_texts(plan: RescuePlan, texts: RescueTexts) -> RescuePlan:
    sources = []
    for s in plan.sources:
        msg = s.message
        if s.kind == "group_fund":
            msg = with_verify_line(texts.family_message or msg)
        elif s.kind == "collect_receivable":
            who = next((w for w in texts.receivable_messages if s.label.startswith(f"Nhắc {w} ")),
                       None)
            msg = texts.receivable_messages.get(who, msg) if who else msg
        sources.append(s.model_copy(update={"message": msg}))
    return plan.model_copy(update={"question": texts.question,
                                   "summary": name_button(texts.summary, plan),
                                   "sources": sources})


def is_person_transfer(payment: RescuePayment | None) -> bool:
    """Khoản gốc là chuyển tiền cho một người (QR cá nhân), không phải trả cửa hàng."""
    return payment is not None and payment.raw_desc.strip().lower().startswith("chuyển tiền")


def confirm_button(plan: RescuePlan) -> str:
    """Tên nút xác nhận trên giao diện (mirror `confirmLabel` ở frontend/src/lib/rescue.ts)."""
    if plan.payment is None:
        return "Gom về Ví MoMo"
    verb = "chuyển cho" if is_person_transfer(plan.payment) else "trả"
    return f"Gom & {verb} {plan.payment.merchant}"


def paid_what(plan: RescuePlan) -> str:
    """"chuyển 500.000đ cho Mẹ" (chuyển tiền cho người) hoặc "thanh toán 500.000đ"."""
    if is_person_transfer(plan.payment):
        return f"chuyển {vnd(plan.need)} cho {plan.payment.merchant}"
    return f"thanh toán {vnd(plan.need)}"


def name_button(text: str, plan: RescuePlan) -> str:
    """Câu chữ (mẫu hay LLM viết theo prompt cũ) nói "Gom & thanh toán": đổi đúng tên nút đang
    hiện, vì phương án không có thanh toán gốc giờ gom về ví chứ không trả cho ai."""
    return text.replace("Gom & thanh toán", confirm_button(plan))


# "không đụng / không lấy / chưa động tới … Quỹ X": câu nói Momchi chừa một Quỹ ra.
_SPARE_RE = re.compile(r"(không|chẳng|chưa)\s+(?:\S+\s+){0,2}?(đụng|động|lấy|chạm|dùng|rút)", re.I)
_SENTENCE_RE = re.compile(r"[^.!?]+[.!?]?")


def _fund_aliases(label: str) -> list[str]:
    """Tên Quỹ trong nhãn nguồn ("Quỹ Nhà & Hóa đơn (ứng tạm)") và cách gọi tắt ("Quỹ Nhà")."""
    name = re.sub(r"\s*\(.*\)\s*$", "", label).strip()
    short = name.split(" & ")[0].strip()
    return [n.lower() for n in dict.fromkeys([name, short]) if n]


def _source_contradictions(summary: str, plan: RescuePlan) -> list[str]:
    """Câu chữ AI viết phải khớp phương án code đã tính (rà soát 13/12/2026: người dùng chọn "Cần"
    cho vé xem phim, code lấy Quỹ Dự phòng, AI lại viết "Momchi sẽ không đụng vào Quỹ Dự phòng")."""
    errors = []
    used = [s for s in plan.sources if s.kind == "fund" and s.fund_id not in (None, WALLET_ID)]
    for sentence in _SENTENCE_RE.findall(summary):
        m = _SPARE_RE.search(sentence)
        if not m:
            continue
        low = sentence[m.start():].lower()  # chỉ các Quỹ nói SAU "không đụng" mới là Quỹ được chừa
        for s in used:
            if any(a in low for a in _fund_aliases(s.label)):
                errors.append(f"summary nói không đụng {s.label} nhưng phương án lấy "
                              f"{money(s.amount)} từ Quỹ này; chỉ mô tả đúng các nguồn trong "
                              "'nguon'.")
    if plan.is_need and re.search(r"sở thích|khoản\s+[\"“]?muốn", summary, re.I):
        errors.append("Người dùng chọn đây là khoản \"cần\" (loai=cần): không gọi là khoản muốn / "
                      "sở thích.")
    return list(dict.fromkeys(errors))


def texts_errors(texts: RescueTexts, plan: RescuePlan) -> list[str]:
    errors = []
    kinds = {s.kind for s in plan.sources}
    if not texts.question.strip().endswith("?"):
        errors.append("question phải là một câu hỏi, kết thúc bằng '?'.")
    if "credit" not in kinds and re.search(r"\b(vay|trả sau)\b", texts.summary, re.I):
        errors.append("summary không được gợi ý vay / trả sau.")
    if "hũ" in texts.summary.lower():
        errors.append("Dùng chữ \"Quỹ\", không dùng \"Hũ\".")
    errors += _source_contradictions(texts.summary, plan)
    if "group_fund" in kinds and not texts.family_message.strip():
        errors.append("Thiếu family_message cho Quỹ nhóm tạm.")
    allowed = {money(v).replace(" ", "") for v in _family_amounts(plan).values()}
    wrong = [m for m in _MONEY_RE.findall(texts.family_message)
             if m.replace(" ", "").lower() not in allowed]
    if wrong:
        errors.append(f"family_message có số {', '.join(wrong)} không khớp tin_nha; chỉ dùng "
                      f"đúng các số trong tin_nha ({', '.join(sorted(allowed))}).")
    return errors


def _extract(resp: LLMResponse) -> tuple[Any | None, dict | None]:
    for tc in resp.tool_calls:
        if tc.get("name") == TOOL_NAME:
            return tc.get("input"), tc
    return None, None


_CACHE: OrderedDict[str, RescueTexts] = OrderedDict()
CACHE_SIZE = 64


def clear_cache() -> None:
    _CACHE.clear()


def write_texts(plan: RescuePlan, state: UserState, llm: LLMClient | None = None,
                max_calls: int = MAX_RETRIES + 1) -> tuple[RescuePlan, int]:
    """LLM viết câu hỏi lại, tóm tắt, tin nhắn (user tự gửi). Parse Pydantic + kiểm tra; lỗi →
    retry ≤ 1 lần kèm lỗi → giữ câu mẫu của `plan_rescue`. Cache theo số liệu phương án.
    `max_calls`: số lần gọi LLM còn được phép (giới hạn/ngày). Trả (phương án, số lần đã gọi)."""
    calls = 0
    facts = _facts(plan, state)
    draft = RescueTexts(
        question=plan.question, summary=plan.summary,
        family_message=next((s.message.replace(VERIFY_LINE, "").strip()
                             for s in plan.sources if s.kind == "group_fund"), ""),
        receivable_messages={s.label: s.message for s in plan.sources
                             if s.kind == "collect_receivable"})
    key = hashlib.sha256(json.dumps(facts, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if key in _CACHE:
        return _with_texts(plan, _CACHE[key]), 0
    if max_calls <= 0:
        return plan, 0
    # Nháp question không gửi (câu mẫu không có số, đã có gợi ý theo loai_ly_do); nháp summary giữ
    # vì mang số dẫn xuất (tổng gom, số ngày kẹt, hạn hoàn) mà facts không có sẵn.
    draft_sent = {k: v for k, v in draft.model_dump(exclude={"question", "summary"}).items() if v}
    draft_sent = {"summary": draft.summary} | draft_sent
    kind = facts["loai_ly_do"]
    hint = QUESTION_HINTS.get(kind, "")
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    user = ("Số liệu (code đã tính):\n" + json.dumps(facts, **compact)
            + "\nBản nháp câu chữ:\n" + json.dumps(draft_sent, **compact)
            + f"\nGợi ý cho question (loai_ly_do={kind}): {hint}.")
    messages: list[dict] = [{"role": "user", "content": [{"text": user}]}]
    try:
        client = llm or get_llm()
        for attempt in range(1, min(MAX_RETRIES + 1, max_calls) + 1):
            calls += 1
            resp = client.converse(SYSTEM_PROMPT, list(messages), tools=[_tool()],
                                   max_tokens=MAX_TOKENS, tool_choice=TOOL_NAME)
            log.info("rescue texts attempt=%s tokens in=%s out=%s", attempt, resp.input_tokens,
                     resp.output_tokens)
            raw, tool_use = _extract(resp)
            try:
                texts = RescueTexts.model_validate(raw) if raw is not None else None
                errors = texts_errors(texts, plan) if texts else [f"Hãy gọi tool {TOOL_NAME}."]
            except ValidationError as exc:
                texts, errors = None, [f"Sai schema: {e['loc']}: {e['msg']}" for e in exc.errors()]
            if texts is not None and not errors:
                if not texts.family_message:
                    texts.family_message = draft.family_message
                _CACHE[key] = texts
                while len(_CACHE) > CACHE_SIZE:
                    _CACHE.popitem(last=False)
                return _with_texts(plan, texts), calls
            feedback = "Chưa hợp lệ, sửa giúp Momchi: " + "; ".join(errors)
            if tool_use is not None:
                messages.append({"role": "assistant", "content": [{"toolUse": tool_use}]})
                messages.append({"role": "user", "content": [{"toolResult": {
                    "toolUseId": tool_use.get("toolUseId", ""), "status": "error",
                    "content": [{"text": feedback}]}}]})
            else:
                messages.append({"role": "assistant",
                                 "content": [{"text": (resp.text or "").strip() or "(trống)"}]})
                messages.append({"role": "user", "content": [{"text": feedback}]})
    except Exception as exc:  # noqa: BLE001 — lỗi mạng / quyền Bedrock: giữ câu mẫu
        log.warning("rescue texts gọi LLM lỗi, dùng câu mẫu: %s", exc)
        return plan, calls
    log.warning("rescue texts không hợp lệ sau %s lần, dùng câu mẫu", calls)
    return plan, calls


def remember_plan(state: UserState, plan: RescuePlan) -> UserState:
    """Lưu phương án vào phiên: giữ mọi bản đã xác nhận + MAX_DRAFTS bản nháp gần nhất."""
    others = [p for p in state.rescue_plans if p.id != plan.id]
    drafts = [p for p in others if p.status == "draft"]
    keep = {p.id for p in drafts[-(MAX_DRAFTS - 1):]} if MAX_DRAFTS > 1 else set()
    kept = [p for p in others if p.status != "draft" or p.id in keep]
    return state.model_copy(update={"rescue_plans": [*kept, plan]})


# ---------- 7. Xác nhận "Gom & thanh toán" ----------


@dataclass
class Executed:
    state: UserState
    plan: RescuePlan
    moves: list[tuple[str, str, int]]
    transaction: Transaction | None


def _layer1_amounts(plan: RescuePlan) -> dict[str, int]:
    out: dict[str, int] = {}
    for s in plan.sources:
        if s.kind == "fund" and s.fund_id:
            out[s.fund_id] = out.get(s.fund_id, 0) + s.amount
    return out


def _execute(state: UserState, plan: RescuePlan, amounts: dict[str, int],
             mode: str = "pay") -> Executed:
    """Thực hiện lớp 1 lên bản sao state (không kiểm tra quyền; caller đã validate).

    `mode="pay"`: gom rồi trả luôn `need` (ghi giao dịch). `mode="hold"`: gom về ví và GIỮ `need`
    cho khoản sắp chi (WalletHold, không giao dịch); trả sau bằng "Trả bằng tiền đã gom"."""
    total = sum(amounts.values())
    pay_now = total >= plan.need
    if not pay_now:  # chưa đủ trả: không rút tiền khỏi Quỹ, chỉ tạo Lời dặn lớp 2
        return Executed(state, plan.model_copy(update={"pay_now": False}), [], None)
    bal = {f.id: f.balance for f in state.funds}
    wallet = state.wallet_balance
    moves = []
    for fid, amount in amounts.items():
        if fid == WALLET_ID or amount <= 0:
            continue
        bal[fid] -= amount
        wallet += amount
        moves.append((fid, WALLET_ID, amount))
    # Phần ví dùng được sau khi trả / giữ `need` (tiền giữ cho khoản khác không tính).
    free = wallet - state.held - plan.need
    tx = None
    holds = list(state.holds)
    if mode == "hold":
        order = [s.fund_id for s in plan.sources if s.kind == "fund" and s.fund_id]
        srcs = [HoldSource(fund_id=fid, amount=amounts[fid]) for fid in order
                if amounts.get(fid, 0) > 0]
        holds.append(WalletHold(id=f"hold-{plan.id}", plan_id=plan.id, reason=plan.reason,
                                amount=plan.need, created=plan.on_date or state.today,
                                sources=srcs))
    else:
        wallet -= plan.need
        pay = plan.payment
        if pay is not None:  # ghi đúng thanh toán gốc (thất bại lúc trước) với số tiền thật
            tx = Transaction(
                id=pay.tx_id, date=plan.on_date or state.today, amount=plan.need,
                direction=Direction.OUT, merchant=pay.merchant, raw_desc=pay.raw_desc,
                channel=pay.channel, category=pay.category or Category.OTHER)
        else:
            tx = Transaction(
                id=f"rescue-pay-{plan.id}", date=plan.on_date or state.today, amount=plan.need,
                direction=Direction.OUT, merchant=plan.reason[:80], raw_desc="Cần tiền gấp",
                channel=PaymentChannel.CONFIRM, is_unexpected=True,
                category=Category.REPAIR if plan.is_need else Category.ENTERTAINMENT)
    # Phần gom thêm cho tiền ăn: vào Quỹ thiết yếu để không bị quét sang Quỹ khác lúc cất tiền thừa.
    extra = min(total - plan.need, max(0, plan.gap - plan.need), max(0, free))
    ess = essential_fund(state)
    if ess is not None and extra > 0:
        bal[ess.id] += extra
        wallet -= extra
        moves.append((WALLET_ID, ess.id, extra))
    funds = [f.model_copy(update={"balance": bal[f.id]}) for f in state.funds]
    rules = list(state.rules)
    advances = list(state.advances)
    if plan.advances:
        advances += [a.model_copy() for a in plan.advances]
        if not any(isinstance(r, RepayFirst) for r in rules):
            rules = [RepayFirst(), *rules]
    if plan.income_split is not None and _bills_advance(plan.advances, state) is not None:
        rules = [*rules, plan.income_split.model_copy()]
    new = state.model_copy(update={"funds": funds, "wallet_balance": wallet, "rules": rules,
                                   "advances": advances, "holds": holds})
    spent = 0 if mode == "hold" else plan.need
    before = state.wallet_balance + sum(f.balance for f in state.funds)
    after = new.wallet_balance + sum(f.balance for f in new.funds)
    if (after != before - spent or any(f.balance < 0 for f in funds) or wallet < 0
            or new.free_wallet < 0):
        raise RuntimeError("Ứng cứu lệch tiền")  # lỗi lập trình
    return Executed(new, plan.model_copy(update={"pay_now": True}), moves, tx)


def _adjusted(state: UserState, plan: RescuePlan, adjustments: dict[str, int],
              analysis: Analysis | None = None,
              daily_by_category: dict[Category, int] | None = None
              ) -> tuple[RescuePlan, dict[str, int]]:
    """Áp dụng thanh kéo của user lên nguồn lớp 1, tính lại khoản ứng / còn thiếu / chia tạm.
    422: Quỹ không có trong phương án, vượt `max_amount` hoặc số dư, Quỹ khóa, trái quy tắc
    "muốn", hoặc (khi có `analysis`) mô phỏng thấy ngày âm / Quỹ Nhà thiếu hóa đơn."""
    funds = {f.id: f for f in state.funds}
    amounts = _layer1_amounts(plan)
    if not adjustments:
        return plan, amounts
    caps: dict[str, int | None] = {}
    for s in plan.sources:
        if s.kind == "fund" and s.fund_id:
            caps[s.fund_id] = s.max_amount
    for fid, amount in adjustments.items():
        if amount < 0:
            raise RescueError(422, "Số tiền chỉnh không được âm nha.")
        if fid != WALLET_ID and fid not in funds:
            raise RescueError(422, f"Không có Quỹ {fid}.")
        f = funds.get(fid)
        name = "Ví" if f is None else f.name
        if f is not None and f.ai_locked and amount > 0:
            raise RescueError(422, f"{f.name} đang khóa với Momchi.")
        if f is not None and f.locked_on(state.today) and amount > 0:
            raise RescueError(422, f"{f.name} đang khóa để dành. Muốn dùng thì mở khóa ở trang "
                                   "Quỹ nha.")
        if (f is not None and not plan.is_need and amount > 0
                and (f.type == FundType.BILLS
                     or (f.type == FundType.BUFFER and amount > buffer_surplus(f)))):
            raise RescueError(422, "Khoản \"muốn\" chỉ dùng phần Quỹ Dự phòng vượt mức dự "
                                   "phòng, không ứng Quỹ Nhà nha.")
        if fid not in caps:
            if amount > 0:
                raise RescueError(422, f"{name} không có trong phương án này nha.")
            continue
        cap = caps[fid]
        if cap is not None and amount > cap:
            raise RescueError(422, f"{name} chỉ lấy được tối đa {vnd(cap)} trong phương án này.")
        amounts[fid] = amount
    for fid, amount in amounts.items():
        have = state.wallet_balance if fid == WALLET_ID else funds[fid].balance if (
            fid in funds) else 0
        if amount > have:
            name = "Ví" if fid == WALLET_ID else funds[fid].name if fid in funds else fid
            raise RescueError(422, f"{name} chỉ có {vnd(have)}, không đủ {vnd(amount)} để ứng.")
    amounts = {k: v for k, v in amounts.items() if v > 0}

    day = plan.on_date or state.today
    old = {s.fund_id: s for s in plan.sources if s.kind == "fund"}
    old_adv = {a.from_fund: a for a in plan.advances}
    sources = [s for s in plan.sources if s.kind != "fund"]
    l1 = []
    advances = []
    for fid, amount in amounts.items():
        label = old[fid].label if fid in old else (
            "Ví MoMo" if fid == WALLET_ID else funds[fid].name)
        l1.append(RescueSource(kind="fund", label=label, amount=amount, available_on=day,
                               certainty=1.0, fund_id=fid,
                               max_amount=old[fid].max_amount if fid in old else None))
        f = funds.get(fid)
        if f is None or f.type not in (FundType.BILLS, FundType.GOAL):
            continue
        due = fund_due(f, state, day)
        repay_by = old_adv[fid].repay_by if fid in old_adv else (
            due - timedelta(days=BILLS_MARGIN_DAYS) if due else day + timedelta(days=30))
        if repay_by <= day and f.type == FundType.GOAL:
            continue
        advances.append(InternalAdvance(id=f"adv-{plan.id}-{fid}", from_fund=fid, amount=amount,
                                        repay_by=max(repay_by, day), reason=plan.reason))
    total = sum(amounts.values())
    shortfall = max(0, plan.need - total)
    dues = {a.from_fund: (fund_due(funds[a.from_fund], state, day)
                          or a.repay_by + timedelta(days=BILLS_MARGIN_DAYS)) for a in advances}
    if shortfall == 0:
        sources = []
    new = plan.model_copy(update={
        "sources": [*l1, *sources], "advances": advances, "shortfall": shortfall,
        "layer": 2 if shortfall else 1, "checkpoint": checkpoint_for(dues, day),
        "pay_now": total >= plan.need,
    })
    if analysis is None:
        return new, amounts
    adv = _bills_advance(advances, state)
    due = dues.get(adv.from_fund) if adv else None
    extra = 0
    for _ in range(MAX_FIX_ROUNDS):
        split, uncovered = bills_split(state, analysis, advances, day, due, extra)
        new = new.model_copy(update={"income_split": split})
        if uncovered > 0:
            raise RescueError(422, f"Ứng {vnd(adv.amount if adv else 0)} từ Quỹ Nhà thì tới hạn "
                                   "không kịp đủ tiền hóa đơn. Bạn kéo bớt Quỹ Nhà nha.")
        if not new.pay_now:
            return new, amounts
        after = _execute(state, new, amounts).state
        risks = beyond_food(project_detail(after, analysis, day, _project_end(new, dues, day),
                                           daily_by_category), food_deficit(plan))
        bill_short = sum(r.amount for r in risks if r.kind == "bill"
                         and adv is not None and r.fund_id == adv.from_fund)
        if bill_short > 0 and split is not None:
            extra += bill_short
            continue
        bad = [r for r in risks if r.kind in ("negative", "bill", "unrepaid")]
        if bad:
            raise RescueError(422, f"Chỉnh như vậy thì {bad[0].text[0].lower()}{bad[0].text[1:]} "
                                   "Bạn thử kéo lại thanh kéo nha.")
        return new.model_copy(update={"risks": []}), amounts
    raise RescueError(422, "Chỉnh như vậy thì Quỹ Nhà không kịp đủ tiền hóa đơn. Bạn thử kéo lại "
                           "thanh kéo nha.")


def _layer2_proposals(plan: RescuePlan, today: date) -> list[Proposal]:
    out = []
    for i, s in enumerate(plan.sources):
        if s.kind not in PROPOSAL_KINDS:
            continue
        common = {"plan_id": plan.id, "key": f"rescue-{plan.id}-{s.kind}-{i}"}
        if s.kind == "frugal_mode" and s.rule is not None:
            out.append(Proposal(
                id=f"p-{plan.id}-{i}-{s.kind}", kind="add_rule",
                payload={**common, "rule": s.rule.model_dump(mode="json"),
                         "source": s.model_dump(mode="json")},
                reason=f"{s.label}, để dành thêm khoảng {vnd(s.amount)} cho khoản đang thiếu.",
                if_not="Nếu không tằn tiện, phần thiếu phải gom từ cách khác.",
                created_on=today))
            continue
        reason = {
            "pause_subscription": f"{s.label} để giữ lại {vnd(s.amount)}. Bạn tự tạm dừng gói "
                                  "trong app nhé, Momchi nhắc lại sau khi qua đợt này.",
            "collect_receivable": f"{s.label}. Momchi soạn sẵn tin nhắn, bạn tự gửi nha.",
            "group_fund": f"Tạo Quỹ nhóm tạm nhờ gia đình góp khoảng {vnd(s.amount)}. Duyệt thì "
                          "Momchi tạo Quỹ nhóm ở trang Quỹ, bạn tự gửi lời nhờ soạn sẵn nha.",
            "credit": f"{s.label}. Momchi không tự làm việc này, bạn cân nhắc thật kỹ nhé.",
        }[s.kind]
        out.append(Proposal(
            id=f"p-{plan.id}-{i}-{s.kind}", kind="rescue",
            payload={**common, "source": s.model_dump(mode="json")}, reason=reason,
            if_not=f"Nếu không, khoản thiếu {vnd(plan.shortfall)} cần gom từ cách khác.",
            created_on=today))
    return out


@dataclass
class Confirmed:
    state: UserState
    plan: RescuePlan
    action: ActionLog | None
    proposals: list[Proposal]
    transaction: Transaction | None
    message: str


def confirm_rescue(state: UserState, plan_id: str, adjustments: dict[str, int], now: datetime,
                   analysis: Analysis | None = None,
                   daily_by_category: dict[Category, int] | None = None,
                   mode: str | None = None) -> Confirmed:
    """User bấm "Gom & trả …" (phương án có `payment`) hoặc "Gom về ví": thực hiện lớp 1 (đồng ý
    rõ ràng, kể cả ứng Quỹ Nhà), tạo Lời dặn cho lớp 2. Idempotent: phương án đã xác nhận → 409.
    Có `analysis` thì phương án đã chỉnh thanh kéo được mô phỏng lại (422 nếu có ngày âm / Quỹ
    Nhà thiếu hóa đơn). `mode`: "pay" (mặc định) trả luôn; "hold" gom về ví và giữ (WalletHold).
    Phương án đã có `payment` (thanh toán quét mã) thì luôn "pay": biết rõ trả cho ai."""
    plan = next((p for p in state.rescue_plans if p.id == plan_id), None)
    if plan is None:
        raise RescueError(404, f"Không tìm thấy phương án {plan_id}")
    if plan.status == "confirmed":
        raise RescueError(409, "Phương án này đã được thực hiện rồi nha.")
    if plan.on_date and plan.on_date != state.today:
        raise RescueError(409, f"Phương án lập ngày {_d(plan.on_date)}, giờ đã khác ngày. Bạn "
                               "bấm \"Cần tiền gấp\" lại để Momchi tính theo số dư mới nhé.")
    mode = "pay" if plan.payment is not None or mode is None else mode
    plan, amounts = _adjusted(state, plan, adjustments, analysis, daily_by_category)
    ex = _execute(state, plan, amounts, mode)
    plan = ex.plan.model_copy(update={"status": "confirmed"})
    hold = mode == "hold" and plan.pay_now
    names = {f.id: f.name for f in state.funds} | {WALLET_ID: "ví"}
    action = None
    if ex.moves or ex.transaction:
        bills = [a for a in plan.advances
                 if any(f.id == a.from_fund and f.type == FundType.BILLS for f in state.funds)]
        consent = (("Bạn đã xác nhận \"Gom về ví\"" if hold else
                    "Bạn đã xác nhận \"Gom & thanh toán\"")
                   + (f", kể cả ứng {vnd(sum(a.amount for a in bills))} từ Quỹ Nhà & Hóa đơn — "
                      "việc Momchi không bao giờ tự làm" if bills else "") + ".")
        repay = "; ".join(f"hoàn {vnd(a.amount)} cho {names.get(a.from_fund, a.from_fund)} "
                          f"trước {_d(a.repay_by)}" for a in plan.advances)
        action = ActionLog(
            id=f"a-rescue-{plan.id}", at=now, action=ACTION,
            description=(f"Gom {vnd(sum(amounts.values()))} về ví, giữ {vnd(plan.need)} cho "
                         f"{plan.reason}" if hold else
                         f"Gom {vnd(sum(amounts.values()))} và thanh toán {vnd(plan.need)}: "
                         f"{plan.reason}"),
            reason=consent + (f" Momchi sẽ tự {repay}." if repay else "") + (
                f" Khoản thu chắc chắn kế tiếp chia thêm cho "
                f"{names.get(bills[0].from_fund, bills[0].from_fund)} (tạm thời tới "
                f"{_d(plan.income_split.expires_on)}) để đủ tiền hóa đơn."
                if bills and plan.income_split and plan.income_split.expires_on else ""),
            rule_type=None, undo_until=None,
            payload={"plan_id": plan.id, "amount": plan.need,
                     "moves": [{"from_fund": s, "to_fund": d, "amount": a}
                               for s, d, a in ex.moves],
                     "advances": [a.id for a in plan.advances],
                     "tx_id": ex.transaction.id if ex.transaction else None,
                     "hold_id": f"hold-{plan.id}" if hold else None})
    proposals = _layer2_proposals(plan, state.today) if plan.shortfall > 0 else []
    new_state = remember_plan(ex.state, plan)
    if hold:
        message = (f"{money(plan.need)} cho {plan.reason} đã về Ví MoMo và được giữ riêng. Lúc "
                   "trả, bạn quét mã như thường, ở Nguồn tiền chọn \"Tiền đã gom\". Hết ít hơn "
                   "thì nhắn Momchi, phần thừa sẽ về lại đúng Quỹ.")
        if plan.advances:
            a = min(plan.advances, key=lambda x: x.repay_by)
            message += (f" {names.get(a.from_fund, a.from_fund)} sẽ được hoàn {vnd(a.amount)} "
                        f"trước ngày {_d(a.repay_by)}.")
    elif ex.transaction and plan.advances:
        a = min(plan.advances, key=lambda x: x.repay_by)
        message = (f"Xong rồi! Momchi đã {paid_what(plan)}. "
                   f"{names.get(a.from_fund, a.from_fund)} sẽ được hoàn {vnd(a.amount)} trước "
                   f"ngày {_d(a.repay_by)}.")
    elif ex.transaction:
        message = f"Xong rồi! Momchi đã {paid_what(plan)}." + (
            "" if food_deficit(plan) else " Các Quỹ vẫn giữ đủ tiền ăn.")
    else:
        message = (f"Momchi chưa rút tiền khỏi Quỹ vì còn thiếu {vnd(plan.shortfall)}. Bạn xem các "
                   "việc cần duyệt để gom thêm nhé, đủ rồi mình làm tiếp.")
    if (ex.transaction or hold) and plan.shortfall > 0:
        message += f" Còn thiếu {vnd(plan.shortfall)}, Momchi để sẵn vài cách ở mục Cần duyệt nha."
    return Confirmed(state=new_state, plan=plan, action=action, proposals=proposals,
                     transaction=ex.transaction, message=message)


__all__ = [
    "CERTAIN", "IRREGULAR_FACTOR", "Confirmed", "Gap", "RescueError", "RescueTexts",
    "checkpoint_for", "clear_cache", "compute_gap", "confirm_rescue", "counted_amount",
    "bills_split", "essential_need", "fund_due", "next_money", "pending_income", "plan_rescue",
    "project", "project_detail", "remember_plan", "write_texts",
]
