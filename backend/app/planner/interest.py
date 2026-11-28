"""Bật Sinh lời cho phần tiền đang chờ đến ngày dùng (capability có sẵn của Quỹ).

Momchi biết KHI NÀO mỗi khoản tiền được dùng, nên code (không phải LLM) quyết định Quỹ nào bật
Sinh lời:
- Quỹ Sinh lời, Nhà & Hóa đơn, Dự phòng, Mục tiêu: tiền nằm chờ vài ngày đến nhiều tháng → bật.
- Quỹ chi tiêu có quy tắc `restock_reserve` (VD Đồ dùng cá nhân): để dành dần nhiều tuần → bật.
- Quỹ chi tiêu hằng ngày (Ăn uống, Di chuyển, Vui chơi…): tiền ra vào mỗi ngày, điều kiện rút của
  Sinh lời chưa rõ → không bật.

Chỉ đổi cờ `interest_on` (không di chuyển tiền) và thêm một câu vào "Vì sao?" của Quỹ được bật.
Áp dụng cho cả kế hoạch LLM viết lẫn bản mẫu, sau validator. Người dùng vẫn tắt được từng Quỹ.
"""

from __future__ import annotations

from app.models import FundType, Plan, RestockReserve

WAITING_TYPES = frozenset({FundType.SAVING, FundType.BILLS, FundType.BUFFER, FundType.GOAL})
REASON_NOTE = "Phần tiền chờ đến ngày dùng được bật Sinh lời."


def should_earn(fund_type: FundType, has_restock: bool) -> bool:
    return fund_type in WAITING_TYPES or (fund_type == FundType.SPENDING and has_restock)


def apply_interest_policy(plan: Plan) -> Plan:
    """Bản sao `plan` với `interest_on` theo thời gian tiền phải chờ (xem docstring module)."""
    restock = {r.fund_id for r in plan.rules if isinstance(r, RestockReserve)}
    items = []
    for item in plan.funds:
        on = should_earn(item.fund.type, item.fund.id in restock)
        reason = item.reason
        # Quỹ Sinh lời vốn để sinh lời, không cần giải thích thêm.
        if on and item.fund.type != FundType.SAVING and REASON_NOTE not in reason:
            reason = f"{reason.rstrip()} {REASON_NOTE}".strip()
        items.append(item.model_copy(update={
            "fund": item.fund.model_copy(update={"interest_on": on}), "reason": reason}))
    return plan.model_copy(update={"funds": items})


__all__ = ["REASON_NOTE", "WAITING_TYPES", "apply_interest_policy", "should_earn"]
