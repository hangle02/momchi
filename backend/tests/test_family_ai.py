"""Nhà Mình: AI đọc câu thiết lập và soạn câu "Con hơi kẹt". Code kiểm tra mọi đầu ra AI,
không có AI thì dùng quy tắc / câu soạn sẵn, không đổi state."""

import uuid

from fastapi.testclient import TestClient

from app import family_ai
from app.family_ai import FALLBACK, StuckRequest, draft_stuck_messages, parse_setup, rule_parse
from app.llm.client import LLMResponse, MockLLM
from app.main import app

client = TestClient(app)


def _h() -> dict:
    return {"X-Demo-Session": str(uuid.uuid4())}


def _real(monkeypatch):
    fake = type("S", (), {"llm_provider": "bedrock"})
    monkeypatch.setattr(family_ai, "get_settings", lambda: fake)


# ---------- Đọc câu bằng quy tắc (đường lui, cũng là chế độ mock)

def test_rule_parse_study_sentence():
    d = rule_parse("Con Lan 19 tuổi lên Sài Gòn học, mỗi tháng gửi 5tr ngày 1, "
                   "trọ 3tr đóng ngày 5, điện nước 300k")
    assert d.source == "rule" and d.scenario == "study"
    assert (d.name, d.age) == ("Lan", 19)
    assert (d.monthly, d.deposit_day) == (5_000_000, 1)
    assert (d.rent, d.rent_day, d.utilities) == (3_000_000, 5, 300_000)


def test_rule_parse_allowance_and_lixi():
    a = rule_parse("Mỗi tuần cho con 200k tiêu vặt, trên 100k thì hỏi ba mẹ")
    assert a.scenario == "allowance" and a.weekly == 200_000 and a.threshold == 100_000
    b = rule_parse("Bé Na 9 tuổi, Tết này muốn có Quỹ lì xì riêng")
    assert b.scenario == "lixi" and (b.name, b.age) == ("Na", 9)


def test_rule_parse_without_accents_and_unknown():
    d = rule_parse("con hoc xa nha, tien tro 2,5 trieu")
    assert d.scenario == "study" and d.rent == 2_500_000
    assert rule_parse("xin chào").source == "none"


def test_rule_parse_tr_shorthand():
    d = rule_parse("Con Hằng 20 tuổi lên Sài Gòn học, trọ 2tr8 đóng ngày 5, điện nước 400k, "
                   "mỗi tháng gửi 6 triệu ngày 1")
    assert (d.rent, d.utilities, d.monthly) == (2_800_000, 400_000, 6_000_000)
    assert (d.rent_day, d.deposit_day) == (5, 1)
    assert rule_parse("học xa, tiền trọ 2 triệu 500").rent == 2_500_000


def test_rent_over_monthly_drops_monthly():
    d = rule_parse("Con học xa, mỗi tháng gửi 2tr, trọ 3tr")
    assert d.rent == 3_000_000 and d.monthly is None


# ---------- Có AI: code kiểm tra đầu ra

def test_ai_setup_validated(monkeypatch):
    _real(monkeypatch)
    llm = MockLLM([LLMResponse(text="", tool_calls=[{"name": "family_setup", "input": {
        "scenario": "study", "name": "Lan", "age": 19, "monthly": 5_000_000, "rent": 3_000_000,
        "rent_day": 40, "utilities": -5}}])])
    d = parse_setup("Con Lan lên Sài Gòn học", llm)
    assert d.source == "ai" and d.monthly == 5_000_000 and d.rent == 3_000_000
    assert d.rent_day is None and d.utilities is None  # ngoài khoảng: bỏ, không đoán


def test_ai_setup_error_falls_back_to_rules(monkeypatch):
    _real(monkeypatch)

    class Boom:
        def converse(self, *a, **k):
            raise RuntimeError("hết lượt")

    d = parse_setup("Mỗi tuần cho con 200k tiêu vặt", Boom())
    assert d.source == "rule" and d.weekly == 200_000


def test_stuck_messages_drop_numbers_and_emoji(monkeypatch):
    _real(monkeypatch)
    msgs = [
        "Con cần 400k tiền trọ ạ",  # có số: ba mẹ không được thấy số khi con chưa bật
        "Ba mẹ ơi, tuần này gọi con chút nha",
        "Con nhớ cơm nhà quá \U0001F622",
    ]
    llm = MockLLM([LLMResponse(text="", tool_calls=[
        {"name": "soft_messages", "input": {"messages": msgs}}])])
    d = draft_stuck_messages(StuckRequest(reason="rent", due_in_days=4), llm)
    assert d.source == "ai" and len(d.messages) == 3
    assert not any(ch.isdigit() for m in d.messages for ch in m)
    assert "Con nhớ cơm nhà quá" in d.messages


def test_stuck_messages_mock_uses_fallback():
    d = draft_stuck_messages(StuckRequest(reason="self"), None)
    assert d.source == "rule" and d.messages == FALLBACK["self"]


# ---------- API: không đổi state

def test_endpoints_change_nothing():
    h = _h()
    before = client.get("/api/users/sinhvien/state", headers=h).json()
    r = client.post("/api/users/sinhvien/family/parse-setup", headers=h,
                    json={"text": "Con học xa nhà, trọ 3tr ngày 5, mỗi tháng 5tr"})
    assert r.status_code == 200 and r.json()["scenario"] == "study"
    r = client.post("/api/users/sinhvien/family/stuck-messages", headers=h,
                    json={"reason": "rent", "due_in_days": 3})
    assert r.status_code == 200 and len(r.json()["messages"]) == 3
    assert client.get("/api/users/sinhvien/state", headers=h).json() == before
    r = client.post("/api/users/sinhvien/family/parse-setup", headers=h, json={"text": "x" * 400})
    assert r.status_code == 422
