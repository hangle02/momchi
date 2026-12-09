"""Người dùng tự chuyển tiền giữa các Quỹ của mình, hoặc giữa Quỹ và ví ("Chuyển quỹ").

Code quyết, không qua LLM. Bảo toàn tiền: chỉ đổi số dư hai nơi, tổng (ví + Quỹ) không đổi.
Khác Momchi tự chuyển: Quỹ `ai_locked` KHÔNG chặn người dùng (khóa đó chỉ chặn Momchi).

- Phải duyệt kế hoạch rồi (409); hai nơi khác nhau và có thật (422); số tiền > 0.
- Quỹ nguồn đang khóa để dành → 422. Quỹ Dự phòng chỉ chuyển ra được phần vượt mức dự phòng
  (`rescue.buffer_surplus`); phần còn lại chỉ dùng qua "Cần tiền gấp".
- Số tiền không vượt số dư nơi gửi (ví: `wallet_balance`).
- Ghi MỘT việc `manual_transfer` vào Nhật ký, payload `{from_fund, to_fund, amount, note?,
  manual: True}` đúng dạng `autonomy.undo` đảo được (24 giờ).
"""

from __future__ import annotations

import uuid
from datetime import datetime

from app.models import WALLET_ID, ActionLog, FundType, UserState
from app.rules.payment import UNDO_WINDOW, vnd
from app.rules.rescue import buffer_surplus

ACTION = "manual_transfer"
WALLET_NAME = "Ví MoMo"


class TransferError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _name(fund_name: str) -> str:
    return fund_name if fund_name.casefold().startswith("quỹ") else f"Quỹ {fund_name}"


def transfer_funds(state: UserState, from_id: str, to_id: str, amount: int, note: str | None,
                   now: datetime) -> tuple[UserState, ActionLog]:
    """(state mới, Nhật ký). Ném `TransferError` (409/422, câu tiếng Việt) nếu không làm được."""
    if not state.plan_approved:
        raise TransferError(409, "Bạn duyệt kế hoạch Quỹ trước rồi mới chuyển tiền được nha.")
    funds = {f.id: f for f in state.funds}
    for fid in (from_id, to_id):
        if fid != WALLET_ID and fid not in funds:
            raise TransferError(422, "Không tìm thấy Quỹ này, bạn chọn lại nha.")
    if from_id == to_id:
        raise TransferError(422, "Bạn chọn hai nơi khác nhau để chuyển nha.")
    if amount <= 0:
        raise TransferError(422, "Số tiền chuyển phải lớn hơn 0.")

    src = funds.get(from_id)
    if src is None:
        have, src_name = state.free_wallet, WALLET_NAME  # tiền đã gom cho khoản sắp chi: giữ nguyên
    else:
        have, src_name = src.balance, _name(src.name)
        if src.locked_on(state.today):
            until = src.saving_lock.until  # type: ignore[union-attr]
            raise TransferError(422, f"{src_name} đang khóa để dành đến {until.day}/{until.month}.")
        if src.type == FundType.BUFFER:
            surplus = buffer_surplus(src)
            if amount > surplus:
                raise TransferError(422, "Quỹ Dự phòng chỉ dùng qua \"Cần tiền gấp\"; phần vượt "
                                         f"mức dự phòng ({vnd(surplus)}) bạn chuyển được.")
    if amount > have:
        held = f" (đang giữ {vnd(state.held)} tiền đã gom)" if src is None and state.held else ""
        raise TransferError(422, f"{src_name} chỉ còn {vnd(max(0, have))}{held}, chưa đủ "
                                 f"{vnd(amount)}.")

    dst = funds.get(to_id)
    dst_name = WALLET_NAME if dst is None else _name(dst.name)
    new_funds = [f.model_copy(update={"balance": f.balance + (amount if f.id == to_id else 0)
                                      - (amount if f.id == from_id else 0)})
                 if f.id in (from_id, to_id) else f for f in state.funds]
    wallet = state.wallet_balance - (amount if from_id == WALLET_ID else 0) \
        + (amount if to_id == WALLET_ID else 0)
    new_state = state.model_copy(update={"funds": new_funds, "wallet_balance": wallet})

    note = (note or "").strip() or None
    payload: dict = {"from_fund": from_id, "to_fund": to_id, "amount": amount, "manual": True}
    if note:
        payload["note"] = note
    action = ActionLog(
        id=f"a-manual-{uuid.uuid4().hex[:12]}", at=now, action=ACTION,
        description=f"Bạn chuyển {vnd(amount)} từ {src_name} sang {dst_name}.",
        reason=note or "Bạn tự chuyển tiền giữa các Quỹ.", undo_until=now + UNDO_WINDOW,
        payload=payload)
    return new_state, action
