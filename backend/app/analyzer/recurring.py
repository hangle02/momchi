"""Khoản định kỳ hằng tháng: cùng merchant, số tiền ±10%, mỗi tháng một lần, cùng ngày trong tháng.

Hóa đơn điện/nước (`nha_o`, `hoa_don`) thay đổi theo mùa (dữ liệu persona: tới ±30%) nên được
nới ±35%. Merchant đã là chu kỳ mua (Watsons ~31 ngày) không tính: ngày mua trôi dần, không cố định.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from statistics import median

from app.models import Category, Direction, RecurringPayment, Transaction

AMOUNT_TOLERANCE = 0.10
BILL_AMOUNT_TOLERANCE = 0.35
BILL_CATEGORIES = frozenset({Category.HOUSING, Category.BILLS})
DAY_TOLERANCE = 3
MIN_MONTHS = 3


@dataclass
class RecurringGroup:
    merchant: str
    direction: Direction
    category: Category
    txs: list[Transaction]  # theo ngày tăng dần

    @property
    def day_of_month(self) -> int:
        return round(median(t.date.day for t in self.txs))

    @property
    def amount(self) -> int:
        return round(median(t.amount for t in self.txs[-3:]))


def _day_distance(a: int, b: int) -> int:
    d = abs(a - b)
    return min(d, 31 - d)  # 30/31 và 1 coi là gần nhau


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
        members = [t for t in items if abs(t.amount - mid) <= tol * mid]
        months = [(t.date.year, t.date.month) for t in members]
        if len(members) < MIN_MONTHS or len(set(months)) != len(months):
            continue  # nhiều lần/tháng (gia sư hằng tuần, xe ôm) → không phải khoản hằng tháng
        day = median(t.date.day for t in members)
        members = [t for t in members if _day_distance(t.date.day, round(day)) <= DAY_TOLERANCE]
        if len(members) < MIN_MONTHS:
            continue
        intervals = [(b.date - a.date).days for a, b in zip(members, members[1:], strict=False)]
        if not 25 <= median(intervals) <= 35:
            continue
        groups.append(RecurringGroup(merchant, direction, category, members))
    return sorted(groups, key=lambda g: (g.day_of_month, g.merchant))


def recurring_payments(groups: list[RecurringGroup]) -> list[RecurringPayment]:
    return [RecurringPayment(merchant=g.merchant, amount=g.amount, day_of_month=g.day_of_month,
                             category=g.category)
            for g in groups if g.direction == Direction.OUT]
