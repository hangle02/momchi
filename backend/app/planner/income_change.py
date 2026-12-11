"""Kế hoạch khi thu nhập đổi mức (analyzer `income_change`), do code quyết, áp cho mọi nguồn kế
hoạch (LLM, bản mẫu, plan cache) sau khi lập.

Lương tăng: kế hoạch được lập theo mức cũ (context.py), rồi đổi `expected_monthly_income` sang
mức mới theo câu trả lời của người dùng (chưa trả lời thì "save", thận trọng):
- "save" (`keep_spending`): mỗi Quỹ nhận đúng số tiền/tháng như mức cũ, phần tăng vào Quỹ Dự
  phòng: hạ tỉ lệ các Quỹ khác, Dự phòng nhận phần còn lại của tổng tỉ lệ.
- "spend" (`scale_up`): giữ nguyên tỉ lệ như mức cũ, nên Quỹ nào cũng tăng theo lương.
Lương giảm: kế hoạch lập luôn theo mức mới, không hỏi (không thể chi như cũ).

Tổng tỉ lệ `on_income_split` và các mức bù (`fill_to`) không đổi, nên mỗi khoản về vẫn chia hết
như trước (bảo toàn tiền). Idempotent: kế hoạch đã ở mức mới thì không đổi gì.
"""

from __future__ import annotations

import math
import re

from app.models import FundType, IncomeChange, IncomeChoice, OnIncomeSplit, Plan
from app.planner.fallback import approx_vnd

PCT_OF_INCOME = re.compile(r"khoảng \d+% thu nhập")
MONTHLY = re.compile(r"\(~[\d,]+(?:k|tr)/tháng\)")
SUMMARY_BUFFER_PCT = re.compile(r"khoảng \d+% thu nhập vào Quỹ Dự phòng")


def effective_choice(change: IncomeChange | None,
                     choice: IncomeChoice | None) -> IncomeChoice | None:
    """Cách kế hoạch theo: chỉ lương tăng mới có lựa chọn, chưa chọn thì "save"."""
    if change is None or change.direction != "up":
        return None
    return choice or "save"


def apply_income_change(plan: Plan, change: IncomeChange | None,
                        choice: IncomeChoice | None) -> Plan:
    """Gắn thông tin đổi mức vào kế hoạch (FE hỏi / báo) và áp lựa chọn khi lương tăng."""
    if change is None:
        return plan
    plan = plan.model_copy(update={"income_change": change, "income_choice": choice})
    if choice is None or change.after <= plan.expected_monthly_income:
        return plan
    return _raise(plan, change, keep=choice == "save")


def _month_label(since: str) -> str:
    return f"{int(since[5:])}/{since[:4]}"


def _main_split(plan: Plan) -> int | None:
    return next((k for k, r in enumerate(plan.rules)
                 if isinstance(r, OnIncomeSplit) and r.expires_on is None), None)


def _keep_amounts(alloc: dict[str, float], buffer: str, old_base: int,
                  new_base: int) -> dict[str, float]:
    """Tỉ lệ mới để mỗi Quỹ (trừ Dự phòng) nhận đúng số tiền/tháng như ở mức cũ, Dự phòng nhận
    phần còn lại của tổng tỉ lệ cũ. Làm tròn LÊN 4 chữ số (không Quỹ nào nhận ít hơn trước, hạn
    mức ngày vẫn hợp lệ), phần lệch lấy từ Dự phòng; Dự phòng không đủ bù thì làm tròn xuống.
    Mức cũ không còn gì để chia theo % (`old_base` ≤ 0): cả phần tăng vào Dự phòng."""
    total = sum(alloc.values())
    if old_base <= 0:
        return {**{fid: 0.0 for fid in alloc if fid != buffer}, buffer: round(total, 4)}
    for rounding in (math.ceil, math.floor):
        out = {fid: rounding(a * old_base / new_base * 10_000) / 10_000
               for fid, a in alloc.items() if fid != buffer}
        rest = round(total - sum(out.values()), 4)
        if rest >= 0:
            return {**out, buffer: rest}
    return {**out, buffer: 0.0}


def _raise(plan: Plan, change: IncomeChange, keep: bool) -> Plan:
    old, new = plan.expected_monthly_income, change.after
    buffer = next((i.fund.id for i in plan.funds if i.fund.type == FundType.BUFFER), None)
    idx = _main_split(plan)
    rules = list(plan.rules)
    alloc: dict[str, float] = {}
    new_base = new
    if idx is not None:
        split: OnIncomeSplit = plan.rules[idx]
        fill = sum(split.fill_to.values())
        old_base, new_base = old - fill, new - fill
        alloc = dict(split.allocations)
        if keep and buffer is not None:
            alloc = _keep_amounts(alloc, buffer, old_base, new_base)
            rules[idx] = split.model_copy(update={"allocations": alloc})

    def pct(fid: str) -> int:
        return round(alloc.get(fid, 0) * new_base / new * 100)

    funds = []
    for item in plan.funds:
        fid, reason = item.fund.id, item.reason
        if fid in alloc:
            reason = PCT_OF_INCOME.sub(f"khoảng {pct(fid)}% thu nhập", reason)
            reason = MONTHLY.sub(f"(~{approx_vnd(round(alloc[fid] * new_base))}/tháng)", reason)
        funds.append(item.model_copy(update={"reason": reason}))

    how = ("các Quỹ chi tiêu giữ số tiền như cũ, phần tăng Momchi cất vào Quỹ Dự phòng" if keep
           else "mỗi Quỹ nhận cùng tỉ lệ như trước nên đều tăng theo")
    note = (f"Từ tháng {_month_label(change.since)} thu nhập tăng từ khoảng "
            f"{approx_vnd(change.before)} lên {approx_vnd(new)}/tháng: {how}.")
    summary = plan.summary.replace(f"khoảng {approx_vnd(old)}/tháng",
                                   f"khoảng {approx_vnd(new)}/tháng", 1)
    if buffer is not None:
        summary = SUMMARY_BUFFER_PCT.sub(f"khoảng {pct(buffer)}% thu nhập vào Quỹ Dự phòng",
                                         summary)
    summary = f"{summary.rstrip()} {note}"
    return plan.model_copy(update={"expected_monthly_income": new, "rules": rules,
                                   "funds": funds, "summary": summary})
