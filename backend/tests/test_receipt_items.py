"""Đọc từng món trên hóa đơn: code kiểm tra đầu ra AI (giảm giá, khoản chưa rõ, dòng sai), mock
trả hóa đơn mẫu co giãn theo khoản thanh toán, endpoint không đổi state."""

import base64
import uuid

from fastapi.testclient import TestClient

from app import receipt_items
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import Category
from app.receipt_items import (
    DEMO_ITEMS,
    UNKNOWN_ITEM,
    demo_read,
    largest_remainder,
    parse,
    read_receipt_items,
    scale_amounts,
)

client = TestClient(app)
IMG = base64.b64encode(b"\xff\xd8\xff" + b"0" * 64).decode()


def _h() -> dict:
    return {"X-Demo-Session": str(uuid.uuid4())}


def _sum(r) -> int:
    return sum(i.amount for i in r.items)


def _real(monkeypatch):
    monkeypatch.setattr(receipt_items, "get_settings",
                        lambda: type("S", (), {"llm_provider": "bedrock"}))


# ---------- Tiện ích số ----------


def test_largest_remainder_sums_exactly():
    assert largest_remainder([1, 1, 1], 10) == [4, 3, 3]
    for w, t in [([45_000, 98_000, 7], 12_345), ([3, 5, 7], 0), ([1], 9)]:
        assert sum(largest_remainder(w, t)) == t


def test_scale_amounts_rounds_to_thousand_and_keeps_total():
    out = scale_amounts([45_000, 98_000, 64_000], 312_000)
    assert sum(out) == 312_000 and all(a % 1_000 == 0 and a > 0 for a in out)
    assert sum(scale_amounts([45_000, 98_000, 64_000], 312_345)) == 312_345


# ---------- Bản demo ----------


def test_demo_is_supermarket_bill_matching_its_total():
    r = demo_read()
    assert r.source == "demo" and "demo" in r.note and "demo" in (r.merchant or "")
    assert r.total == _sum(r) == sum(a for _, a, _ in DEMO_ITEMS)
    cats = {i.category for i in r.items}
    assert {Category.FOOD, Category.PERSONAL_CARE} <= cats


def test_demo_scales_to_expected_total():
    r = demo_read(652_000)
    assert r.total == _sum(r) == 652_000
    assert len(r.items) == len(DEMO_ITEMS) and all(i.amount > 0 for i in r.items)


# ---------- Kiểm tra đầu ra AI ----------


def test_parse_valid_items_and_clean_names():
    r = parse({"merchant": "  Bách hóa   XANH ", "total": 150_000, "readable": True, "items": [
        {"name": "  Rau   muống ", "amount": 20_000, "category": "an_uong"},
        {"name": "Dầu gội Clear " + "x" * 80, "amount": 130_000, "category": "cham_soc_ca_nhan"},
    ]})
    assert r.source == "ai" and r.merchant == "Bách hóa XANH" and r.total == 150_000
    assert r.items[0].name == "Rau muống" and len(r.items[1].name) <= 60
    assert _sum(r) == 150_000


def test_parse_drops_invalid_lines_and_maps_bad_category():
    r = parse({"total": 50_000, "readable": True, "items": [
        {"name": "", "amount": 10_000, "category": "an_uong"},
        {"name": "Âm", "amount": -5, "category": "an_uong"},
        {"name": "Chữ", "amount": "abc", "category": "an_uong"},
        {"name": "Bool", "amount": True, "category": "an_uong"},
        "không phải dict",
        {"name": "Lương", "amount": 20_000, "category": "thu_nhap"},
        {"name": "Lạ", "amount": 30_000, "category": "???"},
    ]})
    assert r.source == "ai" and [i.name for i in r.items] == ["Lương", "Lạ"]
    assert all(i.category == Category.OTHER for i in r.items) and _sum(r) == 50_000


def test_parse_distributes_bill_discount_proportionally():
    r = parse({"total": 270_000, "discount": 30_000, "readable": True, "items": [
        {"name": "A", "amount": 100_000, "category": "an_uong"},
        {"name": "B", "amount": 200_000, "category": "cham_soc_ca_nhan"},
    ]})
    assert [i.amount for i in r.items] == [90_000, 180_000] and _sum(r) == r.total


def test_parse_discount_with_odd_remainder_still_sums_to_total():
    r = parse({"total": 99_999, "discount": 1, "readable": True, "items": [
        {"name": "A", "amount": 33_333, "category": "an_uong"},
        {"name": "B", "amount": 33_333, "category": "an_uong"},
        {"name": "C", "amount": 33_334, "category": "an_uong"},
    ]})
    assert _sum(r) == 99_999


def test_parse_small_gap_goes_to_biggest_item():
    r = parse({"total": 101_500, "readable": True, "items": [
        {"name": "A", "amount": 70_000, "category": "an_uong"},
        {"name": "B", "amount": 30_000, "category": "an_uong"},
    ]})
    assert [i.amount for i in r.items] == [71_500, 30_000] and r.source == "ai"


def test_parse_big_gap_adds_unknown_line():
    r = parse({"total": 200_000, "readable": True, "items": [
        {"name": "A", "amount": 150_000, "category": "an_uong"},
    ]})
    assert r.items[-1].name == UNKNOWN_ITEM and r.items[-1].amount == 50_000
    assert r.items[-1].category == Category.OTHER and _sum(r) == 200_000
    assert "Khoản chưa rõ" in r.note


def test_parse_items_exceed_total_is_unreadable():
    r = parse({"total": 100_000, "readable": True, "items": [
        {"name": "A", "amount": 150_000, "category": "an_uong"},
    ]})
    assert r.source == "none" and not r.items and r.note


def test_parse_missing_total_uses_items_sum():
    r = parse({"readable": True, "items": [{"name": "A", "amount": 12_000, "category": "an_uong"}]})
    assert r.total == 12_000 and r.source == "ai"


def test_parse_unreadable_cases():
    for p in [None, "x", {"readable": False, "items": [{"name": "A", "amount": 1,
                                                         "category": "an_uong"}]},
              {"readable": True}, {"readable": True, "items": []},
              {"readable": True, "items": [{"name": "", "amount": 0}]},
              {"readable": True, "discount": 500_000, "items": [
                  {"name": "A", "amount": 100_000, "category": "an_uong"}]},
              {"readable": True, "total": 0, "items": [
                  {"name": "A", "amount": 100_000, "category": "an_uong"}]}]:
        assert parse(p).source == "none", p


def test_parse_caps_item_count():
    items = [{"name": f"M{i}", "amount": 1_000, "category": "an_uong"} for i in range(80)]
    r = parse({"readable": True, "items": items})
    assert len(r.items) <= 60 and _sum(r) == r.total


# ---------- Gọi AI (giả) ----------


def test_read_with_llm_uses_new_tool_and_image(monkeypatch):
    _real(monkeypatch)
    llm = MockLLM([LLMResponse(text="", tool_calls=[{"name": "read_receipt_items", "input": {
        "merchant": "WinMart", "total": 120_000, "readable": True, "items": [
            {"name": "Sữa", "amount": 50_000, "category": "an_uong"},
            {"name": "Kem đánh răng", "amount": 70_000, "category": "cham_soc_ca_nhan"}]}}])])
    r = read_receipt_items(b"\xff\xd8img", "image/png", llm)
    assert r.source == "ai" and r.merchant == "WinMart" and len(r.items) == 2
    call = llm.calls[0]
    assert call["tool_choice"] == "read_receipt_items"
    assert call["messages"][0]["content"][0]["image"]["format"] == "png"
    assert call["tools"][0]["toolSpec"]["name"] == "read_receipt_items"


def test_read_llm_error_or_no_tool_is_unreadable(monkeypatch):
    _real(monkeypatch)

    class Boom:
        def converse(self, *a, **k):
            raise RuntimeError("throttled")

    assert read_receipt_items(b"img", "image/jpeg", Boom()).source == "none"
    assert read_receipt_items(b"img", "image/jpeg", MockLLM([LLMResponse(text="xin chào")])
                              ).source == "none"
    assert read_receipt_items(b"img", "image/jpeg", None).source == "none"
    assert read_receipt_items(b"img", "image/gif", MockLLM()).source == "none"


def test_mock_provider_never_calls_llm():
    llm = MockLLM()
    r = read_receipt_items(b"img", "image/jpeg", llm, expected_total=300_000)
    assert r.source == "demo" and r.total == 300_000 and not llm.calls


# ---------- Endpoint ----------


def test_endpoint_demo_scaled_and_changes_nothing():
    h = _h()
    before = client.get("/api/users/vanphong/state", headers=h).json()
    txs = client.get("/api/users/vanphong/transactions", headers=h).json()
    r = client.post("/api/users/vanphong/receipt/items", headers=h,
                    json={"image_base64": IMG, "media_type": "image/jpeg",
                          "expected_total": 486_500})
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["source"] == "demo" and got["total"] == 486_500
    assert sum(i["amount"] for i in got["items"]) == 486_500
    assert set(got) == {"merchant", "total", "items", "source", "note"}
    assert client.get("/api/users/vanphong/state", headers=h).json() == before
    assert client.get("/api/users/vanphong/transactions", headers=h).json() == txs


def test_endpoint_rejects_bad_base64_and_big_image():
    r = client.post("/api/users/sinhvien/receipt/items", headers=_h(),
                    json={"image_base64": "không phải base64 !!!!"})
    assert r.status_code == 422
    big = base64.b64encode(b"0" * 3_000_001).decode()
    r = client.post("/api/users/sinhvien/receipt/items", headers=_h(), json={"image_base64": big})
    assert r.status_code == 413


def test_endpoint_counts_user_llm_budget(monkeypatch):
    """Không ở mock: mỗi lần đọc trừ một lượt AI/ngày của user như /receipt."""
    from datetime import datetime

    from app.api import routes
    from app.store import get_store

    _real(monkeypatch)
    resp = LLMResponse(text="", tool_calls=[{"name": "read_receipt_items", "input": {
        "readable": True, "items": [{"name": "A", "amount": 10_000, "category": "an_uong"}]}}])
    monkeypatch.setattr(routes, "get_llm", lambda: MockLLM([resp]))
    h = _h()
    uid = f"sinhvien:{h['X-Demo-Session']}"
    day = datetime.now(routes.VN_TZ).date()
    before = get_store().llm_calls(uid, day)
    r = client.post("/api/users/sinhvien/receipt/items", headers=h, json={"image_base64": IMG})
    assert r.status_code == 200 and r.json()["source"] == "ai"
    assert get_store().llm_calls(uid, day) == before + 1
