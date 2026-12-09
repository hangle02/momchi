"""Tiền đã gom về ví cho khoản sắp chi (WalletHold): chốt lại khi biết thực tế hết bao nhiêu.

Code quyết, không qua LLM. Bảo toàn tiền: chỉ chuyển giữa ví và Quỹ của chính user, tổng (ví +
Quỹ) không đổi.

- `settle_hold(spent)`: user báo khoản này thực tế hết `spent` (tổng, gồm cả phần đã trả qua app
  bằng tiền đã gom). Còn phải trả qua app `max(0, spent − used)` thì giữ lại đúng chừng đó; phần
  thừa trả về đúng Quỹ đã lấy, theo thứ tự NGƯỢC lúc lấy (Quỹ lấy sau cùng, thường "đau" nhất như
  Quỹ Nhà, nhận lại trước). Phần lấy từ dư ví chỉ cần thả ra (đã nằm sẵn trong ví).
- Trả về Quỹ đang có khoản ứng của chính phương án này thì tính là đã hoàn ứng (`repaid`).
- `spent=None`: không dùng nữa, trả hết phần đang giữ.
- Hết phần giữ thì khoản giữ đóng lại (`closed`).
"""

from __future__ import annotations

from datetime import datetime

from app.models import WALLET_ID, ActionLog, UserState
from app.rules.payment import money

ACTION = "release_hold"


class HoldError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def active_hold(state: UserState, hold_id: str):
    hold = next((h for h in state.holds if h.id == hold_id), None)
    if hold is None:
        raise HoldError(404, "Không tìm thấy khoản tiền đã gom này.")
    if hold.status != "active" or hold.remaining <= 0:
        raise HoldError(409, f"Khoản tiền gom cho {hold.reason} đã chốt xong rồi nha.")
    return hold


def plan_release(state: UserState, hold_id: str, spent: int | None) -> tuple[int, int]:
    """(số sẽ trả về, số còn giữ) nếu user báo thực tế hết `spent`. Không đổi state."""
    hold = active_hold(state, hold_id)
    keep = 0 if spent is None else min(hold.remaining, max(0, spent - hold.used))
    return hold.remaining - keep, keep


def settle_hold(state: UserState, hold_id: str, spent: int | None, now: datetime
                ) -> tuple[UserState, ActionLog | None, int, int, str]:
    """(state mới, Nhật ký, đã trả về, còn giữ, câu báo). Ném `HoldError` nếu không làm được."""
    if spent is not None and spent < 0:
        raise HoldError(422, "Số tiền không được âm nha.")
    hold = active_hold(state, hold_id)
    release, keep = plan_release(state, hold_id, spent)
    if release <= 0:
        return (state, None, 0, keep,
                f"Momchi vẫn giữ {money(keep)} cho {hold.reason}, chưa có phần thừa nào.")

    names = {f.id: f.name for f in state.funds}
    bal = {f.id: f.balance for f in state.funds}
    left = release
    sources = [s.model_copy() for s in hold.sources]
    moves: list[tuple[str, str, int]] = []
    for src in reversed(sources):
        if left <= 0:
            break
        give = min(left, src.amount - src.returned)
        if give <= 0:
            continue
        src.returned += give
        left -= give
        if src.fund_id != WALLET_ID and src.fund_id in bal:
            bal[src.fund_id] += give
            moves.append((WALLET_ID, src.fund_id, give))
    # Phần còn lại (nguồn đã xóa / lệch làm tròn) chỉ thả về ví: tiền vẫn nằm trong ví.
    back = sum(a for _, _, a in moves)
    wallet = state.wallet_balance - back

    advances = []
    for a in state.advances:
        got = sum(m for _, fid, m in moves if fid == a.from_fund)
        if got and a.id == f"adv-{hold.plan_id}-{a.from_fund}" and a.repaid < a.amount:
            a = a.model_copy(update={"repaid": min(a.amount, a.repaid + got)})
        advances.append(a)

    released = hold.released + release
    closed = hold.amount - hold.used - released <= 0
    new_hold = hold.model_copy(update={"released": released, "sources": sources,
                                       "status": "closed" if closed else "active"})
    funds = [f.model_copy(update={"balance": bal[f.id]}) for f in state.funds]
    new_state = state.model_copy(update={
        "funds": funds, "wallet_balance": wallet, "advances": advances,
        "holds": [new_hold if h.id == hold.id else h for h in state.holds]})

    before = state.wallet_balance + sum(f.balance for f in state.funds)
    after = new_state.wallet_balance + sum(f.balance for f in new_state.funds)
    if after != before or wallet < 0 or new_state.free_wallet < 0:
        raise RuntimeError("Trả tiền thừa lệch tiền")  # lỗi lập trình

    where = ", ".join(f"{money(a)} về {names.get(fid, fid)}" for _, fid, a in moves)
    loose = release - back
    parts = [where] if where else []
    if loose > 0:
        parts.append(f"{money(loose)} để lại trong ví")
    detail = "; ".join(parts)
    message = f"Momchi đã trả phần thừa {money(release)}: {detail}."
    if keep > 0:
        message += f" Vẫn giữ {money(keep)} cho {hold.reason} để bạn trả nốt."
    action = ActionLog(
        id=f"a-release-{hold.id}-{released}", at=now, action=ACTION,
        description=f"Trả phần thừa {money(release)} của khoản gom cho {hold.reason}",
        reason=(f"Bạn báo {hold.reason} hết {money(spent)}." if spent is not None
                else f"Bạn không dùng khoản gom cho {hold.reason} nữa.") + f" {detail}.",
        undo_until=None,
        payload={"hold_id": hold.id, "amount": release, "kept": keep,
                 "moves": [{"from_fund": s, "to_fund": d, "amount": a} for s, d, a in moves]})
    return new_state, action, release, keep, message


__all__ = ["ACTION", "HoldError", "active_hold", "plan_release", "settle_hold"]
