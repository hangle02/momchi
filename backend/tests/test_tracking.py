"""Thu dữ liệu trải nghiệm (app/tracking.py, POST /api/events; spec docs/tracking-plan.md)."""

import json
import uuid

import pytest
from fastapi.testclient import TestClient

from app import tracking
from app.config import get_settings
from app.main import app

client = TestClient(app)
ANON = "anon-test-1234"


@pytest.fixture
def events_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "tracking_dir", str(tmp_path))
    return tmp_path


def _events(folder) -> list[dict]:
    return [json.loads(line) for f in sorted(folder.glob("*.jsonl"))
            for line in f.read_text(encoding="utf-8").splitlines()]


def _headers(session: str | None = None) -> dict[str, str]:
    return {"X-Demo-Session": session or uuid.uuid4().hex[:12], "X-Anon-Id": ANON}


def test_off_by_default_writes_nothing(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    assert get_settings().tracking_dir == ""
    client.get("/api/users/vanphong/state", headers=_headers())
    client.post("/api/events", json={"anon_id": ANON, "events": [{"event": "screen_view"}]})
    assert not list(tmp_path.rglob("*.jsonl"))


def test_api_request_logged_with_identity(events_dir):
    h = _headers()
    assert client.get("/api/users/vanphong/state", headers=h).status_code == 200
    (e,) = _events(events_dir)
    assert e["event"] == "api"
    assert e["route"] == "/api/users/{user_id}/state"
    assert e["method"] == "GET" and e["status"] == 200 and e["ms"] >= 0
    assert e["anon_id"] == ANON and e["session"] == h["X-Demo-Session"]
    assert e["user_kind"] == "guest" and e["persona"] == "vanphong"
    assert len(e["uid_hash"]) == 16 and h["X-Demo-Session"] not in e["uid_hash"]


def test_health_and_events_endpoint_not_logged_as_api(events_dir):
    client.get("/api/health")
    client.post("/api/events", json={"anon_id": ANON, "events": []})
    assert _events(events_dir) == []


def test_plan_and_approve_notes(events_dir):
    h = _headers()
    plan = client.post("/api/users/vanphong/plan", headers=h, json={}).json()
    r = client.post("/api/users/vanphong/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200
    gen, appr = _events(events_dir)
    assert gen["notes"]["plan_source"] in ("llm", "fallback", "cache")
    assert [f["type"] for f in gen["notes"]["plan_funds"]] == [i["fund"]["type"]
                                                               for i in plan["funds"]]
    assert appr["notes"]["approved_funds"] == gen["notes"]["plan_funds"]
    assert [f["id"] for f in gen["notes"]["plan_funds"]] == [i["fund"]["id"] for i in plan["funds"]]
    assert [r["type"] for r in gen["notes"]["plan_rules"]] == [r["type"] for r in plan["rules"]]
    assert appr["notes"]["approved_rules"] == gen["notes"]["plan_rules"]
    # Body duyệt (cả kế hoạch) dài: chỉ ghi độ dài, phần cần dùng nằm trong notes.
    assert "_omitted_chars" in appr["body"]


def test_chat_logs_text_and_reply(events_dir):
    h = _headers()
    r = client.post("/api/users/sinhvien/chat", headers=h, json={"text": "Mình tiêu nhiều không?"})
    assert r.status_code == 200
    (e,) = _events(events_dir)
    assert e["body"] == {"text": "Mình tiêu nhiều không?"}
    assert e["notes"]["chat_reply"] == r.json()["text"]


def test_auth_body_never_logged(events_dir):
    name = f"t{uuid.uuid4().hex[:8]}"
    client.post("/api/auth/signup", json={"username": name, "password": "matkhau-bimat-123"})
    (e,) = _events(events_dir)
    assert e["route"] == "/api/auth/signup" and e["body"] is None
    assert "matkhau-bimat-123" not in json.dumps(_events(events_dir), ensure_ascii=False)


def test_account_identity_hashed(events_dir):
    name = f"t{uuid.uuid4().hex[:8]}"
    token = client.post("/api/auth/signup",
                        json={"username": name, "password": "matkhau-123"}).json()["token"]
    client.get(f"/api/users/acct:{name}/state", headers={"Authorization": f"Bearer {token}"})
    e = _events(events_dir)[-1]
    assert e["user_kind"] == "account" and e["persona"] == "account"
    assert name not in json.dumps(e)


def test_client_events_whitelisted_and_capped(events_dir):
    r = client.post("/api/events", headers={"X-Demo-Session": "s1"}, json={
        "anon_id": ANON, "user": "vanphong",
        "events": [
            {"event": "screen_view", "ts": "2026-12-10T10:00:00", "props": {"screen": "/home"}},
            {"event": "drop_table", "props": {}},
            {"event": "feedback_sent", "props": {"text": "x" * 10_000}},
        ],
    })
    assert r.status_code == 204
    view, fb = _events(events_dir)
    assert view["event"] == "screen_view" and view["props"] == {"screen": "/home"}
    assert view["persona"] == "vanphong" and view["anon_id"] == ANON
    assert fb["props"] == {"_omitted": True}


def test_ui_click_accepted(events_dir):
    r = client.post("/api/events", headers={"X-Demo-Session": "s1"}, json={
        "anon_id": ANON, "user": "vanphong",
        "events": [{"event": "ui_click", "ts": "2026-12-14T10:00:00",
                    "props": {"screen": "/home", "label": "Cần tiền gấp", "tag": "button"}}],
    })
    assert r.status_code == 204
    (click,) = _events(events_dir)
    assert click["event"] == "ui_click"
    assert click["props"] == {"screen": "/home", "label": "Cần tiền gấp", "tag": "button"}


def test_client_events_bad_payload_still_204(events_dir):
    for body in (b"not json", b"[]", b'{"events": "x"}'):
        r = client.post("/api/events", content=body, headers={"Content-Type": "text/plain"})
        assert r.status_code == 204
    assert _events(events_dir) == []


def test_bad_anon_id_dropped(events_dir):
    client.get("/api/users/vanphong/state",
               headers={"X-Demo-Session": "s2", "X-Anon-Id": "<script>"})
    assert _events(events_dir)[0]["anon_id"] is None


def test_write_failure_does_not_break_request(tmp_path, monkeypatch):
    blocker = tmp_path / "file"
    blocker.write_text("x")
    monkeypatch.setattr(get_settings(), "tracking_dir", str(blocker / "sub"))
    assert client.get("/api/users/vanphong/state", headers=_headers()).status_code == 200


def test_llm_calls_recorded(events_dir, monkeypatch):
    """Lượt gọi LLM trong request vào sự kiện (độ trễ model local trên Jetson)."""
    from app.llm import client as llm_client
    from app.llm.client import LLMResponse

    class Fake:
        def converse(self, system, messages, tools=None, max_tokens=None, tool_choice=None):
            return LLMResponse(text="Chào bạn", tool_calls=[], stop_reason="end_turn",
                               input_tokens=10, output_tokens=3)

    monkeypatch.setattr(llm_client, "get_llm", lambda: __import__(
        "app.llm.trace", fromlist=["TracedLLM"]).TracedLLM(Fake()))
    import app.api.routes as routes
    monkeypatch.setattr(routes, "get_llm", llm_client.get_llm)
    client.post("/api/users/sinhvien/chat", headers=_headers(), json={"text": "chào"})
    e = _events(events_dir)[-1]
    assert e["llm"] and e["llm"][0]["ok"] is True and e["llm"][0]["ms"] >= 0


def test_uid_hash_stable():
    assert tracking.uid_hash("vanphong:abc") == tracking.uid_hash("vanphong:abc")
    assert tracking.uid_hash("vanphong:abc") != tracking.uid_hash("vanphong:abd")
