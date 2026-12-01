"""Tổng kết tháng: kế hoạch Quỹ tháng này có giữ được không (Moni lo "tiền đi đâu", Momchi lo
"kế hoạch có đứng vững không"). Code tính hết, không gọi AI, không bịa số.

- Mỗi Quỹ chi tiêu: ngân sách tháng theo kế hoạch hiện tại so với chi thật theo danh mục của Quỹ.
  Ngân sách = phần bù trước cho Quỹ (`fill_to`) + tỉ lệ chia × (tiền về thật trong tháng − tổng
  phần bù trước), đúng như Momchi chia mỗi lần có tiền về (khoản làm thêm cũng được chia).
- Khoản cố định (nhà, hóa đơn, gói đăng ký) đã trả trong tháng.
- Momchi đã làm gì (Nhật ký vun vén trong tháng) và để dành được bao nhiêu (tiền vào Quỹ Mục tiêu /
  Dự phòng / Tiết kiệm do Momchi chuyển).
- Đề xuất chỉnh tỉ lệ: Quỹ vượt ngân sách quá 5% trong cả 3 tháng gần nhất → tăng % cho vừa mức chi
  trung bình (người dùng duyệt qua Lời dặn).
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import date

from app.analyzer.income import month_key
from app.models import (
    ActionLog,
    Category,
    Direction,
    FundType,
    MonthFund,
    MonthReport,
    MonthSuggestion,
    OnIncomeSplit,
    Transaction,
    UserState,
)

FIXED_CATEGORIES = frozenset({Category.HOUSING, Category.BILLS, Category.SUBSCRIPTION})
SAVED_TYPES = frozenset({FundType.GOAL, FundType.BUFFER, FundType.SAVING})
OVER_RATIO = 1.05  # vượt quá 5% mới tính là vượt
TREND_MONTHS = 3
MAX_STEP_PCT = 15  # mỗi lần đề xuất tăng tối đa 15 điểm %
SHARE_MAX_PCT = 90


def prev_month(m: str) -> str:
    y, mo = int(m[:4]), int(m[5:7])
    return f"{y - 1}-12" if mo == 1 else f"{y}-{mo - 1:02d}"


def _split(state: UserState) -> OnIncomeSplit | None:
    return next((r for r in state.rules if isinstance(r, OnIncomeSplit) and r.expires_on is None),
                None)


def _income(txs: list[Transaction], month: str) -> int:
    return sum(t.amount for t in txs if t.direction == Direction.IN and month_key(t.date) == month
               and t.category in (Category.INCOME, None))


def split_base(state: UserState, txs: list[Transaction], month: str) -> int:
    """Phần tiền về trong tháng được chia theo % (sau phần bù trước cho Quỹ hóa đơn)."""
    split = _split(state)
    if split is None:
        return 0
    return max(0, _income(txs, month) - sum(split.fill_to.values()))


def _spent_by_cat(txs: list[Transaction], month: str) -> dict[Category, int]:
    out: dict[Category, int] = defaultdict(int)
    for t in txs:
        if t.direction == Direction.OUT and month_key(t.date) == month:
            out[t.category or Category.OTHER] += t.amount
    return out


def _fund_spent(fund_cats: list[str], by_cat: dict[Category, int]) -> int:
    return sum(by_cat.get(Category(c), 0) for c in fund_cats)


def _moves(a: ActionLog) -> list[tuple[str, str, int]]:
    p = a.payload
    if "moves" in p:
        return [(m["from_fund"], m["to_fund"], int(m["amount"])) for m in p["moves"]]
    if "to_fund" in p:
        return [(p.get("from_fund", ""), p["to_fund"], int(p.get("amount", 0)))]
    return []


def month_report(state: UserState, txs: list[Transaction], actions: list[ActionLog],
                 month: str) -> MonthReport:
    """`txs`: giao dịch ĐÃ gán danh mục (analyzer.label_transactions), tới hôm nay."""
    split = _split(state)
    base = split_base(state, txs, month)
    alloc = split.allocations if split else {}
    fill = split.fill_to if split else {}
    by_cat = _spent_by_cat(txs, month)
    in_month = [t for t in txs if month_key(t.date) == month]
    income = sum(t.amount for t in in_month if t.direction == Direction.IN)
    spent = sum(t.amount for t in in_month if t.direction == Direction.OUT)
    fixed = [t for t in in_month if t.direction == Direction.OUT
             and (t.category in FIXED_CATEGORIES or t.is_recurring)]

    funds: list[MonthFund] = []
    suggestions: list[MonthSuggestion] = []
    for f in state.funds:
        if f.type != FundType.SPENDING or not f.categories or f.id not in alloc:
            continue
        budget = round(fill.get(f.id, 0) + alloc[f.id] * base)
        used = _fund_spent(f.categories, by_cat)
        status = ("over" if budget and used > budget * OVER_RATIO
                  else "under" if budget and used < budget * 0.8 else "ok")
        funds.append(MonthFund(fund_id=f.id, name=f.name, budget=budget, spent=used,
                               status=status))
        sug = _suggest(state, f.id, f.name, f.categories, alloc[f.id], txs, month)
        if sug:
            suggestions.append(sug)

    mine = [a for a in actions if month_key(a.at.date()) == month]
    done = [a for a in mine if not a.undone]
    kinds = {f.id: f.type for f in state.funds}
    saved = sum(amount for a in done for _src, dst, amount in _moves(a)
                if kinds.get(dst) in SAVED_TYPES)
    count = defaultdict(int)
    for a in done:
        count[a.action] += 1
    return MonthReport(
        month=month, partial=month == month_key(state.today), income=income, spent=spent,
        fixed_count=len(fixed), fixed_total=sum(t.amount for t in fixed),
        funds=funds, routed=count["payment_routing"], topups=count["wallet_float"],
        splits=count["income_split"], undone=sum(1 for a in mine if a.undone), saved=saved,
        suggestions=suggestions,
    )


def _suggest(state: UserState, fid: str, name: str, cats: list[str], share: float,
             txs: list[Transaction], month: str) -> MonthSuggestion | None:
    """Vượt ngân sách quá 5% cả 3 tháng liền (tháng báo cáo và 2 tháng trước) → đề xuất % mới để
    vừa mức chi trung bình, tăng tối đa MAX_STEP_PCT điểm mỗi lần."""
    if share <= 0:
        return None
    months, m = [], month
    for _ in range(TREND_MONTHS):
        months.append(m)
        m = prev_month(m)
    bases = [split_base(state, txs, mo) for mo in months]
    if min(bases) <= 0:
        return None
    split = _split(state)
    fill = split.fill_to.get(fid, 0) if split else 0
    used = [_fund_spent(cats, _spent_by_cat(txs, mo)) for mo in months]
    if not all(u > (fill + share * b) * OVER_RATIO for u, b in zip(used, bases, strict=True)):
        return None
    avg_used, avg_base = sum(used) / len(used), sum(bases) / len(bases)
    now_pct = round(share * 100, 1)
    want = math.ceil(max(0, avg_used - fill) / avg_base * 100)
    new_pct = min(SHARE_MAX_PCT, now_pct + MAX_STEP_PCT, want)
    if new_pct <= now_pct:
        return None
    return MonthSuggestion(fund_id=fid, name=name, current_pct=now_pct, suggested_pct=new_pct,
                           months_over=TREND_MONTHS, avg_spent=round(avg_used),
                           budget=round(fill + share * avg_base))


def report_month(today: date, month: str | None) -> str:
    """Tháng mặc định: tháng trước của hôm nay (tháng đã trọn)."""
    return month or prev_month(month_key(today))


__all__ = ["month_report", "prev_month", "report_month", "split_base"]
