"""Quyền của Momchi (spec autonomy, design.md §7G).

Thuần, deterministic, không đọc store: `api/routes.py` lo đọc/ghi.

- `validate_settings`: kiểm tra AutonomySettings user gửi lên (PUT /autonomy).
- `undo`: hoàn tác một việc trong Nhật ký vun vén. Chỉ đảo ngược chuyển tiền nội bộ đã ghi trong
  `ActionLog.payload` (do engine.py / payment.py tạo), chỉ khi `now <= undo_until`, không để Quỹ /
  ví âm (tiền đã bị tiêu → `UndoError` 409), bảo toàn tiền: tổng (ví + Quỹ) trước = sau.
- `raise_autonomy_proposals`: sau `RAISE_AFTER` lần user duyệt cùng một loại việc thì tạo Lời dặn
  `raise_autonomy`. Momchi chỉ HỎI, không bao giờ tự nâng mức; `apply_raise_autonomy` chỉ được
  gọi khi user duyệt Lời dặn đó.

Tạm dừng (`paused=True`): `AutonomySettings.level_for` trả `suggest_only` cho mọi việc nên engine /
payment chỉ tạo Lời dặn; ở đây cũng không đề xuất nâng mức khi đang tạm dừng.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import get_args

from app.models import (
    NEVER_AUTO,
    UNCAPPED_AUTO,
    WALLET_ID,
    ActionLog,
    ActionType,
    AutonomyLevel,
    AutonomySettings,
    Proposal,
    ProposalStatus,
    UserState,
)
from app.rules.payment import ACTION as PAYMENT_ACTION
from app.rules.payment import vnd
from app.rules.receipt_split import ACTION as RECEIPT_SPLIT_ACTION
from app.rules.receipt_split import clear_split, split_blocks_undo

RAISE_AFTER = 10  # số lần duyệt cùng một loại việc trước khi hỏi nâng mức
KNOWN_ACTIONS = frozenset(get_args(ActionType))
# rule_type trong payload của engine → loại việc (mirror engine.ACTION_OF)
ACTION_OF_RULE = {"on_income_split": "income_split", "repay_first": "repay_advance",
                  "sweep_surplus": "sweep_leftover"}

ACTION_LABELS = {
    "daily_allowance": "nạp tiền tiêu hôm nay",
    "sweep_leftover": "cất tiền thừa",
    "income_split": "chia tiền khi có tiền về",
    "goal_contribution": "góp Quỹ Mục tiêu",
    "bill_reserve": "giữ đủ tiền hóa đơn",
    "restock_reserve": "để dành đồ dùng cá nhân",
    "payment_routing": "trừ đúng Quỹ khi thanh toán",
    "wallet_float": "nạp lại tiền sẵn trong ví",
    "repay_advance": "trả lại Quỹ đã mượn",
}


class UndoError(Exception):
    """Không hoàn tác được. `status` 409: hết hạn, đã hoàn tác, tiền đã được dùng…"""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


# ---------- Cài đặt ----------


def validate_settings(settings: AutonomySettings) -> list[str]:
    """Lỗi (tiếng Việt) của cài đặt user gửi lên; rỗng = hợp lệ."""
    errors = []
    for action in settings.per_action:
        if action in NEVER_AUTO:
            errors.append(f"\"{action}\" là việc Momchi không bao giờ tự làm, không đặt mức được")
        elif action not in KNOWN_ACTIONS:
            errors.append(f"Không có loại việc \"{action}\"")
    if settings.max_auto_amount < 0:
        errors.append("Hạn mức mỗi lần tự động không được âm")
    if settings.snooze_days < 0:
        errors.append("Số ngày không hỏi lại không được âm")
    return errors


# ---------- Hoàn tác ----------


@dataclass
class UndoResult:
    state: UserState
    action: ActionLog  # đã đánh dấu undone
    tx_id: str | None = None  # payment_routing: giao dịch cần bỏ nhãn Quỹ (fund_id = None)


def _moves(action: ActionLog) -> list[tuple[str, str, int]]:
    """Các chuyển tiền nội bộ đã làm, dạng (từ, đến, số tiền). Rỗng = không có gì để đảo."""
    p = action.payload
    if action.action == PAYMENT_ACTION:
        # payment.py: Quỹ `fund_id` chịu `amount` (nạp về ví trước/sau khi ví bị trừ).
        fid, amount = p.get("fund_id"), p.get("amount", 0)
        return [(fid, WALLET_ID, amount)] if fid and amount > 0 else []
    if "moves" in p:
        return [(m["from_fund"], m["to_fund"], m["amount"]) for m in p["moves"]
                if m.get("from_fund") and m.get("to_fund") and m.get("amount", 0) > 0]
    if p.get("from_fund") and p.get("to_fund") and p.get("amount", 0) > 0:
        return [(p["from_fund"], p["to_fund"], p["amount"])]
    return []


def undo(state: UserState, action: ActionLog, now: datetime) -> UndoResult:
    """Đảo ngược chuyển tiền nội bộ của `action`: tiền đi ngược từ nơi nhận về nơi gửi.

    payment_routing: khoản thanh toán ra ngoài không đảo được; chỉ trả lại Quỹ phần nó đã chịu,
    ví chịu thay (giống "Đổi Quỹ" sang ví). repay_advance: giảm `repaid` của khoản ứng tương ứng.
    """
    if action.undone:
        raise UndoError(409, "Việc này đã được hoàn tác rồi nha.")
    if action.undo_until is None:
        raise UndoError(409, "Việc này không hoàn tác được trong Nhật ký.")
    if now > action.undo_until:
        raise UndoError(409, "Đã quá 24 giờ nên Momchi không hoàn tác việc này được nữa. "
                             "Bạn có thể tự chuyển lại giữa các Quỹ nha.")
    blocked = split_blocks_undo(state, action)
    if blocked:  # khoản đã chia theo hóa đơn: hoàn tác lần chia trước
        raise UndoError(409, blocked)
    moves = _moves(action)
    if not moves:
        raise UndoError(409, "Việc này không có khoản chuyển tiền nào để hoàn tác.")

    bal = {f.id: f.balance for f in state.funds} | {WALLET_ID: state.wallet_balance}
    names = {f.id: f.name for f in state.funds} | {WALLET_ID: "Ví"}
    need: dict[str, int] = {}
    for src, dst, amount in moves:
        for fid in (src, dst):
            if fid not in bal:
                raise UndoError(409, "Quỹ liên quan không còn nữa nên Momchi không hoàn tác được.")
        need[dst] = need.get(dst, 0) + amount
    for fid, amount in need.items():
        if bal[fid] < amount:
            raise UndoError(409, (
                f"{names[fid]} chỉ còn {vnd(bal[fid])}, chưa đủ {vnd(amount)} để chuyển lại "
                "(có thể tiền đã được dùng). Momchi giữ nguyên để không Quỹ nào bị âm nha."))
    for src, dst, amount in moves:
        bal[dst] -= amount
        bal[src] += amount

    advances = state.advances
    if action.action == "repay_advance":
        advances = [a.model_copy(update={"repaid": max(0, a.repaid - need.get(a.from_fund, 0))})
                    if action.id.endswith(f"-repay-{a.id}") else a for a in state.advances]

    new_state = state.model_copy(update={
        "funds": [f.model_copy(update={"balance": bal[f.id]}) for f in state.funds],
        "wallet_balance": bal[WALLET_ID],
        "advances": advances,
    })
    if action.action == RECEIPT_SPLIT_ACTION:  # chia hóa đơn: khoản thanh toán chia lại được
        new_state = clear_split(new_state, action)
    tx_id = action.payload.get("tx_id") if action.action == PAYMENT_ACTION else None
    return UndoResult(state=new_state, action=action.model_copy(update={"undone": True}),
                      tx_id=tx_id)


# ---------- Hỏi nâng mức ----------


def action_of_proposal(p: Proposal) -> str | None:
    """Loại việc của một Lời dặn chuyển tiền (để đếm số lần duyệt). None = không đếm."""
    if p.kind != "transfer":
        return None
    rule_type = p.payload.get("rule_type")
    if rule_type:
        action = ACTION_OF_RULE.get(rule_type, rule_type)
    elif p.payload.get("tx_id"):
        action = PAYMENT_ACTION  # payment.py: Quỹ → ví cho một khoản thanh toán
    else:
        return None
    return action if action in KNOWN_ACTIONS and action not in NEVER_AUTO else None


def raise_autonomy_proposals(settings: AutonomySettings, proposals: list[Proposal],
                             today: date) -> list[Proposal]:
    """Lời dặn `raise_autonomy` mới (chưa lưu). `proposals` theo thứ tự tạo (như store trả).

    Với mỗi loại việc chưa ở mức auto_notify: đếm Lời dặn `transfer` đã duyệt kể từ Lời dặn
    raise_autonomy gần nhất của loại việc đó. Đủ `RAISE_AFTER` lần thì đề xuất, trừ khi đang có
    một Lời dặn nâng mức chờ duyệt, hoặc lần hỏi trước chưa qua `snooze_days` (tính từ ngày user
    bỏ qua `decided_on`). Tạm dừng → không hỏi.
    """
    if settings.paused:
        return []
    counts: dict[str, int] = {}
    asked: dict[str, list[Proposal]] = {}
    for p in proposals:
        if p.kind == "raise_autonomy":
            action = p.payload.get("action")
            asked.setdefault(action, []).append(p)
            counts[action] = 0
            continue
        action = action_of_proposal(p)
        if action and p.status == ProposalStatus.APPROVED:
            counts[action] = counts.get(action, 0) + 1
    out = []
    for action, n in counts.items():
        if n < RAISE_AFTER or settings.level_for(action) == AutonomyLevel.AUTO_NOTIFY:
            continue
        prev = asked.get(action, [])
        if any(p.status == ProposalStatus.PENDING for p in prev):
            continue
        if prev:
            # Snooze tính từ ngày user bỏ qua (`decided_on`); Lời dặn cũ chưa có thì ngày tạo.
            last = prev[-1].decided_on or date.fromisoformat(
                prev[-1].payload.get("date", today.isoformat()))
            if today < last + timedelta(days=settings.snooze_days):
                continue
        label = ACTION_LABELS.get(action, action)
        out.append(Proposal(
            id=f"p-raise-{action}-{len(prev) + 1}", kind="raise_autonomy",
            payload={"action": action, "from_level": settings.level_for(action).value,
                     "to_level": AutonomyLevel.AUTO_NOTIFY.value, "approved_count": n,
                     "date": today.isoformat()},
            reason=(f"Bạn đã duyệt việc {label} {n} lần rồi. Cho Momchi tự làm việc này rồi báo "
                    "sau nhé? "
                    + ("Momchi chia đúng tỉ lệ bạn đã duyệt, tiền chỉ đi giữa các Quỹ của bạn, "
                       if action in UNCAPPED_AUTO else
                       f"Mỗi lần tối đa {vnd(settings.max_auto_amount)}, ")
                    + "hoàn tác được trong 24 giờ."),
            if_not="Nếu không, Momchi vẫn hỏi bạn trước mỗi lần như bây giờ.",
        ))
    return out


def apply_raise_autonomy(settings: AutonomySettings, proposal: Proposal) -> AutonomySettings:
    """Áp dụng Lời dặn `raise_autonomy` mà USER đã duyệt (gọi từ luồng duyệt Lời dặn)."""
    if proposal.kind != "raise_autonomy":
        raise ValueError("Không phải Lời dặn nâng mức tự động")
    action = proposal.payload["action"]
    if action in NEVER_AUTO or action not in KNOWN_ACTIONS:
        raise ValueError(f"Không nâng mức được cho \"{action}\"")
    per_action = {**settings.per_action, action: AutonomyLevel(proposal.payload["to_level"])}
    return settings.model_copy(update={"per_action": per_action})


__all__ = [
    "RAISE_AFTER", "UndoError", "UndoResult", "action_of_proposal", "apply_raise_autonomy",
    "raise_autonomy_proposals", "undo", "validate_settings",
]
