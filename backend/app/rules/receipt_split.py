"""Chia một hóa đơn nhiều món vào đúng Quỹ (spec chia hóa đơn). Thuần, deterministic, không gọi LLM,
không đọc store: `api/routes.py` lo đọc / ghi.

- `suggest_split`: mỗi món → Quỹ theo danh mục, dùng đúng luật chọn Quỹ của thanh toán
  (`routing.route_payment`: Quỹ chi tiêu / Nhà & Hóa đơn có danh mục đó, bỏ Quỹ khóa). Danh mục
  chưa có Quỹ → Quỹ đã trả (hoặc Quỹ tiêu hằng ngày khi trả tiền mặt). Không bao giờ gợi ý Quỹ
  Dự phòng, Quỹ khóa để dành hay Quỹ khóa với Momchi.
- `charge_of`: Quỹ X thật sự đã trả khoản thanh toán và trả bao nhiêu, đọc từ Nhật ký trừ Quỹ còn
  hiệu lực (`payment_routing` / "Đổi Quỹ"). Không có (lịch sử trước kế hoạch, nền ước tính `h-…`,
  ví trả hết, chờ duyệt) thì không chia có chuyển tiền được.
- `plan_moves`: mỗi Quỹ Y khác "trả lại" phần của mình: trước cho X, tối đa phần X đã trả vượt phần
  món của X; phần còn lại trả cho ví (ví đã trả thay phần X không đủ). Giới hạn ở số dư của Y
  (chuyển được bao nhiêu thì chuyển, kèm câu báo).
- `apply_split`: làm các chuyển tiền đó (chỉ khi user bấm), ghi MỘT Nhật ký có `payload.moves`
  cùng dạng engine dùng nên `autonomy.undo` đảo ngược đúng; lưu `ReceiptSplitRecord` để chặn chia
  hai lần. Bảo toàn tiền: tổng (ví + Quỹ) trước = sau.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timedelta

from app.models import (
    WALLET_ID,
    ActionLog,
    Category,
    DailyAllowance,
    Direction,
    Fund,
    FundMove,
    FundType,
    PaymentChannel,
    ReceiptItem,
    ReceiptSplitGroup,
    ReceiptSplitItem,
    ReceiptSplitRecord,
    Transaction,
    UserState,
)
from app.rules.payment import ACTION as PAYMENT_ACTION
from app.rules.payment import vnd
from app.rules.routing import CATEGORY_FUND_TYPES, route_payment

ACTION = "receipt_split"
UNDO_WINDOW = timedelta(hours=24)
AMOUNT_TOLERANCE = 1_000  # tổng món lệch khoản thanh toán tối đa chừng này (làm tròn)
# "Đổi Quỹ" (agent/proposals.ROUTING_CHANGE; không import để tránh vòng import qua autonomy).
ROUTING_CHANGE = "routing_change"
CHARGE_ACTIONS = (PAYMENT_ACTION, ROUTING_CHANGE)
WALLET_NAME = "ví MoMo"


NOT_CHARGED = ("Khoản này chưa trừ vào Quỹ nào (ví trả, hoặc trước khi có kế hoạch Quỹ) nên "
               "Momchi chưa chia giữa các Quỹ được.")


class SplitError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def target_problem(fund: Fund | None, state: UserState) -> str | None:
    """Lý do Quỹ không nhận được món của hóa đơn; None = được."""
    if fund is None:
        return "Không có Quỹ này"
    if fund.type == FundType.BUFFER:
        return "Quỹ Dự phòng chỉ dùng qua \"Cần tiền gấp\""
    if fund.ai_locked:
        return f"{fund.name} đang khóa với Momchi"
    if fund.locked_on(state.today):
        return f"{fund.name} đang khóa để dành"
    if fund.type not in CATEGORY_FUND_TYPES:
        return f"{fund.name} không dùng để chi tiêu"
    return None


def eligible_funds(state: UserState) -> list[str]:
    return [f.id for f in state.funds if target_problem(f, state) is None]


def fund_for_category(state: UserState, category: Category) -> str | None:
    """Quỹ mà thanh toán thuộc danh mục này sẽ trừ vào (cùng luật routing, bỏ override theo cửa
    hàng vì đây là từng món)."""
    probe = Transaction(id="receipt-item", date=state.today, amount=1, direction=Direction.OUT,
                        merchant="", category=category)
    return route_payment(probe, state.funds).fund_id


def daily_fund(state: UserState) -> str | None:
    """Quỹ tiêu hằng ngày (cho khoản tiền mặt): Quỹ của hạn mức ngày, rồi Quỹ ăn uống, rồi Quỹ chi
    tiêu đầu tiên còn dùng được."""
    ok = set(eligible_funds(state))
    allowance = next((r.from_fund for r in state.rules if isinstance(r, DailyAllowance)
                      and r.from_fund in ok), None)
    if allowance:
        return allowance
    food = fund_for_category(state, Category.FOOD)
    if food in ok:
        return food
    return next((f.id for f in state.funds if f.id in ok and f.type == FundType.SPENDING), None)


def charge_of(tx: Transaction, actions: list[ActionLog]) -> tuple[str, int] | None:
    """(Quỹ đã trả, số tiền Quỹ đó đã chịu) theo Nhật ký trừ Quỹ còn hiệu lực của `tx`.

    "Đổi Quỹ" còn hiệu lực thay lần trừ gốc: Quỹ mới chịu đúng số Quỹ cũ đã chịu (`moves`). Không
    có Nhật ký nào (ví trả hết, lịch sử trước kế hoạch, nền ước tính, chờ duyệt) → None."""
    mine = [a for a in actions if a.payload.get("tx_id") == tx.id and not a.undone
            and a.action in CHARGE_ACTIONS]
    change = next((a for a in reversed(mine) if a.action == ROUTING_CHANGE), None)
    if change is not None and change.payload.get("fund_id"):
        paid = sum(int(m.get("amount", 0)) for m in change.payload.get("moves") or [])
        return change.payload["fund_id"], paid
    pay = next((a for a in reversed(mine) if a.action == PAYMENT_ACTION
                and not a.payload.get("superseded_by")), None)
    if pay is not None and pay.payload.get("fund_id"):
        return pay.payload["fund_id"], int(pay.payload.get("amount", 0))
    return None


def paid_from(state: UserState, tx: Transaction, actions: list[ActionLog]) -> str | None:
    """Quỹ đã thật sự trả khoản thanh toán (Nhật ký trừ Quỹ còn hiệu lực, Quỹ còn tồn tại)."""
    charge = charge_of(tx, actions)
    if charge is None or tx.direction != Direction.OUT:
        return None
    return charge[0] if charge[0] in {f.id for f in state.funds} else None


def split_blocks_undo(state: UserState, action: ActionLog) -> str | None:
    """Lý do không hoàn tác được lần trừ Quỹ / "Đổi Quỹ" của một khoản đã chia theo hóa đơn (các
    Quỹ khác đã trả lại Quỹ đó; hoàn tác riêng sẽ để Quỹ đó giữ thừa tiền)."""
    tx_id = action.payload.get("tx_id")
    if action.action in CHARGE_ACTIONS and tx_id and any(
            r.tx_id == tx_id for r in state.receipt_splits):
        return ("Khoản này đã chia theo hóa đơn. Bạn hoàn tác lần chia hóa đơn trước rồi mới "
                "hoàn tác việc này nha.")
    return None


def suggest_split(state: UserState, items: list[ReceiptItem],
                  paid_from_fund: str | None) -> list[ReceiptSplitGroup]:
    """Gom món theo Quỹ. Nhóm của Quỹ đã trả đứng đầu, rồi theo số tiền giảm dần."""
    ok = set(eligible_funds(state))
    fallback = paid_from_fund or daily_fund(state)
    groups: dict[str | None, ReceiptSplitGroup] = {}
    for i, item in enumerate(items):
        fid = fund_for_category(state, item.category)
        if fid not in ok:
            fid = fallback
        g = groups.setdefault(fid, ReceiptSplitGroup(fund_id=fid, amount=0, item_indexes=[]))
        g.amount += item.amount
        g.item_indexes.append(i)
    return sorted(groups.values(),
                  key=lambda g: (g.fund_id != paid_from_fund, -g.amount, g.item_indexes[0]))


def plan_moves(state: UserState, paid_from_fund: str | None, shares: dict[str, int],
               charged: int | None = None, wallet_paid: int = 0,
               ) -> tuple[list[FundMove], list[str]]:
    """Mỗi Quỹ Y ≠ Quỹ đã trả X chuyển phần của mình, tối đa số dư của Y.

    `charged`: số X đã thật sự chịu (None = không giới hạn). X chỉ nhận lại tối đa
    `charged - phần món của X` (không bao giờ nhiều hơn X đã trả); phần còn lại trả cho ví, tối đa
    `wallet_paid` (phần ví đã trả thay). Bảo toàn tiền: mỗi move chỉ đổi chỗ tiền."""
    if paid_from_fund is None:
        return [], []
    by_id = {f.id: f for f in state.funds}
    x_name = by_id[paid_from_fund].name if paid_from_fund in by_id else paid_from_fund
    cap_x = (max(0, charged - shares.get(paid_from_fund, 0)) if charged is not None
             else None)
    cap_w = max(0, wallet_paid)
    moves: list[FundMove] = []
    warnings: list[str] = []
    for fid, amount in shares.items():
        if fid == paid_from_fund or amount <= 0 or fid not in by_id:
            continue
        fund = by_id[fid]
        avail = min(amount, max(fund.balance, 0))
        if avail < amount:
            warnings.append(
                f"{fund.name} chỉ còn {vnd(fund.balance)}, Momchi chuyển {vnd(avail)}."
                if avail > 0 else f"{fund.name} đã hết tiền nên chưa trả lại được phần "
                                  f"{vnd(amount)} của mình.")
        to_x = avail if cap_x is None else min(avail, cap_x)
        if cap_x is not None:
            cap_x -= to_x
        to_w = min(avail - to_x, cap_w)
        cap_w -= to_w
        if to_x > 0:
            moves.append(FundMove(from_fund=fid, to_fund=paid_from_fund, amount=to_x))
        if to_w > 0:
            moves.append(FundMove(from_fund=fid, to_fund=WALLET_ID, amount=to_w))
        if avail - to_x - to_w > 0:
            warnings.append(f"{x_name} chỉ trả {vnd(charged or 0)} cho khoản này nên phần "
                            f"{vnd(avail - to_x - to_w)} của {fund.name} không cần trả lại.")
    return moves, warnings


def moves_sentence(state: UserState, moves: list[FundMove]) -> str:
    """"Quỹ Đồ dùng trả lại 128k cho Quỹ Ăn uống." (một câu cho mỗi Quỹ nhận)."""
    names = {f.id: f.name for f in state.funds} | {WALLET_ID: WALLET_NAME}
    return " ".join(f"{names.get(m.from_fund, m.from_fund)} trả lại {vnd(m.amount)} cho "
                    f"{names.get(m.to_fund, m.to_fund)}." for m in moves)


def group_items(items: list[ReceiptSplitItem]) -> dict[str, int]:
    shares: dict[str, int] = {}
    for it in items:
        shares[it.fund_id] = shares.get(it.fund_id, 0) + it.amount
    return shares


def check_targets(state: UserState, fund_ids: set[str], allow: str | None = None) -> None:
    by_id = {f.id: f for f in state.funds}
    for fid in sorted(fund_ids):
        if fid == allow:
            continue
        problem = target_problem(by_id.get(fid), state)
        if problem:
            raise SplitError(422, f"{problem} nha." if fid in by_id else f"{problem} ({fid}).")


def apply_split(state: UserState, tx: Transaction, items: list[ReceiptSplitItem],
                merchant: str | None, now: datetime, actions: list[ActionLog],
                new_id: Callable[[str], str] = _new_id,
                ) -> tuple[UserState, ActionLog, list[FundMove], list[str]]:
    """Chia khoản thanh toán `tx` theo các món user đã duyệt. `actions`: Nhật ký của user (tìm Quỹ
    đã thật sự trả). SplitError 409/422 nếu không được."""
    if tx.direction != Direction.OUT or tx.channel == PaymentChannel.CASH:
        raise SplitError(422, "Chỉ chia được khoản thanh toán qua MoMo nha.")
    if any(r.tx_id == tx.id for r in state.receipt_splits):
        raise SplitError(409, "Khoản này đã chia theo hóa đơn rồi. Muốn chia lại thì bạn hoàn tác "
                              "lần chia trước trong Nhật ký nha.")
    total = sum(it.amount for it in items)
    if abs(total - tx.amount) > AMOUNT_TOLERANCE:
        raise SplitError(422, f"Các món cộng lại {vnd(total)}, khác khoản thanh toán "
                              f"{vnd(tx.amount)}. Bạn sửa lại số tiền các món nha.")
    charge = charge_of(tx, actions)
    by_id = {f.id: f for f in state.funds}
    if charge is None or charge[0] not in by_id:
        raise SplitError(422, NOT_CHARGED)
    x, charged = charge
    if by_id[x].ai_locked:
        raise SplitError(422, f"{by_id[x].name} đang khóa với Momchi nha.")
    shares = group_items(items)
    check_targets(state, set(shares), allow=x)
    moves, warnings = plan_moves(state, x, shares, charged=charged,
                                 wallet_paid=max(0, tx.amount - charged))
    if not moves:
        raise SplitError(422, " ".join(warnings) or
                         f"Cả hóa đơn đều tính vào {by_id[x].name}, không cần chia nha.")

    bal = {f.id: f.balance for f in state.funds} | {WALLET_ID: state.wallet_balance}
    for m in moves:
        bal[m.from_fund] -= m.amount
        bal[m.to_fund] += m.amount
    label = tx.merchant or merchant
    sentence = moves_sentence(state, moves)
    action = ActionLog(
        id=new_id("a"), at=now, action=ACTION,
        description=f"Chia hóa đơn {label}: {sentence}",
        reason=f"Theo hóa đơn {vnd(tx.amount)} bạn chụp, mỗi Quỹ chịu đúng phần món của mình.",
        undo_until=now + UNDO_WINDOW,
        payload={"tx_id": tx.id, "merchant": label,
                 "moves": [m.model_dump() for m in moves]},
    )
    record = ReceiptSplitRecord(tx_id=tx.id, action_id=action.id, on=state.today, merchant=label,
                                moves=moves)
    new_state = state.model_copy(update={
        "funds": [f.model_copy(update={"balance": bal[f.id]}) for f in state.funds],
        "wallet_balance": bal[WALLET_ID],
        "receipt_splits": [*state.receipt_splits, record],
    })
    return new_state, action, moves, warnings


def clear_split(state: UserState, action: ActionLog) -> UserState:
    """Sau khi hoàn tác việc chia: bỏ bản ghi để khoản thanh toán chia lại được."""
    return state.model_copy(update={
        "receipt_splits": [r for r in state.receipt_splits if r.action_id != action.id]})


def dominant_category(items: list[ReceiptSplitItem], fund: Fund | None) -> Category:
    """Danh mục chiếm nhiều tiền nhất trong nhóm; không có thì danh mục đầu của Quỹ."""
    by_cat: dict[Category, int] = {}
    for it in items:
        if it.category is not None and it.category != Category.INCOME:
            by_cat[it.category] = by_cat.get(it.category, 0) + it.amount
    if by_cat:
        return max(by_cat, key=lambda c: by_cat[c])
    if fund is not None and fund.categories:
        return fund.categories[0]
    return Category.OTHER


__all__ = ["ACTION", "NOT_CHARGED", "SplitError", "apply_split", "charge_of", "clear_split",
           "daily_fund", "dominant_category", "eligible_funds", "fund_for_category",
           "moves_sentence", "paid_from", "plan_moves", "split_blocks_undo", "suggest_split",
           "target_problem"]
