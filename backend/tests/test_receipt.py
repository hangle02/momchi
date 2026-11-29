"""Đọc ảnh hóa đơn: chỉ đọc (không đổi state), code kiểm tra đầu ra AI, mock trả số mẫu."""

import base64
import uuid

from fastapi.testclient import TestClient

from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import Category
from app.receipt import parse, read_receipt

client = TestClient(app)
IMG = base64.b64encode(b"\xff\xd8\xff" + b"0" * 64).decode()


def _h() -> dict:
    return {"X-Demo-Session": str(uuid.uuid4())}


def test_endpoint_mock_returns_demo_and_changes_nothing():
    h = _h()
    before = client.get("/api/users/sinhvien/state", headers=h).json()
    txs = client.get("/api/users/sinhvien/transactions", headers=h).json()
    r = client.post("/api/users/sinhvien/receipt", headers=h,
                    json={"image_base64": IMG, "media_type": "image/jpeg"})
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["source"] == "demo" and got["amount"] == 65_000 and "demo" in got["note"]
    assert client.get("/api/users/sinhvien/state", headers=h).json() == before
    assert client.get("/api/users/sinhvien/transactions", headers=h).json() == txs


def test_endpoint_rejects_bad_base64():
    r = client.post("/api/users/sinhvien/receipt", headers=_h(),
                    json={"image_base64": "không phải base64 !!!!", "media_type": "image/jpeg"})
    assert r.status_code == 422


def test_parse_valid():
    got = parse({"merchant": "  Phở   Thìn ", "total": 60_000, "category": "an_uong",
                 "readable": True})
    assert (got.source, got.merchant, got.amount, got.category) == (
        "ai", "Phở Thìn", 60_000, Category.FOOD)


def test_parse_rejects_unreadable_or_bad_total():
    for p in [None, {"readable": False, "total": 50_000}, {"readable": True},
              {"readable": True, "total": 0}, {"readable": True, "total": 2_000_000_000},
              {"readable": True, "total": "abc"}, {"readable": True, "total": 10, "category": "?"}]:
        assert parse(p).source == "none", p


def test_parse_drops_income_category():
    assert parse({"total": 10_000, "category": "thu_nhap", "readable": True}).category is None


def test_read_with_llm_uses_tool_and_image(monkeypatch):
    from app import receipt

    monkeypatch.setattr(receipt, "get_settings", lambda: type("S", (), {"llm_provider": "bedrock"}))
    llm = MockLLM([LLMResponse(text="", tool_calls=[{"name": "read_receipt", "input": {
        "merchant": "Bánh mì Huỳnh Hoa", "total": 68_000, "category": "an_uong",
        "readable": True}}])])
    got = read_receipt(b"\xff\xd8img", "image/jpeg", llm)
    assert got.source == "ai" and got.amount == 68_000
    content = llm.calls[0]["messages"][0]["content"]
    assert content[0]["image"]["format"] == "jpeg" and llm.calls[0]["tool_choice"] == "read_receipt"


def test_read_llm_error_falls_back_to_manual(monkeypatch):
    from app import receipt

    monkeypatch.setattr(receipt, "get_settings", lambda: type("S", (), {"llm_provider": "bedrock"}))

    class Boom:
        def converse(self, *a, **k):
            raise RuntimeError("throttled")

    assert read_receipt(b"img", "image/jpeg", Boom()).source == "none"
