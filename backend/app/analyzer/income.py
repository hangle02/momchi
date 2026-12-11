"""Thu nhập: tổng theo tháng, đều hay biến động, dự báo các khoản thu 30 ngày tới.

certainty: nguồn định kỳ (cùng ngày mỗi tháng) = 1.0; nguồn thường xuyên (≤ 10 ngày/lần, VD gia
sư) = 0.8 × tỉ lệ tháng có tiền; nguồn thưa (khách freelance) = 0.5 × tỉ lệ tháng có tiền.
Nguồn chỉ xuất hiện một lần không được dự báo.
"""

from __future__ import annotations

import calendar
from collections import defaultdict
from datetime import date, timedelta
from statistics import mean, median, pstdev

from app.analyzer.recurring import RecurringGroup
from app.models import (
    Category,
    Direction,
    IncomeChange,
    IncomeForecast,
    IncomeSourceChange,
    Transaction,
)

REGULAR_MAX_CV = 0.10
CHANGE_MIN_RATIO = 0.05  # tổng thu/tháng đổi dưới 5% (nguồn khác bù lại) thì không báo
FORECAST_DAYS = 30
FREQUENT_MAX_INTERVAL = 10
FREQUENT_CERTAINTY = 0.8
SPORADIC_CERTAINTY = 0.5


def month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def months_between(start: date, end: date) -> list[str]:
    out, y, m = [], start.year, start.month
    while (y, m) <= (end.year, end.month):
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def income_txs(txs: list[Transaction]) -> list[Transaction]:
    return [t for t in txs if t.direction == Direction.IN and t.category == Category.INCOME]


def income_by_month(txs: list[Transaction]) -> dict[str, int]:
    out: dict[str, int] = defaultdict(int)
    for t in income_txs(txs):
        out[month_key(t.date)] += t.amount
    return dict(sorted(out.items()))


def complete_months(txs: list[Transaction], today: date) -> list[str]:
    """Tháng đã kết thúc trước tháng của `today` VÀ nằm trọn trong khoảng có dữ liệu.

    Không tính tháng sau ngày giao dịch cuối (VD clock đặt xa sau lịch sử) là "0 thu nhập", và bỏ
    tháng cuối nếu dữ liệu dừng giữa tháng.
    """
    if not txs:
        return []
    first = min(t.date for t in txs)
    last = max(t.date for t in txs)
    last_full = last.day == calendar.monthrange(last.year, last.month)[1]
    return [m for m in months_between(first, min(today, last))
            if m < month_key(today) and (m < month_key(last) or last_full)]


def income_cv(by_month: dict[str, int], months: list[str]) -> float:
    values = [by_month.get(m, 0) for m in months]
    if not values or mean(values) == 0:
        return 0.0
    return pstdev(values) / mean(values)


MIN_MONTHS_FOR_REGULAR = 2


def income_type(by_month: dict[str, int], months: list[str]) -> str:
    """Chưa đủ ≥ 2 tháng trọn vẹn → "variable" (thận trọng), không để CV=0 thành "regular"."""
    if len(months) < MIN_MONTHS_FOR_REGULAR:
        return "variable"
    return "regular" if income_cv(by_month, months) <= REGULAR_MAX_CV else "variable"


def _monthly_dates(day: int, start: date, end: date) -> list[date]:
    out = []
    for m in months_between(start, end + timedelta(days=31)):
        y, mo = int(m[:4]), int(m[5:])
        d = date(y, mo, min(day, calendar.monthrange(y, mo)[1]))
        if start <= d <= end:
            out.append(d)
    return out


def forecast_income(
    txs: list[Transaction], recurring: list[RecurringGroup], today: date,
    months: list[str] | None = None,
) -> list[IncomeForecast]:
    end = today + timedelta(days=FORECAST_DAYS)
    incomes = income_txs(txs)
    months = months or sorted({month_key(t.date) for t in incomes})
    out: list[IncomeForecast] = []

    regular = {g.merchant: g for g in recurring if g.direction == Direction.IN}
    for g in regular.values():
        received = {month_key(t.date) for t in g.txs if t.date <= today}
        for d in _monthly_dates(g.day_of_month, today, end):
            if month_key(d) in received:  # tiền tháng này đã về (đúng hôm nay hoặc về sớm)
                continue
            out.append(IncomeForecast(date=d, amount=g.amount, certainty=1.0, source=g.merchant))

    by_source: dict[str, list[Transaction]] = defaultdict(list)
    for t in incomes:
        if t.merchant not in regular:
            by_source[t.merchant].append(t)
    for source, items in by_source.items():
        if len(items) < 2:
            continue
        items.sort(key=lambda t: t.date)
        # Chỉ đếm tháng trọn vẹn ở cả tử và mẫu (tháng hiện tại dở dang không làm tỉ lệ > 1).
        active = (len({month_key(t.date) for t in items} & set(months)) / len(months)
                  if months else 1.0)
        span = (items[-1].date - items[0].date).days
        avg_interval = span / (len(items) - 1)
        amount = round(median(t.amount for t in items))
        if avg_interval <= FREQUENT_MAX_INTERVAL:
            step = max(1, round(avg_interval))
            certainty = FREQUENT_CERTAINTY
        else:
            step = max(1, round(median((b.date - a.date).days
                                       for a, b in zip(items, items[1:], strict=False))))
            certainty = SPORADIC_CERTAINTY
        certainty = min(certainty, round(certainty * active, 2))
        d = items[-1].date + timedelta(days=step)
        while d < today:
            d += timedelta(days=step)
        while d <= end:
            out.append(IncomeForecast(date=d, amount=amount, certainty=certainty, source=source))
            d += timedelta(days=step)
    return sorted(out, key=lambda f: (f.date, -f.certainty, f.source))


def income_change(by_month: dict[str, int], months: list[str],
                  recurring: list[RecurringGroup]) -> IncomeChange | None:
    """Thu nhập đổi mức: có nguồn thu định kỳ đổi mức (`RecurringGroup.level_since`), mốc là
    tháng đổi của nguồn đổi nhiều tiền nhất (một khoản phụ đổi ít sau đó không che mất lần lên
    lương). Cần ≥ 1 tháng trọn trước và sau mốc đó, và tổng thu/tháng đổi ≥ 5%."""
    shifted = [g for g in recurring if g.direction == Direction.IN and g.level_since is not None]
    if not shifted:
        return None
    main = max(shifted, key=lambda g: (abs(g.amount - (g.previous_amount or 0)), g.level_since))
    since = month_key(main.level_since)
    before_m = [m for m in months if m < since]
    after_m = [m for m in months if m >= since]
    if not before_m or not after_m:
        return None
    before = round(mean(by_month.get(m, 0) for m in before_m))
    after = round(mean(by_month.get(m, 0) for m in after_m))
    if before <= 0 or abs(after - before) < CHANGE_MIN_RATIO * before:
        return None
    sources = [IncomeSourceChange(source=g.merchant, before=g.previous_amount or 0,
                                  after=g.amount, since=g.level_since)
               for g in sorted(shifted, key=lambda g: (g.level_since, g.merchant))]
    return IncomeChange(direction="up" if after > before else "down", since=since,
                        before=before, after=after, sources=sources)


def regularity_months(months: list[str], change: IncomeChange | None) -> list[str]:
    """Tháng để xét thu nhập đều hay biến động: đổi mức thì xét từ tháng đổi (2,5tr → 6tr không
    phải "lên xuống"); mới có < 2 tháng trọn theo mức mới thì xét các tháng trước mốc."""
    if change is None:
        return months
    after = [m for m in months if m >= change.since]
    if len(after) >= MIN_MONTHS_FOR_REGULAR:
        return after
    return [m for m in months if m < change.since] or months


def income_months(months: list[str], change: IncomeChange | None) -> list[str]:
    """Tháng dùng để tính mức thu nhập hiện tại: đổi mức thì chỉ từ tháng đổi."""
    if change is None:
        return months
    return [m for m in months if m >= change.since] or months
