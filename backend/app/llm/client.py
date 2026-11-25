"""Lớp trừu tượng gọi LLM.

- Dùng Bedrock **Converse API** để cùng một code chạy được với Claude và Amazon Nova.
- `MockLLM` dùng khi dev/test: không gọi mạng, không tốn tiền.
- Không bao giờ dùng token/tài khoản Kiro cho backend — Kiro chỉ dùng để viết code.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.config import get_settings


@dataclass
class LLMResponse:
    text: str
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    stop_reason: str = "end_turn"
    input_tokens: int = 0
    output_tokens: int = 0
    raw: dict[str, Any] | None = None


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
    def __init__(self, model_id: str, region: str, max_tokens: int) -> None:
        import boto3  # import muộn để test không cần AWS
        from botocore.config import Config

        # Lambda timeout 29s: timeout ngắn, không retry để lỗi rơi vào nhánh fallback của caller.
        cfg = Config(connect_timeout=CONNECT_TIMEOUT_S, read_timeout=READ_TIMEOUT_S,
                     retries={"max_attempts": 1, "mode": "standard"})
        self._client = boto3.client("bedrock-runtime", region_name=region, config=cfg)
        self._model_id = model_id
        self._max_tokens = max_tokens

    def converse(
        self, system, messages, tools=None, max_tokens=None, tool_choice=None
    ) -> LLMResponse:
        kwargs: dict[str, Any] = {
            "modelId": self._model_id,
            "system": [{"text": system}],
            "messages": messages,
            "inferenceConfig": {"maxTokens": max_tokens or self._max_tokens, "temperature": 0.2},
        }
        if tools:
            kwargs["toolConfig"] = {"tools": tools}
            if tool_choice:
                kwargs["toolConfig"]["toolChoice"] = {"tool": {"name": tool_choice}}
        resp = self._client.converse(**kwargs)

        content = resp["output"]["message"]["content"]
        text = "".join(block.get("text", "") for block in content)
        tool_calls = [block["toolUse"] for block in content if "toolUse" in block]
        usage = resp.get("usage", {})
        return LLMResponse(
            text=text,
            tool_calls=tool_calls,
            stop_reason=resp.get("stopReason", "end_turn"),
            input_tokens=usage.get("inputTokens", 0),
            output_tokens=usage.get("outputTokens", 0),
            raw=resp,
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


_client: LLMClient | None = None


def get_llm() -> LLMClient:
    global _client
    if _client is None:
        s = get_settings()
        if s.llm_provider == "bedrock":
            _client = BedrockLLM(s.bedrock_model_id, s.bedrock_region, s.llm_max_tokens)
        else:
            _client = MockLLM()
    return _client
