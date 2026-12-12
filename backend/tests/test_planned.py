"""Khoản dự định ("note lại, mai mình đi mua") + lịch sale tham khảo trong chat."""

import uuid
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agent.context import plan_and_sale_lines
from app.agent.prompt import TOOL_SPECS
from app.agent.tools import READ_ONLY_TOOLS, run_tool
from app.analyzer.patterns import load_sale_calendar, next_sales
from app.llm import client as llm_client
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import ChatMessage, UserState
from app.store import get_store

client = TestClient(app)
FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"


def seeded(persona: str = "sinhvien") -> tuple[str, dict, str]:
    session = str(uuid.uuid4())
    uid = f"{persona}:{session}"
    st = UserState.model_validate_json((FIXTURES / persona / "state.json").read_text("utf-8"))
    get_store().save_state(st.model_copy(update={"user_id": uid}))
    return persona, {"X-Demo-Session": session}, uid


def total(s: UserState) -> int:
    return s.wallet_balance + sum(f.balance for f in s.funds)


@pytest.fixture
def mock_llm(monkeypatch):
    def install(*queue: LLMResponse) -> MockLLM:
        llm = MockLLM(list(queue))
        monkeypatch.setattr(llm_client, "_client", llm)
        return llm
    yield install
    monkeypatch.setattr(llm_client, "_client", None)


def tool_use(name: str, args: dict) -> LLMResponse:
    return LLMResponse(text="", tool_calls=[{"toolUseId": "t1", "name": name, "input": args}],
                       stop_reason="tool_use")


def chat(persona: str, h: dict, text: str) -> ChatMessage:
    r = client.post(f"/api/users/{persona}/chat", headers=h, json={"text": text})
    assert r.status_code == 200, r.text
    return ChatMessage.model_validate(r.json())


# ---------- lịch sale ----------


def test_sale_calendar_sorted_unique_and_covers_2027():
    sales = load_sale_calendar()
    days = [s["date"] for s in sales]
    assert days == sorted(days) and len(set(days)) == len(days)
    names = {s["name"] for s in sales}
    assert {"Black Friday", "Cyber Monday", "Sale 12.12"} <= names
    assert max(days) >= date(2027, 12, 1)


def test_next_sales_window():
    assert next_sales(date(2026, 11, 2))[:2] == ["Sale 11.11 (11/11)", "Sale giữa tháng (15/11)"]
    assert "Black Friday (27/11)" in next_sales(date(2026, 11, 20))
    assert next_sales(date(2026, 12, 12))[0] == "Sale 12.12 (12/12)"  # hôm nay vẫn tính
    assert next_sales(date(2026, 11, 2), within_days=3) == []


def test_snapshot_has_sale_line_and_planned():
    _, _, uid = seeded()
    st = get_store().get_state(uid)
    lines = plan_and_sale_lines(st)
    assert any(line.startswith("Lịch sale tham khảo") and "Sale 11.11" in line for line in lines)


# ---------- tool add_planned ----------


def test_tool_spec_registered_and_not_read_only():
    assert any(t["toolSpec"]["name"] == "add_planned" for t in TOOL_SPECS)
    assert "add_planned" not in READ_ONLY_TOOLS


def test_note_tomorrow_uses_amount_from_previous_message(mock_llm):
    p, h, uid = seeded()
    before = get_store().get_state(uid)
    mock_llm(LLMResponse(text="Chưa có thông tin sale nha."))
    chat(p, h, "mình sắp hết dầu gội rồi, chắc cần 300k để mua, sắp có đợt sale nào không")
    mock_llm(
        tool_use("add_planned", {"date": "2026-11-03", "title": "Mua dầu gội", "amount": 300_000,
                                 "category": "cham_soc_ca_nhan"}),
        LLMResponse(text="Momchi ghi vào Lịch tiền ngày mai: mua dầu gội 300k rồi nha."),
    )
    msg = chat(p, h, "ừa note lại đi, mai mình đi mua")
    assert "Lịch tiền" in msg.text
    after = get_store().get_state(uid)
    [item] = after.planned
    assert (item.date, item.title, item.amount) == (date(2026, 11, 3), "Mua dầu gội", 300_000)
    assert total(after) == total(before)  # chỉ là lời nhắc, không có tiền nào đi
    # Khối số liệu lượt sau thấy khoản dự định
    assert any("Mua dầu gội" in line for line in plan_and_sale_lines(after))


def _ctx(uid: str, text: str):
    from app.agent.tools import AgentContext
    st = get_store().get_state(uid)
    return AgentContext(state=st, proposals=[], now=None, user_text=text, current_text=text,
                        save_proposal=lambda p: None, route=None, simulate=None, analysis=None)


def test_tool_rejects_past_date_and_invented_amount():
    _, _, uid = seeded()
    ctx = _ctx(uid, "mai mua dầu gội nha")
    out, ok = run_tool(ctx, "add_planned", {"date": "2026-11-01", "title": "Mua dầu gội"})
    assert not ok
    out, ok = run_tool(ctx, "add_planned", {"date": "2026-11-03", "title": "Mua dầu gội",
                                            "amount": 999_000})
    assert not ok
    out, ok = run_tool(ctx, "add_planned", {"date": "2026-11-03", "title": "Mua dầu gội"})
    assert ok and out["status"] == "added" and out["amount"] is None
    out, ok = run_tool(ctx, "add_planned", {"date": "2026-11-03", "title": "mua dầu gội"})
    assert ok and out["status"] == "exists"
    assert len(ctx.state.planned) == 1


def test_cancel_planned_api(mock_llm):
    p, h, uid = seeded()
    mock_llm(tool_use("add_planned", {"date": "2026-11-05", "title": "Đi siêu thị"}),
             LLMResponse(text="Momchi ghi vào Lịch tiền rồi nha."))
    chat(p, h, "thứ 5 mình đi siêu thị, nhắc giúp mình")
    [item] = get_store().get_state(uid).planned
    r = client.delete(f"/api/users/{p}/planned/{item.id}", headers=h)
    assert r.status_code == 200
    assert UserState.model_validate(r.json()).planned[0].status == "cancelled"
    assert client.delete(f"/api/users/{p}/planned/{item.id}", headers=h).status_code == 404
