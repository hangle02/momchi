"""Bật Sinh lời cho phần tiền đang chờ đến ngày dùng (capability có sẵn của Quỹ).

Code (không phải LLM) bật Sinh lời cho MỌI Quỹ trong kế hoạch: tiền nằm trong Quỹ nào, dù chỉ
vài ngày (Ăn uống, Di chuyển…) hay nhiều tháng (Nhà, Dự phòng, Mục tiêu), cũng có lãi. Quỹ để
tích tiền là Quỹ Dự phòng (merge_saving.py gộp Quỹ Sinh lời cũ vào đó).

Chỉ đổi cờ `interest_on` (không di chuyển tiền). Không thêm câu vào "Vì sao?" từng thẻ (mọi Quỹ
đều bật, màn Kế hoạch nói một lần); câu cũ `REASON_NOTE` (nếu còn) được gỡ. Áp dụng cho kế hoạch
LLM viết, bản mẫu và plan cache, sau validator. Người dùng vẫn tắt được từng Quỹ.
"""

from __future__ import annotations

from app.models import FundType, Plan, RestockReserve

WAITING_TYPES = frozenset({FundType.SAVING, FundType.BILLS, FundType.BUFFER, FundType.GOAL})
REASON_NOTE = "Phần tiền chờ đến ngày dùng được bật Sinh lời."


def should_earn(fund_type: FundType, has_restock: bool = False) -> bool:  # noqa: ARG001
    """Mọi Quỹ đều bật (giữ chữ ký cũ cho nơi gọi)."""
    return True


def apply_interest_policy(plan: Plan) -> Plan:
    """Bản sao `plan` với `interest_on` theo thời gian tiền phải chờ (xem docstring module)."""
    restock = {r.fund_id for r in plan.rules if isinstance(r, RestockReserve)}
    items = []
    for item in plan.funds:
        on = should_earn(item.fund.type, item.fund.id in restock)
        reason = " ".join(item.reason.replace(REASON_NOTE, "").split())
        items.append(item.model_copy(update={
            "fund": item.fund.model_copy(update={"interest_on": on}), "reason": reason}))
    return plan.model_copy(update={"funds": items})


__all__ = ["REASON_NOTE", "WAITING_TYPES", "apply_interest_policy", "should_earn"]
