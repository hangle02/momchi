"""GeminiLLM: đổi định dạng Converse ↔ Gemini, không gọi mạng (thay `_post`)."""

from __future__ import annotations

import io
import json
import urllib.error

import pytest

from app import receipt, receipt_items
from app.agent.loop import TOOL_SPECS, AgentContext, run_chat
from app.analyzer import categorize
from app.config import get_settings
from app.llm import client as llm_client
from app.llm.client import GuardedLLM, LLMUnavailable
from app.llm.gemini import (
    THOUGHT_SIG,
    GeminiLLM,
    from_gemini_response,
    to_gemini_contents,
    to_gemini_schema,
)
from app.planner.prompt import plan_tool
from app.rules import rescue
from tests.test_chat_agent import NOW, fixture_state

ALLOWED = {"type", "format", "description", "nullable", "enum", "items", "properties", "required",
           "anyOf", "minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength",
           "pattern"}
ALL_TOOLS = [plan_tool(), rescue._tool(), categorize._tool(), receipt._tool(),
             receipt_items._tool(), *TOOL_SPECS]


def _walk(node, path="$"):
    if isinstance(node, dict):
        yield path, node
        for k, v in node.items():
            if k == "properties":
                for name, sub in v.items():
                    yield from _walk(sub, f"{path}.{name}")
            elif k in ("items", "anyOf"):
                yield from _walk(v, f"{path}.{k}")
    elif isinstance(node, list):
        for i, x in enumerate(node):
            yield from _walk(x, f"{path}[{i}]")


@pytest.mark.parametrize("tool", ALL_TOOLS, ids=lambda t: t["toolSpec"]["name"])
def test_every_tool_schema_fits_gemini(tool):
    src = tool["toolSpec"]["inputSchema"]["json"]
    out = to_gemini_schema(src)
    assert out["type"] == "object"
    assert bool(out.get("properties")) == bool(src.get("properties") or src.get("$defs"))
    for path, node in _walk(out):
        assert set(node) <= ALLOWED, (path, set(node) - ALLOWED)
        assert isinstance(node.get("type", "object"), str), path
        if "enum" in node:
            assert all(isinstance(v, str) for v in node["enum"]), path
        if node.get("type") == "string" and "format" in node:
            assert node["format"] in ("enum", "date-time"), path
        for r in node.get("required", []):
            assert r in node.get("properties", {}), (path, r)


def test_schema_inlines_refs_and_optional():
    schema = {
        "type": "object",
        "properties": {
            "fund": {"$ref": "#/$defs/Fund"},
            "note": {"anyOf": [{"type": "string"}, {"type": "null"}], "default": None},
            "rule": {"oneOf": [{"$ref": "#/$defs/A"}, {"$ref": "#/$defs/B"}],
                     "discriminator": {"propertyName": "kind"}},
            "when": {"type": "string", "format": "date"},
        },
        "required": ["fund", "rule"],
        "additionalProperties": False,
        "$defs": {
            "Fund": {"type": "object", "title": "Fund",
                     "properties": {"id": {"type": "string"}}, "required": ["id"]},
            "A": {"type": "object", "properties": {"kind": {"const": "a"}}},
            "B": {"type": "object", "properties": {"kind": {"const": "b"},
                                                    "n": {"type": "integer",
                                                          "exclusiveMinimum": 0}}},
        },
    }
    out = to_gemini_schema(schema)
    assert out["properties"]["fund"] == {"type": "object", "properties": {"id": {"type": "string"}},
                                         "required": ["id"]}
    assert out["properties"]["note"] == {"type": "string", "nullable": True}
    a, b = out["properties"]["rule"]["anyOf"]
    assert a["properties"]["kind"] == {"type": "string", "enum": ["a"]}
    assert b["properties"]["n"] == {"type": "integer", "minimum": 0}
    assert out["properties"]["when"] == {"type": "string", "description": "(định dạng date)"}
    assert "additionalProperties" not in out and "$defs" not in out


def test_contents_map_tool_turns_and_keep_thought_signature():
    messages = [
        {"role": "user", "content": [{"text": "Quỹ còn bao nhiêu?"}]},
        {"role": "assistant", "content": [
            {"toolUse": {"toolUseId": "c1", "name": "get_state", "input": {},
                         THOUGHT_SIG: "sig-1"}}]},
        {"role": "user", "content": [
            {"toolResult": {"toolUseId": "c1", "status": "success",
                            "content": [{"json": {"funds": 3}}]}}]},
        {"role": "assistant", "content": [
            {"toolUse": {"toolUseId": "c2", "name": "log_cash_expense", "input": {"amount": 1}}}]},
        {"role": "user", "content": [
            {"toolResult": {"toolUseId": "c2", "status": "error",
                            "content": [{"json": ["thiếu mô tả"]}]}}]},
    ]
    out = to_gemini_contents(messages)
    assert [c["role"] for c in out] == ["user", "model", "user", "model", "user"]
    assert out[1]["parts"][0] == {"functionCall": {"name": "get_state", "args": {}, "id": "c1"},
                                  "thoughtSignature": "sig-1"}
    assert out[2]["parts"][0] == {"functionResponse": {
        "name": "get_state", "response": {"funds": 3}, "id": "c1"}}
    # Kết quả lỗi / không phải object: bọc thành object, vẫn đúng tên hàm.
    assert out[4]["parts"][0]["functionResponse"] == {
        "name": "log_cash_expense", "response": {"error": ["thiếu mô tả"]}, "id": "c2"}


def test_contents_image_becomes_inline_data():
    out = to_gemini_contents([{"role": "user", "content": [
        {"image": {"format": "png", "source": {"bytes": b"\x89PNG"}}}, {"text": "đọc"}]}])
    assert out[0]["parts"][0] == {"inlineData": {"mimeType": "image/png", "data": "iVBORw=="}}


def test_response_text_tool_calls_usage():
    resp = from_gemini_response({
        "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [
            {"text": "nghĩ thầm", "thought": True},
            {"text": "Momchi xem nhé "},
            {"functionCall": {"name": "get_state", "args": {"x": 1}},
             "thoughtSignature": "sig-9"},
        ]}}],
        "usageMetadata": {"promptTokenCount": 1000, "cachedContentTokenCount": 400,
                          "candidatesTokenCount": 50, "thoughtsTokenCount": 30},
    })
    assert resp.text == "Momchi xem nhé"
    assert resp.tool_calls == [{"toolUseId": "gm-2", "name": "get_state", "input": {"x": 1},
                                THOUGHT_SIG: "sig-9"}]
    assert resp.stop_reason == "tool_use"
    assert (resp.input_tokens, resp.output_tokens, resp.cache_read_tokens) == (600, 80, 400)
    # evals/cassette.py đọc raw theo dạng Converse.
    assert resp.raw["output"]["message"]["content"][1] == {"toolUse": resp.tool_calls[0]}


def test_response_blocked_raises():
    with pytest.raises(RuntimeError):
        from_gemini_response({"promptFeedback": {"blockReason": "SAFETY"}})
    with pytest.raises(RuntimeError):
        from_gemini_response({"candidates": [{"finishReason": "SAFETY", "content": {}}]})


def test_body_forces_tool_no_temperature_and_thinking_low():
    llm = GeminiLLM("k", "gemini-4-hydrogen", 2048)
    body = llm.body("sys", [{"role": "user", "content": [{"text": "hi"}]}],
                    [plan_tool(), {"cachePoint": {"type": "default"}}], 1024, "submit_plan")
    gen = body["generationConfig"]
    assert "temperature" not in gen
    assert gen["thinkingConfig"] == {"thinkingLevel": "low"}
    assert gen["maxOutputTokens"] == 8192  # sàn: token suy nghĩ tính vào giới hạn
    assert body["systemInstruction"] == {"parts": [{"text": "sys"}]}
    assert [d["name"] for d in body["tools"][0]["functionDeclarations"]] == ["submit_plan"]
    no_args = llm.body("s", [], TOOL_SPECS, None, None)["tools"][0]["functionDeclarations"]
    assert "parameters" not in next(d for d in no_args if d["name"] == "simulate")
    assert body["toolConfig"] == {"functionCallingConfig": {
        "mode": "ANY", "allowedFunctionNames": ["submit_plan"]}}


def test_missing_key_is_auth_error():
    with pytest.raises(LLMUnavailable) as e:
        GeminiLLM("", "gemini-4-hydrogen", 2048)
    assert e.value.reason == "auth"


def _http_error(code: int, body: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("u", code, "err", {}, io.BytesIO(body.encode()))


def test_bad_key_is_auth_error(monkeypatch):
    def fake(req, timeout):
        raise _http_error(400, '{"error": {"status": "INVALID_ARGUMENT", "details": '
                               '[{"reason": "API_KEY_INVALID"}]}}')
    monkeypatch.setattr("urllib.request.urlopen", fake)
    with pytest.raises(LLMUnavailable) as e:
        GeminiLLM("k", "gemini-4-hydrogen", 2048).converse("s", [])
    assert e.value.reason == "auth"


def test_thinking_rejected_retries_without_it(monkeypatch):
    sent = []

    class Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def fake(req, timeout):
        body = json.loads(req.data)
        sent.append(body)
        if "thinkingConfig" in body["generationConfig"]:
            raise _http_error(400, "Unknown field thinkingConfig.thinkingLevel")
        assert req.headers["X-goog-api-key"] == "k"
        return Resp(json.dumps({"candidates": [{"finishReason": "STOP", "content": {
            "parts": [{"text": "chào"}]}}]}).encode())

    monkeypatch.setattr("urllib.request.urlopen", fake)
    llm = GeminiLLM("k", "gemini-4-hydrogen", 2048)
    assert llm.converse("s", [{"role": "user", "content": [{"text": "hi"}]}]).text == "chào"
    assert len(sent) == 2 and "thinkingConfig" not in sent[1]["generationConfig"]
    llm.converse("s", [{"role": "user", "content": [{"text": "hi"}]}])
    assert len(sent) == 3  # đã tắt cho instance: không thử lại nữa


def test_chat_loop_sends_signature_and_function_name_back():
    """Vòng chat thật: chữ ký suy nghĩ và tên hàm đi đủ vòng mà loop.py không phải sửa."""
    bodies = []
    replies = [
        {"candidates": [{"finishReason": "STOP", "content": {"parts": [
            {"functionCall": {"name": "get_state", "args": {}}, "thoughtSignature": "sig-1"}]}}]},
        {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "xong"}]}}]},
    ]
    llm = GeminiLLM("k", "gemini-4-hydrogen", 2048)
    llm._post = lambda body: (bodies.append(body), replies.pop(0))[1]
    ctx = AgentContext(state=fixture_state("sinhvien"), proposals=[], now=NOW, user_text="x",
                       save_proposal=[].append, route=lambda tx: None, simulate=lambda: None,
                       analysis=lambda: None)
    res = run_chat(ctx, "Quỹ của mình sao rồi?", [], llm, 10)
    assert res.message.text == "xong" and len(bodies) == 2
    model_turn, tool_turn = bodies[1]["contents"][-2:]
    assert model_turn["role"] == "model"
    assert model_turn["parts"][-1]["thoughtSignature"] == "sig-1"
    fr = tool_turn["parts"][0]["functionResponse"]
    assert fr["name"] == "get_state" and fr["id"] == "gm-0" and isinstance(fr["response"], dict)


def test_get_llm_gemini_branch(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    get_settings.cache_clear()
    monkeypatch.setattr(llm_client, "_client", None)
    try:
        llm = llm_client.get_llm()
        assert isinstance(llm, GuardedLLM) and isinstance(llm.inner, GeminiLLM)
    finally:
        get_settings.cache_clear()


def test_tool_call_without_signature_gets_skip_signature():
    """Lịch sử có lệnh gọi do model khác viết (fallback từ local): lệnh gọi đầu tiên của bước
    được gắn chữ ký giả, lệnh sau không cần."""
    from app.llm.gemini import SKIP_SIG

    contents = to_gemini_contents([
        {"role": "user", "content": [{"text": "hi"}]},
        {"role": "assistant", "content": [
            {"toolUse": {"toolUseId": "lc-0", "name": "get_state", "input": {}}},
            {"toolUse": {"toolUseId": "lc-1", "name": "simulate", "input": {}}}]},
    ])
    calls = contents[1]["parts"]
    assert calls[0]["thoughtSignature"] == SKIP_SIG
    assert "thoughtSignature" not in calls[1]
