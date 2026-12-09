"""Mục tiêu cho planner dựng từ câu hỏi thêm của tài khoản thật (ProfileSpec).

Ra MỘT câu tiếng Việt mà bộ đọc mục tiêu của planner (`planner/context.py`: `wants_goal_fund`,
`wants_daily_allowance`, `daily_amount_hint`) hiểu được, để câu trả lời chạm (không gõ) cũng đổi
kế hoạch như khi người dùng tự viết mục tiêu.
"""

from __future__ import annotations

import calendar
from datetime import date

from app.analyzer.text import norm
from app.models import FundType, OnIncomeSplit, Plan, ProfileSpec
from app.planner.context import _DAILY_RE
from app.planner.fallback import approx_vnd

GOAL_WHAT = {
    "du_lich": "đi du lịch",
    "cong_nghe": "mua đồ công nghệ",
    "hoc": "học thêm",
}
GOAL_WHAT_OTHER = "cho mục tiêu riêng"
GOAL_NAMES = {
    "du_lich": "Quỹ Du lịch",
    "cong_nghe": "Quỹ Đồ công nghệ",
    "hoc": "Quỹ Học thêm",
}
GOAL_NAME_OTHER = "Quỹ Mục tiêu"


def vnd_short(amount: int) -> str:
    """5_000_000 → "5tr", 1_500_000 → "1,5tr", 500_000 → "500k", 1_250_000 → "1250k" (không
    làm tròn: bộ đọc số tiền của planner phải ra đúng số này)."""
    if amount >= 1_000_000 and amount % 100_000 == 0:
        s = f"{amount / 1_000_000:.1f}".rstrip("0").rstrip(".")
        return s.replace(".", ",") + "tr"
    return f"{amount // 1000}k"


def _safe_goal_text(text: str | None) -> str | None:
    """Chữ tự gõ của mục tiêu "khác" đi thẳng vào câu planner đọc: bỏ nếu nó tự bật hạn mức ngày
    ("tiền tiêu mỗi ngày 50k"), vì hạn mức ngày chỉ do câu hỏi "hay hết tiền" quyết."""
    if not text or _DAILY_RE.search(norm(text)):
        return None
    return text


def goal_from_profile(spec: ProfileSpec | None) -> str | None:
    """VD "Để dành 5tr đi du lịch trong 6 tháng. Tiền tiêu mỗi ngày 120k." hoặc None khi người
    dùng không chọn mục tiêu và không hay hết tiền trước kỳ thu nhập."""
    if spec is None:
        return None
    parts: list[str] = []
    if spec.goal_kind:
        what = GOAL_WHAT.get(spec.goal_kind) or _safe_goal_text(spec.goal_text) or GOAL_WHAT_OTHER
        words = ["Để dành"]
        if spec.goal_amount:
            words.append(vnd_short(spec.goal_amount))
        words.append(what)
        if spec.goal_months:
            words.append(f"trong {spec.goal_months} tháng")
        parts.append(" ".join(words).rstrip(".") + ".")
    if spec.runs_short == "often":
        # Không kèm số: tiền tiêu/ngày ở form gồm cả mua sắm, vui chơi, còn hạn mức ngày rút từ
        # Quỹ chi hằng ngày; để planner tự tính mức Quỹ đó chịu được (không báo "vượt" số user
        # chưa từng gõ).
        parts.append("Tiền tiêu mỗi ngày.")
    return " ".join(parts) or None


def add_months(d: date, months: int) -> date:
    y, m = divmod(d.month - 1 + months, 12)
    year, month = d.year + y, m + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def _monthly_share(plan: Plan, fund_id: str) -> int:
    """Tiền/tháng Quỹ nhận theo quy tắc chia thu nhập: % × (thu nhập − phần bù trước)."""
    for r in plan.rules:
        if isinstance(r, OnIncomeSplit):
            base = max(0, plan.expected_monthly_income - sum(r.fill_to.values()))
            return round(base * r.allocations.get(fund_id, 0.0)) + r.fill_to.get(fund_id, 0)
    return 0


def apply_profile_goal(plan: Plan, spec: ProfileSpec | None, today: date) -> Plan:
    """Quỹ mục tiêu dựng từ câu trả lời (không phải gõ tay): đặt tên, số tiền, hạn theo đúng lựa
    chọn của user và lý do có số (góp bao nhiêu/tháng, có kịp hạn không). Không đổi % chia, không
    đụng tiền: chỉ thông tin trên thẻ Quỹ. Không có Quỹ mục tiêu / câu trả lời thì giữ nguyên."""
    if spec is None or not spec.goal_kind:
        return plan
    item = next((i for i in plan.funds if i.fund.type == FundType.GOAL), None)
    if item is None:
        return plan
    fund = item.fund
    if spec.goal_kind in GOAL_NAMES:
        fund.name = GOAL_NAMES[spec.goal_kind]
    elif text := _safe_goal_text(spec.goal_text):
        fund.name = f"Quỹ {text}"[:40]
    else:
        fund.name = GOAL_NAME_OTHER
    if spec.goal_amount:
        fund.target = spec.goal_amount
    if spec.goal_months:
        fund.deadline = add_months(today, spec.goal_months)
    what = GOAL_WHAT.get(spec.goal_kind) or _safe_goal_text(spec.goal_text) or GOAL_WHAT_OTHER
    monthly = _monthly_share(plan, fund.id)
    head = "Bạn muốn để dành"
    if spec.goal_amount:
        head += f" {approx_vnd(spec.goal_amount)}"
    head += f" {what}"
    if fund.deadline:
        d = fund.deadline
        when = f"{d.day}/{d.month}" + (f"/{d.year}" if d.year != today.year else "")
        head += f" trong {spec.goal_months} tháng (đến {when})"
    gives = f"Momchi góp khoảng {approx_vnd(monthly)}/tháng" if monthly else "Momchi góp dần"
    if spec.goal_amount and spec.goal_months and monthly:
        need = -(-spec.goal_amount // spec.goal_months)
        if monthly * spec.goal_months >= spec.goal_amount:
            tail = f"{gives}, vậy là kịp hạn."
        else:
            tail = (f"{gives}. Muốn kịp hạn cần khoảng {approx_vnd(need)}/tháng: bạn tăng phần "
                    "chia cho Quỹ này hoặc lùi hạn nhé.")
    elif spec.goal_amount and monthly:
        months = -(-spec.goal_amount // monthly)
        tail = f"{gives}, khoảng {months} tháng là đủ."
    else:
        tail = f"{gives}. Bạn đặt số tiền và hạn khi đã rõ nhé."
    item.reason = f"{head}. {tail}"
    return plan
