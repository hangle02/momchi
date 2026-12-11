"""analyze(transactions, today) -> Analysis cho màn "Momchi hiểu bạn".

Mọi con số do code tính (deterministic). LLM chỉ phân loại lô giao dịch lạ (categorize.py).
Insight chỉ là dữ liệu (kind + data); câu chữ do FE/LLM viết sau.
"""

from __future__ import annotations

from collections import defaultdict
from statistics import mean, median

from app.analyzer.categorize import categorize
from app.analyzer.income import (
    complete_months,
    forecast_income,
    income_by_month,
    income_change,
    income_cv,
    income_months,
    income_type,
    month_key,
    regularity_months,
)
from app.analyzer.patterns import detect_restock_cycles, detect_rhythm
from app.analyzer.receivables import (
    find_group_payments,
    is_group_payment,
    receivables,
    repayment_ids,
)
from app.analyzer.recurring import find_recurring, recurring_payments
from app.llm.client import LLMClient
from app.models import (
    CASH_ADJUST_MERCHANT,
    Analysis,
    Category,
    Direction,
    Insight,
    PaymentChannel,
    Receivable,
    RecurringPayment,
    RestockCycle,
    SpendingRhythm,
    Transaction,
)

UNEXPECTED_MULTIPLE = 3
UNEXPECTED_MIN_AMOUNT = 1_000_000
REPEAT_TOLERANCE = 0.30  # cùng merchant có khoản khác lệch ≤ 30% → khoản lặp lại, không bất thường
LUMP_MAX_MULTIPLE = 2  # đợt đi chợ to hơn 2 × đợt điển hình thì vẫn xét bất thường
MAIN_CATEGORY_MIN_TXS = 10
MAX_INSIGHTS = 5
CHANGE_MIN_PCT = 0.2
CHANGE_MIN_AMOUNT = 200_000
BASELINE_ID_PREFIX = "h-"  # = synth.ACCOUNT_TX_PREFIX + "-" (không import: tránh vòng)


def _tracking_only(t: Transaction) -> bool:
    """Ghi để theo dõi ví tiền mặt, không phải chi tiêu / thu nhập của kế hoạch: tiền mặt nhận vào
    (rút ATM, được cho) và khoản đếm lại cho khớp."""
    if t.channel != PaymentChannel.CASH:
        return False
    return t.direction == Direction.IN or t.merchant == CASH_ADJUST_MERCHANT


def label_transactions(
    txs: list[Transaction], today, llm: LLMClient | None = None, allow_llm: bool = True
) -> tuple[list[Transaction], dict]:
    """Bản sao giao dịch (≤ today) đã gán category / is_recurring / is_unexpected + kết quả trung
    gian dùng cho Analysis."""
    # Tiền mặt nhận vào và khoản đếm lại chỉ để theo dõi số dư tiền mặt: không tính vào thu nhập,
    # chi tiêu theo danh mục hay dự báo tiền về của kế hoạch.
    txs = sorted((t for t in txs if t.date <= today and not _tracking_only(t)),
                 key=lambda t: (t.date, t.id))
    groups = find_group_payments(txs)
    labeled, uncertain = categorize(txs, repayment_ids(groups), llm, allow_llm=allow_llm)

    cycles = detect_restock_cycles(labeled)
    rec_groups = find_recurring(labeled, exclude_merchants={c.merchant for c in cycles})
    rec_ids = {t.id for g in rec_groups for t in g.txs}
    labeled = [t.model_copy(update={"is_recurring": t.id in rec_ids}) for t in labeled]

    rhythms = main_rhythms(labeled)
    unexpected_ids = find_unexpected(labeled, rhythms, cycles, uncertain)
    # Nền ước tính của tài khoản thật ("h-…", store/synth.py) mang sẵn nhãn khoản bất ngờ người
    # dùng kể trong câu hỏi thêm: giữ nhãn đó dù số tiền không qua ngưỡng (VD 500k khi tiêu
    # 300k/ngày). Giao dịch khác vẫn chỉ theo find_unexpected.
    labeled = [t.model_copy(update={"is_unexpected": t.id in unexpected_ids
                                    or (t.is_unexpected and t.id.startswith(BASELINE_ID_PREFIX))})
               for t in labeled]
    return labeled, {"groups": groups, "cycles": cycles, "recurring": rec_groups,
                     "rhythms": rhythms}


def _out(txs: list[Transaction]) -> list[Transaction]:
    return [t for t in txs if t.direction == Direction.OUT]


def spending_by_category(txs: list[Transaction]) -> dict[str, dict[Category, int]]:
    out: dict[str, dict[Category, int]] = defaultdict(lambda: defaultdict(int))
    for t in _out(txs):
        out[month_key(t.date)][t.category or Category.OTHER] += t.amount
    return {m: dict(sorted(c.items(), key=lambda kv: -kv[1])) for m, c in sorted(out.items())}


def main_rhythms(txs: list[Transaction]) -> list[SpendingRhythm]:
    out = _out(txs)
    if not out:
        return []
    start, end = min(t.date for t in txs), max(t.date for t in txs)
    counts: dict[Category, int] = defaultdict(int)
    for t in out:
        if not t.is_recurring and t.category != Category.TRANSFER:
            counts[t.category] += 1
    cats = [c for c, n in sorted(counts.items(), key=lambda kv: -kv[1])
            if n >= MAIN_CATEGORY_MIN_TXS or c == Category.FOOD]
    return [detect_rhythm(txs, c, start, end) for c in cats]


def find_unexpected(
    txs: list[Transaction], rhythms: list[SpendingRhythm], cycles: list[RestockCycle],
    uncertain: set[str] = frozenset(),
) -> set[str]:
    """`uncertain`: giao dịch chưa chắc danh mục (VD GrabMart) chỉ xét theo ngưỡng 1tr, vì so với
    trung vị của một danh mục có thể sai (đơn tạp hóa 380k so với trung vị ăn uống 80k)."""
    out = _out(txs)
    by_cat: dict[Category, list[Transaction]] = defaultdict(list)
    by_merchant: dict[str, list[Transaction]] = defaultdict(list)
    for t in out:
        by_cat[t.category].append(t)
        by_merchant[t.merchant].append(t)
    overall = median(t.amount for t in out) if out else 0
    lumps = {r.category: r for r in rhythms if r.cadence == "weekly_lump"}
    cycle_merchants = {c.merchant for c in cycles}

    found = set()
    for t in out:
        others = [o.amount for o in by_cat[t.category] if o.id != t.id]
        ref = median(others) if others else overall
        relative = t.id not in uncertain and t.amount >= UNEXPECTED_MULTIPLE * ref
        if not (relative or t.amount >= UNEXPECTED_MIN_AMOUNT):
            continue
        if t.is_recurring or t.merchant in cycle_merchants or is_group_payment(t):
            continue
        if any(o.id != t.id and abs(o.amount - t.amount) <= REPEAT_TOLERANCE * t.amount
               for o in by_merchant[t.merchant]):
            continue
        r = lumps.get(t.category)
        if (r and t.date.weekday() == r.lump_weekday
                and t.amount <= LUMP_MAX_MULTIPLE * r.typical_lump):
            continue
        found.add(t.id)
    return found


def build_insights(
    *, by_month: dict[str, int], months: list[str], itype: str,
    spending: dict[str, dict[Category, int]], recurring: list[RecurringPayment],
    rhythms: list[SpendingRhythm], cycles: list[RestockCycle], unexpected: list[Transaction],
    recv: list[Receivable],
) -> list[Insight]:
    values = [by_month.get(m, 0) for m in months] or list(by_month.values()) or [0]
    avg_income = round(mean(values))
    candidates: list[Insight] = [Insight(kind="income_pattern", data={
        "income_type": itype, "avg_monthly": avg_income, "min_month": min(values),
        "max_month": max(values), "cv": round(income_cv(by_month, months), 2),
        "months": len(values),
    })]
    if unexpected:
        candidates.append(Insight(kind="unexpected_total", data={
            "count": len(unexpected), "total": sum(t.amount for t in unexpected),
            "months": len(spending),
            "items": [{"merchant": t.merchant, "amount": t.amount, "date": t.date.isoformat(),
                       "category": t.category} for t in unexpected],
        }))
    for r in rhythms:
        if r.cadence == "weekly_lump":
            candidates.append(Insight(kind="weekly_lump", data={
                "category": r.category, "weekday": r.lump_weekday, "typical_lump": r.typical_lump,
                "daily_baseline": r.daily_baseline,
            }))
            break
    if cycles:
        c = cycles[0]
        candidates.append(Insight(kind="restock_cycle", data={
            "merchant": c.merchant, "interval_days": c.interval_days,
            "typical_amount": c.typical_amount, "last_date": c.last_date.isoformat(),
            "next_date": c.next_date.isoformat(),
        }))
    if recv:
        candidates.append(Insight(kind="receivables_total", data={
            "count": len(recv), "total": sum(r.amount for r in recv)}))

    # So chi thường (bỏ khoản bất thường) tháng gần nhất với trung bình 2 tháng trước; chỉ báo tăng.
    usual = {m: dict(c) for m, c in spending.items()}
    for t in unexpected:
        usual[month_key(t.date)][t.category] -= t.amount
    spend_months = [m for m in months if m in usual]
    if len(spend_months) >= 3:
        last, prev = spend_months[-1], spend_months[-3:-1]
        recurring_cats = {r.category for r in recurring}
        best = None
        for cat in {c for m in spend_months for c in usual[m]} - recurring_cats:
            prev_avg = mean(usual[m].get(cat, 0) for m in prev)
            now = usual[last].get(cat, 0)
            if prev_avg < CHANGE_MIN_AMOUNT and now < CHANGE_MIN_AMOUNT:
                continue
            pct = (now - prev_avg) / prev_avg if prev_avg else 1.0
            if pct >= CHANGE_MIN_PCT and (best is None or pct > best[2]):
                best = (cat, now, pct, round(prev_avg))
        if best:
            candidates.append(Insight(kind="category_change", data={
                "category": best[0], "month": last, "amount": best[1], "prev_avg": best[3],
                "change_pct": round(best[2], 2),
            }))
    if recurring:
        total = sum(r.amount for r in recurring)
        candidates.append(Insight(kind="recurring_total", data={
            "count": len(recurring), "monthly_total": total,
            "share_of_income": round(total / avg_income, 2) if avg_income else None,
        }))
    if spending:
        totals: dict[Category, int] = defaultdict(int)
        for cats in spending.values():
            for c, v in cats.items():
                totals[c] += v
        top = max(totals, key=totals.get)
        candidates.append(Insight(kind="top_category", data={
            "category": top, "monthly_avg": round(totals[top] / len(spending))}))
    return candidates[:MAX_INSIGHTS]


def analyze(transactions: list[Transaction], today, llm: LLMClient | None = None,
            allow_llm: bool = True) -> Analysis:
    labeled, parts = label_transactions(transactions, today, llm, allow_llm=allow_llm)
    by_month = income_by_month(labeled)
    months = complete_months(labeled, today)
    change = income_change(by_month, months, parts["recurring"])
    # Lương đổi mức: đều hay biến động xét từ tháng đổi (2,5tr → 6tr không phải "lên xuống").
    itype = income_type(by_month, regularity_months(months, change))
    recurring = recurring_payments(parts["recurring"])
    spending = spending_by_category(labeled)
    unexpected = [t for t in labeled if t.is_unexpected]
    recv = receivables(parts["groups"])
    return Analysis(
        income_by_month=by_month,
        income_type=itype,
        upcoming_income=forecast_income(labeled, parts["recurring"], today, months),
        recurring=recurring,
        spending_by_category=spending,
        rhythms=parts["rhythms"],
        restock_cycles=parts["cycles"],
        unexpected=unexpected,
        receivables=recv,
        insights=build_insights(
            by_month=by_month, months=income_months(months, change), itype=itype, spending=spending,
            recurring=recurring, rhythms=parts["rhythms"], cycles=parts["cycles"],
            unexpected=unexpected, recv=recv,
        ),
        complete_months=months,
        income_change=change,
    )
