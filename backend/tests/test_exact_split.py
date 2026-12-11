"""Tài khoản thật: Ăn uống riêng, Đi lại riêng, và lúc duyệt mỗi Quỹ nhận đúng số nó cần tới kỳ
thu nhập (approve._distribute exact=True); phần dư vào Dự phòng. Hồ sơ demo giữ cách cũ."""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import identity
from app.api import auth_routes, routes
from app.main import app
from app.store.memory import MemoryStore

client = TestClient(app)
TODAY = date(2026, 12, 11)
PASSWORD = "matkhau-dai-123"
# Hồ sơ người dùng báo lỗi: đi lại ~495k/tháng (dưới ngưỡng 500k cũ) → từng bị gộp, Quỹ Chi tiêu
# nhận 4,7tr / 5tr trong ví.
HIHI = {"income_kind": "fixed", "monthly_income": 5_000_000, "income_day": 27,
        "rent": 2_500_000, "rent_day": 5, "daily_spend": 100_000, "subscriptions": [],
        "cooks": True, "balance": 5_000_000, "spend_focus": ["an_uong", "di_chuyen"],
        "commute": "ride", "runs_short": "rarely", "region": "tp_hcm", "age_band": "duoi_23",
        "occupation": "sinh_vien"}


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY)
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    return s


def _account(profile: dict) -> tuple[str, dict]:
    r = client.post("/api/auth/signup",
                    json={"username": f"u{uuid.uuid4().hex[:10]}", "password": PASSWORD})
    assert r.status_code == 201, r.text
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    r = client.put("/api/auth/me/profile", headers=h, json=profile)
    assert r.status_code == 200, r.text
    return r.json()["user_id"], h


def _plan_and_preview(uid: str, h: dict) -> tuple[dict, dict]:
    plan = client.post(f"/api/users/{uid}/plan", headers=h).json()
    pv = client.post(f"/api/users/{uid}/plan/split-preview", headers=h, json={"plan": plan})
    assert pv.status_code == 200, pv.text
    return plan, pv.json()


def _fund(plan: dict, fid: str) -> dict:
    return next(i["fund"] for i in plan["funds"] if i["fund"]["id"] == fid)


def test_account_keeps_food_and_transport_separate_even_when_transport_is_small(store):
    uid, h = _account(HIHI)
    plan, _ = _plan_and_preview(uid, h)
    ids = [i["fund"]["id"] for i in plan["funds"]]
    assert "chi-tieu" not in ids and {"an-uong", "di-chuyen"} <= set(ids)
    assert _fund(plan, "an-uong")["categories"] == ["an_uong"]
    assert _fund(plan, "di-chuyen")["categories"] == ["di_chuyen"]


def test_account_approval_gives_daily_funds_only_what_they_need(store):
    uid, h = _account(HIHI)
    plan, pv = _plan_and_preview(uid, h)
    moves = pv["moves"]
    # Quỹ chi hằng ngày: đúng đủ chi tới kỳ thu nhập (ghi chú "Đủ chi tới …"), không ôm tiền dư.
    for fid in ("an-uong", "di-chuyen"):
        assert pv["notes"][fid].startswith("Đủ chi tới")
    assert moves["an-uong"] + moves["di-chuyen"] < 1_500_000  # trước: 4,7tr
    # Dự phòng đủ mục tiêu và nhận phần dư, có câu giải thích.
    buffer = _fund(plan, "du-phong")
    assert moves["du-phong"] >= buffer["target"]
    assert moves["du-phong"] > moves["an-uong"]
    assert "Tiền dư sau khi các Quỹ đủ chi tới" in pv["notes"]["du-phong"]
    # Vui chơi: phần nhỏ theo tỉ lệ tới kỳ thu nhập, không phải 0, không phải cả tháng.
    split = next(r for r in plan["rules"] if r["type"] == "on_income_split")
    assert 0 < moves["vui-choi"] <= 5_000_000 * split["allocations"]["vui-choi"]


def test_account_approval_conserves_money(store):
    uid, h = _account(HIHI)
    plan, pv = _plan_and_preview(uid, h)
    r = client.post(f"/api/users/{uid}/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    body = r.json()
    st = body.get("state", body)
    balances = {f["id"]: f["balance"] for f in st["funds"]}
    assert sum(balances.values()) + st["wallet_balance"] == HIHI["balance"]
    assert {k: balances[k] for k in pv["moves"]} == pv["moves"]  # duyệt = xem trước


def test_demo_personas_keep_proportional_split():
    """Hồ sơ demo không đổi: phần dư vẫn chia theo tỉ lệ chia lương (Vui chơi có tiền)."""
    h = {"X-Demo-Session": f"exact-{uuid.uuid4().hex[:6]}"}
    plan = client.post("/api/users/vanphong/plan", headers=h).json()
    pv = client.post("/api/users/vanphong/plan/split-preview", headers=h,
                     json={"plan": plan}).json()
    assert pv["moves"]["vui-choi"] > 0
    assert pv["moves"]["an-uong"] > 1_000_000
