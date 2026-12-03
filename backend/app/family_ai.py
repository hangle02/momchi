"""AI cho Nhà Mình (ba mẹ và con cùng dùng Quỹ).

Phần tiền vẫn ở frontend (`frontend/src/lib/family.ts`); ở đây AI chỉ hiểu và soạn câu chữ,
code kiểm tra mọi thứ AI trả về.

1. `parse_setup`: ba mẹ kể một câu ("Con lên Sài Gòn học, trọ 3tr ngày 5, mỗi tháng gửi 5tr")
   → bản nháp thiết lập (tình huống, tên, tuổi, số tiền, ngày). Code kiểm tra khoảng giá trị;
   ba mẹ vẫn xem và sửa trước khi tạo.
2. `draft_stuck_messages`: "Con hơi kẹt" → 3 câu nhắn mềm theo hoàn cảnh để con chọn. AI chỉ biết
   lý do và số ngày tới hạn, không thấy số dư; câu nào có chữ số bị loại (ba mẹ chỉ thấy số tiền
   khi con tự bật "Kèm số tiền").

Không có AI (mock, hết lượt, lỗi) thì dùng đường lui bằng code: bộ đọc câu theo quy tắc và bộ
câu soạn sẵn.
"""

from __future__ import annotations

import json
import logging
import re
import unicodedata
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from app.config import get_settings
from app.llm.client import LLMClient

log = logging.getLogger(__name__)

Scenario = Literal["lixi", "study", "allowance"]
MAX_MONEY = 200_000_000

# ---------------------------------------------------------------- 1. Thiết lập bằng một câu


class SetupRequest(BaseModel):
    text: str = Field(min_length=3, max_length=300)


class SetupDraft(BaseModel):
    scenario: Scenario | None = None
    name: str | None = None
    age: int | None = None
    monthly: int | None = None
    deposit_day: int | None = None
    rent: int | None = None
    rent_day: int | None = None
    utilities: int | None = None
    weekly: int | None = None
    threshold: int | None = None
    # ai = AI đọc câu; rule = code đọc câu (không có AI); none = chưa hiểu, ba mẹ chọn tay
    source: Literal["ai", "rule", "none"]
    note: str


NOTE_AI = "Momchi điền từ câu của bạn. Bạn xem lại rồi sửa nếu cần nha."
NOTE_RULE = "Momchi điền theo các con số trong câu của bạn. Bạn xem lại rồi sửa nếu cần nha."
NOTE_NONE = "Momchi chưa hiểu rõ, bạn chọn tình huống bên dưới giúp Momchi nha."

_MONEY = re.compile(
    r"(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|nghìn|nghin|ngàn|ngan|k)?(?![\wÀ-ỹ])", re.I)
_DAY = re.compile(r"ngày\s*(\d{1,2})", re.I)


def _fold(s: str) -> str:
    """Bỏ dấu, chữ thường: so khớp từ khóa không phụ thuộc gõ dấu."""
    s = unicodedata.normalize("NFD", s.lower()).replace("đ", "d")
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def _amount(num: str, unit: str | None) -> int | None:
    n = float(num.replace(",", "."))
    u = _fold(unit or "")
    if u in ("trieu", "tr", "cu"):
        n *= 1_000_000
    elif u in ("nghin", "ngan", "k"):
        n *= 1_000
    elif n < 1000:  # số trần nhỏ không có đơn vị: không phải tiền (VD tuổi)
        return None
    v = int(round(n))
    return v if 0 < v <= MAX_MONEY else None


def _scenario(folded: str) -> Scenario | None:
    if re.search(r"li xi|\btet\b|mung tuoi", folded):
        return "lixi"
    if re.search(r"tien tro|\btro\b|hoc xa|dai hoc|ky tuc|thue nha|len .*hoc", folded):
        return "study"
    if re.search(r"tieu vat|moi tuan|hang tuan|1 tuan|mot tuan", folded):
        return "allowance"
    return None


_TR_TAIL = re.compile(r"(\d+)\s*(?:triệu|trieu|tr|củ)\s*(\d{1,3})(?!\d)", re.I)


def _expand_tr(text: str) -> str:
    """ "2tr8" → 2800000, "2 triệu 500" → 2500000 (kiểu viết tiền rất phổ biến)."""
    def sub(m: re.Match) -> str:
        tail = m.group(2)
        return str(int(m.group(1)) * 1_000_000 + int(tail) * 10 ** (6 - len(tail)))
    return _TR_TAIL.sub(sub, text)


def rule_parse(text: str) -> SetupDraft:
    """Đọc câu bằng quy tắc: tìm số tiền và ngày, gán theo từ đứng ngay trước
    (trọ, điện nước, tuần…)."""
    text = _expand_tr(text)
    folded = _fold(text)
    d = SetupDraft(source="rule", note=NOTE_RULE, scenario=_scenario(folded))
    for m in re.finditer(r"(?i:con|bé|be|cháu|chau)\s+(?:(?i:tên|ten)\s+)?(\w+)", text):
        if m.group(1)[0].isupper() and not m.group(1).isdigit():
            d.name = m.group(1)
            break
    m = re.search(r"(\d{1,2})\s*tuoi", folded)
    if m and 1 <= int(m.group(1)) <= 25:
        d.age = int(m.group(1))

    for m in _DAY.finditer(text):
        day = int(m.group(1))
        if not 1 <= day <= 28:
            continue
        before = _fold(text[max(0, m.start() - 25):m.start()])
        if re.search(r"tro|dong|thue", before) and d.rent_day is None:
            d.rent_day = day
        elif d.deposit_day is None:
            d.deposit_day = day

    for m in _MONEY.finditer(text):
        # Bỏ số đứng sau "ngày" (đã đọc ở trên) và số tuổi.
        if re.search(r"ngay\s*$", _fold(text[max(0, m.start() - 6):m.start()])):
            continue
        if re.match(r"\s*tuoi", _fold(text[m.end():m.end() + 6])):
            continue
        v = _amount(m.group(1), m.group(2))
        if v is None:
            continue
        before = _fold(text[max(0, m.start() - 22):m.start()])
        if re.search(r"dien|nuoc", before) and d.utilities is None:
            d.utilities = v
        elif re.search(r"tro|thue", before) and d.rent is None:
            d.rent = v
        elif re.search(r"tren|qua|vuot|lon hon|hon", before) and d.threshold is None:
            d.threshold = v
        elif re.search(r"tuan", before + _fold(text[m.end():m.end() + 12])) and d.weekly is None:
            d.weekly = v
        elif d.monthly is None:
            d.monthly = v
    if d.scenario is None:
        d.scenario = "study" if d.rent else "allowance" if d.weekly else None
    return _clean(d)


def _clean(d: SetupDraft) -> SetupDraft:
    """Code kiểm tra bản nháp (từ AI hay từ quy tắc): số ngoài khoảng thì bỏ, không đoán."""
    for f in ("monthly", "rent", "utilities", "weekly", "threshold"):
        v = getattr(d, f)
        if v is not None and not 0 < v <= MAX_MONEY:
            setattr(d, f, None)
    for f in ("deposit_day", "rent_day"):
        v = getattr(d, f)
        if v is not None and not 1 <= v <= 28:
            setattr(d, f, None)
    if d.age is not None and not 1 <= d.age <= 25:
        d.age = None
    if d.name:
        d.name = " ".join(d.name.split())[:20] or None
    # Trọ + điện nước không được vượt tiền tháng: bỏ tiền tháng để ba mẹ nhập lại.
    if d.monthly and (d.rent or 0) + (d.utilities or 0) > d.monthly:
        d.monthly = None
    if d.scenario is None and not any(
        getattr(d, f) for f in ("monthly", "rent", "weekly", "threshold")
    ):
        return SetupDraft(source="none", note=NOTE_NONE, name=d.name, age=d.age)
    return d


SETUP_TOOL = "family_setup"
SETUP_SYSTEM = (
    "Ba mẹ người Việt kể ngắn về việc muốn dùng Quỹ MoMo cùng con. Gọi tool family_setup.\n"
    "- scenario: lixi (Tết, lì xì), study (con học xa nhà, có tiền trọ),\n"
    "  allowance (tiền tiêu vặt theo tuần).\n"
    "- Tiền là số nguyên đồng (3tr → 3000000, 500k → 500000). Ngày là ngày trong tháng 1–28.\n"
    "- monthly: tiền gửi mỗi tháng; rent: tiền trọ; utilities: điện nước; weekly: tiền mỗi tuần;\n"
    "  threshold: khoản lớn hơn mức này cần ba mẹ duyệt.\n"
    "Chỉ điền điều câu nói rõ. Không đoán: không chắc thì bỏ trống."
)


def _setup_tool() -> dict:
    money = {"type": "integer"}
    return {"toolSpec": {
        "name": SETUP_TOOL,
        "description": "Bản nháp thiết lập Nhà Mình đọc từ câu của ba mẹ.",
        "inputSchema": {"json": {"type": "object", "properties": {
            "scenario": {"type": "string", "enum": ["lixi", "study", "allowance"]},
            "name": {"type": "string"}, "age": {"type": "integer"},
            "monthly": money, "deposit_day": {"type": "integer"}, "rent": money,
            "rent_day": {"type": "integer"}, "utilities": money, "weekly": money,
            "threshold": money,
        }}},
    }}


def parse_setup(text: str, llm: LLMClient | None) -> SetupDraft:
    text = " ".join(text.split())[:300]
    if get_settings().llm_provider == "mock" or llm is None:
        return rule_parse(text)
    try:
        resp = llm.converse(SETUP_SYSTEM, [{"role": "user", "content": [{"text": text}]}],
                            tools=[_setup_tool()], max_tokens=300, tool_choice=SETUP_TOOL)
        payload = next(
            (c.get("input") for c in resp.tool_calls if c.get("name") == SETUP_TOOL), None)
        if payload is None and resp.text:
            payload = json.loads(resp.text)
        draft = SetupDraft.model_validate({**(payload or {}), "source": "ai", "note": NOTE_AI})
    except (ValueError, ValidationError) as exc:
        log.warning("family parse_setup: AI trả sai, dùng quy tắc: %s", exc)
        return rule_parse(text)
    except Exception as exc:  # noqa: BLE001 — hết lượt / lỗi mạng: dùng quy tắc
        log.warning("family parse_setup lỗi, dùng quy tắc: %s", exc)
        return rule_parse(text)
    draft = _clean(draft)
    return draft if draft.source != "none" else rule_parse(text)


# ---------------------------------------------------------------- 2. Câu nhắn "Con hơi kẹt"


class StuckRequest(BaseModel):
    # rent: app dự báo thiếu tiền trọ; self: con tự bấm "Con hơi kẹt"
    reason: Literal["rent", "self"] = "self"
    due_in_days: int | None = Field(default=None, ge=0, le=31)


class StuckDraft(BaseModel):
    messages: list[str]
    source: Literal["ai", "rule"]


FALLBACK: dict[str, list[str]] = {
    "rent": [
        "Tháng này tiền trọ tăng, con hơi hụt chút ạ",
        "Ba mẹ gọi con chút nhé",
        "Con ổn, chỉ muốn nói chuyện với ba mẹ thôi",
    ],
    "self": [
        "Tháng này con hơi hụt chút ạ",
        "Ba mẹ gọi con chút nhé",
        "Con ổn, chỉ muốn nói chuyện với ba mẹ thôi",
    ],
}
MAX_LEN = 70
_EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️]")

STUCK_TOOL = "soft_messages"
STUCK_SYSTEM = (
    "Bạn giúp một bạn trẻ người Việt nhắn ba mẹ khi hơi thiếu tiền.\n"
    "Gọi tool soft_messages với đúng 3 câu.\n"
    "- Xưng con, gọi ba mẹ; nhẹ nhàng, tình cảm, không than vãn, không xin xỏ trực tiếp.\n"
    "- Mỗi câu dưới 60 ký tự. KHÔNG có chữ số, không nêu số tiền, không emoji.\n"
    "- Một câu nói khéo về việc hơi hụt, một câu rủ ba mẹ gọi điện, một câu chỉ để hỏi thăm."
)


def _ok_message(s: str) -> str | None:
    s = " ".join(_EMOJI.sub("", s).split()).strip(" \"'")
    if not s or len(s) > MAX_LEN or re.search(r"\d", s):
        return None
    return s


def _fill(messages: list[str], reason: str) -> list[str]:
    out: list[str] = []
    for m in [*messages, *FALLBACK[reason]]:
        if m and m.lower() not in {x.lower() for x in out}:
            out.append(m)
        if len(out) == 3:
            break
    return out


def draft_stuck_messages(req: StuckRequest, llm: LLMClient | None) -> StuckDraft:
    if get_settings().llm_provider == "mock" or llm is None:
        return StuckDraft(messages=FALLBACK[req.reason], source="rule")
    if req.reason == "rent":
        due = f", còn {req.due_in_days} ngày tới hạn" if req.due_in_days is not None else ""
        situation = "Ví có thể thiếu tiền trọ" + due
    else:
        situation = "Bạn tự thấy tháng này hơi kẹt"
    tool = {"toolSpec": {
        "name": STUCK_TOOL, "description": "Ba câu nhắn mềm.",
        "inputSchema": {"json": {"type": "object", "required": ["messages"], "properties": {
            "messages": {"type": "array", "items": {"type": "string"}}}}},
    }}
    try:
        resp = llm.converse(STUCK_SYSTEM, [{"role": "user", "content": [{"text": situation}]}],
                            tools=[tool], max_tokens=200, tool_choice=STUCK_TOOL)
        payload = next(
            (c.get("input") for c in resp.tool_calls if c.get("name") == STUCK_TOOL), None) or {}
        raw = payload.get("messages") if isinstance(payload, dict) else None
    except Exception as exc:  # noqa: BLE001 — hết lượt / lỗi mạng: câu soạn sẵn
        log.warning("family stuck messages lỗi, dùng câu soạn sẵn: %s", exc)
        raw = None
    good = [m for m in (_ok_message(x) for x in (raw or []) if isinstance(x, str)) if m]
    if not good:
        return StuckDraft(messages=FALLBACK[req.reason], source="rule")
    return StuckDraft(messages=_fill(good, req.reason), source="ai")


__all__ = ["SetupDraft", "SetupRequest", "StuckDraft", "StuckRequest", "draft_stuck_messages",
           "parse_setup", "rule_parse"]
