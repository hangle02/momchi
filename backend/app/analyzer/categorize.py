"""Phân loại giao dịch: từ khóa (routing.classify) → lô LLM cho giao dịch lạ.

- Khoản thu: `thu_nhap`, trừ tiền bạn bè trả lại → `chuyen_tien` (không tính là thu nhập).
- Khoản chi: `classify()`; nhóm `confidence < 0.7` theo (merchant, mô tả) gửi LLM **một lần**,
  chỉ gửi tóm tắt (merchant, mô tả, số lần, số tiền trung vị). Output ép bằng tool `inputSchema`,
  parse bằng Pydantic; lỗi → gửi lại kèm lỗi (≤ 2 lần) → giữ kết quả từ khóa.
"""

from __future__ import annotations

import json
import logging
from collections import Counter, defaultdict
from statistics import median

from pydantic import BaseModel, ValidationError

from app.analyzer.text import norm
from app.llm.client import LLMClient, LLMResponse, get_llm
from app.models import Category, Direction, Transaction
from app.rules.routing import CONFIRM_THRESHOLD, classify

log = logging.getLogger(__name__)

MAX_RETRIES = 2
MAX_BATCH = 60  # số nhóm (merchant, mô tả) tối đa mỗi lần gọi
REFUND_KEYWORDS = ("tra tien", "tra lai", "gui lai", "hoan tien")

Key = tuple[str, str]
# (merchant, mô tả) -> (category, do LLM phân loại?). LLM lỗi thì nhớ luôn kết quả từ khóa để không
# gọi lại (tốn tiền) mỗi request. Dùng chung trong process: persona demo có cùng merchant.
_CACHE: dict[Key, tuple[Category, bool]] = {}


def clear_cache() -> None:
    _CACHE.clear()


class LLMItem(BaseModel):
    key: int
    category: Category


class LLMBatch(BaseModel):
    items: list[LLMItem]


TOOL_NAME = "classify_transactions"
SYSTEM_PROMPT = (
    "Bạn là Momchi, trợ lý tài chính cá nhân trên Quỹ MoMo. Nhiệm vụ: phân loại các khoản CHI "
    "vào đúng một danh mục. Chỉ dựa vào merchant và mô tả được cung cấp, không bịa thêm. "
    "Không tư vấn đầu tư, không gợi ý vay. Trả kết quả bằng tool "
    f"`{TOOL_NAME}`, đúng schema, mỗi `key` một lần. Không dùng danh mục `thu_nhap`. "
    "Không chắc thì chọn `khac`."
)


def _tool() -> dict:
    # Schema viết phẳng (không $defs/$ref): Nova hay trả sai khi schema lồng tham chiếu.
    cats = [c.value for c in Category if c != Category.INCOME]
    return {"toolSpec": {
        "name": TOOL_NAME,
        "description": "Gán danh mục cho từng nhóm giao dịch theo key.",
        "inputSchema": {"json": {
            "type": "object", "required": ["items"],
            "properties": {"items": {"type": "array", "items": {
                "type": "object", "required": ["key", "category"],
                "properties": {"key": {"type": "integer"},
                               "category": {"type": "string", "enum": cats}},
            }}},
        }},
    }}


def _parse(resp: LLMResponse, keys: int) -> LLMBatch:
    payload = next((c.get("input") for c in resp.tool_calls if c.get("name") == TOOL_NAME), None)
    if payload is None:
        payload = json.loads(resp.text)  # một số model trả JSON trong text
    batch = LLMBatch.model_validate(payload)
    bad = [i.key for i in batch.items if not 0 <= i.key < keys]
    if bad:
        raise ValueError(f"key không tồn tại: {bad}")
    if any(i.category == Category.INCOME for i in batch.items):
        raise ValueError("không dùng thu_nhap cho khoản chi")
    return batch


def llm_classify(
    groups: dict[Key, list[Transaction]], llm: LLMClient
) -> dict[Key, Category] | None:
    """Phân loại một lô nhóm giao dịch lạ.

    Output hỏng hết lượt → {} (giữ kết quả từ khóa, được cache). Lỗi gọi LLM (Bedrock throttling,
    timeout, thiếu quyền…) → None: dùng từ khóa cho request này nhưng KHÔNG cache, để lần sau thử
    lại; không retry để không ăn hết 29s của Lambda.
    """
    keys = list(groups)
    rows = [{"key": i, "merchant": m, "desc": d, "count": len(groups[(m, d)]),
             "median_amount": round(median(t.amount for t in groups[(m, d)]))}
            for i, (m, d) in enumerate(keys)]
    prompt = (
        f"Danh mục hợp lệ: {[c.value for c in Category if c != Category.INCOME]}.\n"
        f"Các nhóm giao dịch cần phân loại (JSON):\n{json.dumps(rows, ensure_ascii=False)}"
    )
    error = ""
    for _ in range(1 + MAX_RETRIES):
        text = prompt if not error else f"{prompt}\n\nLần trước bị lỗi: {error}. Hãy gửi lại."
        try:
            resp = llm.converse(SYSTEM_PROMPT, [{"role": "user", "content": [{"text": text}]}],
                                tools=[_tool()], tool_choice=TOOL_NAME)
        except Exception as exc:  # noqa: BLE001 — mọi lỗi transport đều quay về từ khóa
            log.warning("llm_classify lỗi gọi LLM, dùng từ khóa: %s", exc)
            return None
        log.info("llm_classify tokens in=%s out=%s", resp.input_tokens, resp.output_tokens)
        try:
            batch = _parse(resp, len(keys))
        except (ValidationError, ValueError) as exc:  # JSONDecodeError là ValueError
            error = str(exc)[:500]
            continue
        return {keys[i.key]: i.category for i in batch.items}
    log.warning("llm_classify thất bại sau %s lần, giữ kết quả từ khóa", 1 + MAX_RETRIES)
    return {}


def categorize(
    txs: list[Transaction], refund_ids: set[str] = frozenset(), llm: LLMClient | None = None,
    allow_llm: bool = True,
) -> tuple[list[Transaction], set[str]]:
    """Bản sao giao dịch đã gán `category` (giao dịch đã có category thì giữ nguyên), kèm tập id
    giao dịch vẫn chưa chắc danh mục (từ khóa < 0.7 và LLM không phân loại được).
    `allow_llm=False`: chỉ từ khóa + kết quả LLM đã cache, không gọi LLM (VD khối số liệu chat)."""
    senders = Counter(t.merchant for t in txs if t.direction == Direction.IN)
    result: dict[str, Category] = {}
    unknown: dict[Key, list[Transaction]] = defaultdict(list)
    for t in txs:
        if t.category is not None:
            result[t.id] = t.category
        elif t.direction == Direction.IN:
            refund = t.id in refund_ids or (
                senders[t.merchant] == 1 and any(k in norm(t.raw_desc) for k in REFUND_KEYWORDS))
            result[t.id] = Category.TRANSFER if refund else Category.INCOME
        else:
            category, confidence = classify(t)
            result[t.id] = category
            if confidence < CONFIRM_THRESHOLD:
                unknown[(t.merchant, t.raw_desc)].append(t)

    todo = {k: v for k, v in unknown.items() if k not in _CACHE} if allow_llm else {}
    if todo:
        try:
            client = llm or get_llm()
        except Exception as exc:  # noqa: BLE001 — VD thiếu quyền Bedrock lúc khởi tạo client
            log.warning("Không khởi tạo được LLM, dùng từ khóa: %s", exc)
            client = None
        items = list(todo.items())
        for i in range(0, len(items), MAX_BATCH):
            chunk = dict(items[i:i + MAX_BATCH])
            got = llm_classify(chunk, client) if client is not None else None
            if got is None:  # lỗi transport: dùng từ khóa, không cache để lần sau thử lại
                continue
            _CACHE.update({k: (got[k], True) if k in got else (result[g[0].id], False)
                           for k, g in chunk.items()})
    uncertain: set[str] = set()
    for key, group in unknown.items():
        # Không có trong cache (LLM lỗi transport): dùng kết quả từ khóa, đánh dấu chưa chắc.
        category, from_llm = _CACHE.get(key, (result[group[0].id], False))
        for t in group:
            result[t.id] = category
            if not from_llm:
                uncertain.add(t.id)
    return [t.model_copy(update={"category": result[t.id]}) for t in txs], uncertain
