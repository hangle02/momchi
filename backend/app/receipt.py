"""Đọc ảnh hóa đơn / biên lai để điền sẵn một khoản chi (tiền mặt).

- Chỉ ĐỌC: không lưu ảnh, không đổi ví / Quỹ. Người dùng xem lại rồi mới bấm ghi.
- Code kiểm tra mọi số AI trả về (số tiền trong giới hạn, danh mục hợp lệ, tên cắt ≤ 60 ký tự).
  Đọc không chắc thì trả `source="none"` để người dùng nhập tay, không đoán.
- `LLM_PROVIDER=mock` (mặc định, không tốn tiền): trả một hóa đơn mẫu và nói rõ là bản demo.
"""

from __future__ import annotations

import json
import logging
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from app.config import get_settings
from app.llm.client import LLMClient
from app.models import Category

log = logging.getLogger(__name__)

TOOL_NAME = "read_receipt"
MAX_IMAGE_BYTES = 3_000_000
MAX_AMOUNT = 1_000_000_000
FORMATS = {"image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp"}

DEMO_NOTE = ("Bản demo đang dùng AI giả lập nên Momchi điền một hóa đơn mẫu. "
             "Bạn sửa lại cho đúng hóa đơn của mình nha.")
UNREADABLE_NOTE = "Momchi chưa đọc rõ hóa đơn này, bạn nhập tay giúp nha."
READ_NOTE = "Momchi đọc từ ảnh hóa đơn. Bạn kiểm tra lại số tiền trước khi ghi nha."

SYSTEM = (
    "Bạn đọc ảnh hóa đơn hoặc biên lai mua hàng ở Việt Nam và gọi tool read_receipt.\n"
    "- merchant: tên cửa hàng / quán in trên hóa đơn (ngắn gọn).\n"
    "- total: TỔNG TIỀN phải trả sau giảm giá, đơn vị đồng, số nguyên (VD 65.000đ → 65000).\n"
    "- category: danh mục phù hợp nhất.\n"
    "- readable: false nếu ảnh không phải hóa đơn hoặc không đọc rõ tổng tiền.\n"
    "Không đoán. Không chắc tổng tiền thì đặt readable=false."
)


class ReceiptRequest(BaseModel):
    # base64 của ảnh đã thu nhỏ ở trình duyệt (~200 KB); giới hạn cứng để chặn ảnh quá lớn.
    image_base64: str = Field(min_length=16, max_length=4_100_000)
    media_type: Literal["image/jpeg", "image/png", "image/webp"] = "image/jpeg"


class ReceiptRead(BaseModel):
    merchant: str | None = None
    amount: int | None = None
    category: Category | None = None
    # ai = đọc bằng AI; demo = AI giả lập (số mẫu); none = không đọc được, nhập tay.
    source: Literal["ai", "demo", "none"]
    note: str


class _ToolInput(BaseModel):
    merchant: str = ""
    total: int | None = None
    category: Category | None = None
    readable: bool = True


def demo_read() -> ReceiptRead:
    return ReceiptRead(merchant="Cơm tấm Thuận Kiều", amount=65_000, category=Category.FOOD,
                       source="demo", note=DEMO_NOTE)


def _tool() -> dict:
    cats = [c.value for c in Category if c != Category.INCOME]
    return {"toolSpec": {
        "name": TOOL_NAME,
        "description": "Thông tin đọc được từ ảnh hóa đơn.",
        "inputSchema": {"json": {
            "type": "object", "required": ["readable"],
            "properties": {
                "merchant": {"type": "string"},
                "total": {"type": "integer"},
                "category": {"type": "string", "enum": cats},
                "readable": {"type": "boolean"},
            },
        }},
    }}


def parse(payload: dict | None) -> ReceiptRead:
    """Kiểm tra đầu ra của AI. Thiếu / sai tổng tiền → không đọc được (nhập tay)."""
    none = ReceiptRead(source="none", note=UNREADABLE_NOTE)
    if not isinstance(payload, dict):
        return none
    try:
        got = _ToolInput.model_validate(payload)
    except ValidationError:
        return none
    if not got.readable or got.total is None or not 0 < got.total <= MAX_AMOUNT:
        return none
    category = None if got.category == Category.INCOME else got.category
    merchant = " ".join(got.merchant.split())[:60] or None
    return ReceiptRead(merchant=merchant, amount=got.total, category=category, source="ai",
                       note=READ_NOTE)


def read_receipt(image: bytes, media_type: str, llm: LLMClient | None) -> ReceiptRead:
    if get_settings().llm_provider == "mock":
        return demo_read()
    if llm is None or len(image) > MAX_IMAGE_BYTES or media_type not in FORMATS:
        return ReceiptRead(source="none", note=UNREADABLE_NOTE)
    messages = [{"role": "user", "content": [
        {"image": {"format": FORMATS[media_type], "source": {"bytes": image}}},
        {"text": "Đọc hóa đơn này."},
    ]}]
    try:
        resp = llm.converse(SYSTEM, messages, tools=[_tool()], max_tokens=300,
                            tool_choice=TOOL_NAME)
    except Exception as exc:  # noqa: BLE001 — hết lượt / lỗi mạng: nhập tay
        log.warning("read_receipt lỗi, để người dùng nhập tay: %s", exc)
        return ReceiptRead(source="none", note=UNREADABLE_NOTE)
    payload = next((c.get("input") for c in resp.tool_calls if c.get("name") == TOOL_NAME), None)
    if payload is None and resp.text:
        try:
            payload = json.loads(resp.text)
        except ValueError:
            payload = None
    return parse(payload)


__all__ = ["ReceiptRead", "ReceiptRequest", "demo_read", "parse", "read_receipt"]
