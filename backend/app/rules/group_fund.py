"""Quỹ nhóm tạm nhờ gia đình góp (Cần tiền gấp, lớp 2).

Tiền góp là tiền của người khác, nằm ngoài ví và các Quỹ của người dùng: ghi góp không đổi tổng
tiền của người dùng. Rút về ví: số dư Quỹ nhóm giảm đúng bằng số ví tăng (bảo toàn tiền) và ghi
một giao dịch tiền vào để Lịch sử khớp số dư."""

from __future__ import annotations

from datetime import date

from app.models import (
    Category,
    Direction,
    GroupContribution,
    GroupFund,
    PaymentChannel,
    RescuePlan,
    RescueSource,
    Transaction,
    UserState,
)

MAX_ACTIVE = 5
CONTRIBUTION_MAX = 200_000_000


class GroupFundError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _find(state: UserState, gid: str) -> GroupFund:
    g = next((g for g in state.group_funds if g.id == gid), None)
    if g is None:
        raise GroupFundError(404, "Không thấy Quỹ nhóm này.")
    if g.status != "active":
        raise GroupFundError(409, "Quỹ nhóm này đã đóng rồi.")
    return g


def _replace(state: UserState, g: GroupFund, **update) -> UserState:
    groups = [x.model_copy(update=update) if x.id == g.id else x for x in state.group_funds]
    return state.model_copy(update={"group_funds": groups})


def create_from_rescue(state: UserState, plan_id: str | None, source: RescueSource,
                       today: date) -> tuple[UserState, GroupFund]:
    """Duyệt gợi ý "Quỹ nhóm tạm" của Cần tiền gấp. Duyệt lại cùng phương án thì trả Quỹ cũ."""
    if plan_id:
        old = next((g for g in state.group_funds if g.plan_id == plan_id), None)
        if old is not None:
            return state, old
    if sum(g.status == "active" for g in state.group_funds) >= MAX_ACTIVE:
        raise GroupFundError(409, f"Bạn đang có {MAX_ACTIVE} Quỹ nhóm rồi, đóng bớt Quỹ cũ nha.")
    if source.amount <= 0:
        raise GroupFundError(422, "Gợi ý này không có số tiền cần góp.")
    plan: RescuePlan | None = next((p for p in state.rescue_plans if p.id == plan_id), None)
    reason = (plan.reason if plan else "").strip()[:120]
    name = f"Quỹ nhóm: {reason}"[:60] if reason else "Quỹ nhóm tạm"
    g = GroupFund(id=f"g-{plan_id or today.isoformat()}-{len(state.group_funds) + 1}",
                  name=name, reason=reason, target=source.amount,
                  due=source.available_on if source.available_on >= today else None,
                  plan_id=plan_id, created=today, message=source.message)
    return state.model_copy(update={"group_funds": [*state.group_funds, g]}), g


def contribute(state: UserState, gid: str, amount: int, who: str, today: date) -> UserState:
    """Ghi một lần người thân góp. Không đổi ví / Quỹ của người dùng."""
    g = _find(state, gid)
    if amount <= 0 or amount > CONTRIBUTION_MAX:
        raise GroupFundError(422, "Số tiền góp phải lớn hơn 0 và không quá 200 triệu.")
    c = GroupContribution(date=today, amount=amount, who=who.strip()[:40])
    return _replace(state, g, contributions=[*g.contributions, c])


def withdraw(state: UserState, gid: str, amount: int | None, today: date,
             tx_id: str) -> tuple[UserState, Transaction]:
    """Rút tiền Quỹ nhóm về ví (`amount` None = rút hết). Quỹ nhóm giảm bao nhiêu ví tăng bấy
    nhiêu."""
    g = _find(state, gid)
    take = g.balance if amount is None else amount
    if take <= 0:
        raise GroupFundError(409, "Quỹ nhóm chưa có tiền để rút.")
    if take > g.balance:
        raise GroupFundError(409, "Quỹ nhóm không đủ số này để rút.")
    state = _replace(state, g, withdrawn=g.withdrawn + take)
    state = state.model_copy(update={"wallet_balance": state.wallet_balance + take})
    tx = Transaction(id=tx_id, date=today, amount=take, direction=Direction.IN,
                     merchant=g.name, raw_desc=f"Rút từ {g.name} về Ví MoMo",
                     channel=PaymentChannel.TRANSFER, category=Category.TRANSFER)
    return state, tx


def close(state: UserState, gid: str) -> UserState:
    """Đóng Quỹ nhóm. Còn tiền thì phải rút về ví trước (không để tiền người thân góp lơ lửng)."""
    g = _find(state, gid)
    if g.balance > 0:
        raise GroupFundError(409, "Quỹ nhóm còn tiền, bạn rút về ví trước rồi đóng nha.")
    return _replace(state, g, status="closed")
