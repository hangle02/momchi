"""Khoản định kỳ hằng tháng: cùng merchant, số tiền ±10%, mỗi tháng một lần, cùng ngày trong tháng.

Hóa đơn điện/nước (`nha_o`, `hoa_don`) thay đổi theo mùa (dữ liệu persona: tới ±30%) nên được
nới ±35%. Merchant đã là chu kỳ mua (Watsons ~31 ngày) không tính: ngày mua trôi dần, không cố định.

Khoản thu đổi mức (lương 2,5tr → 6tr): các lần về gần nhất (≥ `LEVEL_MIN_MONTHS` tháng liền) cùng
một mức mới, khác hẳn mức cũ (≥ `LEVEL_MIN_MONTHS` lần) → vẫn là một khoản định kỳ, gồm cả hai
mức, `level_since` = lần đầu theo mức mới, `amount` = mức mới. Chỉ áp cho tiền vào.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from statistics import median

from app.models import Category, Direction, RecurringPayment, Transaction

AMOUNT_TOLERANCE = 0.10
BILL_AMOUNT_TOLERANCE = 0.35
BILL_CATEGORIES = frozenset({Category.HOUSING, Category.BILLS})
DAY_TOLERANCE = 3
MIN_MONTHS = 3
LEVEL_MIN_MONTHS = 2  # số lần liền theo mức mới (và tối thiểu theo mức cũ) để coi là đổi mức


@dataclass
class RecurringGroup:
    merchant: str
    direction: Direction
    category: Category
    txs: list[Transaction]  # theo ngày tăng dần
    level_since: date | None = None  # đổi mức: ngày lần đầu về theo mức mới

    @property
    def day_of_month(self) -> int:
        return round(median(t.date.day for t in self.txs))

    @property
    def amount(self) -> int:
        return round(median(t.amount for t in self.current[-3:]))

    @property
    def current(self) -> list[Transaction]:
        """Các lần theo mức hiện tại (đổi mức thì chỉ từ `level_since`)."""
        if self.level_since is None:
            return self.txs
        return [t for t in self.txs if t.date >= self.level_since]

    @property
    def previous_amount(self) -> int | None:
        """Mức cũ (chỉ khi đổi mức): trung vị các lần trước `level_since`."""
        if self.level_since is None:
            return None
        return round(median(t.amount for t in self.txs if t.date < self.level_since))


def _day_distance(a: int, b: int) -> int:
    d = abs(a - b)
    return min(d, 31 - d)  # 30/31 và 1 coi là gần nhau


def _near(amount: int, level: float, tol: float) -> bool:
    return abs(amount - level) <= tol * level


def _level_shift(items: list[Transaction], tol: float) -> tuple[list[Transaction], date] | None:
    """Đổi mức: các lần cuối liền nhau cùng mức với lần cuối (≥ LEVEL_MIN_MONTHS), các lần trước
    đó có một mức cũ khác hẳn (≥ LEVEL_MIN_MONTHS lần trong ±tol quanh trung vị). Trả (các lần
    thuộc hai mức, ngày đầu mức mới)."""
    latest = items[-1].amount
    run: list[Transaction] = []
    for t in reversed(items):
        if not _near(t.amount, latest, tol):
            break
        run.append(t)
    run.reverse()
    earlier = items[:len(items) - len(run)]
    if len(run) < LEVEL_MIN_MONTHS or len(earlier) < LEVEL_MIN_MONTHS:
        return None
    old = median(t.amount for t in earlier)
    if _near(latest, old, tol) or _near(old, latest, tol):
        return None
    old_members = [t for t in earlier if _near(t.amount, old, tol)]
    if len(old_members) < LEVEL_MIN_MONTHS:
        return None
    return old_members + run, run[0].date


def _monthly_group(merchant: str, direction: Direction, category: Category,
                   members: list[Transaction], since: date | None) -> RecurringGroup | None:
    """Kiểm tra một tập lần thu/chi có phải khoản hằng tháng: mỗi tháng một lần, cùng ngày
    (±DAY_TOLERANCE), cách nhau ~1 tháng, ≥ MIN_MONTHS lần. `since`: mốc đổi mức (nếu có)."""
    months = [(t.date.year, t.date.month) for t in members]
    if len(members) < MIN_MONTHS or len(set(months)) != len(months):
        return None  # nhiều lần/tháng (gia sư hằng tuần, xe ôm) → không phải khoản hằng tháng
    day = median(t.date.day for t in members)
    members = [t for t in members if _day_distance(t.date.day, round(day)) <= DAY_TOLERANCE]
    if len(members) < MIN_MONTHS:
        return None
    intervals = [(b.date - a.date).days for a, b in zip(members, members[1:], strict=False)]
    if not 25 <= median(intervals) <= 35:
        return None
    if since is not None:  # lọc theo ngày có thể bỏ bớt lần: hai mức phải còn đủ lần
        new = [t for t in members if t.date >= since]
        old = [t for t in members if t.date < since]
        if len(new) < LEVEL_MIN_MONTHS or len(old) < LEVEL_MIN_MONTHS:
            return None
        since = new[0].date
    return RecurringGroup(merchant, direction, category, members, since)


def find_recurring(
    txs: list[Transaction], exclude_merchants: set[str] = frozenset()
) -> list[RecurringGroup]:
    """`txs` phải đã có category (analyzer.categorize)."""
    by_key: dict[tuple[str, Direction], list[Transaction]] = defaultdict(list)
    for t in txs:
        if t.merchant not in exclude_merchants:
            by_key[(t.merchant, t.direction)].append(t)

    groups = []
    for (merchant, direction), items in by_key.items():
        if len(items) < MIN_MONTHS:
            continue
        items.sort(key=lambda t: t.date)
        category = Counter(t.category for t in items).most_common(1)[0][0]
        tol = BILL_AMOUNT_TOLERANCE if category in BILL_CATEGORIES else AMOUNT_TOLERANCE
        mid = median(t.amount for t in items)
        candidates = [([t for t in items if abs(t.amount - mid) <= tol * mid], None)]
        if direction == Direction.IN and (shift := _level_shift(items, tol)) is not None:
            candidates.insert(0, shift)  # đổi mức trước; không qua kiểm tra thì về cách cũ
        for members, since in candidates:
            if (group := _monthly_group(merchant, direction, category, members, since)):
                groups.append(group)
                break
    return sorted(groups, key=lambda g: (g.day_of_month, g.merchant))


def recurring_payments(groups: list[RecurringGroup]) -> list[RecurringPayment]:
    return [RecurringPayment(merchant=g.merchant, amount=g.amount, day_of_month=g.day_of_month,
                             category=g.category)
            for g in groups if g.direction == Direction.OUT]
