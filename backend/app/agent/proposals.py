"""Duyệt / bỏ qua Lời dặn (spec chat-agent R3). Thuần, deterministic, không đọc store.

`apply_proposal` là chỗ DUY NHẤT một Lời dặn đổi UserState, và chỉ chạy khi user bấm Duyệt.
Bảo toàn tiền: chỉ chuyển giữa ví và các Quỹ của user (tổng không đổi), không Quỹ / ví nào âm,
không chạm Quỹ `ai_locked`. Quỹ / quy tắc mới phải qua `planner.validator.structural_errors`
(chỉ chặn lỗi MỚI so với trạng thái hiện tại, để không kẹt vì lỗi có sẵn).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime

from pydantic import TypeAdapter, ValidationError

from app.models import (
    WALLET_ID,
    ActionLog,
    Category,
    Direction,
    Fund,
    FundPlanItem,
    FundType,
    PaymentChannel,
    Plan,
    Proposal,
    ProposalDecision,
    ProposalStatus,
    RescueSource,
    RoutingOverride,
    Rule,
    Transaction,
    UserState,
)
from app.planner.validator import structural_errors
from app.rules.autonomy import action_of_proposal, apply_raise_autonomy
from app.rules.group_fund import GroupFundError, create_from_rescue
from app.rules.hold import HoldError, settle_hold
from app.rules.payment import ACTION as PAYMENT_ACTION
from app.rules.payment import UNDO_WINDOW, fund_needed, process_payment, vnd
from app.rules.rescue import buffer_surplus
from app.rules.routing import is_generic_keyword

MAX_FUNDS_TOTAL = 10  # thêm Quỹ qua chat: rộng hơn giới hạn 3–6 Quỹ của kế hoạch ban đầu
ROUTING_CHANGE = "routing_change"  # Nhật ký "Đổi Quỹ" (undo đảo `moves`)
UNCHARGED_IF_NOT = "Khoản này giờ do ví chịu, các Quỹ giữ nguyên."
FUND_EDITABLE = {"name", "emoji", "target", "deadline", "interest_on", "categories"}

RULE = TypeAdapter(Rule)


class ApplyError(Exception):
    """Không áp dụng được. 409: không còn đúng (tiền không đủ, quy tắc đã đổi…); 422: thiếu lựa
    chọn của user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass
class Applied:
    state: UserState
    proposal: Proposal  # đã đánh dấu approved
    actions: list[ActionLog] = field(default_factory=list)  # ghi mới hoặc ghi đè theo id
    tx: Transaction | None = None  # giao dịch phát sinh cần ghi đè (gắn Quỹ)
    new_tx: Transaction | None = None  # giao dịch mới cần ghi (thanh toán gốc vừa hoàn tất)
    proposals: list[Proposal] = field(default_factory=list)  # Lời dặn mới phát sinh


# ---------- tiện ích ----------


def _decided(p: Proposal, status: ProposalStatus, today: date) -> Proposal:
    return p.model_copy(update={"status": status, "decided_on": today})


def reject_proposal(p: Proposal, today: date) -> Proposal:
    """Bỏ qua: ghi ngày bỏ qua theo đồng hồ demo; snooze tính từ ngày này."""
    if p.status != ProposalStatus.PENDING:
        raise ApplyError(409, "Việc này đã được xử lý rồi nha.")
    return _decided(p, ProposalStatus.REJECTED, today)


def is_snoozed(proposals: list[Proposal], key: str, today: date, snooze_days: int) -> date | None:
    """Ngày hết snooze nếu một Lời dặn cùng `payload.key` bị bỏ qua chưa quá `snooze_days`."""
    for p in reversed(proposals):
        if p.payload.get("key") != key or p.status != ProposalStatus.REJECTED:
            continue
        day = p.decided_on or p.created_on
        if day is None:
            continue
        until = date.fromordinal(day.toordinal() + snooze_days)
        return until if today < until else None
    return None


def snoozed_keys(proposals: list[Proposal], today: date, snooze_days: int) -> set[str]:
    """Mọi `payload.key` còn trong hạn snooze (không phụ thuộc thứ tự store trả về)."""
    keys = set()
    for p in proposals:
        key, day = p.payload.get("key"), p.decided_on or p.created_on
        if (key and day and p.status == ProposalStatus.REJECTED
                and (today - day).days < snooze_days):
            keys.add(key)
    return keys


def uncharge_confirm(p: Proposal) -> Proposal:
    """Sau khi hoàn tác việc trừ Quỹ của một giao dịch: Lời dặn hỏi Quỹ không còn "tạm trừ" nữa."""
    return p.model_copy(update={"payload": {**p.payload, "charged_fund": None},
                                "if_not": UNCHARGED_IF_NOT})


def _action_id(p: Proposal) -> str:
    """`p-<key>` → `a-<key>`: engine dùng cả hai trong `seen`, undo repay khớp theo đuôi id."""
    return "a-" + (p.id[2:] if p.id.startswith("p-") else p.id)


class _Wallet:
    """Số dư làm việc: kiểm tra từng chuyển tiền không làm âm nơi gửi."""

    def __init__(self, state: UserState):
        self.today = state.today
        self.funds = {f.id: f for f in state.funds}
        self.bal = {f.id: f.balance for f in state.funds} | {WALLET_ID: state.wallet_balance}

    def name(self, fid: str) -> str:
        return "Ví" if fid == WALLET_ID else self.funds[fid].name

    def check(self, fid: str | None) -> str:
        if not fid or fid not in self.bal:
            raise ApplyError(409, f"Không còn Quỹ {fid} nữa nên Momchi không làm được việc này.")
        if fid != WALLET_ID and self.funds[fid].ai_locked:
            raise ApplyError(409, f"{self.funds[fid].name} đang khóa với Momchi, bạn tự chuyển "
                                  "trong Quỹ MoMo nha.")
        return fid

    def move(self, src: str, dst: str, amount: int) -> None:
        self.check(src)
        self.check(dst)
        if src == dst or amount <= 0:
            return
        if src != WALLET_ID and self.funds[src].locked_on(self.today):
            raise ApplyError(409, f"{self.funds[src].name} đang khóa để dành nên Momchi không lấy "
                                  "tiền ra được. Muốn dùng thì mở khóa ở trang Quỹ nha.")
        if self.bal[src] < amount:
            raise ApplyError(409, f"{self.name(src)} chỉ còn {vnd(self.bal[src])}, chưa đủ "
                                  f"{vnd(amount)}. Momchi giữ nguyên để không Quỹ nào bị âm nha.")
        self.bal[src] -= amount
        self.bal[dst] += amount

    def apply(self, state: UserState, **extra) -> UserState:
        funds = [f.model_copy(update={"balance": self.bal[f.id]}) for f in state.funds]
        return state.model_copy(update={"funds": funds, "wallet_balance": self.bal[WALLET_ID],
                                        **extra})


def _as_plan(funds: list[Fund], rules: list, income: int = 0) -> Plan:
    return Plan(summary="hiện tại", funds=[FundPlanItem(fund=f, reason="") for f in funds],
                rules=rules, expected_monthly_income=income)


def new_errors(state: UserState, funds: list[Fund], rules: list) -> list[str]:
    """Lỗi cấu trúc mới phát sinh khi đổi Quỹ / quy tắc (lỗi đã có từ trước bỏ qua). Thu nhập
    dự kiến lấy từ kế hoạch đã duyệt (`UserState.expected_monthly_income`)."""
    income = state.expected_monthly_income
    before = set(structural_errors(_as_plan(state.funds, state.rules, income), MAX_FUNDS_TOTAL,
                                   state.today))
    return [e for e in structural_errors(_as_plan(funds, rules, income), MAX_FUNDS_TOTAL,
                                         state.today)
            if e not in before]


def _parse_rule(raw) -> Rule:
    try:
        return RULE.validate_python(raw)
    except ValidationError as exc:
        raise ApplyError(409, f"Quy tắc không hợp lệ: {exc.errors()[0]['msg']}") from exc


def _find_rule(state: UserState, payload: dict) -> int:
    old = _parse_rule(payload.get("old_rule"))
    idx = payload.get("index")
    if isinstance(idx, int) and 0 <= idx < len(state.rules) and state.rules[idx] == old:
        return idx
    for i, r in enumerate(state.rules):
        if r == old:
            return i
    raise ApplyError(409, "Quy tắc này đã thay đổi từ lúc Momchi soạn việc này. Bạn nhờ Momchi "
                          "soạn lại nhé.")


def _checked(state: UserState, funds: list[Fund], rules: list) -> UserState:
    errors = new_errors(state, funds, rules)
    if errors:
        raise ApplyError(409, "Thay đổi này chưa hợp lệ: " + "; ".join(errors))
    return state.model_copy(update={"funds": funds, "rules": rules})


def _log(p: Proposal, now: datetime, action: str, description: str, payload: dict,
         undo: bool = True, reason: str | None = None) -> ActionLog:
    return ActionLog(id=_action_id(p), at=now, action=action, description=description,
                     reason=p.reason if reason is None else reason,
                     undo_until=now + UNDO_WINDOW if undo else None, payload=payload)


# ---------- từng loại Lời dặn ----------


def _payment_tx(p: Proposal) -> tuple[Transaction, tuple[Category, float] | None]:
    pay = p.payload["payment"]
    try:
        tx = Transaction(
            id=pay["id"], date=date.fromisoformat(pay["date"]), amount=int(pay["amount"]),
            direction=Direction.OUT, merchant=pay["merchant"], raw_desc=pay.get("raw_desc", ""),
            channel=PaymentChannel(pay.get("channel", PaymentChannel.LINKED.value)),
        )
        classification = ((Category(pay["category"]), float(pay.get("confidence", 1.0)))
                          if pay.get("category") else None)
    except (KeyError, ValueError, ValidationError) as exc:
        raise ApplyError(409, "Việc này thiếu thông tin thanh toán, bạn thử thanh toán lại "
                              "nha.") from exc
    return tx, classification


def _complete_payment(state: UserState, p: Proposal, now: datetime,
                      chosen_fund: str | None = None) -> Applied:
    """Lời dặn `transfer` / `routing_confirm` của một thanh toán THẤT BẠI (giao dịch chưa ghi):
    duyệt = chạy lại thanh toán gốc với quyền user vừa cho (và Quỹ user chọn, nếu có). Quỹ chịu
    đúng một lần, ghi đúng một giao dịch; không còn Lời dặn chuyển tiền thứ hai. Không chạy được
    (tiền đã đổi) → 409."""
    tx, classification = _payment_tx(p)
    res = process_payment(state, tx, now, classification, new_id=lambda _: _action_id(p),
                          approved=True, chosen_fund=chosen_fund)
    if res.status != "applied" or res.transaction is None:
        raise ApplyError(409, res.message)
    actions = []
    if res.action is not None:
        actions.append(res.action.model_copy(
            update={"reason": p.reason, "payload": {**res.action.payload, "approved": p.id}}))
    return Applied(res.state, p, actions, new_tx=res.transaction, proposals=res.proposals)


def _advance_of(state: UserState, p: Proposal):
    return next((a for a in state.advances if p.id.endswith(f"-repay-{a.id}")), None)


def _transfer(state: UserState, p: Proposal, now: datetime, decision: ProposalDecision,
              tx: Transaction | None) -> Applied:
    pl = p.payload
    if pl.get("tx_id") and tx is None:
        if pl.get("payment"):
            return _complete_payment(state, p, now)
        # Không có giao dịch thật: không ghi Nhật ký payment_routing cho một khoản "ma".
        raise ApplyError(409, "Thanh toán này chưa thành công nên Momchi không trừ Quỹ. Bạn thử "
                              "thanh toán lại nha.")
    if "moves" in pl:
        moves = [(m.get("from_fund"), m.get("to_fund"), int(m.get("amount", 0)))
                 for m in pl["moves"]]
    else:
        moves = [(pl.get("from_fund"), pl.get("to_fund"), int(pl.get("amount", 0)))]

    advance = None
    if pl.get("rule_type") == "repay_first":
        # Chỉ hoàn phần còn nợ lúc duyệt (có thể đã hoàn bớt bằng Lời dặn / Nhật ký khác).
        advance = _advance_of(state, p)
        if advance is None:
            raise ApplyError(409, "Không còn khoản ứng này nữa nên Momchi không hoàn tiền.")
        owed = advance.amount - advance.repaid
        if owed <= 0:
            raise ApplyError(409, "Khoản ứng đã hoàn đủ rồi nha.")
        clamped = []
        for src, dst, amount in moves:
            if dst == advance.from_fund:
                amount = min(amount, owed)
                owed -= amount
            clamped.append((src, dst, amount))
        moves = clamped

    w = _Wallet(state)
    if pl.get("rule_type") == "user_request":
        # Chat chỉ được rút phần Quỹ Dự phòng vượt mức dự phòng (số dư có thể đã đổi từ lúc soạn).
        for src, _, amount in moves:
            fund = w.funds.get(src) if src else None
            if (fund is not None and fund.type == FundType.BUFFER and not pl.get("below_target")
                    and amount > buffer_surplus(fund)):
                raise ApplyError(409, "Quỹ Dự phòng giờ không còn đủ phần vượt mức dự phòng để "
                                      "rút. Cần tiền gấp thì bạn bấm \"Cần tiền gấp\" nha.")
    if pl.get("all") and len(moves) == 1 and moves[0][0] is not None:
        # "Chuyển hết" (chat): lấy số dư lúc duyệt, không phải lúc soạn.
        src0 = w.check(moves[0][0])
        if w.bal[src0] <= 0:
            raise ApplyError(409, f"{w.name(src0)} đã hết tiền nên không còn gì để chuyển.")
        moves = [(src0, moves[0][1], w.bal[src0])]
    resolved = []
    for src, dst, amount in moves:
        if src is None:  # VD Quỹ Nhà còn thiếu: "Bạn muốn chuyển từ Quỹ nào?"
            src = decision.fund_id
            if not src:
                raise ApplyError(422, "Bạn chọn Quỹ để chuyển tiền đi nhé.")
            fund = w.funds.get(src)
            if src == dst or (fund is not None and fund.type == FundType.BUFFER):
                raise ApplyError(422, "Quỹ Dự phòng chỉ dùng qua \"Cần tiền gấp\", bạn chọn "
                                      "Quỹ khác nha.")
        w.move(src, dst, amount)
        if amount > 0:
            resolved.append((src, dst, amount))
    total = sum(a for _, _, a in resolved)
    if not resolved:
        raise ApplyError(409, "Việc này không còn khoản nào để chuyển.")

    advances = state.advances
    if advance is not None:
        got = sum(a for _, d, a in resolved if d == advance.from_fund)
        advances = [a.model_copy(update={"repaid": min(a.amount, a.repaid + got)})
                    if a.id == advance.id else a for a in state.advances]
    new_state = w.apply(state, advances=advances)

    names = ", ".join(f"{vnd(a)} {w.name(s)} → {w.name(d)}" for s, d, a in resolved)
    tx_id = pl.get("tx_id")
    if tx_id and len(resolved) == 1 and resolved[0][1] == WALLET_ID:
        # Quỹ → ví cho một khoản thanh toán: Nhật ký payment_routing (undo sẵn có đảo đúng).
        fid = resolved[0][0]
        action = _log(p, now, PAYMENT_ACTION, f"Trừ {vnd(total)} {pl.get('merchant', '')} vào "
                      f"{w.name(fid)}".replace("  ", " "),
                      {"tx_id": tx_id, "fund_id": fid, "amount": total, "approved": p.id})
        tagged = tx.model_copy(update={"fund_id": fid}) if tx is not None else None
        return Applied(new_state, p, [action], tagged)
    payload = ({"from_fund": resolved[0][0], "to_fund": resolved[0][1], "amount": total}
               if len(resolved) == 1 else
               {"moves": [{"from_fund": s, "to_fund": d, "amount": a} for s, d, a in resolved],
                "amount": total})
    action = _log(p, now, action_of_proposal(p) or "transfer", f"Chuyển {names}",
                  {**payload, "rule_type": pl.get("rule_type"), "approved": p.id},
                  # Lời dặn của quy tắc có `why` (lý do không kèm câu hỏi): Nhật ký không còn "…?".
                  reason=pl["why"] if isinstance(pl.get("why"), str) else None)
    return Applied(new_state, p, [action])


def _routing_confirm(state: UserState, p: Proposal, now: datetime, decision: ProposalDecision,
                     tx: Transaction | None, payment_action: ActionLog | None) -> Applied:
    pl = p.payload
    cands = pl.get("candidates") or []
    chosen = decision.fund_id or (cands[0] if cands else None)
    fund = next((f for f in state.funds if f.id == chosen), None)
    if fund is None:
        raise ApplyError(422, "Bạn chọn Quỹ cho khoản này nhé.")
    if fund.ai_locked:
        raise ApplyError(409, f"{fund.name} đang khóa với Momchi, bạn chọn Quỹ khác nha.")
    if fund.locked_on(state.today):
        raise ApplyError(409, f"{fund.name} đang khóa để dành, bạn chọn Quỹ khác nha.")
    if fund.type not in (FundType.SPENDING, FundType.BILLS):
        raise ApplyError(422, f"{fund.name} không dùng để trả khoản chi hằng ngày, bạn chọn Quỹ "
                              "chi tiêu nha.")

    charged = payment_action.payload.get("fund_id") if payment_action else None
    # Số Quỹ chọn phải tự chịu. Không đủ → 422, không rút ví dưới mức ví đệm, không nhớ override.
    if tx is None and pl.get("payment"):
        needed = fund_needed(state, int(pl["payment"].get("amount", 0)))
    elif payment_action is not None and charged and charged != fund.id:
        needed = int(payment_action.payload.get("amount", 0))
    elif payment_action is None and tx is not None:
        needed = tx.amount
    else:
        needed = 0
    if fund.balance < needed:
        raise ApplyError(422, f"{fund.name} chỉ còn {vnd(fund.balance)}, chưa đủ {vnd(needed)} — "
                              "chọn Quỹ khác nha")

    overrides = state.overrides
    match = (pl.get("remember_match") or "").strip()
    if decision.remember and len(match) >= 2 and not is_generic_keyword(match):
        overrides = [*[o for o in overrides if o.match.lower() != match.lower()],
                     RoutingOverride(match=match, fund_id=fund.id)]
    if tx is None and pl.get("payment"):
        # Thanh toán lần trước thất bại: chạy lại từ Quỹ user chọn rồi mới nhớ lựa chọn.
        res = _complete_payment(state, p, now, chosen_fund=fund.id)
        proposal = p.model_copy(update={"payload": {**pl, "chosen_fund": fund.id}})
        return Applied(res.state.model_copy(update={"overrides": overrides}), proposal,
                       res.actions, new_tx=res.new_tx, proposals=res.proposals)
    w = _Wallet(state)
    actions: list[ActionLog] = []
    tagged = None
    label = pl.get("raw_desc") or pl.get("merchant") or "khoản chi"
    if payment_action is not None and charged and charged != fund.id:
        # Quỹ A đã tạm chịu `amount`: Quỹ chọn trả lại A đúng phần đó (đã kiểm tra đủ tiền).
        owed = int(payment_action.payload.get("amount", 0))
        w.check(charged)
        moves = [(fund.id, charged, owed)] if owed > 0 else []
        for s, d, a in moves:
            w.move(s, d, a)
        change = _log(p, now, ROUTING_CHANGE,
                      f"Đổi Quỹ: {label} tính vào {fund.name} {fund.emoji}",
                      {"tx_id": pl.get("tx_id"), "prev_fund": charged, "fund_id": fund.id,
                       "prev_action": payment_action.id,
                       "prev_undo_until": (payment_action.undo_until.isoformat()
                                           if payment_action.undo_until else None),
                       "moves": [{"from_fund": s, "to_fund": d, "amount": a}
                                 for s, d, a in moves]})
        actions.append(change)
        # Việc trừ cũ bị "Đổi Quỹ" thay: chặn hoàn tác riêng khi bản Đổi Quỹ còn hiệu lực
        # (tránh hoàn hai lần); hoàn tác Đổi Quỹ thì gỡ đánh dấu này (`restore_superseded`).
        actions.append(payment_action.model_copy(
            update={"payload": {**payment_action.payload, "superseded_by": change.id}}))
        tagged = tx.model_copy(update={"fund_id": fund.id}) if tx is not None else None
    elif payment_action is None and tx is not None:
        # Ví đã trả toàn bộ: Quỹ chọn nạp lại ví đủ khoản này (đã kiểm tra đủ tiền ở trên).
        amount = tx.amount
        if amount > 0:
            w.move(fund.id, WALLET_ID, amount)
            actions.append(_log(p, now, PAYMENT_ACTION,
                                f"Trừ {vnd(amount)} {label} vào {fund.name} {fund.emoji}",
                                {"tx_id": tx.id, "fund_id": fund.id, "amount": amount,
                                 "wallet_amount": 0, "approved": p.id}))
            tagged = tx.model_copy(update={"fund_id": fund.id})
    elif tx is not None:  # đã trừ đúng Quỹ này rồi
        tagged = tx.model_copy(update={"fund_id": fund.id})
    new_state = w.apply(state, overrides=overrides)
    proposal = p.model_copy(update={"payload": {**pl, "chosen_fund": fund.id}})
    return Applied(new_state, proposal, actions, tagged)


def superseded_block(action: ActionLog, actions: list[ActionLog]) -> str | None:
    """Lý do không hoàn tác riêng được `action` (đã bị một "Đổi Quỹ" còn hiệu lực thay)."""
    sid = action.payload.get("superseded_by")
    change = next((a for a in actions if a.id == sid), None) if sid else None
    if change is not None and not change.undone:
        return ("Khoản này đã được Đổi Quỹ. Bạn hoàn tác việc \"Đổi Quỹ\" trước rồi mới hoàn "
                "tác lần trừ này nha.")
    return None


def restore_superseded(change: ActionLog, actions: list[ActionLog]) -> ActionLog | None:
    """Sau khi hoàn tác "Đổi Quỹ": lần trừ gốc hoàn tác lại được như trước (undo_until cũ)."""
    if change.action != ROUTING_CHANGE:
        return None
    orig = next((a for a in actions if a.id == change.payload.get("prev_action")), None)
    if orig is None or orig.payload.get("superseded_by") != change.id:
        return None
    payload = {k: v for k, v in orig.payload.items() if k != "superseded_by"}
    until = change.payload.get("prev_undo_until")
    undo_until = datetime.fromisoformat(until) if until else orig.undo_until
    return orig.model_copy(update={"payload": payload, "undo_until": undo_until})


def _create_fund(state: UserState, p: Proposal, now: datetime) -> Applied:
    try:
        fund = Fund.model_validate(p.payload.get("fund")).model_copy(update={"balance": 0})
    except ValidationError as exc:
        raise ApplyError(409, f"Quỹ không hợp lệ: {exc.errors()[0]['msg']}") from exc
    if any(f.id == fund.id for f in state.funds):
        raise ApplyError(409, f"Đã có Quỹ \"{fund.id}\" rồi nha.")
    rules = [*state.rules, *(_parse_rule(r) for r in p.payload.get("rules", []))]
    new_state = _checked(state, [*state.funds, fund], rules)
    action = _log(p, now, "create_fund", f"Tạo {fund.name} {fund.emoji} (số dư 0đ)",
                  {"fund_id": fund.id, "approved": p.id}, undo=False)
    return Applied(new_state, p, [action])


def _update_fund(state: UserState, p: Proposal, now: datetime) -> Applied:
    fid = p.payload.get("fund_id")
    changes = {k: v for k, v in (p.payload.get("changes") or {}).items() if k in FUND_EDITABLE}
    idx = next((i for i, f in enumerate(state.funds) if f.id == fid), None)
    if idx is None or not changes:
        raise ApplyError(409, f"Không còn Quỹ {fid} hoặc không có gì để đổi.")
    try:
        fund = Fund.model_validate({**state.funds[idx].model_dump(), **changes})
    except ValidationError as exc:
        raise ApplyError(409, f"Thay đổi không hợp lệ: {exc.errors()[0]['msg']}") from exc
    funds = [*state.funds[:idx], fund, *state.funds[idx + 1:]]
    new_state = _checked(state, funds, state.rules)
    action = _log(p, now, "update_fund", f"Cập nhật {fund.name}",
                  {"fund_id": fid, "changes": list(changes), "approved": p.id}, undo=False)
    return Applied(new_state, p, [action])


def _rule_change(state: UserState, p: Proposal, now: datetime) -> Applied:
    rules = list(state.rules)
    if p.kind == "add_rule":
        rules.append(_parse_rule(p.payload.get("rule")))
        what = "Thêm quy tắc"
    elif p.kind == "update_rule":
        rules[_find_rule(state, p.payload)] = _parse_rule(p.payload.get("rule"))
        what = "Sửa quy tắc"
    else:
        del rules[_find_rule(state, p.payload)]
        what = "Bỏ quy tắc"
    new_state = _checked(state, state.funds, rules)
    rule_type = (p.payload.get("rule") or p.payload.get("old_rule") or {}).get("type")
    action = _log(p, now, p.kind, f"{what} {rule_type}", {"approved": p.id}, undo=False)
    return Applied(new_state, p, [action])


def apply_proposal(
    state: UserState,
    p: Proposal,
    now: datetime,
    decision: ProposalDecision | None = None,
    tx: Transaction | None = None,
    payment_action: ActionLog | None = None,
) -> Applied:
    """User duyệt `p` → trạng thái mới + Nhật ký. `tx`: giao dịch phát sinh của Lời dặn (nếu đã
    ghi); `payment_action`: Nhật ký trừ Quỹ (chưa hoàn tác) của giao dịch đó, cho `routing_confirm`.
    """
    if p.status != ProposalStatus.PENDING:
        raise ApplyError(409, "Việc này đã được xử lý rồi nha.")
    decision = decision or ProposalDecision()
    if p.kind == "transfer":
        res = _transfer(state, p, now, decision, tx)
    elif p.kind == "routing_confirm":
        res = _routing_confirm(state, p, now, decision, tx, payment_action)
    elif p.kind == "raise_autonomy":
        try:
            autonomy = apply_raise_autonomy(state.autonomy, p)
        except (ValueError, KeyError) as exc:
            raise ApplyError(409, str(exc)) from exc
        res = Applied(state.model_copy(update={"autonomy": autonomy}), p)
    elif p.kind == "create_fund":
        res = _create_fund(state, p, now)
    elif p.kind == "update_fund":
        res = _update_fund(state, p, now)
    elif p.kind in ("add_rule", "update_rule", "remove_rule"):
        res = _rule_change(state, p, now)
    elif p.kind == "release_hold":
        try:
            new_state, action, _, _, _ = settle_hold(state, p.payload["hold_id"],
                                                     p.payload.get("spent"), now)
        except HoldError as exc:
            raise ApplyError(exc.status, exc.message) from exc
        res = Applied(new_state, p, actions=[action] if action else [])
    elif p.kind == "record_income":
        # Tiền vào cần chạy quy tắc khi có tiền về (engine + store): routes.approve_proposal xử lý
        # trước khi tới đây. Tới đây là gọi sai chỗ: không lặng lẽ đánh dấu đã duyệt.
        raise ApplyError(409, "Khoản tiền vào được ghi ở bước duyệt riêng, chưa ghi được ở đây.")
    elif p.kind == "rescue" and (p.payload.get("source") or {}).get("kind") == "group_fund":
        # Duyệt "Quỹ nhóm tạm": tạo Quỹ nhóm (tiền người thân góp sau, ngoài tiền của user).
        try:
            source = RescueSource.model_validate(p.payload["source"])
            new_state, _ = create_from_rescue(state, p.payload.get("plan_id"), source,
                                              state.today)
        except GroupFundError as exc:
            raise ApplyError(exc.status, exc.message) from exc
        except ValidationError as exc:
            raise ApplyError(422, "Gợi ý Quỹ nhóm này không còn đọc được.") from exc
        res = Applied(new_state, p)
    else:  # rescue, restock_reminder: FE mở màn tương ứng, không chuyển tiền
        res = Applied(state, p)
    res.proposal = _decided(res.proposal, ProposalStatus.APPROVED, state.today)
    return res


__all__ = [
    "MAX_FUNDS_TOTAL", "ROUTING_CHANGE", "ApplyError", "Applied", "apply_proposal", "is_snoozed",
    "new_errors", "reject_proposal", "restore_superseded", "superseded_block", "uncharge_confirm",
]
