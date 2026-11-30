"""Vòng lặp tool use của "Hỏi Momchi" (spec chat-agent R1).

`run_chat` gọi LLM (Converse) tối đa `MAX_ROUNDS` lần cho một tin nhắn, chạy tool, trả câu trả lời
+ Lời dặn mới. Không đọc store: routes truyền lịch sử, số lượt LLM còn lại trong ngày, callback
ghi lượt (`on_llm_calls`, gọi ngay sau MỖI lần gọi LLM) và AgentContext. LLM lỗi / hết lượt /
hết thời gian / MockLLM chưa có kịch bản → câu tóm tắt việc đã làm hoặc `quick_reply` bằng code.

Ngân sách thời gian như planner: tổng ≲ `TOTAL_BUDGET_S` (Lambda timeout 29s); trước mỗi vòng còn
dưới `ROUND_RESERVE_S` thì dừng.
"""

from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass

from app.agent.prompt import SYSTEM_PROMPT, TOOL_SPECS, today_note
from app.agent.safety import safety_reply
from app.agent.tools import CASH_MERCHANT, AgentContext, LLMBudget, parse_vnd, run_tool
from app.llm.client import LLMClient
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
# Gọi AI lỗi (mạng, khóa hết hạn, quyền Bedrock): nói rõ AI đang không kết nối, không phải
# "chưa hiểu".
UNAVAILABLE_TEXT = ("Momchi đang không kết nối được trợ lý AI nên chưa trả lời câu này được. Bạn "
                    "vẫn ghi nhanh khoản tiền mặt được, VD \"Cơm trưa 55k\", hoặc thử lại sau ít "
                    "phút nhé.")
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


# Nhờ chuyển tiền MỘT LẦN giữa các Quỹ / ví. Chat không có tool cho việc này; để model tự xoay thì
# nó đề xuất tạo Quỹ mới hoặc giải thích sai, nên code trả lời luôn.
_MOVE_RE = re.compile(
    r"\b(?:chuyển|dồn)\b[^.?!]{0,30}?\bquỹ\b[^.?!]{0,30}?\b(?:sang|qua|vào|về)\s+(?:quỹ|ví)\b",
    re.IGNORECASE)
# Câu về quy tắc lặp lại hoặc chuyện đã làm rồi: để model xử lý (propose_rule_change).
_NOT_ONE_OFF_RE = re.compile(
    r"\b(?:mỗi|hằng|hàng (?:ngày|tuần|tháng)|tự động|quy tắc|khi|đã chuyển|đừng)\b", re.IGNORECASE)
MOVE_TEXT = ("Momchi không chuyển tiền giữa các Quỹ qua chat nha, nên số dư các Quỹ vẫn giữ "
             "nguyên. Bạn muốn chuyển hẳn thì tự chuyển trong Quỹ MoMo, nhớ chừa đủ cho các hóa "
             "đơn sắp tới. Còn nếu đang kẹt tiền, bạn bấm \"Cần tiền gấp\" để Momchi lập phương "
             "án ứng tạm có lịch hoàn trả nhé.")


def transfer_reply(text: str) -> str | None:
    if _MOVE_RE.search(text) and not _NOT_ONE_OFF_RE.search(text):
        return MOVE_TEXT
    return None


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


def claims_action(text: str) -> bool:
    return bool(_CLAIM_RE.search(text))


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
                return (f"Bạn đã có {name} rồi, Momchi soạn Lời dặn cập nhật mục tiêu "
                        f"{vnd(amount)}{how}. Bạn xem rồi duyệt nhé?")
            return (f"Momchi soạn {name} {vnd(amount)}{how} rồi nè. "
                    "Bạn xem Lời dặn rồi duyệt nhé?")
        return None
    m = _CASH_RE.match(t) if "?" not in t else None
    if m and _is_expense(m.group("desc")):
        desc = m.group("desc").strip()
        res, ok = run_tool(ctx, "log_cash_expense", {"description": desc, "amount": amount})
        if not ok:
            return None
        return res.get("message") or None
    return None


def _clock() -> float:
    return time.monotonic()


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
    # Sau đó là yêu cầu chuyển Quỹ một lần, cũng trả lời bằng code.
    warning = safety_reply(text) or transfer_reply(text) or ambiguous_spend_reply(text)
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
    final: str | None = None
    tools_ran = False  # đã có tool chạy (VD đã ghi tiền mặt): không chạy lại bằng quick_reply
    limited = llm is not None and budget.left <= 0
    timed_out = False
    nudged = False  # đã nhắc model vì nói "đã làm" mà không gọi tool
    dropped_claim = False  # câu "đã làm" sai bị bỏ (sau khi đã nhắc)
    errored = False  # gọi LLM lỗi
    if llm is not None and not limited:
        messages = history_messages(history, text, today_note(ctx.today))
        try:
            for _ in range(MAX_ROUNDS):
                if budget.left <= 0:
                    limited = True
                    break
                if TOTAL_BUDGET_S - (_clock() - start) < ROUND_RESERVE_S:
                    timed_out = True
                    log.warning("chat dừng vì hết ngân sách thời gian sau %s lượt", budget.used)
                    break
                try:
                    resp = llm.converse(SYSTEM_PROMPT, list(messages), tools=TOOL_SPECS,
                                        max_tokens=MAX_TOKENS)
                finally:
                    budget.use(1)  # ghi ngay vào store, kể cả khi lỗi giữa chừng
                log.info("chat round=%s tokens in=%s out=%s", budget.used, resp.input_tokens,
                         resp.output_tokens)
                if not resp.tool_calls:
                    final = (resp.text or "").strip()
                    if _is_placeholder(final):
                        final = None
                    elif (claims_action(final) and not tools_ran and not ctx.created
                          and not nudged):
                        # Nói "đã ghi/đã soạn" mà chưa có tool nào chạy: nhắc một lần.
                        nudged = True
                        messages.append({"role": "assistant", "content": [{"text": final}]})
                        messages.append({"role": "user", "content": [{"text": CLAIM_NUDGE}]})
                        final = None
                        continue
                    break
                content: list[dict] = [{"text": resp.text}] if (resp.text or "").strip() else []
                results = []
                for tc in resp.tool_calls:
                    content.append({"toolUse": tc})
                    out, ok = run_tool(ctx, tc.get("name", ""), tc.get("input"))
                    tools_ran = tools_ran or ok
                    log.info("chat tool=%s ok=%s", tc.get("name"), ok)
                    results.append({"toolResult": {
                        "toolUseId": tc.get("toolUseId", ""),
                        "status": "success" if ok else "error",
                        "content": [{"json": out}],
                    }})
                messages.append({"role": "assistant", "content": content})
                messages.append({"role": "user", "content": results})
        except Exception as exc:  # noqa: BLE001 — mạng / throttle / quyền Bedrock: trả lời bằng code
            log.warning("chat gọi LLM lỗi: %s", exc)
            final = None
            errored = True
    if final and claims_action(final) and not tools_ran and not ctx.created:
        # Nhắc rồi vẫn nói sai: không đưa câu đó cho người dùng, để code tự xử lý bên dưới.
        log.warning("chat bỏ câu trả lời nói đã làm mà không có tool nào chạy")
        final = None
        dropped_claim = True
    if not final:
        summary = None
        if ctx.created:
            summary = (f"Momchi soạn {len(ctx.created)} Lời dặn rồi nè, bạn xem và duyệt "
                       "giúp Momchi nhé.")
        elif tools_ran:
            summary = "Momchi ghi nhận rồi nha. Bạn cần gì thêm cứ hỏi Momchi nhé."
        if summary:
            # Hết lượt giữa chừng: vẫn báo việc đã làm, rồi mới nói hết lượt.
            final = f"{summary} {LIMIT_TEXT}" if limited else summary
        else:
            fallback = (LIMIT_TEXT if limited else TIMEOUT_TEXT if timed_out else
                        CLAIM_FAIL_TEXT if dropped_claim else
                        UNAVAILABLE_TEXT if errored else OFFLINE_TEXT)
            final = quick_reply(ctx, text) or fallback
    msg = ChatMessage(role="assistant", text=final, proposals=list(ctx.created), at=ctx.now)
    return ChatResult(message=msg, llm_calls=budget.used)


__all__ = ["MAX_ROUNDS", "ROUND_RESERVE_S", "TOTAL_BUDGET_S", "ChatResult", "history_messages",
           "quick_reply", "run_chat"]
