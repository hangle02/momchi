"""Ghi / phát lại lượt gọi Converse cho eval (cassette): chạy lại check miễn phí, không cần mạng.

- Ghi (`inner` là client thật): mỗi request → khóa sha256 của (system, messages, tools,
  max_tokens, tool_choice) đã chuẩn hóa → `<root>/<khóa>.json` chứa nội dung trả về thô.
- Phát lại (`inner=None`): có file thì trả lời từ file (qua `clean_text` hiện tại, nên sửa bộ lọc
  chữ vẫn đo được), không có thì đếm `misses` và ném `CassetteMiss` (eval đánh dấu "no_cassette").

Đổi system prompt / tool spec / khối số liệu → khóa đổi → phải ghi lại (một lần chạy Bedrock).
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

from app.llm.client import LLMClient, LLMResponse, clean_text

ROOT = Path(__file__).resolve().parent / "cassettes"

# Giờ trong ngày đổi theo lúc chạy (routes._now): bỏ khỏi khóa, giữ phần ngày.
_TS_RE = re.compile(r"(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[+-]\d{2}:?\d{2}|Z)?")


class CassetteMiss(RuntimeError):
    """Phát lại mà không có cassette cho request này."""


def model_dir(model_id: str, root: Path = ROOT) -> Path:
    return root / re.sub(r"[^A-Za-z0-9._-]+", "_", model_id)


def request_key(system: str, messages: list[dict], tools: list[dict] | None,
                max_tokens: int | None, tool_choice: str | None) -> str:
    body = json.dumps({"system": system, "messages": messages, "tools": tools or [],
                       "max_tokens": max_tokens, "tool_choice": tool_choice},
                      ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(_TS_RE.sub(r"\1", body).encode("utf-8")).hexdigest()[:24]


def _last_user_text(messages: list[dict]) -> str:
    for m in reversed(messages):
        for b in m.get("content", []):
            if m.get("role") == "user" and "text" in b:
                return b["text"].split("\n[Số liệu", 1)[0][:200]
    return ""


class CassetteLLM:
    def __init__(self, root: Path, inner: LLMClient | None = None) -> None:
        self.root = root
        self.inner = inner
        self.hits = self.misses = self.writes = 0

    @property
    def replay(self) -> bool:
        return self.inner is None

    def converse(self, system, messages, tools=None, max_tokens=None,
                 tool_choice=None) -> LLMResponse:
        key = request_key(system, messages, tools, max_tokens, tool_choice)
        path = self.root / f"{key}.json"
        if self.inner is None:
            if not path.exists():
                self.misses += 1
                raise CassetteMiss(f"không có cassette {key}")
            self.hits += 1
            return _load(json.loads(path.read_text("utf-8")))
        resp = self.inner.converse(system, messages, tools=tools, max_tokens=max_tokens,
                                   tool_choice=tool_choice)
        self.root.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(_dump(resp, messages, tools, tool_choice), ensure_ascii=False,
                                   indent=1, default=str) + "\n", "utf-8")
        self.writes += 1
        return resp


def _dump(resp: LLMResponse, messages: list[dict], tools, tool_choice) -> dict[str, Any]:
    out: dict[str, Any] = {
        "about": {"last_user": _last_user_text(messages), "rounds": len(messages),
                  "tool_choice": tool_choice, "n_tools": len(tools or [])},
        "stop_reason": resp.stop_reason,
        "usage": {"in": resp.input_tokens, "out": resp.output_tokens,
                  "cache_read": resp.cache_read_tokens, "cache_write": resp.cache_write_tokens},
    }
    raw = (resp.raw or {}).get("output", {}).get("message", {}).get("content")
    if raw is not None:
        out["content"] = raw  # chữ thô (trước clean_text) + toolUse
    else:
        out["text"], out["tool_calls"] = resp.text, resp.tool_calls
    return out


def _load(data: dict[str, Any]) -> LLMResponse:
    if "content" in data:
        content = data["content"]
        text = clean_text("".join(b.get("text", "") for b in content))
        calls = [b["toolUse"] for b in content if "toolUse" in b]
    else:
        text, calls = data.get("text", ""), data.get("tool_calls", [])
    u = data.get("usage", {})
    return LLMResponse(text=text, tool_calls=calls, stop_reason=data.get("stop_reason", "end_turn"),
                       input_tokens=u.get("in", 0), output_tokens=u.get("out", 0),
                       cache_read_tokens=u.get("cache_read", 0),
                       cache_write_tokens=u.get("cache_write", 0))


__all__ = ["ROOT", "CassetteLLM", "CassetteMiss", "model_dir", "request_key"]
