"""Chat: "hàn răng chỉ hết 300k" / "không đi hàn răng nữa" khi đang giữ tiền đã gom (WalletHold).

Bằng code, trước LLM (không đổi prompt / tool spec, không tốn lượt AI, chạy cả với mock): soạn
Lời dặn `release_hold` để trả phần thừa về đúng Quỹ đã lấy. Tiền chỉ di chuyển khi user duyệt
(như mọi Lời dặn của chat).

Chỉ bắt khi chắc là nói về khoản đang giữ, để không nuốt câu ghi chi tiêu thường ("ăn trưa hết
50k"): câu nhắc tới lý do của khoản giữ ("hàn răng"), hoặc nói "tiền gom / phần thừa", hoặc chỉ
gồm số tiền và từ đệm ("chỉ hết 300k thôi"). Câu hỏi ("?") để LLM trả lời.
"""

from __future__ import annotations

import re
import unicodedata

from app.agent.tools import AgentContext, parse_vnd_all
from app.models import Proposal, WalletHold
from app.rules.hold import HoldError, plan_release, settle_hold
from app.rules.payment import money

_SPENT_RE = re.compile(r"\b(?:hết|het|tốn|ton|mất|mat|trả|tra|chi)\b", re.IGNORECASE)
_DROP_RE = re.compile(r"\b(?:không|ko|chẳng)\s+(?:cần|dùng|đi|làm|chi)\b(?:\s+\S+){0,3}?\s*"
                      r"(?:nữa|nua)\b|\b(?:hủy|huỷ|huy)\b", re.IGNORECASE)
_GENERIC_RE = re.compile(r"tiền (?:đã )?gom|khoản gom|phần thừa|tiền thừa|tiền (?:đang )?giữ",
                         re.IGNORECASE)
_AMOUNT_TOKEN_RE = re.compile(r"\d[\d.,]*\s*(?:k|tr|triệu|nghìn|ngàn|củ|đ|vnd)?\d*",
                              re.IGNORECASE)
_FILLER = {
    "chỉ", "hết", "tốn", "mất", "trả", "có", "thôi", "à", "ạ", "nha", "nhé", "rồi", "xong",
    "mình", "em", "anh", "chị", "thực", "tế", "ra", "tổng", "cộng", "cả", "là", "đã", "vừa",
    "momchi", "ơi", "thì", "nó", "chi", "khoảng", "tầm", "hơn", "được", "luôn", "đó", "này",
}
_REASON_STOP = {"cho", "tiền", "thanh", "toán", "khoản", "cần", "gấp", "việc", "đi", "của", "và"}


def _fold(text: str) -> str:
    t = unicodedata.normalize("NFKD", text.lower()).replace("đ", "d")
    return "".join(c for c in t if not unicodedata.combining(c))


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W\d_]+", text.lower())


def _mentions(text: str, hold: WalletHold) -> bool:
    keys = {_fold(w) for w in _words(hold.reason) if len(w) >= 3 and w not in _REASON_STOP}
    said = {_fold(w) for w in _words(text)}
    return bool(keys & said)


def _only_amount(text: str) -> bool:
    rest = _AMOUNT_TOKEN_RE.sub(" ", text)
    return all(w in _FILLER for w in _words(rest))


def _pick(text: str, holds: list[WalletHold]) -> WalletHold | None:
    named = [h for h in holds if _mentions(text, h)]
    if named:
        return named[-1]
    if _GENERIC_RE.search(text) or _only_amount(text):
        return holds[-1] if len(holds) == 1 else None
    return None


def hold_fast_path(ctx: AgentContext, text: str) -> str | None:
    t = " ".join(text.split())
    holds = [h for h in ctx.state.holds if h.status == "active" and h.remaining > 0]
    if not holds or "?" in t:
        return None
    drop = bool(_DROP_RE.search(t))
    amounts = parse_vnd_all(t)
    if drop:
        spent = None
    elif len(amounts) == 1 and _SPENT_RE.search(t):
        spent = amounts[0]
    else:
        return None
    hold = _pick(t, holds)
    if hold is None:
        return None
    try:
        release, keep = plan_release(ctx.state, hold.id, spent)
        _, _, _, _, preview = settle_hold(ctx.state, hold.id, spent, ctx.now)
    except HoldError:
        return None
    if release <= 0:
        return (f"Ok, Momchi vẫn giữ {money(keep)} cho {hold.reason} để bạn trả nốt. Lúc trả, bạn "
                "quét mã, ở Nguồn tiền chọn \"Tiền đã gom\" nha.")
    said = (f"{hold.reason} hết {money(spent)}" if spent is not None
            else f"bạn không dùng khoản gom cho {hold.reason} nữa")
    detail = preview.split(": ", 1)[1] if ": " in preview else preview
    reason = f"Vì {said}, Momchi trả phần thừa {money(release)} về lại: {detail}"
    ctx.add_proposal(Proposal(
        id=f"p-release-{hold.id}-{hold.used}-{hold.released}",
        kind="release_hold",
        payload={"hold_id": hold.id, "spent": spent, "amount": release, "kept": keep,
                 "key": f"release_hold:{hold.id}"},
        reason=reason,
        if_not=f"Nếu không, {money(release)} vẫn nằm trong ví, giữ riêng cho {hold.reason}.",
    ))
    head = f"Ok, {said}. " if spent is not None else "Ok, "
    keep_note = f", vẫn giữ {money(keep)} để bạn trả nốt" if keep else ""
    return (f"{head}Momchi soạn sẵn việc trả phần thừa {money(release)} về đúng các Quỹ đã lấy"
            f"{keep_note}. Bạn duyệt là tiền về ngay nha.")


__all__ = ["hold_fast_path"]
