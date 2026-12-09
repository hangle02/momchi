"""Cuộc trò chuyện mới: mỗi phiên chat có ngữ cảnh riêng, phiên cũ vẫn đọc lại được.
Chạy trên MemoryStore, FileStore và DynamoStore (moto)."""

import uuid
from datetime import UTC, datetime

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from app.api import auth_routes, routes
from app.llm import client as llm_client
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import ChatMessage
from app.store.dynamo import DynamoStore
from app.store.file import FileStore
from app.store.memory import MemoryStore

client = TestClient(app)


@pytest.fixture(params=["memory", "file", "dynamodb"])
def store(request, monkeypatch, tmp_path):
    def use(s):
        monkeypatch.setattr(routes, "get_store", lambda: s)
        monkeypatch.setattr(auth_routes, "get_store", lambda: s)
        return s

    if request.param == "memory":
        yield use(MemoryStore())
    elif request.param == "file":
        yield use(FileStore(tmp_path / "store.json"))
    else:
        monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
        monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
        monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
        with mock_aws():
            boto3.client("dynamodb").create_table(
                TableName="momchi-chat", BillingMode="PAY_PER_REQUEST",
                AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                      {"AttributeName": "sk", "AttributeType": "S"}],
                KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                           {"AttributeName": "sk", "KeyType": "RANGE"}],
            )
            yield use(DynamoStore("momchi-chat"))


@pytest.fixture
def llm(monkeypatch):
    mock = MockLLM([LLMResponse(text=f"Trả lời {i}") for i in range(20)])
    monkeypatch.setattr(llm_client, "_client", mock)
    return mock


@pytest.fixture
def h():
    return {"X-Demo-Session": str(uuid.uuid4())}


def _say(h, text):
    r = client.post("/api/users/sinhvien/chat", headers=h, json={"text": text})
    assert r.status_code == 200, r.text
    return r.json()


def _switch(h, session):
    return client.put("/api/users/sinhvien/chat/sessions/current", headers=h,
                      json={"session": session})


def _sent_text(call) -> str:
    return " ".join(c["text"] for m in call["messages"] for c in m["content"] if "text" in c)


def test_new_session_isolates_llm_context(store, llm, h):
    _say(h, "Tôi thích cà phê muối")
    _say(h, "Còn gì nữa không")
    r = client.post("/api/users/sinhvien/chat/sessions", headers=h)
    assert r.status_code == 200
    sid = r.json()["session"]
    assert sid.startswith("s-")
    # phiên cũ (legacy) liệt kê sau khi tạo phiên mới; phiên mới chưa có tin thì chưa liệt kê
    assert [s["id"] for s in r.json()["sessions"]] == ["legacy"]

    llm.calls.clear()
    reply = _say(h, "Xin chào lại")
    assert reply["session"] == sid
    assert len(llm.calls) == 1
    sent = _sent_text(llm.calls[0])
    assert "Xin chào lại" in sent
    assert "cà phê muối" not in sent and "Trả lời 0" not in sent  # không lẫn ngữ cảnh phiên cũ

    # phiên cũ vẫn tiếp tục dùng được sau khi chuyển lại
    r = _switch(h, "legacy")
    assert r.status_code == 200 and r.json()["session"] == "legacy"
    llm.calls.clear()
    _say(h, "Quay lại phiên đầu")
    sent = _sent_text(llm.calls[0])
    assert "cà phê muối" in sent and "Xin chào lại" not in sent


def test_history_default_current_and_session_param(store, llm, h):
    _say(h, "Tin phiên đầu")
    sid = client.post("/api/users/sinhvien/chat/sessions", headers=h).json()["session"]
    assert client.get("/api/users/sinhvien/chat", headers=h).json() == []  # phiên mới: trống
    _say(h, "Tin phiên hai")
    cur = client.get("/api/users/sinhvien/chat", headers=h).json()
    assert [m["text"] for m in cur if m["role"] == "user"] == ["Tin phiên hai"]
    assert all(m["session"] == sid for m in cur)
    # đọc lại phiên cũ (chỉ đọc: không đổi phiên hiện tại)
    old = client.get("/api/users/sinhvien/chat?session=legacy", headers=h).json()
    assert [m["text"] for m in old if m["role"] == "user"] == ["Tin phiên đầu"]
    again = client.get("/api/users/sinhvien/chat", headers=h).json()
    assert [m["text"] for m in again if m["role"] == "user"] == ["Tin phiên hai"]
    by_id = client.get(f"/api/users/sinhvien/chat?session={sid}", headers=h).json()
    assert len(by_id) == 2
    assert client.get("/api/users/sinhvien/chat?session=s-khong-co", headers=h).json() == []


def test_sessions_list_titles_and_order(store, llm, h):
    uid = f"sinhvien:{h['X-Demo-Session']}"
    now = datetime(2026, 11, 2, 9, 0, tzinfo=UTC)
    # tin cũ ghi trước khi có phiên (session=None) → "legacy"
    first = "Mình đã tiêu bao nhiêu tháng này"
    store.append_chat(uid, ChatMessage(role="user", text=first, at=now))
    store.append_chat(uid, ChatMessage(role="assistant", text="Khoảng 3 triệu", at=now))
    assert client.get("/api/users/sinhvien/chat/sessions", headers=h).json()[0]["id"] == "legacy"
    long = "Một câu hỏi rất dài " * 5
    client.post("/api/users/sinhvien/chat/sessions", headers=h)
    _say(h, long)
    sessions = client.get("/api/users/sinhvien/chat/sessions", headers=h).json()
    assert [s["id"] for s in sessions][1] == "legacy"  # mới nhất trước
    assert sessions[0]["current"] is True and sessions[1]["current"] is False
    assert len(sessions[0]["title"]) <= 40 and sessions[0]["title"].startswith("Một câu hỏi")
    assert sessions[0]["count"] == 2 and sessions[1]["count"] == 2
    assert sessions[1]["title"] == first
    assert sessions[0]["started_at"] and sessions[0]["last_at"]


def test_legacy_messages_listed_without_sessions(store, llm, h):
    _say(h, "Tin cũ")
    sessions = client.get("/api/users/sinhvien/chat/sessions", headers=h).json()
    assert [(s["id"], s["count"], s["current"]) for s in sessions] == [("legacy", 2, True)]
    other = {"X-Demo-Session": "khac-1"}
    assert client.get("/api/users/sinhvien/chat/sessions", headers=other).json() == []


def test_switch_session_validation(store, llm, h):
    r = _switch(h, "s-nope")
    assert r.status_code == 404
    _say(h, "Một")
    sid = client.post("/api/users/sinhvien/chat/sessions", headers=h).json()["session"]
    _say(h, "Hai")
    r = _switch(h, "legacy")
    assert r.status_code == 200
    assert [s["id"] for s in r.json()["sessions"] if s["current"]] == ["legacy"]
    r = _switch(h, sid)
    assert r.status_code == 200 and r.json()["session"] == sid
    assert client.get("/api/users/sinhvien/chat", headers=h).json()[0]["text"] == "Hai"
