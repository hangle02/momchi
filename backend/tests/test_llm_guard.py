"""Chặn chi phí LLM: giới hạn tổng lượt/ngày (GuardedLLM) và /plan tính vào lượt của user."""

import json
import uuid
from datetime import date, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.llm import client as llm_client
from app.llm.client import (
    GLOBAL_USAGE_ID,
    VN_TZ,
    GuardedLLM,
    LLMLimitReached,
    LLMResponse,
    MockLLM,
)
from app.main import app
from app.planner import planner
from app.planner.prompt import TOOL_NAME
from app.store import get_store

client = TestClient(app)
FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"


@pytest.fixture(autouse=True)
def _restore_client():
    saved = llm_client._client
    planner.clear_cache()
    yield
    llm_client._client = saved
    planner.clear_cache()


def _counter():
    counts: dict[date, int] = {}
    return (lambda d: counts.get(d, 0),
            lambda d: counts.__setitem__(d, counts.get(d, 0) + 1)), counts


def test_guard_blocks_after_limit_without_calling_llm():
    inner = MockLLM([LLMResponse(text="a"), LLMResponse(text="b"), LLMResponse(text="c")])
    counter, _ = _counter()
    guard = GuardedLLM(inner, limit=2, counter=counter, today=lambda: date(2026, 11, 2))
    assert guard.converse("s", []).text == "a"
    assert guard.converse("s", []).text == "b"
    with pytest.raises(LLMLimitReached):
        guard.converse("s", [])
    assert len(inner.calls) == 2  # lượt thứ 3 không gọi mạng


def test_guard_resets_next_day():
    counter, _ = _counter()
    day = [date(2026, 11, 2)]
    guard = GuardedLLM(MockLLM(), limit=1, counter=counter, today=lambda: day[0])
    guard.converse("s", [])
    with pytest.raises(LLMLimitReached):
        guard.converse("s", [])
    day[0] = date(2026, 11, 3)
    guard.converse("s", [])


def test_guard_counter_shared_through_store():
    """Hai instance (VD hai Lambda) dùng chung bộ đếm `__global__` trong store."""
    day = date(2099, 1, 1)  # ngày riêng để không đụng bộ đếm của test khác
    a = GuardedLLM(MockLLM(), limit=2, today=lambda: day)
    b = GuardedLLM(MockLLM(), limit=2, today=lambda: day)
    a.converse("s", [])
    b.converse("s", [])
    with pytest.raises(LLMLimitReached):
        a.converse("s", [])
    assert get_store().llm_calls(GLOBAL_USAGE_ID, day) == 3


def test_get_llm_wraps_bedrock_only(monkeypatch):
    import boto3

    monkeypatch.setattr(boto3, "client", lambda *a, **k: object())
    monkeypatch.setenv("LLM_PROVIDER", "bedrock")
    monkeypatch.setenv("LLM_GLOBAL_DAILY_LIMIT", "7")
    get_settings.cache_clear()
    try:
        llm_client._client = None
        llm = llm_client.get_llm()
        assert isinstance(llm, GuardedLLM) and llm.limit == 7
        monkeypatch.setenv("LLM_PROVIDER", "mock")
        get_settings.cache_clear()
        llm_client._client = None
        assert isinstance(llm_client.get_llm(), MockLLM)
    finally:
        get_settings.cache_clear()


# ---------- /plan tính vào lượt của user ----------


def _plan_response() -> LLMResponse:
    data = json.loads((FIXTURES / "sinhvien" / "plan.json").read_text("utf-8"))
    return LLMResponse(text="", tool_calls=[{"toolUseId": "t1", "name": TOOL_NAME, "input": data}],
                       stop_reason="tool_use")


def _today_real() -> date:
    return datetime.now(VN_TZ).date()


def test_plan_counts_against_user_daily_limit():
    session = uuid.uuid4().hex
    # Làm ấm cache phân loại của analyzer (gọi LLM cho merchant lạ, chỉ tính vào giới hạn tổng)
    # để mock bên dưới chỉ nhận lượt của planner.
    llm_client._client = MockLLM()
    client.get("/api/users/sinhvien/analysis", headers={"X-Demo-Session": session})
    mock = MockLLM([_plan_response()])
    llm_client._client = mock
    r = client.post("/api/users/sinhvien/plan", json={"goal": None},
                    headers={"X-Demo-Session": session})
    assert r.status_code == 200, r.text
    assert mock.calls  # có gọi LLM (kể cả retry)
    # mọi lần gọi (kể cả retry) đều bị tính
    assert get_store().llm_calls(f"sinhvien:{session}", _today_real()) == len(mock.calls)


def test_plan_without_budget_falls_back_without_llm():
    session = uuid.uuid4().hex
    get_store().add_llm_calls(f"sinhvien:{session}", _today_real(),
                              get_settings().llm_daily_limit_per_user)
    mock = MockLLM([_plan_response()])
    llm_client._client = mock
    r = client.post("/api/users/sinhvien/plan", json={"goal": None},
                    headers={"X-Demo-Session": session})
    assert r.status_code == 200, r.text
    assert mock.calls == []  # hết lượt: không gọi LLM
    assert r.json()["funds"]  # vẫn trả kế hoạch mẫu hợp lệ


# ---------- Prompt caching (Bedrock) ----------


class _FakeBedrock:
    def __init__(self, fail_first: bool = False):
        self.calls: list[dict] = []
        self.fail_first = fail_first

    def converse(self, **kwargs):
        self.calls.append(kwargs)
        if self.fail_first and len(self.calls) == 1:
            from botocore.exceptions import ClientError

            raise ClientError({"Error": {"Code": "ValidationException",
                                         "Message": "cachePoint not supported"}}, "Converse")
        return {"output": {"message": {"content": [{"text": "ok"}]}}, "stopReason": "end_turn",
                "usage": {"inputTokens": 10, "outputTokens": 2, "cacheReadInputTokens": 8,
                          "cacheWriteInputTokens": 0}}


def _bedrock(monkeypatch, fake, prompt_cache=True):
    import boto3

    from app.llm.client import BedrockLLM

    monkeypatch.setattr(boto3, "client", lambda *a, **k: fake)
    return BedrockLLM("model", "ap-southeast-1", 100, prompt_cache=prompt_cache)


TOOL = {"toolSpec": {"name": "t", "description": "d", "inputSchema": {"json": {}}}}


def test_bedrock_adds_cache_points_and_reads_cache_usage(monkeypatch):
    fake = _FakeBedrock()
    resp = _bedrock(monkeypatch, fake).converse("sys", [], tools=[TOOL], tool_choice="t")
    kw = fake.calls[0]
    assert kw["system"][-1] == {"cachePoint": {"type": "default"}}
    assert kw["toolConfig"]["tools"] == [TOOL, {"cachePoint": {"type": "default"}}]
    assert resp.cache_read_tokens == 8


def test_bedrock_without_prompt_cache_sends_no_cache_points(monkeypatch):
    fake = _FakeBedrock()
    _bedrock(monkeypatch, fake, prompt_cache=False).converse("sys", [], tools=[TOOL])
    assert "cachePoint" not in json.dumps(fake.calls[0])


def test_bedrock_disables_cache_after_validation_error(monkeypatch):
    fake = _FakeBedrock(fail_first=True)
    llm = _bedrock(monkeypatch, fake)
    assert llm.converse("sys", [], tools=[TOOL]).text == "ok"
    assert len(fake.calls) == 2 and "cachePoint" not in json.dumps(fake.calls[1])
    llm.converse("sys", [])
    assert "cachePoint" not in json.dumps(fake.calls[2])  # tắt hẳn cho instance


# ---------- Nova: thẻ suy nghĩ + cachePoint trong tools (eval 27/11) ----------


def test_clean_text_drops_thinking_and_unwraps_response():
    from app.llm.client import clean_text

    raw = ("<thinking>Bạn đã chi 55k.</thinking>\n\n<thinking>Không cần thao tác.</thinking>\n"
           "<response>Đã ghi 55k rồi nha.</response>")
    assert clean_text(raw) == "Đã ghi 55k rồi nha."
    assert clean_text("Chào bạn <thinking>chưa đóng thẻ") == "Chào bạn"
    assert clean_text("Quỹ Ăn uống còn 300k.") == "Quỹ Ăn uống còn 300k."
    assert (clean_text("Đã ghi 55k vào Quỹ Ăn uống 🍜 để theo dõi. Xin chào 👋!")
            == "Đã ghi 55k vào Quỹ Ăn uống để theo dõi. Xin chào!")


def test_bedrock_strips_thinking_from_reply(monkeypatch):
    class Thinky(_FakeBedrock):
        def converse(self, **kwargs):
            out = super().converse(**kwargs)
            out["output"]["message"]["content"] = [
                {"text": "<thinking>nội bộ</thinking><response>Chào bạn!</response>"}]
            return out

    assert _bedrock(monkeypatch, Thinky()).converse("sys", []).text == "Chào bạn!"


def test_nova_gets_no_cache_point_in_tools(monkeypatch):
    import boto3

    from app.llm.client import BedrockLLM

    fake = _FakeBedrock()
    monkeypatch.setattr(boto3, "client", lambda *a, **k: fake)
    BedrockLLM("apac.amazon.nova-lite-v1:0", "ap-southeast-1", 100,
               prompt_cache=True).converse("sys", [], tools=[TOOL])
    kw = fake.calls[0]
    assert kw["toolConfig"]["tools"] == [TOOL]
    assert kw["system"][-1] == {"cachePoint": {"type": "default"}}


# ---------- Audit bảo mật 29/11: khách vô danh không tiêu hết lượt LLM của mọi người ----------


def test_guard_guest_limit_blocks_guests_but_not_real_accounts():
    counter, counts = _counter()
    guest_counter, guest_counts = _counter()
    day = date(2026, 11, 2)
    inner = MockLLM()
    guard = GuardedLLM(inner, limit=10, counter=counter, today=lambda: day, guest_limit=1,
                       guest_counter=guest_counter)
    token = llm_client.GUEST_CALLER.set(True)
    try:
        guard.converse("s", [])
        with pytest.raises(LLMLimitReached):
            guard.converse("s", [])
    finally:
        llm_client.GUEST_CALLER.reset(token)
    assert counts[day] == 1  # lượt khách bị chặn không ăn vào trần tổng
    guard.converse("s", [])  # ngoài request khách (tài khoản thật / eval): vẫn gọi được
    assert len(inner.calls) == 2 and guest_counts[day] == 2


def test_get_llm_passes_guest_limit(monkeypatch):
    import boto3

    monkeypatch.setattr(boto3, "client", lambda *a, **k: object())
    monkeypatch.setenv("LLM_PROVIDER", "bedrock")
    monkeypatch.setenv("LLM_GUEST_DAILY_LIMIT", "5")
    get_settings.cache_clear()
    try:
        llm_client._client = None
        assert llm_client.get_llm().guest_limit == 5
    finally:
        get_settings.cache_clear()


@pytest.mark.parametrize(("path", "guest"), [
    ("/api/users/vanphong/chat", True),
    ("/api/users/u_x1/simulate-payment", True),
    ("/api/auth/login", True),
    ("/api/users/acct:an/chat", False),
])
def test_caller_middleware_marks_guest_requests(path, guest):
    import asyncio

    from app.main import CallerMiddleware

    seen = []

    async def inner(scope, receive, send):
        seen.append(llm_client.GUEST_CALLER.get())

    asyncio.run(CallerMiddleware(inner)({"type": "http", "path": path}, None, None))
    assert seen == [guest]
    assert llm_client.GUEST_CALLER.get() is False  # đặt lại sau request


def _unknown_payment(session: str, merchant: str | None = None):
    merchant = merchant or f"Zxqv {uuid.uuid4().hex[:8]}"  # merchant lạ: từ khóa không nhận ra
    return client.post("/api/users/vanphong/simulate-payment",
                       json={"merchant": merchant, "amount": 50_000},
                       headers={"X-Demo-Session": session})


def test_guest_request_hits_guest_limit_end_to_end():
    """Cờ khách đi được từ middleware vào route sync (threadpool) tới GuardedLLM."""
    inner = MockLLM()
    counter, _ = _counter()
    guest_counter, _ = _counter()
    llm_client._client = GuardedLLM(inner, limit=100, counter=counter, guest_limit=0,
                                    guest_counter=guest_counter)
    r = _unknown_payment(uuid.uuid4().hex)
    assert r.status_code == 200, r.text
    assert inner.calls == []  # hết phần của khách: dùng từ khóa, không gọi mạng


def test_payment_classification_counts_against_user_limit():
    """/simulate-payment (và /route, /transactions) gọi LLM cho merchant lạ: phải trừ lượt của
    user, không được lách giới hạn theo user."""
    session = uuid.uuid4().hex
    uid = f"vanphong:{session}"
    mock = MockLLM()
    llm_client._client = mock
    assert _unknown_payment(session).status_code == 200
    assert mock.calls
    assert get_store().llm_calls(uid, _today_real()) == len(mock.calls)


def test_payment_classification_stops_when_user_out_of_calls():
    session = uuid.uuid4().hex
    get_store().add_llm_calls(f"vanphong:{session}", _today_real(),
                              get_settings().llm_daily_limit_per_user)
    mock = MockLLM()
    llm_client._client = mock
    assert _unknown_payment(session).status_code == 200
    assert mock.calls == []


def test_payment_rejects_oversized_merchant_text():
    session = uuid.uuid4().hex
    assert _unknown_payment(session, "x" * 61).status_code == 422
    tx = {"id": "t-long", "date": "2026-11-02", "amount": 1000, "direction": "out",
          "merchant": "Shop", "raw_desc": "y" * 201, "channel": "linked"}
    r = client.post("/api/users/vanphong/route", json=tx, headers={"X-Demo-Session": session})
    assert r.status_code == 422
