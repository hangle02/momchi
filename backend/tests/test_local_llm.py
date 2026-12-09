"""LocalLLM: đổi định dạng Converse ↔ OpenAI (llama-server), không gọi mạng; FallbackLLM."""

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
from app.llm import trace
from app.llm.client import (
    AI_STATUS,
    FallbackLLM,
    GuardedLLM,
    LLMLimitReached,
    LLMResponse,
    LLMUnavailable,
)
from app.llm.gemini import GeminiLLM
from app.llm.local import (
    LocalLLM,
    LocalLLMError,
    from_openai_response,
    to_openai_messages,
    to_openai_tools,
)
from app.planner.prompt import plan_tool
from app.rules import rescue
from tests.test_chat_agent import NOW, fixture_state

ALL_TOOLS = [plan_tool(), rescue._tool(), categorize._tool(), receipt._tool(),
             receipt_items._tool(), *TOOL_SPECS]


def _walk_keys(node):
    if isinstance(node, dict):
        for k, v in node.items():
            yield k
            yield from _walk_keys(v)
    elif isinstance(node, list):
        for x in node:
            yield from _walk_keys(x)


# ---------- message ----------


def test_messages_two_round_tool_loop_pairs_ids():
    messages = [
        {"role": "user", "content": [{"text": "Quỹ còn bao nhiêu?"}]},
        {"role": "assistant", "content": [
            {"text": "Xem nhé"},
            {"toolUse": {"toolUseId": "c1", "name": "get_state", "input": {},
                         "_thoughtSignature": "bỏ qua"}},
            {"toolUse": {"toolUseId": "c2", "name": "log_cash_expense",
                         "input": {"note": "cà phê", "amount": 30000}}}]},
        {"role": "user", "content": [
            {"toolResult": {"toolUseId": "c1", "status": "success",
                            "content": [{"json": {"funds": 3, "tên": "Ăn"}}]}},
            {"toolResult": {"toolUseId": "c2", "status": "success",
                            "content": [{"text": "đã ghi"}]}}]},
        {"role": "assistant", "content": [
            {"toolUse": {"toolUseId": "c3", "name": "get_state", "input": {"x": 1}}}]},
        {"role": "user", "content": [
            {"toolResult": {"toolUseId": "c3", "status": "success",
                            "content": [{"json": {"ok": True}}]}}]},
    ]
    out = to_openai_messages("sys", messages)
    assert [m["role"] for m in out] == ["system", "user", "assistant", "tool", "tool",
                                       "assistant", "tool"]
    assert out[0] == {"role": "system", "content": "sys"}
    assert out[1] == {"role": "user", "content": "Quỹ còn bao nhiêu?"}
    asst = out[2]
    assert asst["content"] == "Xem nhé"
    assert [c["id"] for c in asst["tool_calls"]] == ["c1", "c2"]
    assert asst["tool_calls"][0] == {"id": "c1", "type": "function",
                                     "function": {"name": "get_state", "arguments": "{}"}}
    args = asst["tool_calls"][1]["function"]["arguments"]
    assert isinstance(args, str) and json.loads(args) == {"note": "cà phê", "amount": 30000}
    assert "_thoughtSignature" not in json.dumps(out)
    # Mỗi toolResult một message tool, đúng thứ tự và ghép đúng id.
    assert out[3] == {"role": "tool", "tool_call_id": "c1",
                      "content": json.dumps({"funds": 3, "tên": "Ăn"}, ensure_ascii=False)}
    assert out[4] == {"role": "tool", "tool_call_id": "c2", "content": "đã ghi"}
    assert out[5]["content"] is None and out[5]["tool_calls"][0]["id"] == "c3"
    assert out[6]["tool_call_id"] == "c3"


def test_messages_error_tool_result_wrapped():
    out = to_openai_messages("", [{"role": "user", "content": [
        {"toolResult": {"toolUseId": "c1", "status": "error",
                        "content": [{"json": ["thiếu mô tả"]}]}},
        {"toolResult": {"toolUseId": "c2", "status": "error", "content": [{"text": "hỏng"}]}}]}])
    assert [m["role"] for m in out] == ["tool", "tool"]  # system rỗng: bỏ
    assert json.loads(out[0]["content"]) == {"error": ["thiếu mô tả"]}
    assert json.loads(out[1]["content"]) == {"error": "hỏng"}


def test_messages_mixed_tool_result_and_text_puts_tools_first():
    out = to_openai_messages("s", [{"role": "user", "content": [
        {"text": "thêm ý"},
        {"toolResult": {"toolUseId": "c1", "content": [{"json": {"a": 1}}]}},
        {"text": ""}, {"text": "nữa"}]}])
    assert [m["role"] for m in out] == ["system", "tool", "user"]
    assert out[2]["content"] == "thêm ý\nnữa"


def test_messages_image_becomes_data_uri_and_empty_dropped():
    out = to_openai_messages("", [
        {"role": "user", "content": [
            {"image": {"format": "png", "source": {"bytes": b"\x89PNG"}}}, {"text": "đọc"}]},
        {"role": "assistant", "content": [{"text": ""}]},
        {"role": "user", "content": [{"text": ""}]}])
    assert out == [{"role": "user", "content": [
        {"type": "image_url", "image_url": {"url": "data:image/png;base64,iVBORw=="}},
        {"type": "text", "text": "đọc"}]}]


# ---------- tool ----------


@pytest.mark.parametrize("tool", ALL_TOOLS, ids=lambda t: t["toolSpec"]["name"])
def test_every_tool_schema_is_inlined(tool):
    tools, choice = to_openai_tools([tool, {"cachePoint": {"type": "default"}}])
    assert choice is None and len(tools) == 1
    fn = tools[0]["function"]
    assert tools[0]["type"] == "function" and fn["name"] == tool["toolSpec"]["name"]
    keys = set(_walk_keys(fn["parameters"]))
    assert not keys & {"$ref", "$defs", "definitions", "discriminator"}, keys
    assert fn["parameters"]["type"] == "object" and "properties" in fn["parameters"]
    json.dumps(tools, ensure_ascii=False)


def test_schema_inlines_refs_guards_cycles_and_drops_discriminator():
    schema = {
        "type": "object",
        "properties": {
            "fund": {"$ref": "#/$defs/Fund", "description": "Quỹ"},
            "rule": {"oneOf": [{"$ref": "#/$defs/A"}, {"$ref": "#/$defs/B"}],
                     "discriminator": {"propertyName": "kind"}},
            "tree": {"$ref": "#/$defs/Node"},
            "discriminator": {"type": "string"},  # tên property, không phải khóa schema
        },
        "required": ["fund"],
        "$defs": {
            "Fund": {"type": "object", "properties": {"id": {"type": "string"}}},
            "A": {"type": "object", "properties": {"kind": {"const": "a"}}},
            "B": {"type": "object", "properties": {"kind": {"const": "b"}}},
            "Node": {"type": "object", "properties": {"child": {"$ref": "#/$defs/Node"}}},
        },
    }
    tools, _ = to_openai_tools([{"toolSpec": {"name": "t", "description": "d",
                                              "inputSchema": {"json": schema}}}])
    p = tools[0]["function"]["parameters"]
    assert p["properties"]["fund"] == {"type": "object", "description": "Quỹ",
                                       "properties": {"id": {"type": "string"}}}
    assert "discriminator" not in p["properties"]["rule"]
    assert p["properties"]["rule"]["oneOf"][0]["properties"]["kind"] == {"const": "a"}
    assert p["properties"]["tree"]["properties"]["child"] == {"type": "object"}
    assert "discriminator" in p["properties"] and p["required"] == ["fund"]


def test_tool_without_properties_gets_empty_object():
    tools, _ = to_openai_tools([{"toolSpec": {"name": "get_state", "description": "d",
                                              "inputSchema": {"json": {"type": "object"}}}},
                                {"toolSpec": {"name": "x"}}])
    assert [t["function"]["parameters"] for t in tools] == [
        {"type": "object", "properties": {}}] * 2


def test_forced_tool_choice_sends_one_tool_and_required():
    llm = LocalLLM("http://x/v1", "momchi-local", 2048)
    body = llm.body("sys", [{"role": "user", "content": [{"text": "hi"}]}],
                    [rescue._tool(), plan_tool(), {"cachePoint": {"type": "default"}}],
                    None, plan_tool()["toolSpec"]["name"])
    assert [t["function"]["name"] for t in body["tools"]] == [plan_tool()["toolSpec"]["name"]]
    assert body["tool_choice"] == "required"
    auto = llm.body("sys", [], TOOL_SPECS, 100, None)
    assert len(auto["tools"]) == len(TOOL_SPECS) and "tool_choice" not in auto


def test_body_defaults_and_max_tokens():
    llm = LocalLLM("http://x/v1", "momchi-local", 2048)
    body = llm.body("sys", [{"role": "user", "content": [{"text": "hi"}]}], None, None, None)
    assert (body["model"], body["max_tokens"], body["temperature"], body["cache_prompt"]) == (
        "momchi-local", 2048, 0.2, True)
    assert "tools" not in body and "tool_choice" not in body
    assert llm.body("s", [], None, 4096, None)["max_tokens"] == 4096


def test_body_prefix_is_byte_stable_across_turns():
    """System + tools không đổi giữa các lượt: llama-server tái dùng KV cache của tiền tố."""
    llm = LocalLLM("http://x/v1", "momchi-local", 2048)
    a = llm.body("sys", [{"role": "user", "content": [{"text": "một"}]}], TOOL_SPECS, None, None)
    b = llm.body("sys", [{"role": "user", "content": [{"text": "hai"}]}], TOOL_SPECS, None, None)
    assert json.dumps(a["tools"]) == json.dumps(b["tools"])
    assert a["messages"][0] == b["messages"][0]


# ---------- response ----------


def test_response_text_special_tokens_stripped():
    resp = from_openai_response({
        "choices": [{"finish_reason": "stop", "message": {
            "content": "<|channel|>x<|im_end|>Momchi xem nhé<end_of_turn>",
            "reasoning_content": "nghĩ thầm không đưa ra"}}],
        "usage": {"prompt_tokens": 1000, "completion_tokens": 50,
                  "prompt_tokens_details": {"cached_tokens": 400}},
    })
    assert resp.text == "xMomchi xem nhé"
    assert resp.tool_calls == [] and resp.stop_reason == "end_turn"
    assert (resp.input_tokens, resp.output_tokens, resp.cache_read_tokens) == (1000, 50, 400)
    assert resp.raw["output"]["message"]["content"] == [{"text": "xMomchi xem nhé"}]


def test_response_content_list_and_timings_cache():
    resp = from_openai_response({
        "choices": [{"finish_reason": "stop", "message": {"content": [
            {"type": "text", "text": "chào "}, {"type": "text", "text": "bạn"}]}}],
        "usage": {"prompt_tokens": 10, "completion_tokens": 2},
        "timings": {"cache_n": 7},
    })
    assert resp.text == "chào bạn" and resp.cache_read_tokens == 7


def test_response_tool_calls():
    resp = from_openai_response({
        "choices": [{"finish_reason": "tool_calls", "message": {"content": None, "tool_calls": [
            {"id": "abc", "type": "function",
             "function": {"name": "get_state", "arguments": "{\"x\": 1}"}},
            {"type": "function", "function": {"name": "log_cash_expense",
                                              "arguments": {"amount": 5}}},
            {"id": "z", "type": "function", "function": {"name": "n", "arguments": ""}}]}}],
    })
    assert resp.text == "" and resp.stop_reason == "tool_use"
    assert resp.tool_calls == [
        {"toolUseId": "abc", "name": "get_state", "input": {"x": 1}},
        {"toolUseId": "lc-1", "name": "log_cash_expense", "input": {"amount": 5}},
        {"toolUseId": "z", "name": "n", "input": {}}]
    # evals/cassette.py đọc raw theo dạng Converse.
    assert resp.raw["output"]["message"]["content"][0] == {"toolUse": resp.tool_calls[0]}
    assert resp.raw["stopReason"] == "tool_use"


def test_response_invalid_arguments_raises():
    for args in ("{không phải json", "[1, 2]"):
        with pytest.raises(LocalLLMError):
            from_openai_response({"choices": [{"finish_reason": "tool_calls", "message": {
                "tool_calls": [{"id": "a", "function": {"name": "t", "arguments": args}}]}}]})


def test_response_no_choices_raises():
    with pytest.raises(LocalLLMError):
        from_openai_response({"choices": []})
    with pytest.raises(LocalLLMError):
        from_openai_response({})


def test_finish_reason_mapping():
    def stop(finish, **msg):
        return from_openai_response({"choices": [{"finish_reason": finish,
                                                  "message": {"content": "a", **msg}}]}
                                    ).stop_reason

    assert stop("stop") == "end_turn" and stop(None) == "end_turn"
    assert stop("length") == "max_tokens"
    assert stop("tool_calls") == "tool_use"
    # Có tool_calls thì luôn là tool_use, dù finish_reason là "stop".
    assert stop("stop", tool_calls=[{"id": "a", "function": {"name": "t",
                                                              "arguments": "{}"}}]) == "tool_use"


# ---------- _post / lỗi ----------


class _Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _http_error(code: int, body: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("u", code, "err", {}, io.BytesIO(body.encode()))


def test_missing_base_url_is_network_error():
    with pytest.raises(LLMUnavailable) as e:
        LocalLLM("", "momchi-local", 2048)
    assert e.value.reason == "network"
    assert AI_STATUS["status"] == "down" and AI_STATUS["reason"] == "network:missing_base_url"


@pytest.mark.parametrize("code", [401, 403])
def test_auth_error(monkeypatch, code):
    def fake(req, timeout):
        raise _http_error(code, "no")
    monkeypatch.setattr("urllib.request.urlopen", fake)
    with pytest.raises(LLMUnavailable) as e:
        LocalLLM("http://x/v1", "m", 2048, api_key="k").converse("s", [])
    assert e.value.reason == "auth" and AI_STATUS["reason"] == f"auth:{code}"


@pytest.mark.parametrize("exc", [urllib.error.URLError("refused"), TimeoutError("t"),
                                 ConnectionResetError("r")])
def test_network_error(monkeypatch, exc):
    def fake(req, timeout):
        raise exc
    monkeypatch.setattr("urllib.request.urlopen", fake)
    with pytest.raises(LLMUnavailable) as e:
        LocalLLM("http://x/v1", "m", 2048).converse("s", [])
    assert e.value.reason == "network"
    assert AI_STATUS["reason"] == f"network:{type(exc).__name__}"


def test_server_error_is_local_error(monkeypatch):
    def fake(req, timeout):
        raise _http_error(500, "boom " * 300)
    monkeypatch.setattr("urllib.request.urlopen", fake)
    with pytest.raises(LocalLLMError) as e:
        LocalLLM("http://x/v1", "m", 2048).converse("s", [])
    assert "500" in str(e.value) and "boom" in str(e.value) and len(str(e.value)) < 600
    assert AI_STATUS["reason"] == "error:LocalLLMError"


def test_post_sends_auth_header_url_and_timeout(monkeypatch):
    seen = {}

    def fake(req, timeout):
        seen.update(url=req.full_url, auth=req.get_header("Authorization"), timeout=timeout,
                    body=json.loads(req.data))
        return _Resp(json.dumps({"choices": [{"finish_reason": "stop",
                                              "message": {"content": "chào"}}]}).encode())

    monkeypatch.setattr("urllib.request.urlopen", fake)
    llm = LocalLLM("http://x:8081/v1/", "momchi-local", 2048, api_key="khoa", timeout_s=7)
    assert llm.converse("s", [{"role": "user", "content": [{"text": "hi"}]}]).text == "chào"
    assert seen["url"] == "http://x:8081/v1/chat/completions"
    assert seen["auth"] == "Bearer khoa" and seen["timeout"] == 7
    assert seen["body"]["messages"][-1] == {"role": "user", "content": "hi"}
    assert AI_STATUS["status"] == "ok"

    seen.clear()
    LocalLLM("http://x/v1", "m", 2048).converse("s", [])
    assert seen["auth"] is None


# ---------- vòng chat ----------


def test_chat_loop_pairs_tool_call_id_end_to_end():
    bodies = []
    replies = [
        {"choices": [{"finish_reason": "tool_calls", "message": {"content": None, "tool_calls": [
            {"id": "call-1", "type": "function",
             "function": {"name": "get_state", "arguments": "{}"}}]}}]},
        {"choices": [{"finish_reason": "stop", "message": {"content": "xong"}}]},
    ]
    llm = LocalLLM("http://x/v1", "momchi-local", 2048)
    llm._post = lambda body: (bodies.append(body), replies.pop(0))[1]
    ctx = AgentContext(state=fixture_state("sinhvien"), proposals=[], now=NOW, user_text="x",
                       save_proposal=[].append, route=lambda tx: None, simulate=lambda: None,
                       analysis=lambda: None)
    res = run_chat(ctx, "Quỹ của mình sao rồi?", [], llm, 10)
    assert res.message.text == "xong" and len(bodies) == 2
    asst, tool = bodies[1]["messages"][-2:]
    assert asst["role"] == "assistant" and asst["tool_calls"][0]["id"] == "call-1"
    assert tool["role"] == "tool" and tool["tool_call_id"] == "call-1"
    assert isinstance(json.loads(tool["content"]), dict)
    assert bodies[0]["tools"] == bodies[1]["tools"]  # tool spec byte-stable giữa các lượt


# ---------- FallbackLLM ----------


class _Fake:
    def __init__(self, result=None, exc=None):
        self.result, self.exc, self.calls = result, exc, 0

    def converse(self, *args, **kwargs):
        self.calls += 1
        if self.exc is not None:
            raise self.exc
        return self.result


def _fb(primary, secondary, now):
    return FallbackLLM(primary, secondary, cooldown_s=60, clock=lambda: now[0])


def test_fallback_primary_ok_skips_secondary():
    p, s = _Fake(LLMResponse(text="p")), _Fake(LLMResponse(text="s"))
    assert _fb(p, s, [0.0]).converse("sys", []).text == "p"
    assert (p.calls, s.calls) == (1, 0)


def test_fallback_network_error_uses_secondary_then_cooldown_skips_primary():
    now = [100.0]
    p = _Fake(exc=LLMUnavailable("network", "timeout"))
    s = _Fake(LLMResponse(text="s"))
    llm = _fb(p, s, now)
    assert llm.converse("sys", []).text == "s" and (p.calls, s.calls) == (1, 1)
    now[0] = 130.0  # trong cooldown: đi thẳng secondary, khỏi chờ timeout
    assert llm.converse("sys", []).text == "s" and (p.calls, s.calls) == (1, 2)
    now[0] = 161.0  # hết cooldown: thử lại primary
    assert llm.converse("sys", []).text == "s" and (p.calls, s.calls) == (2, 3)
    p.exc, p.result = None, LLMResponse(text="p")  # primary sống lại
    now[0] = 300.0
    assert llm.converse("sys", []).text == "p"
    assert llm.converse("sys", []).text == "p" and (p.calls, s.calls) == (4, 3)


def test_fallback_other_errors_use_secondary_without_cooldown():
    now = [0.0]
    for exc in (LocalLLMError("500"), LLMUnavailable("auth"), ValueError("lạ")):
        p, s = _Fake(exc=exc), _Fake(LLMResponse(text="s"))
        llm = _fb(p, s, now)
        assert llm.converse("sys", []).text == "s"
        llm.converse("sys", [])
        assert p.calls == 2  # không phải mất mạng: lần sau vẫn thử primary


def test_fallback_limit_reached_propagates():
    p, s = _Fake(exc=LLMLimitReached("hết")), _Fake(LLMResponse(text="s"))
    with pytest.raises(LLMLimitReached):
        _fb(p, s, [0.0]).converse("sys", [])
    assert s.calls == 0


def test_fallback_without_secondary_reraises():
    p = _Fake(exc=LLMUnavailable("network", "x"))
    llm = _fb(p, None, [0.0])
    for _ in range(2):
        with pytest.raises(LLMUnavailable):
            llm.converse("sys", [])
    assert p.calls == 2  # không có secondary: không có gì để nhảy sang, vẫn thử primary


def test_fallback_secondary_error_propagates():
    p = _Fake(exc=LLMUnavailable("network"))
    s = _Fake(exc=LLMLimitReached("hết lượt trả tiền"))
    with pytest.raises(LLMLimitReached):
        _fb(p, s, [0.0]).converse("sys", [])


# ---------- get_llm / giá ----------


def _with_env(monkeypatch, **env):
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    monkeypatch.setattr(llm_client, "_client", None)


def test_get_llm_local_branch_alone(monkeypatch):
    _with_env(monkeypatch, LLM_PROVIDER="local", LOCAL_LLM_BASE_URL="http://x:8081/v1",
              LOCAL_LLM_API_KEY="k", LOCAL_LLM_FALLBACK="")
    try:
        llm = llm_client.get_llm()
        assert isinstance(llm, LocalLLM) and not isinstance(llm, GuardedLLM)
        assert llm._url == "http://x:8081/v1/chat/completions" and llm._key == "k"
    finally:
        get_settings.cache_clear()


def test_get_llm_local_with_gemini_fallback(monkeypatch):
    _with_env(monkeypatch, LLM_PROVIDER="local", LOCAL_LLM_BASE_URL="http://x/v1",
              LOCAL_LLM_FALLBACK="gemini", GEMINI_API_KEY="dummy")
    try:
        llm = llm_client.get_llm()
        assert isinstance(llm, FallbackLLM) and isinstance(llm.primary, LocalLLM)
        assert isinstance(llm.secondary, GuardedLLM) and isinstance(llm.secondary.inner, GeminiLLM)
    finally:
        get_settings.cache_clear()


def test_get_llm_local_missing_base_url_is_unavailable(monkeypatch):
    _with_env(monkeypatch, LLM_PROVIDER="local", LOCAL_LLM_BASE_URL="", LOCAL_LLM_FALLBACK="")
    try:
        with pytest.raises(LLMUnavailable):
            llm_client.get_llm()
    finally:
        get_settings.cache_clear()


def test_local_models_are_free_and_do_not_match_others():
    for model in ("momchi-local", "my-local-alias"):
        assert trace.prices_for(model) == (0.0, 0.0, 0.0, 0.0)
    assert trace.prices_for("apac.amazon.nova-pro-v1:0")[0] > 0
    assert trace.prices_for("gemini-4-hydrogen")[0] > 0
    assert trace.call_cost({"in_tokens": 10_000, "out_tokens": 1000}, "momchi-local") == 0


def test_body_turns_thinking_off_and_strips_gemma4_tokens():
    from app.llm.local import LocalLLM, from_openai_response

    llm = LocalLLM("http://x/v1", "momchi-local", 512)
    assert llm.body("s", [], None, None, None)["chat_template_kwargs"] == {"enable_thinking": False}
    resp = from_openai_response({"choices": [{"finish_reason": "stop", "message": {
        "content": "Chào bạn<|tool_response> nhé<|im_end|>"}}]})
    assert resp.text == "Chào bạn nhé"
