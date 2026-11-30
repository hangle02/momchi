"""Hỏi Momchi: "Kiểm trước tin sau" (agent/safety.py). Nhận ra dấu hiệu lừa đảo bằng code,
trả lời ngay, không gọi LLM, không tạo Lời dặn, không đổi số dư."""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.agent.loop import run_chat
from app.agent.safety import REPLIES, ScamKind, detect_scam, safety_reply
from app.agent.tools import AgentContext
from app.llm import client as llm_client
from app.llm.client import MockLLM
from app.main import app
from tests.test_chat_agent import NOW, fixture_state, total

client = TestClient(app)


@pytest.mark.parametrize("text,kind", [
    ("Người tự xưng công an bảo mình chuyển tiền sang tài khoản an toàn", ScamKind.IMPERSONATION),
    ("Nhân viên ngân hàng gọi bảo đọc mã OTP để xác minh", ScamKind.IMPERSONATION),
    ("Tổng đài MoMo gọi bảo tài khoản bị khóa, cần cung cấp OTP", ScamKind.IMPERSONATION),
    ("Mình trúng thưởng điện thoại, họ bảo chuyển 500k phí nhận quà", ScamKind.PRIZE),
    ("Có người nhắn mình chuyển 5tr để nhận tiền thưởng qua zalo", ScamKind.PRIZE),
    ("Họ bảo nạp 500k làm nhiệm vụ rồi mới rút hoa hồng", ScamKind.PRIZE),
    ("Shop bảo đóng phí 200k thì được nhận quà", ScamKind.PRIZE),
    ("Mình định vay app 2 triệu để sửa xe", ScamKind.LOAN),
    ("Có nên vay online không Momchi?", ScamKind.LOAN),
    ("Bạn mình chỉ chỗ vay nóng, lãi ngày thôi", ScamKind.LOAN),
    ("Em họ nhắn Zalo mượn 3 triệu gấp", ScamKind.BORROW),
    ("Có người nhắn Facebook bảo chuyển gấp 2tr cho mẹ", ScamKind.BORROW),
    ("Bạn cũ gọi mượn tiền gấp", ScamKind.BORROW),
])
def test_detects_scam_signals(text, kind):
    assert detect_scam(text) == kind
    assert safety_reply(text) == REPLIES[kind]


@pytest.mark.parametrize("text", [
    "Cơm trưa 55k",
    "Tháng sau mình đi Đà Lạt 3 triệu",
    "Sao quỹ ăn uống hết nhanh vậy?",
    "Bạn trả lại tiền cho vay 200k",
    "Lương về 15 triệu chia sao cho hợp lý?",
    "Mình cần tiền gấp sửa điện thoại 1,5 triệu",  # tự cần tiền: đi "Cần tiền gấp", không cảnh báo
    "Được tiền thưởng Tết 2tr, chuyển vào Quỹ Dự phòng nhé",  # tiền vào, không phải lừa
    "Nhận hoa hồng 800k, chuyển vào Quỹ chi tiêu",
    "Chuyển từ Quỹ về ví để rút tiền mặt",
    "Chuyển 1tr vào Quỹ để nhận lãi Sinh lời",
    "Mình chuyển tiền điện xong được hoàn tiền 10k",
])
def test_ignores_normal_messages(text):
    assert detect_scam(text) is None and safety_reply(text) is None


def test_impersonation_wins_over_loan_and_borrow():
    text = "Công an nhắn mượn gấp, bảo chuyển rồi đi vay app trả sau"
    assert detect_scam(text) == ScamKind.IMPERSONATION


def test_replies_never_push_loans_or_links():
    for reply in REPLIES.values():
        assert "http" not in reply and "www" not in reply
        assert "Momchi" in reply or "Kiểm trước" in reply
    assert "Cần tiền gấp" in REPLIES[ScamKind.LOAN]
    assert "OTP" in REPLIES[ScamKind.IMPERSONATION]


def test_run_chat_answers_by_code_without_llm_or_proposals():
    created = []
    st = fixture_state("sinhvien")
    before = total(st)
    ctx = AgentContext(state=st, proposals=[], now=NOW, user_text="",
                       save_proposal=created.append, route=lambda tx: None,
                       simulate=lambda: None, analysis=lambda: None)
    llm = MockLLM()
    res = run_chat(ctx, "Em họ nhắn Zalo mượn 3 triệu gấp", [], llm, 10)
    assert res.llm_calls == 0 and llm.calls == []
    assert res.message.text == REPLIES[ScamKind.BORROW] and res.message.proposals == []
    assert created == [] and total(st) == before


def test_chat_api_warns_and_keeps_money(monkeypatch):
    llm = MockLLM()
    monkeypatch.setattr(llm_client, "_client", llm)
    h = {"X-Demo-Session": str(uuid.uuid4())}
    before = client.get("/api/users/vanphong/state", headers=h).json()
    r = client.post("/api/users/vanphong/chat", headers=h,
                    json={"text": "Nhân viên ngân hàng gọi bảo đọc mã OTP"})
    assert r.status_code == 200
    msg = r.json()
    assert msg["text"] == REPLIES[ScamKind.IMPERSONATION] and msg["proposals"] == []
    assert llm.calls == []
    after = client.get("/api/users/vanphong/state", headers=h).json()
    assert after["funds"] == before["funds"] and after["wallet_balance"] == before["wallet_balance"]
    history = client.get("/api/users/vanphong/chat", headers=h).json()
    assert [m["role"] for m in history[-2:]] == ["user", "assistant"]
