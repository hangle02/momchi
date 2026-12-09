"""Đọc TỪNG MÓN trên hóa đơn siêu thị để chia tiền vào đúng Quỹ (spec chia hóa đơn).

Tách riêng với `app/receipt.py` (chỉ đọc tổng + một danh mục): tool + prompt mới, nên cassette eval
của tool cũ vẫn hợp lệ.

- Chỉ ĐỌC: không lưu ảnh, không đổi ví / Quỹ. Người dùng xem lại, đổi Quỹ từng món rồi mới bấm chia.
- AI chỉ đọc dòng hàng; code kiểm tra mọi số:
  - bỏ dòng sai (tên rỗng, số tiền ≤ 0 hoặc quá lớn), danh mục lạ / thu nhập → "khac";
  - giảm giá cả hóa đơn chia theo tỉ lệ từng món (số nguyên, phần dư lớn nhất) để tổng món = tổng;
  - lệch nhỏ (≤ max(2% tổng, 2.000đ)) thì bù vào món lớn nhất; thiếu nhiều thì thêm một dòng
    "Khoản chưa rõ"; món cộng lại vượt tổng nhiều → không tin được, trả `source="none"`.
- `LLM_PROVIDER=mock` (mặc định, không tốn tiền): một hóa đơn siêu thị mẫu, co giãn theo
  `expected_total` (số tiền khoản thanh toán) và nói rõ là bản demo.
"""

from __future__ import annotations

import json
import logging
from typing import Literal

from pydantic import BaseModel, Field

from app.config import get_settings
from app.llm.client import LLMClient
from app.models import RECEIPT_ITEM_NAME_MAX as NAME_MAX
from app.models import RECEIPT_ITEMS_MAX as MAX_ITEMS
from app.models import Category, ReceiptItem
from app.receipt import FORMATS, MAX_AMOUNT, MAX_IMAGE_BYTES
from app.rules.payment import vnd

log = logging.getLogger(__name__)

TOOL_NAME = "read_receipt_items"
UNKNOWN_ITEM = "Khoản chưa rõ"
GAP_MIN = 2_000  # lệch tối thiểu coi là "thiếu món" (VND)
GAP_PCT = 0.02  # hoặc 2% tổng tiền, lấy số lớn hơn

DEMO_MERCHANT = "Siêu thị (bản demo)"
DEMO_NOTE = ("Bản demo đang dùng AI giả lập nên Momchi điền một hóa đơn siêu thị mẫu. "
             "Bạn sửa lại từng món cho đúng hóa đơn của mình nha.")
UNREADABLE_NOTE = "Momchi chưa đọc rõ hóa đơn này, bạn chụp lại rõ hơn hoặc nhập tay giúp nha."
OVER_NOTE = ("Các món Momchi đọc được cộng lại nhiều hơn tổng tiền, chắc Momchi đọc nhầm. "
             "Bạn chụp lại rõ hơn giúp nha.")
READ_NOTE = "Momchi đọc từng món từ ảnh hóa đơn. Bạn xem lại trước khi chia nha."
GAP_NOTE = "Có {gap} Momchi chưa đọc ra món nào, Momchi để ở dòng \"Khoản chưa rõ\"."

SYSTEM = (
    "Bạn đọc ảnh hóa đơn siêu thị / cửa hàng ở Việt Nam và gọi tool read_receipt_items.\n"
    "- merchant: tên cửa hàng in trên hóa đơn (ngắn gọn).\n"
    "- items: MỖI dòng hàng đã mua là một phần tử, đúng thứ tự trên hóa đơn. Không gộp các dòng, "
    "không bỏ dòng nào.\n"
    "  - name: tên món ngắn gọn như in trên hóa đơn.\n"
    "  - amount: thành tiền của dòng SAU giảm giá của riêng dòng đó, đơn vị đồng, số nguyên "
    "(VD 45.000đ → 45000).\n"
    "  - category: danh mục phù hợp nhất của món (đồ ăn, sữa, rau thịt → an_uong; dầu gội, kem "
    "đánh răng, mỹ phẩm → cham_soc_ca_nhan; đồ gia dụng → mua_sam; không rõ → khac).\n"
    "- discount: giảm giá / voucher áp cho CẢ hóa đơn (không phải giảm của từng dòng), 0 nếu "
    "không có.\n"
    "- total: TỔNG TIỀN phải trả sau mọi giảm giá.\n"
    "- readable: false nếu ảnh không phải hóa đơn hoặc không đọc rõ các dòng hàng.\n"
    "Không đoán, không bịa món hay số tiền. Không chắc thì đặt readable=false."
)


class ReceiptItemsRequest(BaseModel):
    # Cùng giới hạn với /receipt: ảnh đã thu nhỏ ở trình duyệt (~200 KB).
    image_base64: str = Field(min_length=16, max_length=4_100_000)
    media_type: Literal["image/jpeg", "image/png", "image/webp"] = "image/jpeg"
    # Số tiền khoản thanh toán đang chia (nếu có): bản demo co giãn hóa đơn mẫu cho khớp.
    expected_total: int | None = Field(default=None, gt=0, le=MAX_AMOUNT)


class ReceiptItemsRead(BaseModel):
    merchant: str | None = None
    total: int | None = None
    items: list[ReceiptItem] = Field(default_factory=list)
    # ai = đọc bằng AI; demo = AI giả lập (hóa đơn mẫu); none = không đọc được.
    source: Literal["ai", "demo", "none"]
    note: str


def _tool() -> dict:
    cats = [c.value for c in Category if c != Category.INCOME]
    return {"toolSpec": {
        "name": TOOL_NAME,
        "description": "Các dòng hàng đọc được từ ảnh hóa đơn.",
        "inputSchema": {"json": {
            "type": "object", "required": ["readable", "items"],
            "properties": {
                "merchant": {"type": "string"},
                "total": {"type": "integer"},
                "discount": {"type": "integer"},
                "items": {"type": "array", "items": {
                    "type": "object", "required": ["name", "amount", "category"],
                    "properties": {
                        "name": {"type": "string"},
                        "amount": {"type": "integer"},
                        "category": {"type": "string", "enum": cats},
                    },
                }},
                "readable": {"type": "boolean"},
            },
        }},
    }}


# ---------- Tiện ích số học (dùng chung cho demo + kiểm tra) ----------


def _int(v) -> int | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return None


def clean_name(raw: object) -> str:
    return " ".join(str(raw).split())[:NAME_MAX].strip() if isinstance(raw, str) else ""


def _category(raw: object) -> Category:
    try:
        c = Category(raw)
    except ValueError:
        return Category.OTHER
    return Category.OTHER if c == Category.INCOME else c


def largest_remainder(weights: list[int], total: int) -> list[int]:
    """Chia `total` (số nguyên ≥ 0) theo tỉ lệ `weights` (> 0): phần nguyên + phần dư lớn nhất,
    tổng đúng bằng `total`."""
    s = sum(weights)
    if s <= 0:
        return [0] * len(weights)
    base = [w * total // s for w in weights]
    rest = total - sum(base)
    order = sorted(range(len(weights)), key=lambda i: (-(weights[i] * total % s), i))
    for i in order[:rest]:
        base[i] += 1
    return base


def scale_amounts(amounts: list[int], total: int) -> list[int]:
    """Co giãn `amounts` cho tổng = `total` (tròn nghìn / trăm khi `total` tròn); mỗi món ≥ 1 đơn vị
    khi đủ tiền."""
    unit = next((u for u in (1_000, 100) if total % u == 0 and total >= u * len(amounts)), 1)
    parts = largest_remainder(amounts, total // unit)
    # Món bị làm tròn về 0: lấy 1 đơn vị từ món lớn nhất (giữ tổng).
    for i, p in enumerate(parts):
        if p == 0:
            j = max(range(len(parts)), key=lambda k: parts[k])
            if parts[j] > 1:
                parts[j] -= 1
                parts[i] = 1
    return [p * unit for p in parts]


def gap_tolerance(total: int) -> int:
    return max(int(total * GAP_PCT), GAP_MIN)


# ---------- Demo ----------

DEMO_ITEMS: list[tuple[str, int, Category]] = [
    ("Rau củ", 45_000, Category.FOOD),
    ("Thịt heo", 98_000, Category.FOOD),
    ("Sữa tươi", 64_000, Category.FOOD),
    ("Trứng gà", 35_000, Category.FOOD),
    ("Bánh snack", 28_000, Category.FOOD),
    ("Dầu gội", 89_000, Category.PERSONAL_CARE),
    ("Kem đánh răng", 42_000, Category.PERSONAL_CARE),
    ("Nước rửa chén", 36_000, Category.SHOPPING),
    ("Giấy vệ sinh", 49_000, Category.PERSONAL_CARE),
]  # cộng lại 486.000đ


def demo_read(expected_total: int | None = None) -> ReceiptItemsRead:
    base = [a for _, a, _ in DEMO_ITEMS]
    total = sum(base)
    amounts = base
    if expected_total is not None and expected_total != total:
        n = len(DEMO_ITEMS) if expected_total >= len(DEMO_ITEMS) else expected_total
        amounts = scale_amounts(base[:n], expected_total)
        total = expected_total
    items = [ReceiptItem(name=name, amount=a, category=cat)
             for (name, _, cat), a in zip(DEMO_ITEMS, amounts, strict=False) if a > 0]
    return ReceiptItemsRead(merchant=DEMO_MERCHANT, total=total, items=items, source="demo",
                            note=DEMO_NOTE)


# ---------- Kiểm tra đầu ra AI ----------


def parse(payload: dict | None) -> ReceiptItemsRead:
    """Kiểm tra đầu ra của AI (xem docstring module). Luôn trả món cộng lại = `total`."""
    none = ReceiptItemsRead(source="none", note=UNREADABLE_NOTE)
    if not isinstance(payload, dict) or payload.get("readable") is False:
        return none
    raw_items = payload.get("items")
    if not isinstance(raw_items, list):
        return none
    items: list[ReceiptItem] = []
    for r in raw_items[:MAX_ITEMS]:
        if not isinstance(r, dict):
            continue
        name, amount = clean_name(r.get("name")), _int(r.get("amount"))
        if not name or amount is None or not 0 < amount <= MAX_AMOUNT:
            continue
        items.append(ReceiptItem(name=name, amount=amount, category=_category(r.get("category"))))
    if not items:
        return none

    discount = _int(payload.get("discount")) or 0
    if discount < 0:
        discount = 0
    if discount:
        s = sum(i.amount for i in items)
        if discount >= s:
            return none
        cuts = largest_remainder([i.amount for i in items], discount)
        items = [i.model_copy(update={"amount": i.amount - c})
                 for i, c in zip(items, cuts, strict=True) if i.amount - c > 0]

    s = sum(i.amount for i in items)
    total = _int(payload.get("total"))
    if total is None:
        total = s
    if not 0 < total <= MAX_AMOUNT:
        return none

    merchant = clean_name(payload.get("merchant")) or None
    note = READ_NOTE
    diff = total - s
    if abs(diff) <= gap_tolerance(total):
        if diff:  # làm tròn: bù vào món lớn nhất
            j = max(range(len(items)), key=lambda k: items[k].amount)
            if items[j].amount + diff <= 0:
                return none
            items[j] = items[j].model_copy(update={"amount": items[j].amount + diff})
    elif diff > 0:
        if len(items) >= MAX_ITEMS:
            items = items[:MAX_ITEMS - 1]
            diff = total - sum(i.amount for i in items)
        items.append(ReceiptItem(name=UNKNOWN_ITEM, amount=diff, category=Category.OTHER))
        note = f"{READ_NOTE} {GAP_NOTE.format(gap=vnd(diff))}"
    else:
        return ReceiptItemsRead(merchant=merchant, total=total, source="none", note=OVER_NOTE)
    return ReceiptItemsRead(merchant=merchant, total=total, items=items, source="ai", note=note)


def read_receipt_items(image: bytes, media_type: str, llm: LLMClient | None,
                       expected_total: int | None = None) -> ReceiptItemsRead:
    if get_settings().llm_provider == "mock":
        return demo_read(expected_total)
    if llm is None or len(image) > MAX_IMAGE_BYTES or media_type not in FORMATS:
        return ReceiptItemsRead(source="none", note=UNREADABLE_NOTE)
    messages = [{"role": "user", "content": [
        {"image": {"format": FORMATS[media_type], "source": {"bytes": image}}},
        {"text": "Đọc từng dòng hàng trên hóa đơn này."},
    ]}]
    try:
        resp = llm.converse(SYSTEM, messages, tools=[_tool()], max_tokens=2_000,
                            tool_choice=TOOL_NAME)
    except Exception as exc:  # noqa: BLE001 — hết lượt / lỗi mạng: chụp lại / nhập tay
        log.warning("read_receipt_items lỗi: %s", exc)
        return ReceiptItemsRead(source="none", note=UNREADABLE_NOTE)
    payload = next((c.get("input") for c in resp.tool_calls if c.get("name") == TOOL_NAME), None)
    if payload is None and resp.text:
        try:
            payload = json.loads(resp.text)
        except ValueError:
            payload = None
    return parse(payload)


__all__ = ["ReceiptItem", "ReceiptItemsRead", "ReceiptItemsRequest", "demo_read", "parse",
           "read_receipt_items", "scale_amounts"]
