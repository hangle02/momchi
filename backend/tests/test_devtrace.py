"""AI Lab: ghi lượt gọi LLM theo request (chỉ local, chỉ khi có header X-Momchi-Trace)."""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.api import devtrace
from app.llm import client as llm_client
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.planner import planner

client = TestClient(app)


@pytest.fixture(autouse=True)
def _restore_client():
    saved = llm_client._client
    planner.clear_cache()
    yield
    llm_client._client = saved
    planner.clear_cache()


def _h(trace: bool = True) -> dict[str, str]:
    h = {"X-Demo-Session": uuid.uuid4().hex}
    return h | {"X-Momchi-Trace": "1"} if trace else h


def test_chat_call_is_traced_with_tokens_and_notes():
    h = _h()
    llm_client._client = MockLLM([LLMResponse(text="Chào bạn, Momchi đây.", input_tokens=900,
                                              output_tokens=20, stop_reason="end_turn")])
    r = client.post("/api/users/freelancer/chat", json={"text": "Chào Momchi"}, headers=h)
    assert r.status_code == 200, r.text
    traces = client.get("/api/users/freelancer/dev/trace", headers=h).json()
    assert len(traces) == 1
    t = traces[0]
    assert t["endpoint"] == "chat" and t["provider"] == "mock"
    assert t["calls"][0]["label"] == "chat" and t["calls"][0]["in_tokens"] == 900
    assert t["calls"][0]["text"].startswith("Chào bạn")
    assert t["notes"]["chat_llm_calls"] == 1


def test_plan_notes_source():
    h = _h()
    llm_client._client = MockLLM()
    client.post("/api/users/freelancer/plan", json={"goal": None}, headers=h)
    t = client.get("/api/users/freelancer/dev/trace", headers=h).json()[-1]
    assert t["endpoint"] == "plan"
    assert t["notes"]["plan_source"] in {"fallback", "cache", "llm"}


def test_without_header_nothing_is_recorded_and_client_not_wrapped():
    h = _h(trace=False)
    mock = MockLLM()
    llm_client._client = mock
    client.post("/api/users/freelancer/chat", json={"text": "Chào"}, headers=h)
    assert client.get("/api/users/freelancer/dev/trace", headers=h).json() == []
    assert llm_client.get_llm() is mock


def test_clear_and_disabled_when_not_local(monkeypatch):
    h = _h()
    client.post("/api/users/freelancer/plan", json={"goal": None}, headers=h)
    assert client.delete("/api/users/freelancer/dev/trace", headers=h).json() == {"ok": True}
    assert client.get("/api/users/freelancer/dev/trace", headers=h).json() == []
    monkeypatch.setattr(devtrace, "enabled", lambda: False)
    assert client.get("/api/users/freelancer/dev/trace", headers=h).status_code == 404
