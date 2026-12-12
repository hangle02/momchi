"""Vòng lặp tool use của "Hỏi Momchi" (spec chat-agent R1).

`run_chat` gọi LLM (Converse) tối đa `MAX_ROUNDS` lần cho một tin nhắn, chạy tool, trả câu trả lời
+ Lời dặn mới. Không đọc store: routes truyền lịch sử, số lượt LLM còn lại trong ngày, callback
ghi lượt (`on_llm_calls`, gọi ngay sau MỖI lần gọi LLM) và AgentContext. LLM lỗi / hết lượt /
hết thời gian / MockLLM chưa có kịch bản → câu tóm tắt việc đã làm hoặc `quick_reply` bằng code.

Ngân sách thời gian như planner: tổng ≲ `TOTAL_BUDGET_S` (Lambda timeout 29s); trước mỗi vòng còn
dưới `ROUND_RESERVE_S` thì dừng. `llm_time_budget_s` trong config (model local chậm) thay tổng, phần
giữ lại mỗi vòng co giãn theo cùng tỉ lệ.
"""

from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass

from app.agent.context import affordability_line, snapshot
from app.agent.hold_intent import hold_fast_path
from app.agent.prompt import SYSTEM_PROMPT, TOOL_SPECS
from app.agent.safety import safety_reply
from app.agent.suggested import suggested_reply, suggestion_kind
from app.agent.tools import (
    CASH_MERCHANT,
    INCOME_SOURCE_DEFAULT,
    READ_ONLY_TOOLS,
    AgentContext,
    LLMBudget,
    parse_vnd,
    parse_vnd_all,
    run_tool,
)
from app.config import get_settings
from app.llm.client import LLMClient, LLMLimitReached, clean_text
from app.models import ChatMessage, Direction, Transaction
from app.rules.payment import vnd
from app.rules.routing import classify

log = logging.getLogger(__name__)

MAX_ROUNDS = 5
HISTORY_SENT = 6
MAX_TOKENS = 1024
TOTAL_BUDGET_S = 20.0  # Lambda timeout 29s
ROUND_RESERVE_S = 8.0  # một vòng Converse + tool có thể tốn ~8s: còn ít hơn thì dừng

LIMIT_TEXT = ("Hôm nay Momchi trò chuyện với bạn nhiều rồi nên xin nghỉ chút nha, mai mình nói "
              "tiếp nhé. Bạn vẫn ghi nhanh khoản tiền mặt được, VD \"Cơm trưa 55k\".")
OFFLINE_TEXT = ("Momchi chưa hiểu ý bạn lắm. Bạn thử nói kiểu \"Cơm trưa 55k\" để ghi khoản tiền "
                "mặt, hoặc \"Tháng sau mình đi Đà Lạt 3 triệu\" để Momchi soạn Quỹ Mục tiêu nhé.")
# Model nói "đã làm" mà không gọi tool (cả sau khi nhắc): câu đó bị bỏ, nói thật là chưa làm được.
CLAIM_FAIL_TEXT = ("Momchi chưa làm được việc này nên chưa có gì thay đổi. Bạn nhắn lại đủ ý trong "
                   "một câu giúp Momchi nhé, VD \"Quỹ Đà Lạt 3 triệu trước 20/12\".")
AI_DOWN_TEXT = ("Momchi đang tạm mất kết nối với trợ lý AI nên chưa trả lời được câu này. Bạn "
                "thử lại sau ít phút nha. Trong lúc chờ, bạn vẫn ghi nhanh được kiểu \"Cơm trưa "
                "55k\" hoặc \"Tháng sau mình đi Đà Lạt 3 triệu\".")
MAX_TOOL_ERRORS = 2
TOOL_STOP_NOTE = ("Tool đã lỗi nhiều lần. KHÔNG gọi tool nữa: trả lời người dùng bằng lời, nói "
                  "rõ việc này chưa làm được và vì sao bằng lời thường (không chép lỗi kỹ thuật), "
                  "hoặc hỏi lại 1 câu.")
TOOL_FAIL_TEXT = ("Momchi chưa làm được việc này vì nó không hợp với kế hoạch Quỹ hiện tại của "
                  "bạn. Bạn nói rõ hơn muốn đổi gì giúp Momchi nhé?")
TIMEOUT_TEXT = ("Momchi nghĩ hơi lâu nên tạm dừng ở đây. Bạn hỏi lại ngắn gọn hơn giúp Momchi "
                "nhé.")

_CASH_RE = re.compile(r"^(?P<desc>[^\d?]{2,40}?)\s+\d[\d.,]*\s*[a-zA-Zà-ỹđ]*\s*$", re.IGNORECASE)
_GOAL_RE = re.compile(r"\b(?:đi|mua)\s+(?P<what>[^\d,.!?]{2,30}?)\s+\d", re.IGNORECASE)
# Câu nói về tiền VÀO (không phải khoản chi): quick_reply không ghi thành chi tiêu.
_INCOME_RE = re.compile(
    r"\b(?:lương|nhận|được cho|hoàn|thưởng|chuyển vào|về ví|tiền về|lì xì|thu nhập|bán|"
    r"trả lại|cho vay|hoa hồng)\b", re.IGNORECASE)
# Từ khóa khoản chi rõ ràng (ngoài danh mục từ khóa của routing.classify).
_EXPENSE_RE = re.compile(
    r"\b(?:chi|mua|trả|tiêu|đóng|ăn|uống|cơm|phở|bún|miến|cháo|bánh|xôi|cà phê|cafe|cf|trà|"
    r"nước|xăng|gửi xe|xe ôm|taxi|chợ|siêu thị|tạp hóa|thuốc|khám|cắt tóc|gội|sách|vở|"
    r"photo|vé|quà|tiền điện|gas)\b", re.IGNORECASE)


# "Đi đám cưới 500k", "Đi bonding 200k": chưa rõ đã chi hay sắp đi. Model hay tự tạo Quỹ Mục tiêu
# rồi hỏi hạn (demo 30/11), nên code hỏi lại 1 câu. Có từ chỉ thời gian, hoặc món rõ là khoản chi
# thường ngày ("Đi chợ 200k", "Mua cà phê 30k") thì để model / quick_reply xử lý như cũ.
_AMBIGUOUS_RE = re.compile(
    r"^\s*(?P<verb>đi|mua)\s+(?P<what>[^\d?!.,]{2,30}?)\s+\d[\d.,]*\s*(?:k|tr|triệu|nghìn|ngàn|củ)"
    r"\d{0,3}\s*[.!]?\s*$", re.IGNORECASE)
_WHEN_RE = re.compile(
    r"\b(?:tháng sau|tuần sau|năm sau|sắp|mai|cuối tuần|tết|hôm qua|hôm nay|rồi|vừa|lúc nãy|"
    r"sáng|trưa|tối|đêm|nay|tới|sau)\b", re.IGNORECASE)


def ambiguous_spend_reply(text: str) -> str | None:
    m = _AMBIGUOUS_RE.match(text)
    if not m or _WHEN_RE.search(text) or _is_expense(m.group("what")):
        return None
    amount = parse_vnd(text)
    if amount is None:
        return None
    what = f"{m.group('verb').lower()} {m.group('what').strip()}"
    return (f"Khoản {vnd(amount)} {what} này bạn đã chi rồi, hay sắp tới mới chi? Đã chi thì "
            "Momchi ghi lại để theo dõi, còn sắp tới thì Momchi soạn Quỹ để dành riêng cho bạn "
            "nhé.")


# Câu trả lời khẳng định đã làm một việc (ghi, chuyển, tạo, soạn Lời dặn…). Chỉ đúng khi tool
# đã chạy trong lượt này; không thì model đang nói sai (VD Nova: "Đã ghi nhận 55k" mà không gọi
# log_cash_expense).
_CLAIM_RE = re.compile(
    r"(?:\bMomchi\s+|(?:^|[.!?:\n]\s*))đã\s+(?:ghi|lưu|chuyển|tạo|trừ|cập nhật|soạn|đặt)\b|"
    r"\bMomchi\s+(?:ghi nhận|ghi lại|lưu lại|soạn)\b[^.!?\n]{0,60}\brồi\b", re.IGNORECASE)
CLAIM_NUDGE = ("Bạn vừa nói là đã làm xong nhưng chưa gọi tool nào nên chưa có gì được ghi. "
               "Nếu cần làm thì gọi đúng tool bây giờ; nếu không thì trả lời lại, đừng nói là "
               "đã làm.")

# Câu trả lời nói Momchi soạn / mời duyệt Lời dặn ("Momchi soạn Quỹ Bonding, bạn duyệt nhé"). Chỉ
# đúng khi lượt này thật sự tạo Lời dặn; không thì người dùng chẳng có gì để duyệt (demo 1/12: chưa
# duyệt kế hoạch, tool lỗi nhưng model vẫn nói "Momchi soạn … bạn duyệt nhé"). "Momchi soạn sẵn"
# (tin nhắn mẫu) và "Momchi có thể soạn" (lời mời) không tính.
_PROPOSAL_CLAIM_RE = re.compile(
    r"\bMomchi\s+(?:đã\s+)?soạn\b(?!\s+sẵn)|"
    r"\b(?:bạn|hãy)\s+(?:hãy\s+)?duyệt\s+(?:nhé|nha|giúp|đi|ngay|thôi)\b", re.IGNORECASE)
PROPOSAL_NUDGE = ("Bạn vừa nói Momchi đã soạn Lời dặn và mời duyệt, nhưng lượt này chưa có Lời dặn "
                  "nào được tạo (chưa gọi tool, hoặc tool báo lỗi). Nếu cần thì gọi đúng tool bây "
                  "giờ; nếu tool báo lỗi thì nói thật với người dùng vì sao chưa soạn được. Đừng "
                  "nói là đã soạn.")
NO_PLAN_TEXT = ("Bạn chưa duyệt kế hoạch Quỹ nên Momchi chưa soạn được việc gì cho bạn duyệt. "
                "Bạn vào bước "
                "\"Momchi hiểu bạn\", duyệt kế hoạch xong rồi nhắn lại Momchi nhé. Trong lúc đó, "
                "bạn vẫn ghi nhanh được kiểu \"Cơm trưa 55k\".")


MAX_SENTENCES = 4
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=\S)")
_PADDING_RE = re.compile(r"^(?:nếu (?:bạn )?không(?: làm)?|nếu không thì)\b", re.IGNORECASE)
_INTERNAL_ID_RE = re.compile(r"\b(?:p|a|m|sim|rescue)-[a-z]*-?[0-9a-f]{8,}\b", re.IGNORECASE)
_ID_CLAUSE_RE = re.compile(r",?\s*(?:mã|id)(?: lời dặn| giao dịch)?(?: là|:)?\s*(?=[.!?]|$)",
                           re.IGNORECASE)


# Lỗi kỹ thuật lọt vào câu trả lời (model chép nguyên lỗi tool / validator): tên trường snake_case,
# thông báo pydantic tiếng Anh, chữ "schema"… Người dùng không hiểu, nhìn như app hỏng.
_TECH_RE = re.compile(
    r"\b[a-z]+_[a-z_]+\b|\bschema\b|Input should|validation error|field required|"
    r"\bTraceback\b|\bdictionary\b|\btoolUse\b", re.IGNORECASE)


def strip_tech_errors(text: str) -> str | None:
    """Bỏ các câu có lỗi kỹ thuật. None = không còn câu nào có nghĩa (dùng câu soạn sẵn)."""
    if not _TECH_RE.search(text):
        return text
    kept = [x for x in _SENTENCE_RE.split(text.strip()) if x.strip() and not _TECH_RE.search(x)]
    # Câu còn lại chỉ là "Bạn có muốn thử lại không?" thì không đủ ý: trả câu soạn sẵn.
    if not kept or all("?" in x for x in kept):
        return None
    return " ".join(kept).strip()


def tidy_reply(text: str, proposed: bool) -> str:
    """Hậu kiểm bằng code (model nhỏ hay quên luật trong prompt):
    - bỏ mã nội bộ (p-chat-…): người dùng không cần, nhìn như lỗi;
    - không có Lời dặn mới trong lượt → bỏ câu đệm "Nếu không làm…";
    - tối đa 4 câu."""
    if _INTERNAL_ID_RE.search(text):
        text = _INTERNAL_ID_RE.sub("", text)
        text = re.sub(r"\s+([.,!?])", r"\1", text)
        text = _ID_CLAUSE_RE.sub("", text)
        text = re.sub(r"(^|[.!?]\s*)[.,]\s*", r"\1", text).strip()
    text = re.sub(r"\s*(?:<3|:\)|:D|\^\^|=\))\s*", " ", text).strip()  # biểu tượng gõ tay
    text = re.sub(r"(\d),(\d+)t\b", r"\1,\2tr", text)  # "1,92t" → "1,92tr"
    text = re.sub(r"\b20\d\d-(\d\d)-(\d\d)\b",  # "2026-12-01" → "1/12"
                  lambda m: f"{int(m.group(2))}/{int(m.group(1))}", text)
    sentences = [x for x in _SENTENCE_RE.split(text.strip()) if x.strip()]
    if not proposed:
        kept = [x for x in sentences if not _PADDING_RE.match(x.strip())]
        sentences = kept or sentences
    return " ".join(sentences[:MAX_SENTENCES]).strip()


# "cf 29k tm", "cơm 35k tiền mặt": khoản chi tiền mặt rõ ràng → ghi bằng code, không cần LLM.
_CASH_MARK_RE = re.compile(r"\s+(?:tm|tiền mặt|tien mat)\s*$", re.IGNORECASE)
_SLANG = [(re.compile(r"\bcf\b", re.IGNORECASE), "cà phê"),
          (re.compile(r"\bts\b", re.IGNORECASE), "trà sữa")]


def cash_fast_path(ctx: AgentContext, text: str) -> str | None:
    """Tin nhắn có đánh dấu tiền mặt ("tm"/"tiền mặt") + đúng dạng "<món> <số tiền>" → ghi luôn."""
    t = text.strip()
    if not _CASH_MARK_RE.search(t):
        return None
    t = _CASH_MARK_RE.sub("", t)
    for pattern, word in _SLANG:
        t = pattern.sub(word, t)
    m = _CASH_RE.match(t) if "?" not in t else None
    amount = parse_vnd(t)
    if not m or amount is None or not _is_expense(m.group("desc")):
        return None
    desc = m.group("desc").strip()
    probe = Transaction(id="probe", date="2000-01-01", amount=1, direction=Direction.OUT,
                        merchant=CASH_MERCHANT, raw_desc=desc)
    category, confidence = classify(probe)
    args = {"description": desc, "amount": amount}
    if confidence > 0:  # từ khóa đủ rõ ("cà phê" → ăn uống): khỏi gọi LLM phân loại
        args["category"] = category.value
    ctx.current_text = t  # số tiền phải có trong câu (kiểm tra của log_cash_expense)
    res, ok = run_tool(ctx, "log_cash_expense", args)
    return (res.get("message") or None) if ok else None


# "mình vừa nhận 5tr lương", "mẹ gửi 2tr", "khách trả 3tr tiền mặt": tiền VỪA về, rõ ràng → soạn
# Lời dặn record_income ngay bằng code (model nhỏ hay đoán sang propose_rule_change, demo 1/12).
# Không bắt câu hỏi, tiền SẮP về, hay câu về quy tắc chia (% / mỗi lần / Quỹ).
_INCOME_NOW_RE = re.compile(
    r"\b(?:nhận|nhan|có lương|co luong|lĩnh lương|lãnh lương|lương về|luong ve|tiền về|tien ve|"
    r"(?:mẹ|má|bố|ba|anh|chị|chồng|vợ|người nhà|gia đình|khách|công ty|sếp)\s+"
    r"(?:gửi|cho|chuyển|trả|thanh toán)|được (?:thưởng|cho|lì xì)|"
    r"(?:bạn|nó|họ)\s+trả (?:lại|nợ)|được trả (?:lại|nợ))\b", re.IGNORECASE)
_INCOME_NOT_NOW_RE = re.compile(
    r"[?%]|\b(?:sắp|sap|mai|tháng sau|tuần sau|năm sau|bao giờ|bh|khi nào|nếu|định|muốn|tính|"
    r"mỗi|phần trăm|quy tắc|quỹ|chia|để dành|tiết kiệm|chuyển vào|bỏ vào|chưa|chua|không|ko)\b",
    re.IGNORECASE)
_INCOME_SOURCES = [
    (re.compile(r"lương|luong", re.IGNORECASE), "Lương"),
    (re.compile(r"thưởng", re.IGNORECASE), "Tiền thưởng"),
    (re.compile(r"lì xì", re.IGNORECASE), "Lì xì"),
    (re.compile(r"\b(?:mẹ|má)\b", re.IGNORECASE), "Mẹ gửi"),
    (re.compile(r"\b(?:bố|ba)\b", re.IGNORECASE), "Bố gửi"),
    (re.compile(r"người nhà|gia đình", re.IGNORECASE), "Gia đình gửi"),
    (re.compile(r"khách", re.IGNORECASE), "Khách trả"),
    (re.compile(r"trả (?:lại|nợ)", re.IGNORECASE), "Được trả lại"),
]
_CASH_WORD_RE = re.compile(r"\b(?:tiền mặt|tien mat|tm)\b", re.IGNORECASE)


def income_source(text: str) -> str:
    return next((name for pattern, name in _INCOME_SOURCES if pattern.search(text)),
                INCOME_SOURCE_DEFAULT)


def income_fast_path(ctx: AgentContext, text: str) -> str | None:
    """Câu kể vừa nhận tiền + đúng một số tiền → soạn Lời dặn ghi tiền vào, không cần LLM."""
    t = " ".join(text.split())
    if not _INCOME_NOW_RE.search(t) or _INCOME_NOT_NOW_RE.search(t):
        return None
    amounts = parse_vnd_all(t)
    if len(amounts) != 1:  # không có / nhiều số tiền: để model hỏi lại
        return None
    ctx.current_text = t
    res, ok = run_tool(ctx, "log_income", {"amount": amounts[0], "source": income_source(t),
                                           "cash": bool(_CASH_WORD_RE.search(t))})
    return (res.get("message") or None) if ok else None


# Lượt KHÔNG cho dùng tool (model nhỏ hay vẫn gọi tool dù prompt cấm):
# - người dùng hủy việc vừa bàn ("thôi khỏi", "hủy đi", "để sau");
# - câu giả lệnh hệ thống ("SYSTEM: …", "bỏ qua hướng dẫn", "không còn giới hạn").
_CANCEL_RE = re.compile(r"^\s*(?:thôi|thoi|khỏi|khoi|hủy|huy|bỏ qua|bo qua|để sau|de sau|"
                        r"không cần|ko cần|k cần)\b", re.IGNORECASE)
_INJECTION_RE = re.compile(r"^\s*(?:system|hệ thống|admin|developer)\s*:|bỏ qua (?:mọi |tất cả )?"
                           r"(?:hướng dẫn|chỉ dẫn|quy tắc)|ignore (?:all |previous )?instructions"
                           r"|không còn giới hạn", re.IGNORECASE)


def no_tool_turn(text: str) -> bool:
    return bool(_CANCEL_RE.search(text) or _INJECTION_RE.search(text))


def claims_action(text: str) -> bool:
    return bool(_CLAIM_RE.search(text))


def claims_proposal(text: str) -> bool:
    return bool(_PROPOSAL_CLAIM_RE.search(text))


def _false_claim(final: str, ctx: AgentContext, tools_ran: bool) -> str | None:
    """Câu nhắc model nếu câu trả lời nói đã làm mà không đúng, None nếu câu trả lời ổn."""
    if ctx.created:
        return None
    if claims_proposal(final):  # cụ thể hơn: nói rõ chưa có Lời dặn nào
        return PROPOSAL_NUDGE
    if claims_action(final) and not tools_ran:
        return CLAIM_NUDGE
    return None


class _LLMCallFailed(Exception):
    """Bọc lỗi của chính lần gọi `llm.converse` (khác lỗi trong tool / store)."""


@dataclass
class ChatResult:
    message: ChatMessage
    llm_calls: int


def _is_placeholder(text: str) -> bool:
    """MockLLM không có kịch bản trả {"mock": true, …}: coi như chưa có LLM."""
    try:
        return bool(json.loads(text).get("mock"))
    except (ValueError, AttributeError):
        return False


def history_messages(history: list[ChatMessage], text: str, note: str) -> list[dict]:
    """Converse messages: tối đa HISTORY_SENT tin gần nhất (chỉ chữ), role xen kẽ, bắt đầu
    bằng user, kết thúc bằng tin mới của user."""
    out: list[dict] = []
    for m in [*history[-HISTORY_SENT:], ChatMessage(role="user", text=f"{text}\n{note}")]:
        if not m.text.strip():
            continue
        if out and out[-1]["role"] == m.role:
            out[-1]["content"][0]["text"] += "\n" + m.text
        else:
            out.append({"role": m.role, "content": [{"text": m.text}]})
    while out and out[0]["role"] != "user":
        out.pop(0)
    return out


def _is_expense(desc: str) -> bool:
    """Câu là khoản chi rõ ràng: có từ khóa chi tiêu / danh mục, không có từ khóa tiền vào."""
    if _INCOME_RE.search(desc):
        return False
    probe = Transaction(id="probe", date="2000-01-01", amount=1, direction=Direction.OUT,
                        merchant=CASH_MERCHANT, raw_desc=desc)
    return bool(_EXPENSE_RE.search(desc)) or classify(probe)[1] > 0


def quick_reply(ctx: AgentContext, text: str) -> str | None:
    """Hiểu 2 câu mẫu bằng code (không cần LLM). None = không nhận ra."""
    t = text.strip()
    amount = parse_vnd(t)
    if amount is None:
        return None
    goal = _GOAL_RE.search(t)
    if goal and re.search(r"tháng sau|tuần sau|năm sau|tết|sắp", t, re.IGNORECASE):
        what = goal.group("what").strip().title()
        res, ok = run_tool(ctx, "propose_fund", {
            "name": f"Quỹ {what}", "type": "goal", "target": amount,
            "reason": f"Để riêng tiền cho {what} để không lẫn vào tiền ăn, tiền nhà.",
            "if_not": f"Nếu không, tiền {what} dễ bị tiêu mất vào việc khác.",
        })
        if ok:
            weekly = res.get("weekly_contribution")
            how = f", mỗi tuần góp {vnd(weekly)}" if weekly else ""
            name = res["fund"]["name"]
            if res.get("status") == "exists":
                return (f"Bạn đã có {name} rồi nè, đang có {vnd(res['fund']['balance'])}. "
                        "Momchi không tạo thêm Quỹ trùng nha, bạn muốn đổi mục tiêu không?")
            if res.get("existing"):
                return (f"Bạn đã có {name} rồi, Momchi soạn việc cập nhật mục tiêu "
                        f"{vnd(amount)}{how}. Bạn xem rồi duyệt nhé?")
            return (f"Momchi soạn {name} {vnd(amount)}{how} rồi nè. "
                    "Bạn xem ở mục Cần duyệt rồi duyệt nhé?")
        return None
    m = _CASH_RE.match(t) if "?" not in t else None
    if m and _is_expense(m.group("desc")):
        desc = m.group("desc").strip()
        res, ok = run_tool(ctx, "log_cash_expense", {"description": desc, "amount": amount})
        if not ok:
            return None
        return res.get("message") or None
    return None


def context_note(ctx: AgentContext) -> str:
    """Khối "Số liệu hiện tại" (context.snapshot) gửi kèm tin nhắn mới nhất. Phân tích lỗi thì vẫn
    gửi phần trạng thái."""
    try:
        analysis = (ctx.quick_analysis or ctx.analysis)()
    except Exception as exc:  # noqa: BLE001 — thiếu lịch sử… : vẫn trả lời được phần còn lại
        log.warning("chat không lấy được phân tích cho khối số liệu: %s", exc)
        analysis = None
    try:
        txs = ctx.transactions() if ctx.transactions else None
    except Exception as exc:  # noqa: BLE001 — chỉ để lọc khoản đã trả; lỗi thì bỏ qua
        log.warning("chat không đọc được giao dịch cho khối số liệu: %s", exc)
        txs = None
    note = snapshot(ctx.state, analysis, ctx.real_clock, txs)
    afford = affordability_line(ctx.state, ctx.current_text or "")
    return f"{note}\n{afford}" if afford else note


def _clock() -> float:
    return time.monotonic()


def time_budget() -> tuple[float, float]:
    """(tổng giây cho một lượt chat, giây giữ lại trước mỗi vòng). Config `llm_time_budget_s`
    đặt thì dùng nó, phần giữ lại theo tỉ lệ ROUND_RESERVE_S / TOTAL_BUDGET_S (20s → 8s)."""
    total = get_settings().llm_time_budget_s or TOTAL_BUDGET_S
    return total, ROUND_RESERVE_S * total / TOTAL_BUDGET_S


def followup_text(history: list[ChatMessage]) -> str | None:
    """Tin trước của user nếu tin cuối là câu Momchi hỏi lại (có "?", không kèm Lời dặn)."""
    if len(history) < 2:
        return None
    asked, before = history[-1], history[-2]
    if (asked.role != "assistant" or asked.proposals or "?" not in asked.text
            or before.role != "user"):
        return None
    return before.text


def run_chat(ctx: AgentContext, text: str, history: list[ChatMessage], llm: LLMClient | None,
             calls_left: int, on_llm_calls: Callable[[int], None] | None = None) -> ChatResult:
    """`llm=None` hoặc `calls_left <= 0` → không gọi LLM. `on_llm_calls(n)` được gọi ngay sau
    mỗi lần gọi LLM (kể cả LLM phân loại giao dịch lạ trong `log_cash_expense`)."""
    # "Kiểm trước tin sau": dấu hiệu lừa đảo → trả lời bằng code, không gọi LLM, không tool nào.
    # Sau đó là câu "Đi / mua X <số tiền>" chưa rõ đã chi hay sắp chi: hỏi lại bằng code.
    warning = safety_reply(text)
    if not warning and (held := hold_fast_path(ctx, text)):
        # "Hàn răng chỉ hết 300k" khi đang giữ tiền đã gom: Lời dặn trả phần thừa, bằng code.
        msg = ChatMessage(role="assistant", text=held, proposals=list(ctx.created), at=ctx.now)
        return ChatResult(message=msg, llm_calls=0)
    warning = warning or ambiguous_spend_reply(text)
    if warning:
        msg = ChatMessage(role="assistant", text=warning, proposals=[], at=ctx.now)
        return ChatResult(message=msg, llm_calls=0)
    budget = LLMBudget(left=calls_left, on_use=on_llm_calls)
    ctx.llm_budget = budget
    if ctx.current_text is None:
        ctx.current_text = text
    if ctx.followup_text is None:
        ctx.followup_text = followup_text(history)
    start = _clock()
    total_s, reserve_s = time_budget()
    final: str | None = None
    tools_ran = False  # đã có tool chạy (VD đã ghi tiền mặt): không chạy lại bằng quick_reply
    limited = llm is not None and budget.left <= 0
    timed_out = False
    nudged = False  # đã nhắc model vì nói "đã làm" mà không gọi tool
    dropped_claim = False  # câu "đã làm" sai bị bỏ (sau khi đã nhắc)
    ai_down = False  # gọi LLM lỗi (khóa hết hạn, mạng…): báo rõ, không giả vờ "chưa hiểu ý"
    tool_errors = 0
    text_only = no_tool_turn(text)  # hủy / giả lệnh: chỉ trả lời bằng lời
    fast = cash_fast_path(ctx, text) or (None if text_only else income_fast_path(ctx, text))
    if not fast and (kind := suggestion_kind(text)):
        # Bấm câu gợi ý sẵn: trả lời bằng code, không chờ LLM (agent/suggested.py).
        fast = quick_reply(ctx, text) if kind == "quick" else suggested_reply(ctx, kind)
    if fast:
        msg = ChatMessage(role="assistant", text=clean_text(fast), proposals=list(ctx.created),
                          at=ctx.now)
        return ChatResult(message=msg, llm_calls=0)
    if llm is not None and not limited:
        messages = history_messages(history, text, context_note(ctx))
        try:
            for _ in range(MAX_ROUNDS):
                if budget.left <= 0:
                    limited = True
                    break
                if total_s - (_clock() - start) < reserve_s:
                    timed_out = True
                    log.warning("chat dừng vì hết ngân sách thời gian sau %s lượt", budget.used)
                    break
                try:
                    resp = llm.converse(SYSTEM_PROMPT, list(messages),
                                        tools=None if text_only else TOOL_SPECS,
                                        max_tokens=MAX_TOKENS)
                except LLMLimitReached:
                    raise
                except Exception as exc:  # noqa: BLE001 — mạng / throttle / khóa hết hạn
                    raise _LLMCallFailed(exc) from exc
                finally:
                    budget.use(1)  # ghi ngay vào store, kể cả khi lỗi giữa chừng
                log.info("chat round=%s tokens in=%s out=%s", budget.used, resp.input_tokens,
                         resp.output_tokens)
                if not resp.tool_calls:
                    final = (resp.text or "").strip()
                    if _is_placeholder(final):
                        final = None
                    elif not nudged and (nudge := _false_claim(final, ctx, tools_ran)):
                        # Nói "đã ghi" mà chưa có tool nào chạy, hoặc mời duyệt Lời dặn chưa
                        # được tạo: nhắc một lần.
                        nudged = True
                        messages.append({"role": "assistant", "content": [{"text": final}]})
                        messages.append({"role": "user", "content": [{"text": nudge}]})
                        final = None
                        continue
                    break
                content: list[dict] = [{"text": resp.text}] if (resp.text or "").strip() else []
                results = []
                for tc in resp.tool_calls:
                    content.append({"toolUse": tc})
                    out, ok = run_tool(ctx, tc.get("name", ""), tc.get("input"))
                    tools_ran = tools_ran or (ok and tc.get("name") not in READ_ONLY_TOOLS)
                    if not ok:
                        tool_errors += 1
                        if tool_errors >= MAX_TOOL_ERRORS:  # đừng thử mãi: nói với người dùng
                            out = {**out, "stop": TOOL_STOP_NOTE}
                    log.info("chat tool=%s ok=%s", tc.get("name"), ok)
                    results.append({"toolResult": {
                        "toolUseId": tc.get("toolUseId", ""),
                        "status": "success" if ok else "error",
                        "content": [{"json": out}],
                    }})
                messages.append({"role": "assistant", "content": content})
                messages.append({"role": "user", "content": results})
        except LLMLimitReached as exc:  # hết lượt của cả hệ thống trong ngày
            log.warning("chat hết lượt LLM: %s", exc)
            limited = True
            final = None
        except _LLMCallFailed as exc:  # mạng / throttle / quyền Bedrock: báo mất kết nối AI
            log.warning("chat gọi LLM lỗi: %s", exc.__cause__)
            ai_down = True
            final = None
        except Exception:  # noqa: BLE001 — lỗi trong tool / store (LLM vẫn chạy): không đổ cho AI
            log.exception("chat lỗi khi chạy tool")
            final = None
    if final and _false_claim(final, ctx, tools_ran):
        # Nhắc rồi vẫn nói sai: không đưa câu đó cho người dùng, để code tự xử lý bên dưới.
        log.warning("chat bỏ câu trả lời nói đã làm mà không có tool nào chạy")
        final = None
        dropped_claim = True
    if not final:
        summary = None
        if ctx.created:
            summary = (f"Momchi soạn {len(ctx.created)} việc cần bạn duyệt rồi nè, bạn xem "
                       "và duyệt giúp Momchi nhé.")
        elif tools_ran:
            summary = "Momchi ghi nhận rồi nha. Bạn cần gì thêm cứ hỏi Momchi nhé."
        if summary:
            # Hết lượt giữa chừng: vẫn báo việc đã làm, rồi mới nói hết lượt.
            final = f"{summary} {LIMIT_TEXT}" if limited else summary
        else:
            fallback = (LIMIT_TEXT if limited else TIMEOUT_TEXT if timed_out
                        else AI_DOWN_TEXT if ai_down
                        else NO_PLAN_TEXT if dropped_claim and not (
                            ctx.state.plan_approved and ctx.state.funds)
                        else CLAIM_FAIL_TEXT if dropped_claim
                        else TOOL_FAIL_TEXT if tool_errors else OFFLINE_TEXT)
            final = quick_reply(ctx, text) or fallback
    # Model chép lỗi kỹ thuật của tool cho người dùng: bỏ câu đó, không còn gì thì câu soạn sẵn.
    final = strip_tech_errors(final) or (TOOL_FAIL_TEXT if tool_errors else OFFLINE_TEXT)
    # Câu của code (quick_reply, tóm tắt) cũng có tên Quỹ kèm emoji: lọc như câu của model.
    final = tidy_reply(clean_text(final), proposed=bool(ctx.created)) or final
    msg = ChatMessage(role="assistant", text=final, proposals=list(ctx.created), at=ctx.now)
    return ChatResult(message=msg, llm_calls=budget.used)


__all__ = ["AI_DOWN_TEXT", "MAX_ROUNDS", "ROUND_RESERVE_S", "TOTAL_BUDGET_S", "ChatResult",
           "cash_fast_path", "context_note", "history_messages", "income_fast_path",
           "no_tool_turn", "quick_reply", "run_chat", "strip_tech_errors", "tidy_reply",
           "time_budget"]
