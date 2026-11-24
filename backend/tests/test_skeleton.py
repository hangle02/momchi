"""Test khung: API sống, persona load được, schema Rule parse đúng, MockLLM không gọi mạng."""

import json

from fastapi.testclient import TestClient
from pydantic import TypeAdapter

from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import Rule
from app.store.memory import PERSONA_DIR

client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_personas_listed():
    ids = {p["id"] for p in client.get("/api/personas").json()}
    assert {"sinhvien", "vanphong", "freelancer"} <= ids


def test_persona_transactions_and_labels_consistent():
    for path in PERSONA_DIR.glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        tx_ids = {t["id"] for t in data["transactions"]}
        assert tx_ids == set(data["labels"]), path.name

    r = client.get("/api/users/sinhvien/transactions")
    assert r.status_code == 200
    assert len(r.json()) > 100


def test_unknown_user_404():
    assert client.get("/api/users/khong-ton-tai/transactions").status_code == 404


def test_rule_discriminated_union():
    rules = TypeAdapter(list[Rule]).validate_python([
        {"type": "daily_allowance", "from_fund": "chi-tieu", "amount": 280_000},
        {"type": "sweep_leftover", "to_fund": "sinh-loi"},
        {"type": "on_income_split", "allocations": {"chi-tieu": 0.6, "sinh-loi": 0.4}},
    ])
    assert [r.type for r in rules] == ["daily_allowance", "sweep_leftover", "on_income_split"]


def test_mock_llm_queue():
    llm = MockLLM([LLMResponse(text="xin chào")])
    assert llm.converse("sys", [{"role": "user", "content": [{"text": "hi"}]}]).text == "xin chào"
    assert len(llm.calls) == 1


def test_personas_have_rescue_scenario():
    for p in client.get("/api/personas").json():
        assert p["rescue_scenario"]["amount"] > 0


def test_autonomy_defaults_and_pause():
    from app.models import NEVER_AUTO, AutonomyLevel, AutonomySettings

    s = AutonomySettings()
    assert s.level_for("sweep_leftover") == AutonomyLevel.ASK_FIRST  # mặc định: hỏi trước
    assert s.level_for("payment_routing") == AutonomyLevel.AUTO_NOTIFY
    s.paused = True
    assert s.level_for("payment_routing") == AutonomyLevel.SUGGEST_ONLY
    assert {"external_payment", "advance_from_bills", "credit"} <= NEVER_AUTO
