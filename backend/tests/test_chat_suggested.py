"""Câu gợi ý sẵn trong chat được trả lời bằng code, không gọi LLM (agent/suggested.py)."""

import re
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agent.suggested import SUGGESTED, _norm, suggestion_kind
from app.llm import client as llm_client
from app.main import app
from app.models import ChatMessage, UserState
from app.store import get_store

client = TestClient(app)
FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"
CHAT_TS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "chat.ts"


class NoLLM:
    """Gọi tới là sai: câu gợi ý phải trả lời bằng code."""
    calls = 0

    def converse(self, *a, **k):
        NoLLM.calls += 1
        raise AssertionError("câu gợi ý không được gọi LLM")


@pytest.fixture
def no_llm(monkeypatch):
    NoLLM.calls = 0
    monkeypatch.setattr(llm_client, "_client", NoLLM())
    yield
    monkeypatch.setattr(llm_client, "_client", None)


def seeded(persona: str) -> tuple[str, dict]:
    session = str(uuid.uuid4())
    st = UserState.model_validate_json((FIXTURES / persona / "state.json").read_text("utf-8"))
    get_store().save_state(st.model_copy(update={"user_id": f"{persona}:{session}"}))
    return persona, {"X-Demo-Session": session}


def chat(persona: str, h: dict, text: str) -> ChatMessage:
    r = client.post(f"/api/users/{persona}/chat", headers=h, json={"text": text})
    assert r.status_code == 200, r.text
    return ChatMessage.model_validate(r.json())


def frontend_suggestions() -> list[str]:
    src = CHAT_TS.read_text("utf-8")
    out = []
    for name in ("CHAT_SUGGESTIONS", "BUBBLE_SUGGESTIONS"):
        block = re.search(rf"export const {name} = \[(.*?)\];", src, re.S)
        assert block, name
        out += re.findall(r'^\s*"([^"]+)",', block.group(1), re.M)
    return out


def test_backend_list_matches_frontend_chips():
    chips = frontend_suggestions()
    assert len(chips) == 7
    assert {_norm(c) for c in chips} == set(SUGGESTED)


def test_match_ignores_case_space_and_punctuation():
    assert suggestion_kind("  sao quỹ ăn uống  hết nhanh vậy ") == "food_pace"
    assert suggestion_kind("Sao quỹ ăn uống hết nhanh vậy???") == "food_pace"
    assert suggestion_kind("Sao quỹ di chuyển hết nhanh vậy?") is None


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong"])
def test_every_chip_answers_without_llm(persona, no_llm):
    p, h = seeded(persona)
    before = get_store().get_state(f"{persona}:{h['X-Demo-Session']}")
    for chip in frontend_suggestions():
        msg = chat(p, h, chip)
        assert msg.text.strip(), chip
        assert "AI" not in msg.text or "Momchi" in msg.text  # không phải câu "mất kết nối AI"
    assert NoLLM.calls == 0
    after = get_store().get_state(f"{persona}:{h['X-Demo-Session']}")
    # Tiền mặt nằm ngoài MoMo: ghi khoản chi không đổi số dư; không câu nào tạo ra hay làm mất tiền.
    total = lambda s: s.wallet_balance + sum(f.balance for f in s.funds)  # noqa: E731
    assert total(before) == total(after)


def test_da_lat_chip_creates_goal_proposal(no_llm):
    p, h = seeded("sinhvien")
    msg = chat(p, h, "Tháng sau mình đi Đà Lạt 3 triệu")
    assert msg.proposals and msg.proposals[0].kind == "create_fund"


def test_top_spend_names_amounts(no_llm):
    p, h = seeded("vanphong")
    msg = chat(p, h, "Tháng này mình tiêu nhiều nhất vào đâu?")
    assert "nhiều nhất là" in msg.text and "đ" in msg.text


def test_typed_variant_still_goes_to_llm(monkeypatch):
    p, h = seeded("sinhvien")
    called = []

    class Spy:
        def converse(self, *a, **k):
            called.append(1)
            raise RuntimeError("offline")

    monkeypatch.setattr(llm_client, "_client", Spy())
    try:
        chat(p, h, "Tháng này mình tiêu nhiều nhất vào đâu, so với tháng trước?")
    finally:
        monkeypatch.setattr(llm_client, "_client", None)
    assert called
