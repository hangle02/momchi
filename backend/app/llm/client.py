"""Lớp trừu tượng gọi LLM.

- Dùng định dạng **Converse API** của Bedrock để cùng một code chạy được với Claude và Amazon Nova.
- `GeminiLLM` (app/llm/gemini.py, `LLM_PROVIDER=gemini`) nhận cùng định dạng và đổi sang Gemini.
- `LocalLLM` (app/llm/local.py, `LLM_PROVIDER=local`) gọi llama-server tự host (API kiểu OpenAI),
  miễn phí nên không qua `GuardedLLM`. `FallbackLLM` bọc nó: local hỏng mạng thì gọi Gemini /
  Bedrock (`LOCAL_LLM_FALLBACK`, vẫn qua `GuardedLLM` để lượt trả tiền có trần).
- `MockLLM` dùng khi dev/test: không gọi mạng, không tốn tiền.
- Không bao giờ dùng token/tài khoản Kiro cho backend — Kiro chỉ dùng để viết code.
"""

from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import Callable
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Protocol

from app.config import get_settings

log = logging.getLogger(__name__)

VN_TZ = timezone(timedelta(hours=7))
GLOBAL_USAGE_ID = "__global__"  # id dành riêng trong store để đếm lượt LLM của mọi user
GUEST_USAGE_ID = "__guest__"  # đếm chung lượt LLM của mọi khách / tài khoản demo
# True khi request hiện tại không phải của tài khoản thật (đặt bởi CallerMiddleware, app.main).
# Mặc định False: eval / script ngoài request chỉ chịu giới hạn tổng.
GUEST_CALLER: ContextVar[bool] = ContextVar("llm_guest_caller", default=False)


class LLMLimitReached(RuntimeError):
    """Hết lượt LLM trong ngày: không gọi mạng."""


class LLMUnavailable(RuntimeError):
    """Không gọi được LLM (khóa AWS hết hạn / thiếu quyền / mạng). `reason`: auth | network."""

    def __init__(self, reason: str, detail: str = "") -> None:
        self.reason = reason
        super().__init__(f"{reason}: {detail}" if detail else reason)


# Mã lỗi AWS nghĩa là khóa hết hạn / sai / thiếu quyền: đọc lại khóa (~/.aws/credentials) một lần.
AUTH_ERROR_CODES = {"ExpiredToken", "ExpiredTokenException", "UnrecognizedClientException",
                    "InvalidClientTokenId", "InvalidSignatureException", "AccessDeniedException"}

# Lần gọi LLM gần nhất (cho /api/health): "unknown" khi chưa gọi lần nào.
AI_STATUS: dict[str, Any] = {"status": "unknown", "reason": None, "at": None}


def _mark(ok: bool, reason: str | None = None) -> None:
    AI_STATUS.update(status="ok" if ok else "down", reason=reason,
                     at=datetime.now(VN_TZ).isoformat(timespec="seconds"))


def _error_code(exc: Exception) -> str | None:
    if type(exc).__name__ in ("NoCredentialsError", "PartialCredentialsError",
                              "CredentialRetrievalError"):
        return "NoCredentials"
    return getattr(exc, "response", {}).get("Error", {}).get("Code")


_THINKING_RE = re.compile(r"<thinking>.*?(?:</thinking>|$)", re.DOTALL | re.IGNORECASE)
_RESPONSE_RE = re.compile(r"</?(?:response|thinking)>", re.IGNORECASE)  # cả thẻ lẻ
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
        from botocore.config import Config

        # Lambda timeout 29s: timeout ngắn, không retry để lỗi rơi vào nhánh fallback của caller.
        self._cfg = Config(connect_timeout=CONNECT_TIMEOUT_S, read_timeout=READ_TIMEOUT_S,
                           retries={"max_attempts": 1, "mode": "standard"})
        self._region = region
        self._client = self._connect()
        self._model_id = model_id
        self._max_tokens = max_tokens
        self._prompt_cache = prompt_cache

    def _connect(self) -> Any:
        """Client mới với khóa đọc lại từ đầu (Session mới): khóa tạm thời hết hạn sau khoảng
        1 giờ, dán khóa mới vào ~/.aws/credentials là dùng được, không phải khởi động lại."""
        import boto3

        boto3.DEFAULT_SESSION = None  # session mặc định giữ khóa cũ: bỏ để boto3 đọc lại
        return boto3.client("bedrock-runtime", region_name=self._region, config=self._cfg)

    def _call(self, kwargs: dict[str, Any]) -> dict[str, Any]:
        """Gọi Converse; lỗi khóa thì kết nối lại một lần rồi thử lại. Vẫn lỗi → LLMUnavailable."""
        try:
            return self._client.converse(**kwargs)
        except Exception as exc:
            code = _error_code(exc)
            if code not in AUTH_ERROR_CODES and code != "NoCredentials":
                raise
            log.warning("Bedrock từ chối khóa (%s), đọc lại khóa và thử lại một lần", code)
            self._client = self._connect()
            try:
                return self._client.converse(**kwargs)
            except Exception as exc2:
                code2 = _error_code(exc2) or type(exc2).__name__
                if code2 in AUTH_ERROR_CODES or code2 == "NoCredentials":
                    _mark(False, f"auth:{code2}")
                    raise LLMUnavailable("auth", code2) from exc2
                raise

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
            try:
                resp = self._call(self._kwargs(system, messages, tools, max_tokens, tool_choice))
            except LLMUnavailable:
                raise
            except Exception as exc:
                code = _error_code(exc)
                if not (self._prompt_cache and code == "ValidationException"):
                    raise
                # Model này không nhận cachePoint: tắt hẳn cho instance, gọi lại một lần.
                log.warning("Bedrock từ chối cachePoint, tắt prompt caching: %s", exc)
                self._prompt_cache = False
                resp = self._call(self._kwargs(system, messages, tools, max_tokens, tool_choice))
        except LLMUnavailable:
            raise
        except Exception as exc:
            _mark(False, f"error:{_error_code(exc) or type(exc).__name__}")
            raise
        _mark(True)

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


def _store_counter(
    usage_id: str = GLOBAL_USAGE_ID,
) -> tuple[Callable[[date], int], Callable[[date], None]]:
    """Bộ đếm lượt LLM `usage_id` trong store (memory/DynamoDB, ADD nguyên tử)."""
    from app.store import get_store  # import muộn: store → models, tránh vòng import

    def count(day: date) -> int:
        return get_store().llm_calls(usage_id, day)

    def add(day: date) -> None:
        get_store().add_llm_calls(usage_id, day, 1)

    return count, add


class GuardedLLM:
    """Giới hạn tổng số lần gọi LLM mỗi ngày (thật, giờ VN) cho MỌI user/phiên.

    Giới hạn theo user (`<persona>:<session>`) không đủ vì phiên do trình duyệt tự đặt. Hết lượt →
    `LLMLimitReached`; mọi nơi gọi LLM đều đã bắt lỗi và dùng từ khóa / kế hoạch mẫu / câu mẫu.
    Tăng trước rồi mới kiểm tra để nhiều Lambda song song không cùng lọt qua lượt cuối.

    `guest_limit`: trần riêng cho mọi request của khách / demo (`GUEST_CALLER`), kiểm tra trước
    trần tổng. Khách vô danh đổi X-Demo-Session để lách giới hạn theo user vẫn chỉ dùng hết phần
    của khách; phần còn lại giữ cho tài khoản thật. None = không có trần riêng.
    """

    def __init__(self, inner: LLMClient, limit: int,
                 counter: tuple[Callable[[date], int], Callable[[date], None]] | None = None,
                 today: Callable[[], date] | None = None, guest_limit: int | None = None,
                 guest_counter: tuple[Callable[[date], int], Callable[[date], None]] | None = None,
                 ) -> None:
        self.inner = inner
        self.limit = limit
        self.guest_limit = guest_limit
        self._count, self._add = counter or _store_counter()
        self._guest_count, self._guest_add = guest_counter or _store_counter(GUEST_USAGE_ID)
        self._today = today or (lambda: datetime.now(VN_TZ).date())

    def converse(self, *args: Any, **kwargs: Any) -> LLMResponse:
        day = self._today()
        if self.guest_limit is not None and GUEST_CALLER.get():
            self._guest_add(day)
            guest_used = self._guest_count(day)
            if guest_used > self.guest_limit:
                log.warning("LLM guest limit reached: %s/%s on %s", guest_used,
                            self.guest_limit, day)
                raise LLMLimitReached("Hết lượt LLM dành cho khách trong ngày")
        self._add(day)
        used = self._count(day)
        if used > self.limit:
            log.warning("LLM global limit reached: %s/%s on %s", used, self.limit, day)
            raise LLMLimitReached("Hết lượt LLM của hệ thống trong ngày")
        return self.inner.converse(*args, **kwargs)


class FallbackLLM:
    """Gọi `primary`; hỏng thì gọi `secondary`. Primary mất mạng (LLMUnavailable "network") thì
    trong `cooldown_s` giây kế tiếp đi thẳng sang secondary, khỏi chờ thêm một lần timeout.
    `LLMLimitReached` không bị nuốt: hết lượt là hết. `secondary=None`: ném lại lỗi của primary."""

    def __init__(self, primary: LLMClient, secondary: LLMClient | None,
                 cooldown_s: float = 60, clock: Callable[[], float] = time.monotonic) -> None:
        self.primary = primary
        self.secondary = secondary
        self.cooldown_s = cooldown_s
        self._clock = clock
        self._down_at: float | None = None

    def converse(self, *args: Any, **kwargs: Any) -> LLMResponse:
        if (self.secondary is not None and self._down_at is not None
                and self._clock() - self._down_at < self.cooldown_s):
            return self.secondary.converse(*args, **kwargs)
        try:
            resp = self.primary.converse(*args, **kwargs)
        except LLMLimitReached:
            raise
        except Exception as exc:
            if isinstance(exc, LLMUnavailable) and exc.reason == "network":
                self._down_at = self._clock()
            if self.secondary is None:
                raise
            log.warning("LLM chính lỗi (%s: %s), chuyển sang LLM dự phòng",
                        type(exc).__name__, exc)
            return self.secondary.converse(*args, **kwargs)
        self._down_at = None
        return resp


_client: LLMClient | None = None


def _bedrock_llm(s: Any) -> LLMClient:
    return GuardedLLM(
        BedrockLLM(s.bedrock_model_id, s.bedrock_region, s.llm_max_tokens,
                   prompt_cache=s.llm_prompt_cache),
        s.llm_global_daily_limit, guest_limit=s.llm_guest_daily_limit)


def _gemini_llm(s: Any) -> LLMClient:
    from app.llm.gemini import GeminiLLM  # import muộn: gemini → client

    return GuardedLLM(
        GeminiLLM(s.gemini_api_key, s.gemini_model, s.llm_max_tokens,
                  thinking_level=s.gemini_thinking_level,
                  min_output_tokens=s.gemini_min_output_tokens),
        s.llm_global_daily_limit, guest_limit=s.llm_guest_daily_limit)


def _local_llm(s: Any) -> LLMClient:
    from app.llm.local import LocalLLM  # import muộn: local → client

    local = LocalLLM(s.local_llm_base_url, s.local_llm_model, s.llm_max_tokens,
                     api_key=s.local_llm_api_key, timeout_s=s.local_llm_timeout_s)
    # Local miễn phí: không GuardedLLM. Dự phòng trả tiền thì đã có GuardedLLM bên trong.
    if s.local_llm_fallback == "gemini":
        return FallbackLLM(local, _gemini_llm(s))
    if s.local_llm_fallback == "bedrock":
        return FallbackLLM(local, _bedrock_llm(s))
    return local


def get_llm() -> LLMClient:
    global _client
    if _client is None:
        s = get_settings()
        if s.llm_provider == "bedrock":
            _client = _bedrock_llm(s)
        elif s.llm_provider == "gemini":
            _client = _gemini_llm(s)
        elif s.llm_provider == "local":
            _client = _local_llm(s)
        else:
            _client = MockLLM()
    from app.llm import trace  # import muộn: trace → client

    return trace.TracedLLM(_client) if trace.active() else _client
