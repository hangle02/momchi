"""Nhịp chi tiêu & chu kỳ mua sắm — để Momchi không chia đều tiền theo ngày một cách máy móc.

1. `detect_rhythm`: người nấu ăn đi chợ 1 lần/tuần (khoản lớn) rồi các ngày sau chi rất ít.
   → cadence "weekly_lump"; `expected_spend` tính nhu cầu theo nhịp thật, nên ngay sau buổi đi
   chợ Quỹ Ăn uống thấp vẫn được coi là "Ổn".
2. `detect_restock_cycles`: đồ dùng cá nhân (dầu gội, mỹ phẩm…) hết cùng lúc → 1–2 tháng mua
   một đợt lớn. Học khoảng cách giữa các lần mua ở từng cửa hàng → dự đoán lần tới + số tiền.
   Giới hạn dữ liệu: lịch sử thanh toán chỉ có cửa hàng + số tiền, không có từng món → dự đoán
   theo **chu kỳ cửa hàng**; muốn theo từng món cần user nhập/chụp hóa đơn (P1).
3. `restock_reminder`: nhắc trước khi dự kiến hết, kèm ngày sale gần nhất (lịch tham khảo).

Tất cả deterministic, không gọi LLM. LLM chỉ viết câu nhắc từ output này.
"""

from __future__ import annotations

import functools
import json
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from statistics import median

from app.models import Category, Direction, RestockCycle, SpendingRhythm, Transaction
from app.rules.routing import classify

SALE_CALENDAR_PATH = Path(__file__).resolve().parents[2] / "data" / "sale_calendar.json"


def _category(tx: Transaction) -> Category:
    return tx.category or classify(tx)[0]


def _days(start: date, end: date) -> int:
    return (end - start).days + 1


# ---------- 1. Nhịp chi ----------


def detect_rhythm(
    txs: list[Transaction], category: Category, start: date, end: date
) -> SpendingRhythm:
    items = [t for t in txs if t.direction == Direction.OUT and _category(t) == category
             and start <= t.date <= end]
    if not items:
        return SpendingRhythm(category=category, cadence="daily", daily_baseline=0)

    typical_tx = median(t.amount for t in items)
    threshold = max(3 * typical_tx, 100_000)
    lumps = [t for t in items if t.amount >= threshold]
    small = [t for t in items if t.amount < threshold]

    weeks = _days(start, end) / 7
    lumps_per_week = len(lumps) / weeks
    baseline = round(sum(t.amount for t in small) / _days(start, end))

    weekday, weekday_count = (None, 0)
    if lumps:
        weekday, weekday_count = Counter(t.date.weekday() for t in lumps).most_common(1)[0]

    if lumps_per_week >= 0.7 and weekday_count / len(lumps) >= 0.6:
        regular = [t.amount for t in lumps if t.date.weekday() == weekday]
        return SpendingRhythm(
            category=category, cadence="weekly_lump", daily_baseline=baseline,
            typical_lump=round(median(regular)), lump_weekday=weekday,
            lumps_per_week=round(lumps_per_week, 2),
        )
    cadence = "daily" if lumps_per_week < 0.3 else "irregular"
    return SpendingRhythm(category=category, cadence=cadence, daily_baseline=baseline,
                          lumps_per_week=round(lumps_per_week, 2))


def expected_spend(rhythm: SpendingRhythm, start: date, end: date) -> int:
    """Nhu cầu chi dự kiến trong [start, end] theo nhịp thật (không chia đều)."""
    if end < start:
        return 0
    total = rhythm.daily_baseline * _days(start, end)
    if rhythm.cadence == "weekly_lump" and rhythm.lump_weekday is not None:
        lump_days = sum(
            1 for i in range(_days(start, end))
            if (start + timedelta(days=i)).weekday() == rhythm.lump_weekday
        )
        total += lump_days * rhythm.typical_lump
    return total


def coverage(balance: int, rhythm: SpendingRhythm, today: date, next_income: date) -> float:
    """Độ phủ = số dư ÷ nhu cầu đến hôm trước lần có tiền kế tiếp (design.md §5)."""
    need = expected_spend(rhythm, today, next_income - timedelta(days=1))
    return float("inf") if need == 0 else balance / need


# ---------- 2. Chu kỳ mua sắm ----------


def detect_restock_cycles(
    txs: list[Transaction],
    categories: frozenset[Category] = frozenset({Category.PERSONAL_CARE, Category.SHOPPING}),
    min_occurrences: int = 3,
    max_cv: float = 0.25,
) -> list[RestockCycle]:
    by_merchant: dict[str, list[Transaction]] = defaultdict(list)
    for t in txs:
        if t.direction == Direction.OUT and _category(t) in categories:
            by_merchant[t.merchant].append(t)

    cycles = []
    for merchant, items in by_merchant.items():
        items.sort(key=lambda t: t.date)
        if len(items) < min_occurrences:
            continue
        intervals = [(b.date - a.date).days for a, b in zip(items, items[1:], strict=False)]
        mid = median(intervals)
        if mid < 14:  # mua thường xuyên hơn 2 tuần/lần → không phải "đợt", bỏ qua
            continue
        mad = median(abs(i - mid) for i in intervals)
        cv = mad / mid
        if cv > max_cv:
            continue
        last = items[-1].date
        confidence = round(max(0.0, 1 - 2 * cv) * min(1.0, len(items) / 4), 2)
        cycles.append(RestockCycle(
            merchant=merchant, category=_category(items[-1]), interval_days=round(mid),
            typical_amount=round(median(t.amount for t in items)), last_date=last,
            next_date=last + timedelta(days=round(mid)), occurrences=len(items),
            confidence=confidence,
        ))
    return sorted(cycles, key=lambda c: c.next_date)


def weekly_saving_for(cycle: RestockCycle, today: date) -> int:
    """Góp bao nhiêu mỗi tuần để tới `next_date` đủ tiền (dùng cho rule restock_reserve)."""
    weeks_left = max(1, (cycle.next_date - today).days // 7)
    return -(-cycle.typical_amount // weeks_left)  # làm tròn lên


# ---------- 3. Nhắc mua + ngày sale ----------


def load_sale_calendar(path: Path = SALE_CALENDAR_PATH) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return [{**s, "date": date.fromisoformat(s["date"])} for s in data["sales"]]


@functools.lru_cache(maxsize=1)
def _sales_cached() -> tuple[tuple[date, str], ...]:
    return tuple((s["date"], s["name"]) for s in load_sale_calendar())


def next_sales(today: date, limit: int = 4, within_days: int = 45) -> list[str]:
    """Các đợt sale tham khảo sắp tới (kể cả hôm nay), dạng "Sale 12.12 (12/12)", cho chat."""
    end = today + timedelta(days=within_days)
    return [f"{name} ({d.day}/{d.month})" for d, name in _sales_cached()
            if today <= d <= end][:limit]


def restock_reminder(
    cycle: RestockCycle,
    today: date,
    sales: list[dict],
    remind_days_before: int = 5,
    max_wait_days: int = 5,  # đồ dùng cá nhân thường còn dư vài ngày
) -> dict | None:
    """Trả dữ liệu cho một "Lời dặn" nếu đã tới lúc nhắc, ngược lại None.

    Gợi ý chờ sale chỉ khi ngày sale không trễ quá `max_wait_days` so với ngày dự kiến hết —
    Momchi nhắc mua **đúng thứ sắp hết, trong khoản đã để dành**, không khuyến khích mua thêm.
    """
    if today < cycle.next_date - timedelta(days=remind_days_before):
        return None
    window_end = cycle.next_date + timedelta(days=max_wait_days)
    upcoming = [s for s in sales if today <= s["date"] <= window_end]
    sale = min(upcoming, key=lambda s: s["date"]) if upcoming else None
    return {
        "merchant": cycle.merchant,
        "expected_date": cycle.next_date,
        "expected_amount": cycle.typical_amount,
        "days_left": (cycle.next_date - today).days,
        "sale": sale,
    }
