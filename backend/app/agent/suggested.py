"""Câu gợi ý sẵn trong chat (frontend `src/lib/chat.ts`: CHAT_SUGGESTIONS, BUBBLE_SUGGESTIONS):
trả lời bằng code từ số liệu có sẵn, không gọi LLM (góp ý người dùng thử 10/12/2026: bấm câu gợi
ý mà vẫn chờ AI nghĩ ~10 giây).

Chỉ khớp đúng câu gợi ý (bỏ hoa/thường, khoảng trắng, dấu câu cuối). Câu người dùng tự gõ khác đi
vẫn qua LLM như cũ. Lỗi hay thiếu số liệu thì trả None để `run_chat` đi đường thường.
Đổi câu gợi ý ở frontend thì đổi `SUGGESTED` ở đây (test_chat_suggested kiểm tra hai bên khớp).
"""

from __future__ import annotations

import logging
import re
from datetime import date, timedelta

from app.agent.tools import AgentContext, run_tool
from app.analyzer.patterns import expected_spend
from app.models import Analysis, Category, FundType
from app.planner.fallback import CATEGORY_NAMES
from app.rules.payment import vnd

log = logging.getLogger(__name__)

# Câu gợi ý → khóa xử lý. Hai câu ("Đà Lạt", "Cơm trưa") đã có `quick_reply` trong loop.py.
SUGGESTED: dict[str, str] = {
    "tháng sau mình đi đà lạt 3 triệu": "quick",
    "cơm trưa 55k": "quick",
    "sao quỹ ăn uống hết nhanh vậy": "food_pace",
    "có người nhắn zalo mượn tiền gấp": "safety",  # safety_reply đã trả lời bằng code
    "tháng này mình tiêu nhiều nhất vào đâu": "top_spend",
    "còn đủ tiền tới kỳ lương không": "until_payday",
    "ghi giúp mình 50k tiền mặt ăn trưa": "cash_lunch",
}


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower()).rstrip(" ?.!")


def suggestion_kind(text: str) -> str | None:
    return SUGGESTED.get(_norm(text))


def _cat_name(c: Category | str) -> str:
    try:
        return CATEGORY_NAMES.get(Category(c), str(c))
    except ValueError:
        return str(c)


def _analysis(ctx: AgentContext) -> Analysis:
    """Phân tích không gọi LLM (giao dịch lạ phân loại bằng từ khóa)."""
    return (ctx.quick_analysis or ctx.analysis)()


def _months(ctx: AgentContext) -> tuple[dict, list[str]]:
    by_cat = _analysis(ctx).spending_by_category
    return by_cat, sorted(by_cat)


def _month_label(m: str) -> str:
    y, mo = m.split("-")
    return f"tháng {int(mo)}/{y}"


def _days_elapsed(ctx: AgentContext, month: str) -> int | None:
    """Số ngày đã qua của `month` nếu là tháng hiện tại (chưa trọn tháng), None nếu tháng đã qua."""
    if ctx.today.strftime("%Y-%m") != month:
        return None
    return ctx.today.day


def _days_in(month: str) -> int:
    y, m = (int(x) for x in month.split("-"))
    nxt = date(y + (m == 12), m % 12 + 1, 1)
    return (nxt - date(y, m, 1)).days


def _top_line(by_cat: dict, month: str, n: int = 3) -> tuple[int, str, str] | None:
    items = sorted(((c, v) for c, v in by_cat[month].items() if v > 0), key=lambda kv: -kv[1])
    if not items:
        return None
    top = ", ".join(f"{_cat_name(c)} {vnd(v)}" for c, v in items[:n])
    return sum(v for _, v in items), top, _cat_name(items[0][0])


# Tháng hiện tại mới qua ít ngày thì số còn ít: kể thêm tháng trước cho có ý nghĩa.
EARLY_MONTH_DAYS = 10


def top_spend(ctx: AgentContext) -> str | None:
    by_cat, months = _months(ctx)
    if not months:
        return None
    latest = months[-1]
    elapsed = _days_elapsed(ctx, latest)
    cur = _top_line(by_cat, latest)
    prev = _top_line(by_cat, months[-2]) if len(months) > 1 else None
    if elapsed is None:  # tháng này chưa có giao dịch: nói rõ đang dùng số tháng nào
        if not cur:
            return None
        total, top, first = cur
        return (f"Momchi chưa thấy giao dịch tháng này. {_month_label(latest).capitalize()} bạn "
                f"chi {vnd(total)}, nhiều nhất là {top}. Muốn bớt {first} thì bạn hỏi Momchi "
                "cách đặt mức chi nha.")
    parts = []
    if cur:
        total, top, first = cur
        parts.append(f"Tháng này (tới hôm nay) bạn chi {vnd(total)}, nhiều nhất là {top}.")
    if prev and (elapsed < EARLY_MONTH_DAYS or not cur):
        total, top, first = prev
        parts.append(f"{_month_label(months[-2]).capitalize()} cả tháng bạn chi {vnd(total)}, "
                     f"nhiều nhất là {top}.")
    if not parts:
        return None
    return " ".join(parts) + f" Muốn bớt {first} thì bạn hỏi Momchi cách đặt mức chi nha."


def food_pace(ctx: AgentContext) -> str | None:
    by_cat, months = _months(ctx)
    if not months:
        return None
    latest = months[-1]
    spent = by_cat[latest].get(Category.FOOD, 0)
    days = _days_elapsed(ctx, latest) or _days_in(latest)
    prev = [m for m in months[:-1] if by_cat[m].get(Category.FOOD, 0) > 0][-3:]
    if spent <= 0 or not prev:
        return None
    now_day = spent / days
    before_day = sum(by_cat[m][Category.FOOD] / _days_in(m) for m in prev) / len(prev)
    fund = next((f for f in ctx.state.funds if Category.FOOD in (f.categories or [])), None)
    left = f" {fund.name} còn {vnd(fund.balance)}." if fund else ""
    ratio = now_day / before_day if before_day else 1
    if ratio >= 1.1:
        pace = (f"nhanh hơn khoảng {round((ratio - 1) * 100)}% so với các tháng trước "
                f"({vnd(int(round(before_day, -3)))}/ngày)")
        tip = " Bạn xem lại vài bữa ăn ngoài hay gọi đồ ăn gần đây nha."
    elif ratio <= 0.9:
        pace = f"chậm hơn các tháng trước ({vnd(int(round(before_day, -3)))}/ngày)"
        tip = " Quỹ hết nhanh có thể do mức chia vào Quỹ thấp, bạn hỏi Momchi chỉnh mức nha."
    else:
        pace = f"gần như các tháng trước ({vnd(int(round(before_day, -3)))}/ngày)"
        tip = " Quỹ hết nhanh có thể do mức chia vào Quỹ thấp, bạn hỏi Momchi chỉnh mức nha."
    return (f"{_month_label(latest).capitalize()} bạn chi ăn uống {vnd(spent)}, "
            f"khoảng {vnd(int(round(now_day, -3)))}/ngày, {pace}.{left}{tip}")


# Tiền dùng cho chi tiêu tới kỳ tiền về: ví + Quỹ chi tiêu + Quỹ hóa đơn (không tính Quỹ Dự
# phòng, mục tiêu, Sinh lời: đó là tiền để dành).
_SPENDABLE = (FundType.SPENDING, FundType.BILLS)


def until_payday(ctx: AgentContext) -> str | None:
    """So tiền đang có để tiêu với nhu cầu dự kiến (nhịp chi thật + khoản cố định đến hạn) từ hôm
    nay tới hôm trước kỳ tiền về. Chỉ đọc, không đổi tiền."""
    a = _analysis(ctx)
    today = ctx.today
    nxt = next((i for i in a.upcoming_income if i.date > today), None)
    if nxt is None:
        return None
    end = nxt.date - timedelta(days=1)
    need = sum(expected_spend(r, today, end) for r in a.rhythms)
    for r in a.recurring:  # khoản cố định (trọ, điện, gói…) đến hạn trong khoảng này
        d = today
        while d <= end:
            if d.day == r.day_of_month:
                need += r.amount
            d += timedelta(days=1)
    s = ctx.state
    have = s.wallet_balance + sum(f.balance for f in s.funds if f.type in _SPENDABLE)
    saved = sum(f.balance for f in s.funds if f.type not in _SPENDABLE)
    need_k = int(round(need, -3))
    when = f"{nxt.date.day}/{nxt.date.month}"
    days = (end - today).days + 1
    if need <= 0:
        return None
    if have >= need:
        return (f"Đủ nha. Từ nay tới kỳ tiền về {when} ({days} ngày), theo nhịp chi mấy tháng qua "
                f"bạn cần khoảng {vnd(need_k)}, đang có {vnd(have)} trong ví và các Quỹ "
                "chi tiêu. Momchi sẽ báo nếu thấy tiền vơi nhanh hơn thường lệ.")
    gap = int(round(need - have, -3))
    extra = (f" Quỹ để dành còn {vnd(saved)}, nhưng Momchi khuyên chỉ dùng khi thật cần."
             if saved > 0 else "")
    return (f"Có thể hụt khoảng {vnd(gap)}. Từ nay tới kỳ tiền về {when} ({days} ngày), theo nhịp "
            f"chi mấy tháng qua bạn cần khoảng {vnd(need_k)}, đang có {vnd(have)} trong "
            f"ví và các Quỹ chi tiêu.{extra} Bạn bớt vài khoản không gấp, hoặc mở Cần tiền gấp "
            "để Momchi gợi ý cách xoay nha.")


def cash_lunch(ctx: AgentContext) -> str | None:
    res, ok = run_tool(ctx, "log_cash_expense", {"description": "Ăn trưa", "amount": 50_000,
                                                  "category": Category.FOOD.value})
    return (res.get("message") or None) if ok else None


_HANDLERS = {"top_spend": top_spend, "food_pace": food_pace, "until_payday": until_payday,
             "cash_lunch": cash_lunch}


def suggested_reply(ctx: AgentContext, kind: str) -> str | None:
    fn = _HANDLERS.get(kind)
    if fn is None:
        return None
    try:
        return fn(ctx)
    except Exception as exc:  # noqa: BLE001 — thiếu số liệu…: để LLM trả lời như thường
        log.warning("câu gợi ý %s không trả lời bằng code được: %s", kind, exc)
        return None
