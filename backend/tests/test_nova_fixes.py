"""Sửa lỗi lộ ra khi chạy eval thật trên Nova Lite (27/11): schema phân loại phẳng + ép tool,
số tiền rescue một định dạng, ghi chú "tháng này" cho chat."""

import json
import re
import uuid
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app.analyzer import analyze, label_transactions
from app.analyzer import categorize as C
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import Direction, Transaction, UserState
from app.rules import rescue as R
from app.rules.engine import category_daily_average
from app.store.personas import persona_transactions

DATA = Path(__file__).resolve().parents[1] / "data"


def test_classify_tool_schema_is_flat_and_forced():
    spec = C._tool()["toolSpec"]
    assert "$ref" not in json.dumps(spec) and "$defs" not in json.dumps(spec)
    assert "thu_nhap" not in spec["inputSchema"]["json"]["properties"]["items"]["items"][
        "properties"]["category"]["enum"]
    tx = Transaction(id="t1", date="2026-10-01", amount=50_000, direction=Direction.OUT,
                     merchant="Tiệm lạ", raw_desc="ck abc")
    llm = MockLLM([LLMResponse(text="", tool_calls=[{"toolUseId": "u", "name": C.TOOL_NAME,
                                                     "input": {"items": [{"key": 0,
                                                                          "category": "khac"}]}}])])
    out = C.llm_classify({("Tiệm lạ", "ck abc"): [tx]}, llm)
    assert out == {("Tiệm lạ", "ck abc"): "khac"}
    assert llm.calls[0]["tool_choice"] == C.TOOL_NAME


def test_rescue_facts_use_one_money_format():
    data = json.loads((DATA / "personas" / "freelancer.json").read_text("utf-8"))
    sc = data["rescue_scenario"]
    day = date.fromisoformat(sc["date"])
    state = UserState.model_validate_json(
        (DATA / "fixtures" / "freelancer" / "state-rescue.json").read_text("utf-8"))
    txs = [t for t in persona_transactions("freelancer") if t.date <= day]
    labeled, _ = label_transactions(txs, day)
    plan = R.plan_rescue(state, analyze(txs, day), sc["amount"], sc["reason"], sc["is_need"],
                         day, plan_id="t", daily_by_category=category_daily_average(labeled, day))
    text = json.dumps(R._facts(plan, state), ensure_ascii=False)
    assert not re.search(r"\b\d{4,}k\b", text)  # không còn "5794k" bên cạnh "5,79tr"


def test_analysis_tool_says_which_month_this_month_means():
    from app.agent.tools import get_analysis

    client = TestClient(app)
    h = {"X-Demo-Session": str(uuid.uuid4())}
    client.post("/api/users/sinhvien/reset", headers=h)

    class Ctx:
        today = date(2026, 11, 2)

        @staticmethod
        def analysis():
            from app.models import Analysis

            return Analysis.model_validate(
                client.get("/api/users/sinhvien/analysis", headers=h).json())

    note = get_analysis(Ctx, {})["months_note"]
    assert "2026-11 chưa có giao dịch" in note and "2026-10" in note
