"""Khối "Số liệu hiện tại" gửi kèm mỗi tin chat (do code tính, không để LLM tự đoán).

Trước đây model không biết gì về người dùng: câu nào cũng phải gọi get_state + get_analysis rồi
mới trả lời được (2–3 lượt Converse, dễ chạm ngân sách thời gian 20s). Khối này chứa đủ số cho các
câu hỏi hay gặp ("còn tiêu được bao nhiêu", "bao giờ có tiền", "sắp phải trả gì") nên phần lớn câu
trả lời xong trong 1 lượt; cần chi tiết hơn thì model vẫn gọi tool.

Ngắn (≈ 600–900 ký tự) để không tốn token: đặt trong tin nhắn user (không trong system) để system
prompt + tool specs vẫn dùng chung prompt cache giữa mọi người dùng.
"""

from __future__ import annotations

import re
from datetime import date, timedelta

from app.analyzer.patterns import next_sales
from app.models import Analysis, Direction, FundType, Transaction, UserState
from app.planner.fallback import CATEGORY_NAMES
from app.rules.rescue import next_money

WEEKDAYS = ["thứ 2", "thứ 3", "thứ 4", "thứ 5", "thứ 6", "thứ 7", "chủ nhật"]
MAX_FUNDS = 8
MAX_BILLS = 5
BILL_HORIZON_DAYS = 14  # khoản cố định trong 14 ngày tới (hoặc tới lần có tiền nếu xa hơn)
AVG_MONTHS = 3
# Một khoản cố định coi là "đã trả kỳ này" nếu có giao dịch chi cùng merchant trong ngần này ngày
# trước ngày tới hạn (trả sớm vài ngày vẫn tính; lần trả của tháng trước thì không).
PAID_WINDOW_DAYS = 20
TYPE_NAMES = {FundType.SPENDING: "chi tiêu", FundType.BILLS: "hóa đơn", FundType.GOAL: "mục tiêu",
              FundType.SAVING: "tiết kiệm", FundType.BUFFER: "dự phòng"}


def vnd(v: int) -> str:
    """Số tiền dễ đọc cho chat (model hay chép nguyên): 905000 → "905k", 1442000 → "1,44tr",
    641666 → "642k", 15000000 → "15tr". Dưới 1.000đ giữ nguyên."""
    if v >= 1_000_000:
        s = f"{round(v / 10_000) / 100:.2f}".rstrip("0").rstrip(".")
        return s.replace(".", ",") + "tr"
    if v >= 1_000:
        return f"{round(v / 1_000)}k"
    return f"{v}đ"


def _d(day: date) -> str:
    return f"{day.day}/{day.month}"


def day_line(today: date, real_clock: bool) -> str:
    clock = "" if real_clock else " (ngày của bản demo)"
    return f"Hôm nay: {WEEKDAYS[today.weekday()]}, {today.day}/{today.month}/{today.year}{clock}."


def _due_dates(day_of_month: int, start: date, end: date) -> list[date]:
    """Các ngày `day_of_month` trong [start, end] (gồm cả hôm nay: tới hạn hôm nay mà chưa trả
    vẫn là "sắp tới"). Tháng thiếu ngày (VD 31) thì lấy ngày cuối."""
    out, d = [], start
    while d <= end:
        nxt = d + timedelta(days=1)
        last_of_month = nxt.month != d.month
        if d.day == day_of_month or (last_of_month and d.day < day_of_month):
            out.append(d)
        d = nxt
    return out


def round_k(v: float) -> int:
    """Làm tròn tới nghìn (số trung bình không cần lẻ đồng)."""
    return int(round(v / 1000)) * 1000


def monthly_average(analysis: Analysis, today: date) -> tuple[int, int, int] | None:
    """(số tháng, thu TB, chi TB) trên tối đa 3 tháng trọn gần nhất có cả thu và chi.

    "Trọn" = `analysis.complete_months` (tháng đã kết thúc VÀ dữ liệu phủ hết tháng): tài khoản
    có lịch sử dừng giữa tháng thì tháng đó có đủ lương nhưng chỉ nửa tháng chi, không được tính.
    """
    current = today.strftime("%Y-%m")
    months = sorted(m for m in analysis.complete_months
                    if m < current and m in analysis.income_by_month
                    and m in analysis.spending_by_category)[-AVG_MONTHS:]
    if not months:
        return None
    income = sum(analysis.income_by_month[m] for m in months) / len(months)
    spent = sum(sum(analysis.spending_by_category[m].values()) for m in months) / len(months)
    return len(months), int(income), int(spent)


def _norm(name: str) -> str:
    return " ".join(name.lower().split())


def _paid(merchant: str, due: date, today: date, transactions: list[Transaction]) -> bool:
    """Đã có khoản chi cùng merchant cho kỳ tới hạn `due` (trong PAID_WINDOW_DAYS trước hạn,
    tính tới hôm nay)."""
    key = _norm(merchant)
    since = due - timedelta(days=PAID_WINDOW_DAYS)
    return any(t.direction == Direction.OUT and since <= t.date <= today
               and _norm(t.merchant) == key for t in transactions)


def spendable_now(state: UserState) -> int:
    """Tiền dùng để chi tiêu ngay: ví + các Quỹ chi tiêu (Quỹ hóa đơn / mục tiêu / dự phòng không
    tính)."""
    return state.wallet_balance + sum(f.balance for f in state.funds
                                      if f.type == FundType.SPENDING)


_AFFORD_RE = re.compile(r"\b(đủ|du|nổi|noi|được không|duoc khong|kịp|có được|mua được|"
                        r"có tiền|co tien)\b", re.IGNORECASE)


def affordability_line(state: UserState, text: str) -> str | None:
    """Người dùng hỏi "X có đủ / mua nổi không" kèm số tiền → code so sẵn (model nhỏ so sai, VD
    "169k đủ cho 500k"). Không phải câu hỏi kiểu đó → None."""
    from app.agent.tools import parse_vnd_all  # tools import context: tránh vòng import

    amounts = parse_vnd_all(text)
    if not amounts or not _AFFORD_RE.search(text) or not state.plan_approved:
        return None
    price, have = sum(amounts), spendable_now(state)
    verdict = (f"ĐỦ, còn dư {vnd(have - price)}" if have >= price
               else f"THIẾU {vnd(price - have)}")
    return (f"Người dùng hỏi về khoản {vnd(price)}: so với TỔNG còn tiêu được {vnd(have)} → "
            f"{verdict}. Trả lời đúng kết luận này.")


def plan_and_sale_lines(state: UserState) -> list[str]:
    """Khoản dự định người dùng đã nhờ ghi (Lịch tiền) + các đợt sale tham khảo sắp tới."""
    out = []
    planned = sorted((p for p in state.planned if p.status == "planned" and p.date >= state.today),
                     key=lambda p: p.date)[:5]
    if planned:
        out.append("Dự định đã ghi vào Lịch tiền (chưa trừ tiền): " + "; ".join(
            f"{_d(p.date)} {p.title}" + (f" {vnd(p.amount)}" if p.amount else "")
            for p in planned) + ".")
    sales = next_sales(state.today)
    if sales:
        out.append("Lịch sale tham khảo của các sàn (ngày đôi, giữa tháng, sale lương, Black "
                   "Friday…; không phải lịch chính thức, không biết giá): "
                   + "; ".join(sales) + ".")
    return out


def snapshot(state: UserState, analysis: Analysis | None, real_clock: bool,
             transactions: list[Transaction] | None = None) -> str:
    """Khối chữ ngắn mô tả tình hình tiền hiện tại. `analysis` None (lỗi) thì bỏ phần lịch sử.
    `transactions` (tới hôm nay) dùng để bỏ khoản cố định đã trả kỳ này."""
    today = state.today
    lines = ["[Số liệu hiện tại do Momchi tính, dùng trực tiếp, không cần gọi tool để lấy lại]",
             day_line(today, real_clock)]
    if not state.plan_approved or not state.funds:
        lines.append(f"Chưa duyệt kế hoạch Quỹ: toàn bộ {vnd(state.wallet_balance)} đang ở ví.")
    else:
        lines.append(f"Ví MoMo: {vnd(state.wallet_balance)}.")
        funds = [f"{f.name} ({TYPE_NAMES.get(f.type, f.type)}) {vnd(f.balance)}"
                 + (f", mục tiêu {vnd(f.target)}" if f.target else "")
                 + (" [khóa]" if f.ai_locked else "")
                 for f in state.funds[:MAX_FUNDS]]
        lines.append("Các Quỹ: " + "; ".join(funds) + ".")

    lines += plan_and_sale_lines(state)
    if analysis is None:
        return "\n".join(lines)

    nxt_day, nxt = next_money(analysis, today)
    if nxt is not None:
        src = f" từ {nxt.source}" if nxt.source else ""
        lines.append(f"Lần có tiền chắc chắn tiếp theo: {_d(nxt_day)}, khoảng {vnd(nxt.amount)}"
                     f"{src} (còn {(nxt_day - today).days} ngày).")
    else:
        lines.append("Chưa thấy khoản tiền về chắc chắn trong 30 ngày tới.")
    days = max(1, (nxt_day - today).days)

    spendable = spendable_now(state)
    if state.plan_approved and state.funds:
        if nxt_day <= today:  # khoản tiền về rơi đúng hôm nay (chưa về): đừng nói "tới hôm nay"
            lines.append(f"Hôm nay dự kiến có tiền về. Trước khi tiền về, còn tiêu được TỔNG "
                         f"{vnd(spendable)} (ví + các Quỹ chi tiêu).")
        else:
            lines.append(f"Còn tiêu được tới {_d(nxt_day)}: TỔNG {vnd(spendable)} (ví + các Quỹ "
                         f"chi tiêu). Chia đều {days} ngày thì mỗi ngày khoảng "
                         f"{vnd(spendable // days)}.")

    horizon = max(nxt_day, today + timedelta(days=BILL_HORIZON_DAYS))
    bills = sorted(
        ((d, r) for r in analysis.recurring for d in _due_dates(r.day_of_month, today, horizon)
         if not _paid(r.merchant, d, today, transactions or [])),
        key=lambda x: (x[0], -x[1].amount))
    if bills:
        items = [f"{_d(d)} {r.merchant} {vnd(r.amount)}" for d, r in bills[:MAX_BILLS]]
        held = " (đã giữ sẵn trong Quỹ hóa đơn)" if any(
            f.type == FundType.BILLS for f in state.funds) else ""
        lines.append(f"Khoản cố định sắp tới (tới {_d(horizon)}): " + "; ".join(items) + held
                     + ".")
    else:
        lines.append(f"Không có khoản cố định nào tới hạn từ nay tới {_d(horizon)}.")

    avg = monthly_average(analysis, today)
    if avg is not None:
        n, income, spent = avg
        diff = income - spent
        verdict = (f"dư khoảng {vnd(round_k(diff))}/tháng" if diff > 0
                   else f"thiếu khoảng {vnd(round_k(-diff))}/tháng")
        lines.append(f"Trung bình {n} tháng trọn gần nhất: thu {vnd(round_k(income))}/tháng, "
                     f"chi {vnd(round_k(spent))}/tháng (gồm cả khoản cố định), {verdict}.")

    months = sorted(analysis.spending_by_category)
    if months:
        latest = months[-1]
        top = sorted(analysis.spending_by_category[latest].items(), key=lambda kv: -kv[1])[:4]
        partial = " (chưa trọn tháng)" if latest == today.strftime("%Y-%m") else ""
        lines.append(f"Chi nhiều nhất tháng {int(latest[5:])}/{latest[:4]}{partial}: "
                     + "; ".join(f"{CATEGORY_NAMES.get(c, c.value)} {vnd(v)}" for c, v in top)
                     + ".")
    return "\n".join(lines)


__all__ = ["affordability_line", "day_line", "monthly_average", "plan_and_sale_lines", "snapshot",
           "spendable_now", "vnd"]
