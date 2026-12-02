"""Tổng kết tháng: kế hoạch Quỹ tháng này có giữ được không (Moni lo "tiền đi đâu", Momchi lo
"kế hoạch có đứng vững không"). Code tính hết, không gọi AI, không bịa số.

- Câu kết luận: giữ được mấy Quỹ, Quỹ nào vượt, phần vượt lấy từ đâu. Câu của Quỹ vượt nói vượt vì
  cửa hàng nào (so với trung bình 3 tháng trước).
- Mỗi Quỹ một câu theo NHỊP chi: Quỹ mua theo chu kỳ (Watsons ~31 ngày) đang để dành cho lần mua tới
  thì là "đang để dành", không phải "dư"; Quỹ đi chợ theo tuần thì đếm số tuần đi chợ đều.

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

import calendar
import math
from collections import defaultdict
from datetime import date

from app.analyzer.income import month_key
from app.models import (
    ActionLog,
    Analysis,
    Category,
    Direction,
    Fund,
    FundType,
    MonthFund,
    MonthReport,
    MonthSuggestion,
    OnIncomeSplit,
    PlanEffect,
    Transaction,
    UserState,
)

FIXED_CATEGORIES = frozenset({Category.HOUSING, Category.BILLS, Category.SUBSCRIPTION})
SAVED_TYPES = frozenset({FundType.GOAL, FundType.BUFFER, FundType.SAVING})
OVER_RATIO = 1.05  # vượt quá 5% mới tính là vượt
TREND_MONTHS = 3
MAX_STEP_PCT = 15  # mỗi lần đề xuất tăng tối đa 15 điểm %
SHARE_MAX_PCT = 90
WEEKDAY = ["thứ 2", "thứ 3", "thứ 4", "thứ 5", "thứ 6", "thứ 7", "chủ nhật"]
DRIVER_MONTHS = 3


def short(v: int) -> str:
    """1279000 → "1,3tr"; 620000 → "620k"; 0 → "0đ"."""
    v = round(v)
    if abs(v) >= 1_000_000:
        x = f"{v / 1_000_000:.1f}".rstrip("0").rstrip(".")
        return x.replace(".", ",") + "tr"
    if abs(v) >= 1000:
        return f"{round(v / 1000)}k"
    return f"{v}đ"


def _month_label(month: str, partial: bool) -> str:
    return f"Tháng {int(month[5:7])}" + (" tới hôm nay" if partial else "")


def _fund_txs(cats: list[str], txs: list[Transaction], month: str) -> list[Transaction]:
    keep = {Category(c) for c in cats}
    return [t for t in txs if t.direction == Direction.OUT and month_key(t.date) == month
            and (t.category or Category.OTHER) in keep]


def drivers(cats: list[str], txs: list[Transaction], month: str, n: int = 2) -> list[str]:
    """Cửa hàng làm Quỹ tăng chi nhiều nhất so với trung bình 3 tháng trước: "4 lần CGV (620k)"."""
    cur: dict[str, list[int]] = defaultdict(list)
    for t in _fund_txs(cats, txs, month):
        cur[t.merchant].append(t.amount)
    prev: dict[str, int] = defaultdict(int)
    m = month
    for _ in range(DRIVER_MONTHS):
        m = prev_month(m)
        for t in _fund_txs(cats, txs, m):
            prev[t.merchant] += t.amount
    ranked = sorted(((sum(a) - prev[k] / DRIVER_MONTHS, k, a) for k, a in cur.items()),
                    key=lambda x: -x[0])
    out = []
    for delta, merchant, amounts in ranked[:n]:
        if delta <= 0:
            break
        times = f"{len(amounts)} lần " if len(amounts) > 1 else ""
        out.append(f"{times}{merchant} ({short(sum(amounts))})")
    return out


def rhythm_note(f: Fund, txs: list[Transaction], month: str, analysis: Analysis | None,
                spent: int, budget: int) -> tuple[str | None, bool]:
    """(câu theo nhịp chi, đang để dành cho lần mua theo chu kỳ?)."""
    if analysis is None:
        return None, False
    cats = {Category(c) for c in f.categories}
    for c in analysis.restock_cycles:
        if c.category not in cats:
            continue
        bought = [t for t in _fund_txs(f.categories, txs, month) if t.merchant == c.merchant]
        nxt = f"{c.next_date.day}/{c.next_date.month}"
        if bought:
            return (f"Đã mua {c.merchant} {short(sum(t.amount for t in bought))}, đúng chu kỳ "
                    f"~{c.interval_days} ngày. Lần tới khoảng {nxt}."), False
        if spent < budget:
            return (f"Đang để dành cho lần mua {c.merchant} khoảng {nxt}: hiện có "
                    f"{short(f.balance)} / {short(c.typical_amount)}."), True
    for r in analysis.rhythms:
        if r.category not in cats or r.cadence != "weekly_lump" or r.lump_weekday is None:
            continue
        days = sorted({t.date for t in _fund_txs(f.categories, txs, month)})
        if not days:
            return None, False
        weeks = {d.isocalendar()[:2] for d in _month_days(month, max(t.date for t in txs))
                 if d.weekday() == r.lump_weekday}
        lumps = [t for t in _fund_txs(f.categories, txs, month)
                 if t.date.weekday() == r.lump_weekday and t.amount >= r.typical_lump * 0.5]
        hit = {t.date.isocalendar()[:2] for t in lumps}
        if weeks and lumps:
            avg = sum(t.amount for t in lumps) / len(lumps)
            return (f"Đi chợ {WEEKDAY[r.lump_weekday]} đều {len(hit & weeks)}/{len(weeks)} tuần, "
                    f"mỗi lần khoảng {short(avg)}."), False
    return None, False


def _month_days(month: str, data_end: date) -> list[date]:
    """Các ngày của tháng, không quá ngày có dữ liệu cuối (tháng đang chạy chỉ tới hôm nay)."""
    start = date(int(month[:4]), int(month[5:7]), 1)
    end = date(start.year, start.month, calendar.monthrange(start.year, start.month)[1])
    end = min(end, data_end)
    return [date.fromordinal(o) for o in range(start.toordinal(), end.toordinal() + 1)]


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
                 month: str, analysis: Analysis | None = None,
                 plan_effect: PlanEffect | None = None) -> MonthReport:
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
        if status == "over":
            why = drivers(f.categories, txs, month)
            note = f"Chủ yếu do {' và '.join(why)}." if why else None
        else:
            note, saving = rhythm_note(f, txs, month, analysis, used, budget)
            if saving:
                status = "saving"
        funds.append(MonthFund(fund_id=f.id, name=f.name, budget=budget, spent=used,
                               status=status, note=note))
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
    partial = month == month_key(state.today)
    names: list[str] = []
    for t in sorted(fixed, key=lambda t: -t.amount):
        if t.merchant not in names:
            names.append(t.merchant)
    return MonthReport(
        month=month, partial=partial, income=income, spent=spent,
        headline=headline(funds, len(fixed), month, partial, plan_effect, state, txs),
        fixed_names=names[:3], plan_effect=plan_effect,
        fixed_count=len(fixed), fixed_total=sum(t.amount for t in fixed),
        funds=funds, routed=count["payment_routing"], topups=count["wallet_float"],
        splits=count["income_split"], undone=sum(1 for a in mine if a.undone), saved=saved,
        suggestions=suggestions,
    )


def fund_excess(state: UserState, txs: list[Transaction], month: str, fid: str) -> int:
    """Số tiền Quỹ `fid` chi vượt ngân sách trong `month` (0 nếu không vượt)."""
    split = _split(state)
    f = next((x for x in state.funds if x.id == fid), None)
    if split is None or f is None or fid not in split.allocations:
        return 0
    budget = split.fill_to.get(fid, 0) + split.allocations[fid] * split_base(state, txs, month)
    return max(0, round(_fund_spent(f.categories, _spent_by_cat(txs, month)) - budget))


def headline(funds: list[MonthFund], fixed_count: int, month: str, partial: bool,
             effect: PlanEffect | None = None, state: UserState | None = None,
             txs: list[Transaction] | None = None) -> str:
    """Câu kết luận, chỉ dùng số đã tính. Mở bằng điều làm được (tiền nhà đủ, để riêng được bao
    nhiêu), rồi mới tới Quỹ vượt, kèm so với tháng trước. Lý do vượt nằm ở câu của từng Quỹ."""
    label = _month_label(month, partial)
    if not funds:
        return f"{label}: chưa có kế hoạch Quỹ để so."
    wins = []
    if effect and effect.bills_ok:
        wins.append("tiền nhà, hóa đơn đủ khi tới hạn")
    elif fixed_count:
        wins.append(f"đã trả {fixed_count} khoản cố định")
    if effect and effect.set_aside > 0:
        wins.append(f"để riêng được {short(effect.set_aside)}")
    over = sorted((f for f in funds if f.status == "over"), key=lambda f: -(f.spent - f.budget))
    kept = len(funds) - len(over)
    s = f"{label}: {' và '.join(wins)}." if wins else f"{label}:"
    if not over:
        return f"{s} Cả {len(funds)} Quỹ chi tiêu đều đúng kế hoạch."
    s += f" {kept}/{len(funds)} Quỹ đúng kế hoạch"
    names = [f.name.removeprefix("Quỹ ") for f in over]
    joined = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " và " + names[-1]
    excess = sum(f.spent - f.budget for f in over)
    s += f"; {joined} vượt {'tổng ' if len(over) > 1 else ''}{short(excess)}"
    if state is not None and txs is not None:
        prev = prev_month(month)
        before = sum(fund_excess(state, txs, prev, f.fund_id) for f in over)
        if before > excess:
            s += f", ít hơn tháng {int(prev[5:])} ({short(before)})"
        elif before and before < excess:
            s += f", nhiều hơn tháng {int(prev[5:])} ({short(before)})"
    return s + "."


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
