"""LLM phân loại theo lô cho khoản chi lạ khi trừ đúng Quỹ (spec payment-routing, R3).

- Chỉ gửi giao dịch mà từ khóa không nhận ra (`classify` trả confidence = 0), chưa có category và
  không khớp `RoutingOverride` nào. Gộp theo merchant: mỗi merchant một dòng trong lô.
- Gọi qua `get_llm()` và dùng lại `analyzer.categorize.llm_classify` (tool schema, Pydantic,
  retry ≤ 2 lần). Test dùng `MockLLM`.
- Cache theo merchant (lowercase) trong process: LLM trả danh mục → nhớ; output hỏng hết lượt →
  nhớ là `khac` (không gọi lại tốn tiền); lỗi gọi LLM → không cache, lần sau thử lại.
- Kết quả có độ tin cậy `LLM_CONFIDENCE` (đủ để tự trừ, có nút "Đổi Quỹ"); `khac` giữ 0.0 nên
  Momchi vẫn hỏi user.
"""

from __future__ import annotations

import logging

from app.analyzer.categorize import llm_classify
from app.llm.client import LLMClient, get_llm
from app.models import Category, Direction, RoutingOverride, Transaction
from app.rules.routing import LLM_CONFIDENCE, classify, find_override

log = logging.getLogger(__name__)

# merchant (lowercase) -> danh mục
_CACHE: dict[str, Category] = {}


def clear_cache() -> None:
    _CACHE.clear()


def _key(tx: Transaction) -> str:
    return tx.merchant.strip().lower()


def _needs_llm(tx: Transaction, overrides: list[RoutingOverride]) -> bool:
    return (tx.direction == Direction.OUT and tx.category is None
            and find_override(tx, overrides) is None and classify(tx)[1] == 0.0)


def _result(category: Category) -> tuple[Category, float]:
    return category, (LLM_CONFIDENCE if category != Category.OTHER else 0.0)


def classify_unknown(
    txs: list[Transaction],
    overrides: list[RoutingOverride] | None = None,
    llm: LLMClient | None = None,
) -> dict[str, tuple[Category, float]]:
    """tx_id -> (danh mục, độ tin cậy) cho các giao dịch cần LLM. Giao dịch không cần LLM (hoặc
    LLM lỗi) không có trong kết quả: dùng `classify` như cũ."""
    overrides = overrides or []
    unknown = [t for t in txs if _needs_llm(t, overrides)]
    if not unknown:
        return {}

    todo: dict[str, list[Transaction]] = {}
    for t in unknown:
        if _key(t) not in _CACHE:
            todo.setdefault(_key(t), []).append(t)
    if todo:
        try:
            client = llm or get_llm()
        except Exception as exc:  # noqa: BLE001 — VD thiếu quyền Bedrock lúc khởi tạo client
            log.warning("Không khởi tạo được LLM, dùng từ khóa: %s", exc)
            client = None
        if client is not None:
            # llm_classify nhận nhóm theo (merchant, mô tả): lấy mô tả của giao dịch đầu tiên.
            groups = {(g[0].merchant, g[0].raw_desc): g for g in todo.values()}
            got = llm_classify(groups, client)
            if got is not None:  # None = lỗi gọi LLM: không cache
                for (merchant, desc), group in groups.items():
                    _CACHE[_key(group[0])] = got.get((merchant, desc), Category.OTHER)

    return {t.id: _result(_CACHE[_key(t)]) for t in unknown if _key(t) in _CACHE}


__all__ = ["classify_unknown", "clear_cache"]
