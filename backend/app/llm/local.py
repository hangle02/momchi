"""Gọi model tự host (llama.cpp `llama-server --jinja`) qua API tương thích OpenAI, nhận/trả đúng
định dạng Converse.

Mọi nơi gọi LLM viết message và tool theo Converse của Bedrock (`toolSpec`, `toolUse`,
`toolResult`, `image`). Lớp này đổi qua lại để các nơi đó không phải sửa gì:

- `toolSpec.inputSchema.json` → `tools[].function.parameters`: bung `$ref`/`$defs`, bỏ
  `discriminator`, phần còn lại giữ nguyên (llama-server tự đổi schema thành grammar).
- `toolUse` → `tool_calls` của assistant (`arguments` là chuỗi JSON); mỗi `toolResult` thành một
  message `role: tool` riêng, ghép bằng `tool_call_id`.
- Ép gọi tool (`tool_choice`): chỉ gửi đúng tool đó kèm `tool_choice: "required"` (llama-server
  không ổn định với dạng chỉ tên hàm).
- Phần đầu request (system, tools) giữ nguyên byte giữa các lượt, kèm `cache_prompt` để
  llama-server tái dùng KV cache của phần tiền tố.

Gọi local không tốn tiền nên không bọc `GuardedLLM`. Không có SDK: một endpoint, urllib.
"""

from __future__ import annotations

import base64
import json
import logging
import re
import urllib.error
import urllib.request
from typing import Any

from app.llm.client import LLMResponse, LLMUnavailable, _mark, clean_text

log = logging.getLogger(__name__)

# Token đặc biệt của chat template còn sót trong câu trả lời (VD "<|turn>", "<end_of_turn>").
# Token đặc biệt lọt ra chữ: dạng <|x|> và dạng Gemma 4 chỉ có | mở đầu (<|tool_response>).
_SPECIAL_RE = re.compile(r"<\|[^|<>\s]{1,40}\|?>|<start_of_turn>|<end_of_turn>")
_REF_KEYS_SCHEMA_MAP = ("properties", "$defs", "definitions", "patternProperties")
_REF_KEYS_SCHEMA = ("items", "additionalProperties", "not", "if", "then", "else")
_REF_KEYS_SCHEMA_LIST = ("anyOf", "oneOf", "allOf", "prefixItems")


class LocalLLMError(RuntimeError):
    """Server local trả lỗi (không phải khóa / mạng): nơi gọi bắt Exception và rơi về fallback."""


def to_openai_schema(schema: dict[str, Any] | None) -> dict[str, Any]:
    """JSON Schema (Pydantic) → JSON Schema cho `parameters`: bung `$ref`, bỏ `discriminator`."""
    if not schema:
        return {"type": "object", "properties": {}}
    defs = schema.get("$defs", {}) | schema.get("definitions", {})

    def conv(node: Any, seen: frozenset[str]) -> Any:
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            name = str(node["$ref"]).rsplit("/", 1)[-1]
            if name in seen or name not in defs:  # đệ quy / ref lạ: để object trống
                return {"type": "object"}
            merged = {**defs[name], **{k: v for k, v in node.items() if k != "$ref"}}
            return conv(merged, seen | {name})
        out: dict[str, Any] = {}
        for k, v in node.items():
            if k == "discriminator":
                continue
            if k in _REF_KEYS_SCHEMA_MAP and isinstance(v, dict):
                out[k] = {name: conv(sub, seen) for name, sub in v.items()}
            elif k in _REF_KEYS_SCHEMA:
                out[k] = conv(v, seen)
            elif k in _REF_KEYS_SCHEMA_LIST and isinstance(v, list):
                out[k] = [conv(x, seen) for x in v]
            else:
                out[k] = v
        return out

    out = conv({k: v for k, v in schema.items() if k not in ("$defs", "definitions")},
               frozenset())
    if out.get("type", "object") == "object" and "properties" not in out:
        out["properties"] = {}
    out.setdefault("type", "object")
    return out


def to_openai_tools(tools: list[dict[str, Any]] | None,
                    tool_choice: str | None = None) -> tuple[list[dict[str, Any]], str | None]:
    """Tool Converse → (`tools`, `tool_choice`) của OpenAI. Ép tool: chỉ gửi nó + "required"."""
    specs = [t["toolSpec"] for t in (tools or []) if "toolSpec" in t]
    if tool_choice:
        forced = [s for s in specs if s.get("name") == tool_choice]
        specs = forced or specs
    out = [{"type": "function",
            "function": {"name": s["name"], "description": s.get("description", ""),
                         "parameters": to_openai_schema(s.get("inputSchema", {}).get("json"))}}
           for s in specs]
    return out, ("required" if tool_choice and out else None)


def _result_content(result: dict[str, Any]) -> str:
    """Nội dung toolResult (các khối json/text) → chuỗi cho message `role: tool`."""
    parts = result.get("content", [])
    payload: Any
    if len(parts) == 1 and "json" in parts[0]:
        payload = parts[0]["json"]
    elif parts and all("text" in p for p in parts):
        payload = "\n".join(p["text"] for p in parts)
    else:
        payload = [p.get("json", p.get("text")) for p in parts]
        if len(payload) == 1:
            payload = payload[0]
    if result.get("status") == "error":
        payload = {"error": payload}
    return payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)


def _image_part(img: dict[str, Any]) -> dict[str, Any]:
    data = img.get("source", {}).get("bytes", b"")
    if isinstance(data, str):
        data = data.encode()
    b64 = base64.b64encode(data).decode()
    return {"type": "image_url",
            "image_url": {"url": f"data:image/{img.get('format', 'jpeg')};base64,{b64}"}}


def to_openai_messages(system: str, messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """System + message Converse → `messages` của OpenAI."""
    out: list[dict[str, Any]] = []
    if system:
        out.append({"role": "system", "content": system})
    for msg in messages:
        blocks = msg.get("content", [])
        if msg.get("role") == "assistant":
            texts = [b["text"] for b in blocks if b.get("text")]
            calls = [{"id": tu.get("toolUseId", ""), "type": "function",
                      "function": {"name": tu.get("name", ""),
                                   "arguments": json.dumps(tu.get("input") or {},
                                                           ensure_ascii=False)}}
                     for tu in (b["toolUse"] for b in blocks if "toolUse" in b)]
            if not texts and not calls:
                continue
            m: dict[str, Any] = {"role": "assistant", "content": "\n".join(texts) or None}
            if calls:
                m["tool_calls"] = calls
            out.append(m)
            continue
        # Người dùng: toolResult đi trước (mỗi cái một message tool), rồi tới phần text / ảnh.
        parts: list[dict[str, Any]] = []
        for b in blocks:
            if "toolResult" in b:
                tr = b["toolResult"]
                out.append({"role": "tool", "tool_call_id": tr.get("toolUseId", ""),
                            "content": _result_content(tr)})
            elif b.get("text"):
                parts.append({"type": "text", "text": b["text"]})
            elif "image" in b:
                parts.append(_image_part(b["image"]))
        if not parts:
            continue
        if all(p["type"] == "text" for p in parts):
            out.append({"role": "user", "content": "\n".join(p["text"] for p in parts)})
        else:
            out.append({"role": "user", "content": parts})
    return out


def _message_text(content: Any) -> str:
    if isinstance(content, list):
        content = "".join(p.get("text", "") for p in content if isinstance(p, dict)
                          and p.get("type", "text") == "text")
    return clean_text(_SPECIAL_RE.sub("", content or ""))


def from_openai_response(data: dict[str, Any]) -> LLMResponse:
    """Response `chat/completions` → LLMResponse; `raw` theo dạng Converse (evals/cassette.py đọc
    `output.message.content`)."""
    choices = data.get("choices") or []
    if not choices:
        raise LocalLLMError("Model local không trả choices")
    choice = choices[0]
    msg = choice.get("message") or {}  # bỏ qua reasoning_content: không đưa cho người dùng
    text = _message_text(msg.get("content"))
    calls: list[dict[str, Any]] = []
    for i, tc in enumerate(msg.get("tool_calls") or []):
        fn = tc.get("function") or {}
        args = fn.get("arguments")
        if isinstance(args, str):
            try:
                args = json.loads(args) if args.strip() else {}
            except ValueError as exc:
                raise LocalLLMError(f"Tham số tool không phải JSON: {args[:200]}") from exc
        if args is None:
            args = {}
        if not isinstance(args, dict):
            raise LocalLLMError(f"Tham số tool không phải object: {str(args)[:200]}")
        calls.append({"toolUseId": tc.get("id") or f"lc-{i}", "name": fn.get("name", ""),
                      "input": args})
    finish = choice.get("finish_reason")
    stop = ("tool_use" if calls or finish == "tool_calls"
            else "max_tokens" if finish == "length" else "end_turn")
    usage = data.get("usage") or {}
    cached = ((usage.get("prompt_tokens_details") or {}).get("cached_tokens")
              or (data.get("timings") or {}).get("cache_n") or 0)
    content: list[dict[str, Any]] = [{"text": text}] if text else []
    content += [{"toolUse": c} for c in calls]
    return LLMResponse(
        text=text,
        tool_calls=calls,
        stop_reason=stop,
        input_tokens=usage.get("prompt_tokens", 0),  # đã gồm phần đọc từ cache
        output_tokens=usage.get("completion_tokens", 0),
        raw={"output": {"message": {"role": "assistant", "content": content}},
             "stopReason": stop, "local": {"finish_reason": finish, "usage": usage}},
        cache_read_tokens=cached,
    )


class LocalLLM:
    def __init__(self, base_url: str, model: str, max_tokens: int, api_key: str = "",
                 timeout_s: float = 60) -> None:
        if not base_url:
            _mark(False, "network:missing_base_url")
            raise LLMUnavailable("network", "LOCAL_LLM_BASE_URL trống (điền vào backend/.env)")
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._model = model
        self._max_tokens = max_tokens
        self._key = api_key
        self._timeout = timeout_s

    def body(self, system, messages, tools, max_tokens, tool_choice) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": self._model,
            "messages": to_openai_messages(system, messages),
            "max_tokens": max_tokens or self._max_tokens,
            "temperature": 0.2,
            "cache_prompt": True,
            # Gemma 4 / Qwen mặc định suy nghĩ trước khi trả lời: tốn hết max_tokens vào phần
            # suy nghĩ rồi trả chữ rỗng, lại chậm. Template không có biến này thì bỏ qua.
            "chat_template_kwargs": {"enable_thinking": False},
        }
        specs, choice = to_openai_tools(tools, tool_choice)
        if specs:
            body["tools"] = specs
            if choice:
                body["tool_choice"] = choice
        return body

    def _post(self, body: dict[str, Any]) -> dict[str, Any]:
        headers = {"Content-Type": "application/json"}
        if self._key:
            headers["Authorization"] = f"Bearer {self._key}"
        req = urllib.request.Request(
            self._url, data=json.dumps(body, ensure_ascii=False).encode(), headers=headers,
            method="POST")
        try:
            with urllib.request.urlopen(req, timeout=self._timeout) as resp:
                data = json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                _mark(False, f"auth:{exc.code}")
                raise LLMUnavailable("auth", f"Model local {exc.code}") from exc
            detail = exc.read().decode(errors="replace")[:500]
            raise LocalLLMError(f"Model local {exc.code}: {detail}") from exc
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            _mark(False, f"network:{type(exc).__name__}")
            raise LLMUnavailable("network", str(exc)) from exc
        _mark(True)
        return data

    def converse(
        self, system, messages, tools=None, max_tokens=None, tool_choice=None
    ) -> LLMResponse:
        try:
            data = self._post(self.body(system, messages, tools, max_tokens, tool_choice))
            resp = from_openai_response(data)
        except LLMUnavailable:
            raise
        except Exception as exc:
            _mark(False, f"error:{type(exc).__name__}")
            raise
        _mark(True)
        return resp


__all__ = ["LocalLLM", "LocalLLMError", "from_openai_response", "to_openai_messages",
           "to_openai_schema", "to_openai_tools"]
