"""Áp dụng quyết định trừ đúng Quỹ lên UserState theo quyền của Momchi (spec payment-routing).

Thuần, deterministic (id Nhật ký sinh qua `new_id` truyền vào được). Không gọi LLM, không đọc store:
`api/routes.py` lo phân loại LLM, ghi giao dịch / Lời dặn / Nhật ký và lưu state.

Tiền chỉ di chuyển giữa ví và các Quỹ của chính user, cộng khoản thanh toán ra ngoài đúng bằng
`tx.amount` (hoặc 0 nếu thất bại): tổng (ví + Quỹ) sau = trước − số đã thanh toán.

CONFIRM (`timing == "pay_from_fund"`: quét QR, hóa đơn) là thanh toán user tự xác nhận và chọn Quỹ
làm nguồn tiền: trả thẳng từ Quỹ, không phụ thuộc ví và không qua cổng quyền tự động / hạn mức
(chỉ phần thiếu của Quỹ do ví chịu; ví cũng thiếu → failed). Ghi ActionLog kèm "Đổi Quỹ".

Mức tự động `AutonomySettings.level_for("payment_routing")` chỉ áp dụng cho chuyển tiền Momchi tự
làm (kênh LINKED):
- auto_notify và phần Quỹ chịu ≤ `max_auto_amount` → applied: nạp `topup_before` từ Quỹ về ví,
  ví bị trừ `tx.amount`, rồi nạp lại `refill_after`. Ghi ActionLog, hoàn tác được 24 giờ.
  Độ tin cậy thấp thì vẫn tạm trừ Quỹ đoán được và kèm Lời dặn `routing_confirm` để user chọn lại.
- thấp hơn (hoặc vượt hạn mức, hoặc đang tạm dừng) → Momchi không tự chuyển tiền giữa các Quỹ:
  ví trả nếu đủ (pending) kèm Lời dặn `transfer` Quỹ → ví (hoặc `routing_confirm` khi chưa chắc
  Quỹ nào); ví không đủ thì thanh toán thất bại (failed) và Lời dặn `transfer` phần Quỹ chịu,
  kèm `payload.payment` để khi duyệt chạy lại thanh toán gốc với `approved=True` (hoặc
  `routing_confirm` khi chưa chắc Quỹ nào).
- `shortfall` > 0 → failed ở mọi mức, không tiền nào di chuyển:
  - chưa chắc Quỹ nào / chưa có Quỹ khớp mà có Quỹ chi tiêu (chưa khóa) đủ trả cùng phần dư ví
    trên mức đệm → Lời dặn `routing_confirm` kèm `payload.payment`: duyệt với Quỹ chọn = chạy
    lại thanh toán từ Quỹ đó;
  - còn lại (ví + mọi Quỹ được phép đều không đủ) → gợi ý "Cần tiền gấp" cho TOÀN BỘ hóa đơn,
    mang theo giao dịch gốc (`RescueRequest.payment`) để ghi đúng giao dịch khi trả.
- Lưới an toàn (`ensure_next_step`): mọi kết quả failed luôn có Lời dặn hoặc `rescue`; thẻ
  `routing_confirm` chỉ liệt kê Quỹ chạy lại thanh toán được.
- Tiền mặt (`PaymentChannel.CASH`) không đi qua đây (ValueError): chỉ ghi, xem `agent.tools`.

Id Lời dặn xác định theo giao dịch (`p-<tx.id>-transfer|confirm`) nên xử lý lại cùng giao dịch
không tạo bản trùng. `Transaction.fund_id` chỉ do backend đặt (Quỹ thật đã trừ).

Không bao giờ lấy phần thiếu từ Quỹ khác (Nhà & Hóa đơn / Mục tiêu / Dự phòng): việc đó do
`route_payment` đảm bảo (chỉ một Quỹ + ví).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import date, datetime, timedelta

from app.models import (
    WALLET_ID,
    ActionLog,
    AutonomyLevel,
    Category,
    Fund,
    FundType,
    PaymentChannel,
    Proposal,
    RescuePayment,
    RescueRequest,
    RouteResult,
    RoutingDecision,
    RoutingOverride,
    Transaction,
    UserState,
    WalletFloat,
)
from app.rules.routing import match_key, route_payment

ACTION = "payment_routing"
UNDO_WINDOW = timedelta(hours=24)
MAX_CANDIDATES = 3
WANT_CATEGORIES = frozenset({Category.ENTERTAINMENT, Category.SHOPPING})  # "muốn", không phải "cần"


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def vnd(v: int) -> str:
    """85000 → "85k", 1500000 → "1,5tr", 85500 → "85.500đ" (giọng Momchi, ngắn gọn)."""
    if v >= 1_000_000 and v % 100_000 == 0:
        return f"{v / 1_000_000:g}tr".replace(".", ",")
    if v % 1_000 == 0:
        return f"{v // 1_000}k"
    return f"{v:,}đ".replace(",", ".")


def money(v: int) -> str:
    """Như `vnd` nhưng số lẻ trên 1 triệu ghi đủ ("1.365.000đ") thay vì "1365k"."""
    return vnd(v) if v < 1_000_000 or v % 100_000 == 0 else f"{v:,}đ".replace(",", ".")


# Phần đầu mô tả chỉ nói kênh trả ("Quét QR - Phở Thìn"): không phải tên khoản chi.
_CHANNEL_PREFIXES = frozenset({"quét qr", "quet qr", "chuyển tiền", "chuyen tien"})


def _label(tx: Transaction) -> str:
    desc = tx.raw_desc.split(" - ")[0].strip()
    if not desc or desc.lower() == tx.merchant.lower() or desc.lower() in _CHANNEL_PREFIXES:
        return tx.merchant
    return desc


def candidates(funds: list[Fund], guessed: str | None, day: date | None = None) -> list[str]:
    """Quỹ ứng viên cho thẻ hỏi 1 chạm: Quỹ đoán được trước, sau đó các Quỹ chi tiêu khác chưa
    khóa (tối đa 3). Không đưa Mục tiêu / Sinh lời / Dự phòng vào. `day`: bỏ Quỹ khóa để dành."""
    def ok(f: Fund) -> bool:
        return not f.ai_locked and not (day and f.locked_on(day))
    g = next((f for f in funds if f.id == guessed), None) if guessed else None
    ids = [guessed] if guessed and (g is None or ok(g)) else []
    ids += [f.id for f in funds if f.type == FundType.SPENDING and ok(f)
            and f.id not in ids]
    return ids[:MAX_CANDIDATES]


def _fund_part(d: RoutingDecision) -> tuple[str | None, int]:
    for fid, amount in d.sources:
        if fid != WALLET_ID:
            return fid, amount
    return None, 0


def _move(state: UserState, fund_id: str | None, from_fund: int, from_wallet: int) -> UserState:
    funds = [f.model_copy(update={"balance": f.balance - from_fund}) if f.id == fund_id else f
             for f in state.funds]
    return state.model_copy(update={"funds": funds,
                                    "wallet_balance": state.wallet_balance - from_wallet})


def _confirm_proposal(tx: Transaction, funds: list[Fund], charged: str | None,
                      guessed: str | None = None, cands: list[str] | None = None,
                      payment: dict | None = None) -> Proposal:
    """`charged`: Quỹ Momchi đã tạm trừ (None nếu chưa trừ). `guessed`: Quỹ đoán được, đứng đầu
    danh sách ứng viên (mặc định = `charged`). `cands`: danh sách ứng viên cho sẵn (VD chỉ các Quỹ
    đủ tiền). `payment`: thanh toán THẤT BẠI chưa ghi → duyệt với Quỹ chọn = chạy lại thanh toán
    gốc từ Quỹ đó."""
    by_id = {f.id: f for f in funds}
    cands = cands if cands is not None else candidates(funds, guessed or charged, tx.date)
    names = " hay ".join(f"{by_id[c].emoji} {by_id[c].name}" for c in cands)
    if charged:
        if_not = (f"Momchi tạm trừ vào {by_id[charged].name}, bạn đổi lại được trong "
                  "mục Momchi đã làm gì.")
    elif payment is not None:
        if_not = f"Nếu không chọn, thanh toán {_label(tx)} sẽ không thành công."
    else:
        if_not = "Khoản này vẫn do ví chịu, các Quỹ giữ nguyên."
    payload = {
        "tx_id": tx.id, "merchant": tx.merchant, "raw_desc": tx.raw_desc,
        "amount": tx.amount, "candidates": cands, "charged_fund": charged,
        "remember_match": match_key(tx),
    }
    if payment is not None:
        payload["payment"] = payment
    return Proposal(
        id=f"p-{tx.id}-confirm", kind="routing_confirm", payload=payload,
        reason=(f"Đơn {_label(tx)} {vnd(tx.amount)} tính vào Quỹ nào nhỉ? {names}? "
                "Momchi hỏi bạn một lần rồi nhớ luôn."),
        if_not=if_not,
    )


def float_target(state: UserState) -> int:
    """Mức ví đệm (0 nếu chưa có quy tắc `wallet_float`)."""
    return next((r.target for r in state.rules if isinstance(r, WalletFloat)), 0)


def fund_needed(state: UserState, amount: int) -> int:
    """Số tiền Quỹ được chọn phải tự chịu để trả `amount` mà không rút ví dưới mức ví đệm."""
    return max(0, amount - max(0, state.free_wallet - float_target(state)))


def payable_candidates(state: UserState, tx: Transaction, guessed: str | None) -> list[str]:
    """Quỹ ứng viên (chi tiêu chưa khóa, Quỹ đoán trước) đủ trả `tx` cùng phần dư ví trên mức
    đệm."""
    need = fund_needed(state, tx.amount)
    by_id = {f.id: f for f in state.funds}
    ids = [guessed] if guessed else []
    ids += [f.id for f in state.funds if f.type == FundType.SPENDING and not f.ai_locked
            and not f.locked_on(tx.date) and f.id not in ids]
    return [i for i in ids if by_id[i].balance >= need
            and not by_id[i].locked_on(tx.date)][:MAX_CANDIDATES]


def rescue_payment(tx: Transaction, category: Category) -> RescuePayment:
    return RescuePayment(tx_id=tx.id, merchant=tx.merchant, raw_desc=tx.raw_desc,
                         channel=tx.channel, category=category)


def payment_payload(tx: Transaction, d: RoutingDecision) -> dict:
    """Đủ thông tin để chạy lại thanh toán gốc (chưa ghi) khi user duyệt Lời dặn."""
    return {"id": tx.id, "date": tx.date.isoformat(), "merchant": tx.merchant,
            "raw_desc": tx.raw_desc, "amount": tx.amount, "channel": tx.channel.value,
            "category": d.category.value, "confidence": d.confidence}


def _transfer_proposal(tx: Transaction, fund: Fund, amount: int, reason: str,
                       if_not: str, payment: dict | None = None) -> Proposal:
    payload = {"from_fund": fund.id, "to_fund": WALLET_ID, "amount": amount, "tx_id": tx.id,
               "merchant": tx.merchant}
    if payment is not None:
        payload["payment"] = payment
    return Proposal(id=f"p-{tx.id}-transfer", kind="transfer", payload=payload,
                    reason=reason, if_not=if_not)


def _rescue_result(state: UserState, tx: Transaction, d: RoutingDecision, where: str,
                   missing: int) -> RouteResult:
    """Thanh toán thất bại mà không Quỹ chi tiêu nào đủ trả: gợi ý "Cần tiền gấp" cho TOÀN BỘ hóa
    đơn (không chỉ phần thiếu), mang theo giao dịch gốc để ghi đúng giao dịch khi trả."""
    label = _label(tx)
    what = "Chuyển cho" if tx.raw_desc.strip().lower().startswith("chuyển tiền") else "Thanh toán"
    rescue = RescueRequest(amount=tx.amount, reason=f"{what} {label} {vnd(tx.amount)}",
                           is_need=d.category not in WANT_CATEGORIES,
                           payment=rescue_payment(tx, d.category))
    return RouteResult(
        status="failed", decision=d, rescue=rescue, state=state,
        message=(f"Tiếc quá, {where} chưa đủ cho {label} {vnd(tx.amount)}, còn thiếu "
                 f"{vnd(missing)}. Bạn bấm \"Cần tiền gấp\" để Momchi gom tiền và trả "
                 "giúp khoản này nhé?"),
    )


def ensure_next_step(result: RouteResult, state: UserState, tx: Transaction) -> RouteResult:
    """Thanh toán thất bại luôn có bước tiếp theo: Lời dặn chọn Quỹ / chuyển tiền, hoặc "Cần tiền
    gấp". Lưới an toàn cho mọi nhánh failed."""
    if result.status != "failed" or result.proposals or result.rescue is not None:
        return result
    missing = max(result.decision.shortfall, tx.amount - state.free_wallet, 0) or tx.amount
    return _rescue_result(state, tx, result.decision, "ví và các Quỹ chi tiêu", missing)


def process_payment(
    state: UserState,
    tx: Transaction,
    now: datetime,
    classification: tuple[Category, float] | None = None,
    new_id: Callable[[str], str] = _new_id,
    approved: bool = False,
    chosen_fund: str | None = None,
    hold_id: str | None = None,
) -> RouteResult:
    """Một khoản chi mới → RouteResult (state mới, giao dịch cần ghi, Lời dặn, Nhật ký).

    `approved=True`: user vừa duyệt Lời dặn `transfer` của chính thanh toán này (lần trước thất
    bại vì ví thiếu) → Quỹ chịu như mức tự làm, không tạo Lời dặn chuyển tiền thứ hai.
    `chosen_fund`: Quỹ user vừa chọn cho thanh toán này (duyệt `routing_confirm` của một thanh toán
    thất bại) → coi như override, tin cậy 1.0.
    Thất bại thì luôn có bước tiếp theo (Lời dặn hoặc `rescue`), xem `ensure_next_step`.
    ValueError nếu `tx` là khoản thu hoặc tiền mặt (tiền mặt chỉ ghi, xem `agent.tools`).
    """
    if tx.channel == PaymentChannel.CASH:
        raise ValueError("Tiền mặt không thanh toán qua MoMo")
    if hold_id is not None:
        return _pay_from_hold(state, tx, now, classification, new_id, approved, chosen_fund,
                              hold_id)
    result = _process(state, tx, now, classification, new_id, approved, chosen_fund)
    return ensure_next_step(result, state, tx)


def _pay_from_hold(
    state: UserState,
    tx: Transaction,
    now: datetime,
    classification: tuple[Category, float] | None,
    new_id: Callable[[str], str],
    approved: bool,
    chosen_fund: str | None,
    hold_id: str,
) -> RouteResult:
    """"Trả bằng tiền đã gom": ví trả từ khoản giữ (WalletHold) trước, không trừ Quỹ nào. Khoản giữ
    không đủ thì phần còn lại đi như thanh toán thường; phần đó thất bại thì không dùng tiền giữ,
    trả kết quả của thanh toán thường cho toàn bộ (không tiền nào di chuyển). ValueError nếu khoản
    giữ không có / đã chốt."""
    hold = next((h for h in state.holds if h.id == hold_id), None)
    if hold is None or hold.status != "active" or hold.remaining <= 0:
        raise ValueError("Khoản tiền đã gom này không còn để trả nữa.")
    take = min(tx.amount, hold.remaining)
    rest = tx.amount - take
    used = hold.model_copy(update={"used": hold.used + take})
    after_hold = state.model_copy(update={
        "wallet_balance": state.wallet_balance - take,
        "holds": [used if h.id == hold.id else h for h in state.holds]})
    label = tx.merchant
    left = used.remaining
    tail = (f" Còn giữ {money(left)} cho {hold.reason}." if left > 0 else "")
    if rest == 0:
        d0 = route_payment(tx, state.funds, state.overrides, state.free_wallet, classification)
        d = d0.model_copy(update={
            "sources": [(WALLET_ID, take)], "fund_id": None, "timing": "pay_from_fund",
            "topup_before": 0, "refill_after": 0, "shortfall": 0, "confidence": 1.0,
            "needs_confirmation": False, "note": f"Trả bằng tiền đã gom cho {hold.reason}."})
        paid = tx.model_copy(update={"category": d.category, "fund_id": None})
        return RouteResult(
            status="applied", decision=d, transaction=paid, state=after_hold,
            message=(f"Đã trả {money(tx.amount)} cho {label} bằng tiền đã gom cho "
                     f"{hold.reason}.{tail}"))
    part = _process(after_hold, tx.model_copy(update={"amount": rest}), now, classification,
                    new_id, approved, chosen_fund)
    if part.status == "failed":
        full = ensure_next_step(_process(state, tx, now, classification, new_id, approved,
                                         chosen_fund), state, tx)
        return full.model_copy(update={"message": (
            f"Tiền đã gom cho {hold.reason} còn {money(hold.remaining)}, chưa đủ {label} "
            f"{money(tx.amount)}. " + full.message)})
    d = part.decision.model_copy(update={
        "sources": [*part.decision.sources, (WALLET_ID, take)],
        "note": (f"{money(take)} trả bằng tiền đã gom cho {hold.reason}. "
                 + part.decision.note).strip()})
    paid = part.transaction.model_copy(update={"amount": tx.amount}) if part.transaction else None
    return part.model_copy(update={
        "decision": d, "transaction": paid,
        "message": (f"{money(take)} trả bằng tiền đã gom cho {hold.reason}, phần còn lại: "
                    f"{part.message}")})


def _process(
    state: UserState,
    tx: Transaction,
    now: datetime,
    classification: tuple[Category, float] | None,
    new_id: Callable[[str], str],
    approved: bool,
    chosen_fund: str | None,
) -> RouteResult:
    overrides = state.overrides
    if chosen_fund is not None:
        forced = f"{tx.merchant} {tx.raw_desc}".lower().strip()
        overrides = [RoutingOverride(match=forced, fund_id=chosen_fund), *overrides]
    d = route_payment(tx, state.funds, overrides, state.free_wallet, classification)
    by_id = {f.id: f for f in state.funds}
    fund_id, fund_part = _fund_part(d)
    fund = by_id.get(fund_id) if fund_id else None
    label = _label(tx)

    if d.shortfall > 0:
        # Quỹ dự định + ví không đủ. Chưa chắc Quỹ nào (hoặc chưa có Quỹ khớp) mà có Quỹ chi tiêu
        # khác (chưa khóa) đủ trả cùng phần dư ví trên mức đệm → hỏi user chọn Quỹ; duyệt = chạy
        # lại thanh toán từ Quỹ đó. Còn lại → gợi ý "Cần tiền gấp". Không tiền nào di chuyển.
        guess = by_id.get(d.fund_id) if d.fund_id else None
        ask = guess is None or d.needs_confirmation
        options = payable_candidates(state, tx, d.fund_id) if ask else []
        if options:
            p = _confirm_proposal(tx, state.funds, None, cands=options,
                                  payment=payment_payload(tx, d))
            short = (f"{guess.name} chỉ còn {vnd(guess.balance)}, ví còn "
                     f"{vnd(state.free_wallet)}" if guess is not None else
                     f"Ví chỉ còn {vnd(state.free_wallet)}")
            return RouteResult(
                status="failed", decision=d, proposals=[p], state=state,
                message=(f"{short}, chưa trả được {label} {vnd(tx.amount)}. Bạn chọn Quỹ "
                         "trả khoản này nha, Momchi sẽ thanh toán lại ngay."),
            )
        where = (f"{guess.name} và ví" if guess is not None and not d.needs_confirmation
                 else "ví và các Quỹ chi tiêu")
        return _rescue_result(state, tx, d, where, d.shortfall)

    level = state.autonomy.level_for(ACTION)
    auto = approved or (level == AutonomyLevel.AUTO_NOTIFY
                        and fund_part <= state.autonomy.max_auto_amount)
    # fund_id chỉ backend được đặt (Quỹ thật đã trừ), bỏ giá trị client gửi lên.
    paid = tx.model_copy(update={"category": d.category, "fund_id": None})
    pay_from_fund = d.timing == "pay_from_fund"

    if fund is None:
        # Không có Quỹ nào chịu: ví trả toàn bộ (route_payment đã tính shortfall theo ví).
        new_state = _move(state, None, 0, tx.amount)
        proposals = []
        if d.needs_confirmation and candidates(state.funds, None, tx.date):
            proposals.append(_confirm_proposal(tx, state.funds, None))
        return RouteResult(
            status="applied", decision=d, transaction=paid, proposals=proposals, state=new_state,
            message=f"Ví đã trả {vnd(tx.amount)} cho {label}. {d.note}".strip(),
        )

    # CONFIRM: user tự xác nhận và chọn Quỹ làm nguồn tiền → không qua cổng quyền / hạn mức.
    if pay_from_fund or auto:
        new_state = _move(state, fund.id, fund_part, tx.amount - fund_part)
        paid = paid.model_copy(update={"fund_id": fund.id})
        action = ActionLog(
            id=new_id("a"), at=now, action=ACTION,
            description=f"Trừ {vnd(fund_part)} {label} vào {fund.name} {fund.emoji}",
            reason=d.note, undo_until=now + UNDO_WINDOW,
            payload={"tx_id": tx.id, "fund_id": fund.id, "amount": fund_part,
                     "wallet_amount": tx.amount - fund_part, "timing": d.timing,
                     "topup_before": d.topup_before, "refill_after": d.refill_after},
        )
        proposals = ([_confirm_proposal(tx, state.funds, fund.id)]
                     if d.needs_confirmation else [])
        after = next(f for f in new_state.funds if f.id == fund.id)
        return RouteResult(
            status="applied", decision=d, transaction=paid, action=action, proposals=proposals,
            state=new_state,
            message=f"{fund.name} −{vnd(fund_part)} · còn {vnd(after.balance)}. {d.note}".strip(),
        )

    # Chưa đủ quyền tự chuyển tiền giữa các Quỹ: ví tự trả nếu đủ, phần Quỹ thành Lời dặn.
    why = ("bạn đang để Momchi hỏi trước" if level != AutonomyLevel.AUTO_NOTIFY
           else f"khoản này vượt hạn mức tự động {vnd(state.autonomy.max_auto_amount)}")
    if state.free_wallet < tx.amount and d.needs_confirmation:
        # Chưa chắc Quỹ nào: hỏi user chọn Quỹ trước, không đề xuất chuyển tiền từ Quỹ đoán.
        # Chỉ đưa Quỹ chạy lại được (Quỹ + cả ví đủ trả); Quỹ đoán luôn đủ vì shortfall = 0.
        need = tx.amount - state.free_wallet
        cands = [c for c in candidates(state.funds, fund.id, tx.date) if by_id[c].balance >= need]
        return RouteResult(
            status="failed", decision=d,
            proposals=[_confirm_proposal(tx, state.funds, None, cands=cands,
                                         payment=payment_payload(tx, d))], state=state,
            message=(f"Ví chưa đủ trả {label} {vnd(tx.amount)}, mà {why}. Bạn chọn giúp Momchi "
                     "khoản này tính vào Quỹ nào rồi thử lại nha."),
        )
    if state.free_wallet < tx.amount:
        # Duyệt = Quỹ chịu `fund_part` và thanh toán gốc được chạy lại ngay (payload.payment),
        # nên Quỹ chỉ bị trừ đúng một lần và không có Nhật ký cho giao dịch chưa ghi.
        p = _transfer_proposal(
            tx, fund, fund_part,
            reason=(f"Ví chỉ còn {vnd(state.free_wallet)}, chưa đủ trả {label} "
                    f"{vnd(tx.amount)}. Momchi trả {vnd(fund_part)} từ {fund.name} cho khoản "
                    "này nhé?"),
            if_not=f"Nếu không duyệt, thanh toán {label} sẽ không thành công.",
            payment=payment_payload(tx, d),
        )
        return RouteResult(
            status="failed", decision=d, proposals=[p], state=state,
            message=(f"Ví chưa đủ trả {label} {vnd(tx.amount)}, mà {why}. "
                     f"Bạn duyệt để Momchi trả {vnd(fund_part)} từ {fund.name} nha."),
        )

    new_state = _move(state, None, 0, tx.amount)
    if d.needs_confirmation:
        proposal = _confirm_proposal(tx, state.funds, None, guessed=fund.id)
    else:
        proposal = _transfer_proposal(
            tx, fund, fund_part,
            reason=(f"{label} {vnd(tx.amount)} là khoản {fund.name} chịu. Ví đã trả trước, "
                    f"Momchi chuyển {vnd(fund_part)} từ {fund.name} về ví nhé?"),
            if_not=(f"Nếu không chuyển, ví còn {vnd(new_state.free_wallet)} và "
                    f"{fund.name} không phản ánh khoản chi này."),
        )
    return RouteResult(
        status="pending", decision=d, transaction=paid, proposals=[proposal], state=new_state,
        message=(f"Ví đã trả {vnd(tx.amount)} cho {label}. Vì {why}, "
                 "Momchi để việc này chờ bạn duyệt."),
    )


__all__ = ["ACTION", "UNDO_WINDOW", "candidates", "ensure_next_step", "float_target", "fund_needed",
           "payable_candidates", "payment_payload", "process_payment", "rescue_payment", "vnd"]
