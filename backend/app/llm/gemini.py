"""Gọi Gemini (Google AI Studio) qua REST `generateContent`, nhận/trả đúng định dạng Converse.

Mọi nơi gọi LLM (planner, chat, rescue, phân loại, đọc hóa đơn) viết message và tool theo định dạng
Converse của Bedrock (`toolSpec`, `toolUse`, `toolResult`, `image`). Lớp này đổi qua lại để các nơi
đó không phải sửa gì:

- `toolSpec.inputSchema.json` (JSON Schema của Pydantic: `$ref`, `oneOf`, `const`, `anyOf` có null)
  → `functionDeclarations[].parameters` (tập con OpenAPI mà Gemini nhận), xem `to_gemini_schema`.
- `toolUse` / `toolResult` ↔ `functionCall` / `functionResponse` (Gemini cần **tên** hàm ở
  functionResponse: tra theo `toolUseId` từ các lượt trước).
- Gemini 4 suy nghĩ trước khi trả lời và gắn `thoughtSignature` vào phần gọi hàm; phải gửi lại
  nguyên vẹn ở lượt sau. Chữ ký được giấu trong chính dict `toolUse` (khóa `THOUGHT_SIG`) mà
  nơi gọi chép lại vào lịch sử, nên đi theo mà không phải sửa nơi gọi.
- Gemini 4 bỏ `temperature` (gửi thì bị bỏ qua hoặc lỗi 400); giới hạn token ra tính cả phần
  suy nghĩ, nên có mức sàn `min_output_tokens` để không bị cắt mất câu trả lời.

Không dùng SDK: chỉ một endpoint, gọi bằng urllib cho gói Lambda nhỏ.
"""

from __future__ import annotations

import base64
import json
import logging
import urllib.error
import urllib.request
from typing import Any

from app.llm.client import READ_TIMEOUT_S, LLMResponse, LLMUnavailable, _mark, clean_text

log = logging.getLogger(__name__)

API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models"
THOUGHT_SIG = "_thoughtSignature"  # khóa giấu chữ ký suy nghĩ trong dict toolUse
SKIP_SIG = "skip_thought_signature_validator"  # chữ ký giả cho lệnh gọi không do Gemini viết

# Khóa JSON Schema mà Gemini (`parameters`, tập con OpenAPI 3.0) nhận. Khóa khác bị bỏ.
_KEEP = {"type", "format", "description", "nullable", "enum", "items", "properties", "required",
         "anyOf", "minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength",
         "pattern"}
_STRING_FORMATS = {"enum", "date-time"}  # format khác của string (VD "date") Gemini báo lỗi


class GeminiError(RuntimeError):
    """Gemini trả lỗi (không phải lỗi khóa): nơi gọi bắt Exception và rơi về fallback."""


def to_gemini_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """JSON Schema (Pydantic) → Schema của Gemini: bung `$ref`, `oneOf` → `anyOf`,
    `const` → `enum`, `anyOf [X, null]` → X + nullable, bỏ khóa Gemini không nhận."""
    defs = schema.get("$defs", {}) | schema.get("definitions", {})

    def conv(node: Any, seen: frozenset[str]) -> Any:
        if isinstance(node, list):
            return [conv(x, seen) for x in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            name = node["$ref"].rsplit("/", 1)[-1]
            if name in seen or name not in defs:  # đệ quy / ref lạ: để object trống
                return {"type": "object"}
            merged = {**defs[name], **{k: v for k, v in node.items() if k != "$ref"}}
            return conv(merged, seen | {name})
        node = dict(node)
        if "oneOf" in node:
            node["anyOf"] = node.pop("oneOf") + node.get("anyOf", [])
        if "const" in node:
            node["enum"] = [node.pop("const")]
            node.setdefault("type", "string")
        if "exclusiveMinimum" in node and "minimum" not in node:
            node["minimum"] = node["exclusiveMinimum"]
        if "exclusiveMaximum" in node and "maximum" not in node:
            node["maximum"] = node["exclusiveMaximum"]
        if isinstance(node.get("type"), list):  # ["string", "null"]
            types = [t for t in node["type"] if t != "null"]
            if len(types) < len(node["type"]):
                node["nullable"] = True
            node["type"] = types[0] if types else "string"
        if "anyOf" in node:
            options = [o for o in node["anyOf"] if not (isinstance(o, dict)
                                                         and o.get("type") == "null")]
            if len(options) < len(node["anyOf"]):
                node["nullable"] = True
            if len(options) == 1:  # Optional[X]: gộp X vào chính node
                del node["anyOf"]
                node = {**options[0], **node}
                return conv(node, seen)
            node["anyOf"] = options
        if "enum" in node:
            if all(isinstance(v, str) for v in node["enum"]):
                node.setdefault("type", "string")
            else:  # Gemini chỉ nhận enum là chuỗi: bỏ, ghi vào mô tả
                values = ", ".join(json.dumps(v, ensure_ascii=False) for v in node.pop("enum"))
                node["description"] = (node.get("description", "") + f" (một trong: {values})"
                                       ).strip()
        if node.get("type") == "string" and node.get("format") not in (None, *_STRING_FORMATS):
            fmt = node.pop("format")
            node["description"] = (node.get("description", "") + f" (định dạng {fmt})").strip()
        out: dict[str, Any] = {}
        for k, v in node.items():
            if k not in _KEEP:
                continue
            if k == "properties":
                out[k] = {name: conv(sub, seen) for name, sub in v.items()}
            elif k in ("items", "anyOf"):
                out[k] = conv(v, seen)
            else:
                out[k] = v
        if "required" in out and "properties" in out:
            out["required"] = [r for r in out["required"] if r in out["properties"]]
        if out.get("type") == "object" and not out.get("properties"):
            out.pop("properties", None)
            out.pop("required", None)
        return out

    return conv({k: v for k, v in schema.items() if k not in ("$defs", "definitions")},
                frozenset())


def _tool_declarations(tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    decls = []
    for t in tools:
        spec = t.get("toolSpec")
        if not spec:  # cachePoint của Bedrock và các khối khác: Gemini không có
            continue
        decl: dict[str, Any] = {"name": spec["name"], "description": spec.get("description", "")}
        schema = spec.get("inputSchema", {}).get("json")
        params = to_gemini_schema(schema) if schema else {}
        if params.get("properties"):  # hàm không tham số: bỏ hẳn (Gemini không nhận object rỗng)
            decl["parameters"] = params
        decls.append(decl)
    return decls


def _response_object(result: dict[str, Any]) -> dict[str, Any]:
    """Nội dung toolResult (các khối json/text) → object cho functionResponse.response."""
    parts = result.get("content", [])
    payload: Any
    if len(parts) == 1 and "json" in parts[0]:
        payload = parts[0]["json"]
    else:
        payload = [p.get("json", p.get("text")) for p in parts]
        if len(payload) == 1:
            payload = payload[0]
    if result.get("status") == "error":
        return {"error": payload}
    return payload if isinstance(payload, dict) else {"result": payload}


def to_gemini_contents(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Message Converse → `contents` của Gemini."""
    names: dict[str, str] = {}  # toolUseId → tên hàm
    contents = []
    for msg in messages:
        parts: list[dict[str, Any]] = []
        for block in msg.get("content", []):
            if "text" in block:
                if block["text"]:
                    parts.append({"text": block["text"]})
            elif "toolUse" in block:
                tu = block["toolUse"]
                names[tu.get("toolUseId", "")] = tu.get("name", "")
                call: dict[str, Any] = {"name": tu.get("name", ""), "args": tu.get("input") or {}}
                if tu.get("toolUseId"):
                    call["id"] = tu["toolUseId"]
                part: dict[str, Any] = {"functionCall": call}
                if tu.get(THOUGHT_SIG):
                    part["thoughtSignature"] = tu[THOUGHT_SIG]
                elif not any("functionCall" in p for p in parts):
                    # Lệnh gọi do model khác viết (FallbackLLM chuyển từ local sang Gemini giữa
                    # vòng tool) không có chữ ký: Gemini 3+ báo 400 nếu lệnh gọi đầu tiên của một
                    # bước thiếu chữ ký, nên gửi giá trị giả mà Google cho phép.
                    part["thoughtSignature"] = SKIP_SIG
                parts.append(part)
            elif "toolResult" in block:
                tr = block["toolResult"]
                uid = tr.get("toolUseId", "")
                resp: dict[str, Any] = {"name": names.get(uid, ""),
                                        "response": _response_object(tr)}
                if uid:
                    resp["id"] = uid
                parts.append({"functionResponse": resp})
            elif "image" in block:
                img = block["image"]
                data = img.get("source", {}).get("bytes", b"")
                if isinstance(data, str):
                    data = data.encode()
                parts.append({"inlineData": {"mimeType": f"image/{img.get('format', 'jpeg')}",
                                             "data": base64.b64encode(data).decode()}})
        if parts:
            role = "model" if msg.get("role") == "assistant" else "user"
            contents.append({"role": role, "parts": parts})
    return contents


def from_gemini_response(data: dict[str, Any]) -> LLMResponse:
    """Response `generateContent` → LLMResponse; `raw` theo dạng Converse (evals/cassette.py đọc
    `output.message.content`)."""
    candidates = data.get("candidates") or []
    if not candidates:
        reason = (data.get("promptFeedback") or {}).get("blockReason", "no_candidates")
        raise GeminiError(f"Gemini không trả lời: {reason}")
    cand = candidates[0]
    finish = cand.get("finishReason", "STOP")
    texts: list[str] = []
    calls: list[dict[str, Any]] = []
    for i, part in enumerate((cand.get("content") or {}).get("parts", [])):
        if part.get("thought"):  # phần suy nghĩ nội bộ: không đưa cho người dùng
            continue
        if "functionCall" in part:
            fc = part["functionCall"]
            call = {"toolUseId": fc.get("id") or f"gm-{i}", "name": fc.get("name", ""),
                    "input": fc.get("args") or {}}
            if part.get("thoughtSignature"):
                call[THOUGHT_SIG] = part["thoughtSignature"]
            calls.append(call)
        elif part.get("text"):
            texts.append(part["text"])
    if not texts and not calls and finish not in ("STOP", "MAX_TOKENS"):
        raise GeminiError(f"Gemini dừng vì {finish}")
    usage = data.get("usageMetadata", {})
    cached = usage.get("cachedContentTokenCount", 0)
    text = clean_text("".join(texts))
    content: list[dict[str, Any]] = [{"text": text}] if text else []
    content += [{"toolUse": c} for c in calls]
    stop = "tool_use" if calls else ("max_tokens" if finish == "MAX_TOKENS" else "end_turn")
    return LLMResponse(
        text=text,
        tool_calls=calls,
        stop_reason=stop,
        # promptTokenCount đã gồm phần đọc từ cache: tách ra để tính giá đúng (trace.call_cost).
        input_tokens=usage.get("promptTokenCount", 0) - cached,
        # Token suy nghĩ tính tiền như token ra.
        output_tokens=usage.get("candidatesTokenCount", 0) + usage.get("thoughtsTokenCount", 0),
        raw={"output": {"message": {"role": "assistant", "content": content}},
             "stopReason": stop, "gemini": {"finishReason": finish, "usage": usage}},
        cache_read_tokens=cached,
    )


class GeminiLLM:
    def __init__(self, api_key: str, model_id: str, max_tokens: int,
                 thinking_level: str = "low", min_output_tokens: int = 8192,
                 timeout_s: float = READ_TIMEOUT_S) -> None:
        if not api_key:
            _mark(False, "auth:missing_key")
            raise LLMUnavailable("auth", "GEMINI_API_KEY trống (điền vào backend/.env)")
        self._key = api_key
        self._model_id = model_id
        self._max_tokens = max_tokens
        self._thinking_level = thinking_level or None
        self._min_output = min_output_tokens
        self._timeout = timeout_s

    def body(self, system, messages, tools, max_tokens, tool_choice) -> dict[str, Any]:
        gen: dict[str, Any] = {
            "maxOutputTokens": max(max_tokens or self._max_tokens, self._min_output)}
        if self._thinking_level:
            gen["thinkingConfig"] = {"thinkingLevel": self._thinking_level}
        body: dict[str, Any] = {
            "contents": to_gemini_contents(messages),
            "generationConfig": gen,
        }
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}
        decls = _tool_declarations(tools or [])
        if decls:
            body["tools"] = [{"functionDeclarations": decls}]
            if tool_choice:
                body["toolConfig"] = {"functionCallingConfig": {
                    "mode": "ANY", "allowedFunctionNames": [tool_choice]}}
        return body

    def _post(self, body: dict[str, Any]) -> dict[str, Any]:
        req = urllib.request.Request(
            f"{API_ROOT}/{self._model_id}:generateContent",
            data=json.dumps(body, ensure_ascii=False).encode(),
            headers={"Content-Type": "application/json", "x-goog-api-key": self._key},
            method="POST")
        try:
            with urllib.request.urlopen(req, timeout=self._timeout) as resp:
                return json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")[:500]
            if exc.code in (401, 403) or "API_KEY_INVALID" in detail or "API key" in detail:
                _mark(False, f"auth:{exc.code}")
                raise LLMUnavailable("auth", f"Gemini {exc.code}") from exc
            raise GeminiError(f"Gemini {exc.code}: {detail}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            _mark(False, f"network:{type(exc).__name__}")
            raise LLMUnavailable("network", str(exc)) from exc

    def converse(
        self, system, messages, tools=None, max_tokens=None, tool_choice=None
    ) -> LLMResponse:
        try:
            try:
                data = self._post(self.body(system, messages, tools, max_tokens, tool_choice))
            except GeminiError as exc:
                if not (self._thinking_level and "thinking" in str(exc).lower()):
                    raise
                # Model không nhận thinkingConfig: tắt cho instance này, gọi lại một lần.
                log.warning("Gemini từ chối thinkingConfig, bỏ đi: %s", exc)
                self._thinking_level = None
                data = self._post(self.body(system, messages, tools, max_tokens, tool_choice))
            resp = from_gemini_response(data)
        except LLMUnavailable:
            raise
        except Exception as exc:
            _mark(False, f"error:{type(exc).__name__}")
            raise
        _mark(True)
        return resp


__all__ = ["THOUGHT_SIG", "GeminiError", "GeminiLLM", "from_gemini_response",
           "to_gemini_contents", "to_gemini_schema"]
