"""Số liệu đầu vào cho planner (thuần, deterministic).

Mọi con số LLM được thấy và validator dùng để kiểm tra đều tính ở đây từ `Analysis`, để LLM chỉ
diễn giải chứ không tự tính (không bịa số).
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from datetime import date
from statistics import mean

from app.analyzer.income import income_type, regularity_months
from app.analyzer.text import norm
from app.models import (
    Analysis,
    Category,
    IncomeForecast,
    RecurringPayment,
    RestockCycle,
    SpendingRhythm,
    Transaction,
)
from app.planner.blend import ObservedSpend, blend_spend

DEFAULT_WALLET_FLOAT = 200_000
STUDENT_INCOME_MAX = 10_000_000  # thu nhập/tháng dưới mức này: mục tiêu dự phòng nhỏ (1tr)
STUDENT_BUFFER_TARGET = 1_000_000
BUFFER_ROUND = 500_000
GOAL_MAX_LEN = 300

# Danh mục chi chính: nếu có chi thì phải thuộc đúng 1 Quỹ.
MAIN_CATEGORIES = (Category.FOOD, Category.TRANSPORT)

# Khoản định kỳ thuộc các danh mục này do Quỹ chi tiêu tương ứng chịu, không vào Quỹ Nhà & Hóa đơn.
NON_BILL_CATEGORIES = frozenset({
    Category.FOOD, Category.TRANSPORT, Category.ENTERTAINMENT, Category.SHOPPING,
    Category.PERSONAL_CARE, Category.INCOME,
})
BILL_BASE_CATEGORIES = (Category.HOUSING, Category.BILLS, Category.SUBSCRIPTION)

# Chỉ nhận ý thích hạn mức ngày RÕ RÀNG; các cụm trần như "mỗi ngày", "hằng ngày" quá chung chung
# ("tiết kiệm mỗi ngày một ít", "ăn sáng hằng ngày") nên không dùng. Chữ đã bỏ dấu (xem `norm`).
_DAILY_PATTERNS = [
    r"han muc (?:moi |hang |theo )?ngay",
    r"moi sang rut",
    r"rut .{0,20}(?:moi sang|moi ngay|hang ngay)",
    r"tien tieu (?:moi |hang )?ngay",
    r"(?:thich|muon|quen).{0,20}(?:han muc|rut).{0,20}ngay",
]
_NEGATIONS = frozenset({"khong", "chang", "chua", "dung", "ko"})
_NEGATION_WINDOW = 4  # số từ trước chỗ khớp được xét phủ định

_AMOUNT = r"\d+(?:[.,]\d+)?\s*(?:k|nghin|ngan|tr|trieu|d|vnd|dong)\b"
# Phần đi kèm sau cụm hạn mức ngày: số tiền ("280k") và "về ví", để bỏ khỏi mục tiêu để dành.
_DAILY_TAIL = rf"(?:\s*(?:{_AMOUNT}|\d{{4,}}))?(?:\s*ve vi)?"
_DAILY_RE = re.compile("(?:" + "|".join(_DAILY_PATTERNS) + ")" + _DAILY_TAIL)
_SAVING_HINT_RE = re.compile(
    r"de danh|tiet kiem|\bmua\b|\bdi\b|du lich|\bquy\b|"
    rf"{_AMOUNT}|\d+\s*(?:thang|tuan|nam)\b|thang (?:sau|toi)|truoc\s+\d|\bhan\b"
)
_AMOUNT_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tr|trieu|d|vnd|dong)?\b")
_UNIT = {"k": 1_000, "nghin": 1_000, "ngan": 1_000, "tr": 1_000_000, "trieu": 1_000_000}


def _negated(text: str, start: int) -> bool:
    words = text[:start].split()[-_NEGATION_WINDOW:]
    return any(w in _NEGATIONS for w in words)


def _daily_matches(goal: str | None) -> list[tuple[str, bool]]:
    """[(đoạn khớp kèm số tiền/"về ví", có bị phủ định không)]."""
    if not goal:
        return []
    text = norm(goal)
    return [(m.group(0), _negated(text, m.start())) for m in _DAILY_RE.finditer(text)]


def wants_daily_allowance(goal: str | None) -> bool:
    """User nói rõ thích phong cách hạn mức ngày (persona B: "mỗi sáng rút 280k về ví")."""
    return any(not neg for _, neg in _daily_matches(goal))


def daily_amount_hint(goal: str | None) -> int | None:
    """Số tiền user nói kèm ý hạn mức ngày ("rút 280k"), nếu có."""
    for chunk, neg in _daily_matches(goal):
        if neg:
            continue
        for m in _AMOUNT_RE.finditer(chunk):
            num, unit = m.group(1), m.group(2)
            value = float(num.replace(",", "."))
            if unit in _UNIT:
                return round(value * _UNIT[unit])
            if unit is None and "." not in num and "," not in num and value >= 1_000:
                return int(value)
            if unit in ("d", "vnd", "dong"):
                return round(value)
    return None


def wants_goal_fund(goal: str | None) -> bool:
    """Mục tiêu có ý để dành/mua/đi thật (không chỉ là nói về phong cách hạn mức ngày)."""
    if not goal:
        return False
    rest = _DAILY_RE.sub(" ", norm(goal))
    return bool(_SAVING_HINT_RE.search(rest))


def clean_goal(goal: str | None) -> str | None:
    if goal is None:
        return None
    goal = " ".join(goal.split())[:GOAL_MAX_LEN]
    return goal or None


@dataclass(frozen=True)
class PlanContext:
    today: date
    goal: str | None
    wants_daily: bool
    goal_fund: bool  # mục tiêu có ý để dành thật → có Quỹ Mục tiêu
    daily_amount: int | None  # số tiền user nói kèm hạn mức ngày
    income: int  # thu nhập dự kiến/tháng (TB các tháng đã trọn)
    income_type: str
    income_min: int
    income_max: int
    months: int  # số tháng dùng để tính trung bình chi
    recurring: tuple[RecurringPayment, ...]
    spend_avg: dict[Category, int]  # chi TB/tháng theo danh mục, đã bỏ khoản bất thường
    # Chi từng tháng đã trọn theo danh mục (đã bỏ khoản bất thường), để dự đoán cận trên hóa đơn.
    spend_months: tuple[dict[Category, int], ...]
    rhythms: tuple[SpendingRhythm, ...]
    cycles: tuple[RestockCycle, ...]
    unexpected: tuple[Transaction, ...]
    unexpected_monthly: int  # chi bất thường TB/tháng
    buffer_target: int
    wallet_float: int
    next_certain_income: IncomeForecast | None
    receivables_total: int
    # Tài khoản thật: số liệu ước tính từ câu trả lời, chưa có lịch sử thật ("N tháng qua").
    declared: bool = False
    # Tài khoản thật (có câu trả lời hoặc lịch sử nhập từ QLTC): bố cục Quỹ tách Ăn uống / Đi lại.
    real_account: bool = False
    # Tài khoản thật đã có đủ ngày tự ghi để trộn (planner/blend.py): chi hằng ngày là số trộn giữa
    # câu trả lời và `observed_days` ngày người dùng ghi lại. 0 = chưa trộn.
    observed_days: int = 0
    # Các ngày trong tháng có khoản thu chắc chắn (30 ngày tới), mỗi nguồn một ngày (lần gần
    # nhất), tăng dần. VD lương ngày 10 + bố mẹ gửi ngày 1 → (1, 10). Chỉ câu tóm tắt của kế
    # hoạch dự phòng (fallback._summary, tài khoản thật) dùng; prompt LLM vẫn chỉ nhận
    # next_certain_income.
    certain_income_days: tuple[int, ...] = ()

    @property
    def main_categories(self) -> list[Category]:
        return [c for c in MAIN_CATEGORIES if self.spend_avg.get(c, 0) > 0]

    def rhythm(self, category: Category) -> SpendingRhythm | None:
        return next((r for r in self.rhythms if r.category == category), None)


def _month(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def _complete(keys, today: date) -> list[str]:
    current = _month(today)
    done = sorted(k for k in keys if k < current)
    return done or sorted(keys)


def essentials_monthly(recurring, spend_avg: dict[Category, int], cycles) -> int:
    fixed = sum(r.amount for r in recurring)
    daily = spend_avg.get(Category.FOOD, 0) + spend_avg.get(Category.TRANSPORT, 0)
    restock = sum(round(c.typical_amount * 30 / c.interval_days) for c in cycles)
    return fixed + daily + restock


def _income_days(certain: list[IncomeForecast]) -> tuple[int, ...]:
    """Mỗi nguồn (người gửi) lấy ngày của lần về gần nhất: một nguồn ngày 30 lùi về 28 ở tháng
    ngắn không bị đếm thành hai ngày. `certain` đã xếp theo ngày."""
    first: dict[str, int] = {}
    for i in certain:
        first.setdefault(i.source, i.date.day)
    return tuple(sorted(set(first.values())))


def build_context(
    analysis: Analysis, today: date, goal: str | None = None,
    wallet_float: int | None = None, declared: bool = False,
    observed: ObservedSpend | None = None, real_account: bool = False,
) -> PlanContext:
    """`observed` (tài khoản thật): chi hằng ngày trộn giữa nền ước tính và dữ liệu thật
    (planner/blend.py), áp vào `spend_avg` trước khi tính mức dự phòng.

    Thu nhập đổi mức (`analysis.income_change`): lương giảm thì tính theo các tháng từ mốc đổi;
    lương tăng thì lập kế hoạch theo các tháng trước mốc (mức cũ), rồi
    `planner/income_change.py` đổi sang mức mới theo lựa chọn của người dùng. `level` (mức hiện
    tại) quyết các ngưỡng theo thu nhập, VD mức dự phòng."""
    income_months = _complete(analysis.income_by_month, today)
    itype = analysis.income_type
    level_months = income_months
    if (change := analysis.income_change) is not None:
        level_months = [m for m in income_months if m >= change.since] or income_months
        up = change.direction == "up"
        use = ([m for m in income_months if m < change.since] if up else level_months)
        use = use or income_months
        itype = income_type(analysis.income_by_month,
                            use if up else regularity_months(income_months, change))
        income_months = use
    incomes = [analysis.income_by_month[m] for m in income_months] or [0]
    income = round(mean(incomes))
    level = round(mean(analysis.income_by_month.get(m, 0) for m in level_months)) or income

    spend_months = _complete(analysis.spending_by_category, today)
    # Khoản trộn đã tính là chi hằng ngày (blend.py, `reclaimed`) không còn là chi bất thường.
    reclaimed = observed.reclaimed if observed is not None and observed.weight > 0 else frozenset()
    unexpected = tuple(t for t in analysis.unexpected
                       if _month(t.date) in spend_months and t.id not in reclaimed)
    totals: dict[Category, int] = {}
    for m in spend_months:
        for cat, v in analysis.spending_by_category[m].items():
            totals[cat] = totals.get(cat, 0) + v
    for t in unexpected:
        cat = t.category or Category.OTHER
        totals[cat] = totals.get(cat, 0) - t.amount
    n = max(1, len(spend_months))
    spend_avg = blend_spend({c: round(v / n) for c, v in totals.items() if v > 0}, observed)
    per_month: list[dict[Category, int]] = []
    for m in spend_months:
        month = dict(analysis.spending_by_category[m])
        for t in unexpected:
            if _month(t.date) == m:
                cat = t.category or Category.OTHER
                month[cat] = month.get(cat, 0) - t.amount
        per_month.append(month)
    if income <= 0:  # không có thu nhập: tính % trên mức chi để tỉ lệ vẫn có nghĩa
        income = max(1, sum(spend_avg.values()))

    unexpected_monthly = math.ceil(sum(t.amount for t in unexpected) / n)
    if level < STUDENT_INCOME_MAX:
        buffer_target = STUDENT_BUFFER_TARGET
    else:
        need = essentials_monthly(analysis.recurring, spend_avg, analysis.restock_cycles)
        buffer_target = math.ceil(need / BUFFER_ROUND) * BUFFER_ROUND
    buffer_target = max(buffer_target, max((t.amount for t in unexpected), default=0))

    certain = sorted((i for i in analysis.upcoming_income if i.certainty >= 1.0),
                     key=lambda i: i.date)
    goal = clean_goal(goal)
    return PlanContext(
        today=today, goal=goal, wants_daily=wants_daily_allowance(goal),
        goal_fund=wants_goal_fund(goal), daily_amount=daily_amount_hint(goal),
        income=income, income_type=itype,
        income_min=min(incomes), income_max=max(incomes), months=len(spend_months),
        recurring=tuple(analysis.recurring), spend_avg=spend_avg, spend_months=tuple(per_month),
        rhythms=tuple(analysis.rhythms), cycles=tuple(analysis.restock_cycles),
        unexpected=unexpected, unexpected_monthly=unexpected_monthly,
        buffer_target=buffer_target,
        wallet_float=wallet_float if wallet_float and wallet_float > 0 else DEFAULT_WALLET_FLOAT,
        next_certain_income=certain[0] if certain else None,
        receivables_total=sum(r.amount for r in analysis.receivables),
        declared=declared,
        real_account=real_account or declared,
        observed_days=observed.days if observed is not None and observed.weight > 0 else 0,
        certain_income_days=_income_days(certain),
    )
