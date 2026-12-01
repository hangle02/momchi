"""Hỏi Momchi: kể "vừa nhận tiền" → Lời dặn `record_income` soạn ngay (code, không cần LLM); duyệt
thì ghi như form "Thu" (tổng ví + Quỹ tăng đúng số tiền). Và: lỗi kỹ thuật của tool không lọt vào
câu trả lời cho người dùng."""

import pytest

from app.agent.loop import TOOL_FAIL_TEXT, income_fast_path, income_source, strip_tech_errors
from app.agent.proposals import ApplyError, apply_proposal
from app.agent.tools import AgentContext, run_tool
from app.llm import client as llm_client
from app.llm.client import LLMResponse, MockLLM
from app.models import Direction, PaymentChannel, Proposal
from app.store import get_store
from tests.test_chat_agent import (
    NOW,
    api_state,
    chat,
    client,
    fixture_state,
    seeded,
    tool_use,
    total,
)


@pytest.fixture
def mock_llm(monkeypatch):
    """MockLLM có kịch bản làm client của get_llm() (như tests/test_chat_agent.py)."""
    def install(*queue: LLMResponse) -> MockLLM:
        llm = MockLLM(list(queue))
        monkeypatch.setattr(llm_client, "_client", llm)
        return llm
    yield install
    monkeypatch.setattr(llm_client, "_client", None)


def _ctx(persona: str = "sinhvien", text: str = "") -> tuple[AgentContext, list[Proposal]]:
    saved: list[Proposal] = []
    ctx = AgentContext(state=fixture_state(persona), proposals=[], now=NOW, user_text=text,
                       save_proposal=saved.append, route=lambda tx: None,
                       simulate=lambda: None, analysis=lambda: None, current_text=text)
    return ctx, saved


# ---------- nhận ra câu "vừa nhận tiền" ----------


@pytest.mark.parametrize("text,amount,source,cash", [
    ("mình vừa nhận 5 tr tiền lương", 5_000_000, "Lương", False),
    ("Lương về 12tr rồi", 12_000_000, "Lương", False),
    ("mẹ gửi 2tr", 2_000_000, "Mẹ gửi", False),
    ("Khách trả 3tr500 tiền thiết kế", 3_500_000, "Khách trả", False),
    ("Bạn trả lại 200k tiền mặt", 200_000, "Được trả lại", True),
    ("vừa nhận 1tr thưởng", 1_000_000, "Tiền thưởng", False),
])
def test_income_fast_path_drafts_proposal(text, amount, source, cash):
    ctx, saved = _ctx(text=text)
    before = total(ctx.state)
    reply = income_fast_path(ctx, text)
    assert reply and "Duyệt" in reply
    assert [p.kind for p in saved] == ["record_income"]
    pl = saved[0].payload
    assert (pl["amount"], pl["source"], pl["cash"]) == (amount, source, cash)
    assert total(ctx.state) == before  # chỉ soạn, chưa có tiền nào đổi


@pytest.mark.parametrize("text", [
    "Bao giờ mình có lương?",
    "Tháng sau nhận lương 10tr thì chia sao?",
    "Mỗi lần nhận lương để riêng 10% cho Quỹ Dự phòng",
    "Nhận lương 5tr chuyển vào Quỹ Dự phòng giúp mình",
    "Mình chưa nhận lương",
    "Cơm trưa 55k",
    "nhận lương rồi",  # không có số tiền: để model hỏi lại
    "Lương 10tr mà tiền nhà 4tr",  # không có động từ nhận
])
def test_income_fast_path_ignores_other_messages(text):
    ctx, saved = _ctx(text=text)
    assert income_fast_path(ctx, text) is None and saved == []


def test_income_source_default():
    assert income_source("vừa có 300k tiền về") == "Tiền về"


def test_log_income_rejects_amount_not_in_message():
    ctx, saved = _ctx(text="mình vừa nhận lương")
    out, ok = run_tool(ctx, "log_income", {"amount": 5_000_000, "source": "Lương"})
    assert not ok and saved == []
    assert "không có trong tin nhắn" in out["errors"][0]


def test_pure_apply_refuses_record_income():
    """apply_proposal không được lặng lẽ đánh dấu đã duyệt mà không ghi tiền."""
    p = Proposal(id="p1", kind="record_income", payload={"amount": 1}, reason="x")
    with pytest.raises(ApplyError):
        apply_proposal(fixture_state("sinhvien"), p, NOW)


# ---------- qua API: chat soạn, duyệt mới ghi ----------


def test_chat_drafts_without_llm_then_approve_adds_exact_amount(mock_llm):
    llm = mock_llm()  # không có kịch bản: nếu chat gọi LLM thì không ra Lời dặn
    uid, h = seeded("vanphong")
    before = api_state("vanphong", h)
    msg = chat("vanphong", h, "mình vừa nhận 5 tr tiền lương")
    assert llm.calls == []
    assert [p.kind for p in msg.proposals] == ["record_income"]
    assert "Duyệt" in msg.text
    assert api_state("vanphong", h) == before  # soạn thôi, chưa đổi gì
    assert get_store().list_appended_transactions(uid) == []

    pid = msg.proposals[0].id
    r = client.post(f"/api/users/vanphong/proposals/{pid}/approve", headers=h)
    assert r.status_code == 200, r.text
    approved = r.json()
    assert approved["status"] == "approved" and approved["payload"]["result"]
    after = api_state("vanphong", h)
    assert total(after) == total(before) + 5_000_000  # đúng số tiền vào, không hơn không kém
    txs = get_store().list_appended_transactions(uid)
    assert [(t.amount, t.direction, t.merchant, t.channel) for t in txs] == [
        (5_000_000, Direction.IN, "Lương", PaymentChannel.TRANSFER)]
    assert approved["payload"]["tx_id"] == txs[0].id

    again = client.post(f"/api/users/vanphong/proposals/{pid}/approve", headers=h)
    assert again.status_code == 409
    assert total(api_state("vanphong", h)) == total(after)


def test_cash_income_only_tracked(mock_llm):
    mock_llm()
    uid, h = seeded("sinhvien")
    before = api_state("sinhvien", h)
    msg = chat("sinhvien", h, "mẹ cho 500k tiền mặt")
    pid = msg.proposals[0].id
    assert client.post(f"/api/users/sinhvien/proposals/{pid}/approve", headers=h).status_code == 200
    assert total(api_state("sinhvien", h)) == total(before)  # tiền mặt ngoài MoMo
    txs = get_store().list_appended_transactions(uid)
    assert [(t.amount, t.channel) for t in txs] == [(500_000, PaymentChannel.CASH)]


def test_reject_income_changes_nothing(mock_llm):
    mock_llm()
    uid, h = seeded("vanphong")
    before = api_state("vanphong", h)
    pid = chat("vanphong", h, "Lương về 12tr rồi").proposals[0].id
    assert client.post(f"/api/users/vanphong/proposals/{pid}/reject", headers=h).status_code == 200
    assert api_state("vanphong", h) == before
    assert get_store().list_appended_transactions(uid) == []


def test_llm_can_call_log_income(mock_llm):
    """Câu code không bắt được (nhiều ý) thì model gọi tool, vẫn ra Lời dặn ngay."""
    mock_llm(tool_use("log_income", {"amount": 3_000_000, "source": "Khách trả"}),
             LLMResponse(text="Momchi soạn Lời dặn ghi 3tr khách trả rồi nè, bạn duyệt nhé."))
    _, h = seeded("vanphong")
    msg = chat("vanphong", h, "Hôm nay khách chuyển khoản cho mình 3tr, vui ghê")
    assert [p.kind for p in msg.proposals] == ["record_income"]
    assert msg.proposals[0].payload["amount"] == 3_000_000


# ---------- A: lỗi kỹ thuật không lọt ra ----------


LEAK = ('Momchi vừa soạn Lời dặn thêm quy tắc chia tiền vào Quỹ Dự phòng nhưng gặp lỗi: "rule sai '
        'schema: on_income_split.allocations: Input should be a valid dictionary". Hiện tại, '
        'Momchi chưa làm được việc này. Bạn có muốn thử lại không?')


def test_strip_tech_errors():
    assert strip_tech_errors("Quỹ Ăn uống còn 1,2tr nha.") == "Quỹ Ăn uống còn 1,2tr nha."
    out = strip_tech_errors(LEAK)
    assert out and "schema" not in out and "on_income_split" not in out
    assert "chưa làm được" in out
    assert strip_tech_errors('Lỗi "Input should be a valid integer". Thử lại không?') is None


def test_chat_never_shows_validator_error(mock_llm):
    bad_rule = {"change": "add", "rule": {"type": "on_income_split", "allocations": [1]},
                "reason": "x", "if_not": "y"}
    mock_llm(tool_use("propose_rule_change", bad_rule, "a"),
             tool_use("propose_rule_change", bad_rule, "b"),
             LLMResponse(text='Gặp lỗi: "rule sai schema: on_income_split.allocations: Input '
                              'should be a valid dictionary". Bạn có muốn thử lại không?'))
    _, h = seeded("vanphong")
    msg = chat("vanphong", h, "Chia lương kiểu khác giúp mình")
    assert "schema" not in msg.text and "Input should" not in msg.text
    assert msg.text == TOOL_FAIL_TEXT and msg.proposals == []
