"""Khóa để dành: người dùng tự khóa một Quỹ để tiền chỉ vào, không ra, tới một ngày.

- Đặt khóa: chỉ Quỹ Mục tiêu / Tiết kiệm / chi tiêu; không khóa Quỹ Nhà & Hóa đơn (phải trả hạn) hay
  Quỹ Dự phòng (để ứng cứu). Đang khóa thì chỉ được kéo dài, không rút ngắn.
- Mở trước hạn cố ý chậm: gõ lý do, gõ lại đúng tên Quỹ, chờ UNLOCK_WAIT_HOURS giờ, rồi mới rút
  đúng số đã xin về ví. Hủy được trong lúc chờ.
- Bảo toàn tiền: rút chỉ chuyển Quỹ → ví (tổng không đổi).
"""

from __future__ import annotations

import unicodedata
from datetime import date, datetime, timedelta

from app.models import UNLOCK_WAIT_HOURS, Fund, FundType, SavingLock, UnlockRequest, UserState
from app.rules.payment import vnd

LOCKABLE = frozenset({FundType.GOAL, FundType.SAVING, FundType.SPENDING})
MAX_LOCK_DAYS = 5 * 366
MIN_REASON = 10


class LockError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _norm(text: str) -> str:
    """So tên Quỹ: không phân biệt hoa thường / khoảng trắng / kiểu gõ dấu; chữ "Quỹ" ở đầu có
    hay không đều được."""
    s = " ".join(unicodedata.normalize("NFC", text).split()).casefold()
    return s.removeprefix("quỹ ").strip()


def _fund(state: UserState, fund_id: str) -> Fund:
    fund = next((f for f in state.funds if f.id == fund_id), None)
    if fund is None:
        raise LockError(404, f"Không có Quỹ {fund_id}")
    return fund


def _replace(state: UserState, fund: Fund, **update) -> list[Fund]:
    return [f.model_copy(update=update) if f.id == fund.id else f for f in state.funds]


def set_lock(state: UserState, fund_id: str, until: date) -> UserState:
    fund = _fund(state, fund_id)
    if fund.type not in LOCKABLE:
        raise LockError(422, f"{fund.name} không khóa để dành được: Quỹ này phải sẵn tiền cho hóa "
                             "đơn hoặc lúc cần gấp.")
    if until <= state.today:
        raise LockError(422, "Ngày mở khóa phải sau hôm nay nha.")
    if until > state.today + timedelta(days=MAX_LOCK_DAYS):
        raise LockError(422, "Khóa tối đa 5 năm thôi nha.")
    lock = fund.saving_lock
    if lock and fund.locked_on(state.today) and until < lock.until:
        raise LockError(409, "Quỹ đang khóa thì chỉ kéo dài được. Muốn dùng sớm thì xin mở "
                             "khóa nha.")
    keep = lock.unlock if lock and fund.locked_on(state.today) else None
    new = SavingLock(until=until, unlock=keep)
    return state.model_copy(update={"funds": _replace(state, fund, saving_lock=new)})


def set_ai_lock(state: UserState, fund_id: str, locked: bool) -> UserState:
    """Khóa mức 1 "khóa với Momchi": Momchi không tự chuyển tiền vào / ra Quỹ, người dùng vẫn dùng
    bình thường. Bật tắt ngay (chỉ giới hạn Momchi, không giới hạn người dùng)."""
    fund = _fund(state, fund_id)
    return state.model_copy(update={"funds": _replace(state, fund, ai_locked=locked)})


def clear_lock(state: UserState, fund_id: str) -> UserState:
    """Bỏ khóa đã hết hạn. Còn hạn thì phải xin mở (chờ 24 giờ), không bỏ thẳng được."""
    fund = _fund(state, fund_id)
    if fund.locked_on(state.today):
        raise LockError(409, "Quỹ còn đang khóa. Muốn dùng sớm thì xin mở khóa nha.")
    return state.model_copy(update={"funds": _replace(state, fund, saving_lock=None)})


def request_unlock(state: UserState, fund_id: str, *, amount: int, reason: str,
                   confirm_name: str, end_lock: bool, now: datetime) -> UserState:
    fund = _fund(state, fund_id)
    lock = fund.saving_lock
    if lock is None or not fund.locked_on(state.today):
        raise LockError(409, f"{fund.name} đang không khóa, dùng bình thường được nha.")
    if lock.unlock is not None:
        raise LockError(409, "Bạn đã xin mở rồi, chờ tới giờ hoặc hủy yêu cầu cũ nha.")
    if _norm(confirm_name) != _norm(fund.name):
        raise LockError(422, f"Bạn gõ lại đúng tên Quỹ \"{fund.name}\" để xác nhận nha.")
    reason = " ".join(reason.split())
    if len(reason) < MIN_REASON:
        raise LockError(422, "Bạn ghi rõ lý do hơn một chút nha (ít nhất 10 ký tự).")
    if amount < 0 or amount > fund.balance:
        raise LockError(422, f"Số tiền phải từ 0 tới {vnd(fund.balance)} nha.")
    if amount == 0 and not end_lock:
        raise LockError(422, "Bạn nhập số tiền muốn rút nha.")
    req = UnlockRequest(amount=amount, reason=reason, end_lock=end_lock, requested_at=now,
                        ready_at=now + timedelta(hours=UNLOCK_WAIT_HOURS))
    new = lock.model_copy(update={"unlock": req})
    return state.model_copy(update={"funds": _replace(state, fund, saving_lock=new)})


def cancel_unlock(state: UserState, fund_id: str) -> UserState:
    fund = _fund(state, fund_id)
    if fund.saving_lock is None or fund.saving_lock.unlock is None:
        raise LockError(409, "Không có yêu cầu mở khóa nào.")
    new = fund.saving_lock.model_copy(update={"unlock": None})
    return state.model_copy(update={"funds": _replace(state, fund, saving_lock=new)})


def complete_unlock(state: UserState, fund_id: str, now: datetime) -> tuple[UserState, int]:
    """Hết giờ chờ: rút số đã xin (tối đa số dư hiện có) về ví. Trả (state mới, số đã rút)."""
    fund = _fund(state, fund_id)
    lock = fund.saving_lock
    req = lock.unlock if lock else None
    if lock is None or req is None:
        raise LockError(409, "Không có yêu cầu mở khóa nào.")
    if now < req.ready_at:
        raise LockError(409, f"Còn phải chờ tới {req.ready_at:%H:%M} ngày "
                             f"{req.ready_at.day}/{req.ready_at.month} nha.")
    amount = min(req.amount, fund.balance)
    still = fund.locked_on(state.today) and not req.end_lock
    new_lock = lock.model_copy(update={"unlock": None}) if still else None
    funds = _replace(state, fund, balance=fund.balance - amount, saving_lock=new_lock)
    new = state.model_copy(update={"funds": funds,
                                   "wallet_balance": state.wallet_balance + amount})
    return new, amount


def total(state: UserState) -> int:
    return state.wallet_balance + sum(f.balance for f in state.funds)


__all__ = ["LOCKABLE", "LockError", "cancel_unlock", "clear_lock", "complete_unlock",
           "request_unlock", "set_ai_lock", "set_lock", "total"]
