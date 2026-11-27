"""Lớp trừu tượng gọi LLM.

- Dùng Bedrock **Converse API** để cùng một code chạy được với Claude và Amazon Nova.
- `MockLLM` dùng khi dev/test: không gọi mạng, không tốn tiền.
- Không bao giờ dùng token/tài khoản Kiro cho backend — Kiro chỉ dùng để viết code.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Protocol

from app.config import get_settings

log = logging.getLogger(__name__)

VN_TZ = timezone(timedelta(hours=7))
GLOBAL_USAGE_ID = "__global__"  # id dành riêng trong store để đếm lượt LLM của mọi user


class LLMLimitReached(RuntimeError):
    """Hết lượt LLM trong ngày: không gọi mạng."""


_THINKING_RE = re.compile(r"<thinking>.*?(?:</thinking>|$)", re.DOTALL | re.IGNORECASE)
_RESPONSE_RE = re.compile(r"</?response>", re.IGNORECASE)
# UI không dùng emoji, nhưng tên Quỹ trong kết quả tool có emoji và model hay chép lại.
_EMOJI_RE = re.compile(
    "[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF️‍]")


def clean_text(text: str) -> str:
    """Bỏ phần suy nghĩ nội bộ mà một số model (Nova) viết ra: <thinking>…</thinking> (cả khi
    thiếu thẻ đóng), gỡ thẻ <response>, bỏ emoji. Người dùng chỉ thấy câu trả lời."""
    if "<" in text:
        text = _RESPONSE_RE.sub("", _THINKING_RE.sub("", text))
    if _EMOJI_RE.search(text):
        text = re.sub(r"[ \t]{2,}", " ", _EMOJI_RE.sub("", text))
        text = re.sub(r" +([.,!?])", r"\1", text)
    return text.strip()


@dataclass
class LLMResponse:
    text: str
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    stop_reason: str = "end_turn"
    input_tokens: int = 0
    output_tokens: int = 0
    raw: dict[str, Any] | None = None
    cache_read_tokens: int = 0  # Bedrock prompt caching (cacheReadInputTokens)
    cache_write_tokens: int = 0  # cacheWriteInputTokens


class LLMClient(Protocol):
    def converse(
        self,
        system: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        max_tokens: int | None = None,
        tool_choice: str | None = None,
    ) -> LLMResponse:
        """`tool_choice`: tên tool bắt buộc phải gọi (ép output có cấu trúc)."""
        ...


CONNECT_TIMEOUT_S = 3
READ_TIMEOUT_S = 15


class BedrockLLM:
    def __init__(self, model_id: str, region: str, max_tokens: int,
                 prompt_cache: bool = False) -> None:
        import boto3  # import muộn để test không cần AWS
        from botocore.config import Config

        # Lambda timeout 29s: timeout ngắn, không retry để lỗi rơi vào nhánh fallback của caller.
        cfg = Config(connect_timeout=CONNECT_TIMEOUT_S, read_timeout=READ_TIMEOUT_S,
                     retries={"max_attempts": 1, "mode": "standard"})
        self._client = boto3.client("bedrock-runtime", region_name=region, config=cfg)
        self._model_id = model_id
        self._max_tokens = max_tokens
        self._prompt_cache = prompt_cache

    def _kwargs(self, system, messages, tools, max_tokens, tool_choice) -> dict[str, Any]:
        # Prompt caching: system prompt + tool schema giống nhau giữa mọi user → đặt cachePoint
        # sau chúng để lượt sau (trong ~5 phút) chỉ trả ~10% giá phần này. Model không hỗ trợ /
        # prefix quá ngắn thì Bedrock bỏ qua hoặc báo ValidationException (xem converse).
        cache = [{"cachePoint": {"type": "default"}}] if self._prompt_cache else []
        kwargs: dict[str, Any] = {
            "modelId": self._model_id,
            "system": [{"text": system}, *cache],
            "messages": messages,
            "inferenceConfig": {"maxTokens": max_tokens or self._max_tokens, "temperature": 0.2},
        }
        if tools:
            # Nova nhận cachePoint ở system nhưng báo lỗi nếu nằm trong toolConfig.tools.
            tool_cache = [] if "nova" in self._model_id else cache
            kwargs["toolConfig"] = {"tools": [*tools, *tool_cache]}
            if tool_choice:
                kwargs["toolConfig"]["toolChoice"] = {"tool": {"name": tool_choice}}
        return kwargs

    def converse(
        self, system, messages, tools=None, max_tokens=None, tool_choice=None
    ) -> LLMResponse:
        try:
            resp = self._client.converse(
                **self._kwargs(system, messages, tools, max_tokens, tool_choice))
        except Exception as exc:
            code = getattr(exc, "response", {}).get("Error", {}).get("Code")
            if not (self._prompt_cache and code == "ValidationException"):
                raise
            # Model này không nhận cachePoint: tắt hẳn cho instance, gọi lại một lần.
            log.warning("Bedrock từ chối cachePoint, tắt prompt caching: %s", exc)
            self._prompt_cache = False
            resp = self._client.converse(
                **self._kwargs(system, messages, tools, max_tokens, tool_choice))

        content = resp["output"]["message"]["content"]
        text = clean_text("".join(block.get("text", "") for block in content))
        tool_calls = [block["toolUse"] for block in content if "toolUse" in block]
        usage = resp.get("usage", {})
        return LLMResponse(
            text=text,
            tool_calls=tool_calls,
            stop_reason=resp.get("stopReason", "end_turn"),
            input_tokens=usage.get("inputTokens", 0),
            output_tokens=usage.get("outputTokens", 0),
            raw=resp,
            cache_read_tokens=usage.get("cacheReadInputTokens", 0),
            cache_write_tokens=usage.get("cacheWriteInputTokens", 0),
        )


class MockLLM:
    """Trả lời cố định / theo kịch bản. Dùng `queue` để test các nhánh retry, tool use."""

    def __init__(self, queue: list[LLMResponse] | None = None) -> None:
        self.queue = list(queue or [])
        self.calls: list[dict[str, Any]] = []

    def converse(
        self, system, messages, tools=None, max_tokens=None, tool_choice=None
    ) -> LLMResponse:
        self.calls.append({"system": system, "messages": messages, "tools": tools,
                           "tool_choice": tool_choice})
        if self.queue:
            return self.queue.pop(0)
        return LLMResponse(text=json.dumps({"mock": True, "note": "LLM_PROVIDER=mock"}))


def _store_counter() -> tuple[Callable[[date], int], Callable[[date], None]]:
    """Bộ đếm lượt LLM toàn hệ thống trong store (memory/DynamoDB, ADD nguyên tử)."""
    from app.store import get_store  # import muộn: store → models, tránh vòng import

    def count(day: date) -> int:
        return get_store().llm_calls(GLOBAL_USAGE_ID, day)

    def add(day: date) -> None:
        get_store().add_llm_calls(GLOBAL_USAGE_ID, day, 1)

    return count, add


class GuardedLLM:
    """Giới hạn tổng số lần gọi LLM mỗi ngày (thật, giờ VN) cho MỌI user/phiên.

    Giới hạn theo user (`<persona>:<session>`) không đủ vì phiên do trình duyệt tự đặt. Hết lượt →
    `LLMLimitReached`; mọi nơi gọi LLM đều đã bắt lỗi và dùng từ khóa / kế hoạch mẫu / câu mẫu.
    Tăng trước rồi mới kiểm tra để nhiều Lambda song song không cùng lọt qua lượt cuối.
    """

    def __init__(self, inner: LLMClient, limit: int,
                 counter: tuple[Callable[[date], int], Callable[[date], None]] | None = None,
                 today: Callable[[], date] | None = None) -> None:
        self.inner = inner
        self.limit = limit
        self._count, self._add = counter or _store_counter()
        self._today = today or (lambda: datetime.now(VN_TZ).date())

    def converse(self, *args: Any, **kwargs: Any) -> LLMResponse:
        day = self._today()
        self._add(day)
        used = self._count(day)
        if used > self.limit:
            log.warning("LLM global limit reached: %s/%s on %s", used, self.limit, day)
            raise LLMLimitReached("Hết lượt LLM của hệ thống trong ngày")
        return self.inner.converse(*args, **kwargs)


_client: LLMClient | None = None


def get_llm() -> LLMClient:
    global _client
    if _client is None:
        s = get_settings()
        if s.llm_provider == "bedrock":
            _client = GuardedLLM(
                BedrockLLM(s.bedrock_model_id, s.bedrock_region, s.llm_max_tokens,
                           prompt_cache=s.llm_prompt_cache),
                s.llm_global_daily_limit)
        else:
            _client = MockLLM()
    from app.llm import trace  # import muộn: trace → client

    return trace.TracedLLM(_client) if trace.active() else _client
