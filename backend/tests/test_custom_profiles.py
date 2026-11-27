"""Hồ sơ tự tạo (POST /api/profiles): mã hồ sơ, bộ sinh giao dịch, luồng đầy đủ + bảo toàn tiền."""

import uuid
from collections import defaultdict

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.store.personas import list_personas, load_persona, persona_exists
from app.store.synth import (
    SUBSCRIPTIONS,
    ProfileSpec,
    custom_persona,
    decode_profile_id,
    encode_profile_id,
)

client = TestClient(app)


def _h() -> dict[str, str]:
    return {"X-Demo-Session": str(uuid.uuid4())}


# Các hoàn cảnh cực đoan + bình thường
SPECS = {
    "mac_dinh": {},
    "sinh_vien_it_tien": {"income_kind": "variable", "monthly_income": 6_000_000, "income_day": 2,
                          "rent": 2_500_000, "daily_spend": 60_000,
                          "subscriptions": ["netflix", "icloud"], "balance": 800_000},
    "freelancer_tu_nau": {"income_kind": "lump", "monthly_income": 25_000_000, "rent": 6_000_000,
                          "rent_day": 1, "daily_spend": 300_000, "cooks": True,
                          "subscriptions": ["gym", "internet", "spotify"], "balance": 12_000_000},
    "nha_hon_nua_luong": {"monthly_income": 5_000_000, "rent": 4_000_000, "daily_spend": 150_000,
                          "subscriptions": [], "balance": 0},
    "thu_nhap_rat_thap": {"monthly_income": 1_000_000, "rent": 0, "daily_spend": 20_000,
                          "subscriptions": [], "balance": 0},
    "khong_dang_ky_nao": {"monthly_income": 30_000_000, "rent": 0, "daily_spend": 500_000,
                          "subscriptions": [], "cooks": True, "balance": 50_000_000},
}


# ---------- Mã hồ sơ ----------


@pytest.mark.parametrize("raw", SPECS.values(), ids=SPECS.keys())
def test_id_round_trip(raw):
    spec = ProfileSpec(**raw, seed=4242)
    pid = encode_profile_id(spec)
    assert pid.startswith("u_") and pid.isidentifier()
    assert decode_profile_id(pid) == spec


def test_spec_normalizes_money_and_subscription_order():
    spec = ProfileSpec(monthly_income=10_000_999, subscriptions=["gym", "netflix"])
    assert spec.monthly_income == 10_000_000
    assert spec.subscriptions == ["netflix", "gym"]


def test_spec_rejects_unknown_subscription():
    with pytest.raises(ValueError):
        ProfileSpec(subscriptions=["hbo"])


@pytest.mark.parametrize("pid", [
    "u_f10000_5_3000_5_1_120_3000",          # thiếu seed
    "u_f010000_5_3000_5_1_120_3000_1",       # số 0 đầu (không chuẩn → hai mã cùng một hồ sơ)
    "u_f999_5_3000_5_1_120_3000_1",          # thu nhập < 1tr
    "u_f10000_29_3000_5_1_120_3000_1",       # ngày 29
    "u_f10000_5_3000_5_999_120_3000_1",      # bit đăng ký không tồn tại
    "u_x10000_5_3000_5_1_120_3000_1",        # kiểu thu nhập lạ
    "u_../../etc/passwd",
])
def test_bad_ids_are_unknown(pid):
    with pytest.raises(KeyError):
        decode_profile_id(pid)
    assert not persona_exists(pid)


# ---------- Bộ sinh ----------


def test_generation_is_deterministic():
    pid = encode_profile_id(ProfileSpec(seed=7))
    assert custom_persona(pid) == custom_persona(pid)
    other = encode_profile_id(ProfileSpec(seed=8))
    assert custom_persona(pid)["transactions"] != custom_persona(other)["transactions"]


@pytest.mark.parametrize("raw", SPECS.values(), ids=SPECS.keys())
def test_history_matches_answers(raw):
    spec = ProfileSpec(**raw, seed=99)
    data = load_persona(encode_profile_id(spec))
    txs = data["transactions"]
    assert data["starting_balance"] == spec.balance
    assert data["rescue_scenario"] is None
    assert len({t["id"] for t in txs}) == len(txs)
    assert all(t["amount"] > 0 for t in txs)

    income_by_month: dict[str, int] = defaultdict(int)
    for t in txs:
        if t["direction"] == "in":
            income_by_month[t["date"][:7]] += t["amount"]
    assert len(income_by_month) == 6
    avg_income = sum(income_by_month.values()) / 6
    assert 0.6 * spec.monthly_income <= avg_income <= 1.4 * spec.monthly_income

    # Tiền nhà đúng ngày, đúng số, mỗi tháng một lần
    rent = [t for t in txs if t["raw_desc"] == "Tiền nhà"]
    assert len(rent) == (6 if spec.rent else 0)
    assert all(t["amount"] == spec.rent and int(t["date"][8:]) == spec.rent_day for t in rent)

    # Mỗi khoản đăng ký đã chọn xuất hiện đủ 6 tháng; khoản không chọn thì không có
    for key, (merchant, *_rest) in SUBSCRIPTIONS.items():
        n = sum(1 for t in txs if t["merchant"] == merchant)
        assert n == (6 if key in spec.subscriptions else 0), key

    # Chi hằng ngày (không tính nhà, hóa đơn, đăng ký, chi bất ngờ) gần với câu trả lời
    labels = data["labels"]
    daily = [t["amount"] for t in txs if t["direction"] == "out"
             and labels[t["id"]]["category"] in {"an_uong", "di_chuyen", "mua_sam", "giai_tri"}]
    per_day = sum(daily) / 184
    assert 0.6 * spec.daily_spend <= per_day <= 1.6 * spec.daily_spend, per_day


def test_builtin_personas_unchanged():
    ps = list_personas()
    assert [p["id"] for p in ps] == ["freelancer", "sinhvien", "vanphong"]
    assert not any(p["custom"] for p in ps)


# ---------- API ----------


def test_create_profile_returns_new_seed_each_time():
    a = client.post("/api/profiles", json={})
    b = client.post("/api/profiles", json={})
    assert a.status_code == b.status_code == 201
    assert a.json()["id"] != b.json()["id"]
    assert a.json()["custom"] is True and a.json()["name"]


@pytest.mark.parametrize("body", [
    {"monthly_income": 500_000},
    {"income_day": 31},
    {"daily_spend": 5_000_000},
    {"subscriptions": ["hbo"]},
    {"income_kind": "salary"},
])
def test_create_profile_validates(body):
    assert client.post("/api/profiles", json=body).status_code == 422


def test_get_persona_by_id():
    assert client.get("/api/personas/sinhvien").json()["custom"] is False
    assert client.get("/api/personas/u_f1_1_1_1_1_1_1_1").status_code == 404
    assert client.get("/api/personas/khong-co").status_code == 404


@pytest.mark.parametrize("raw", SPECS.values(), ids=SPECS.keys())
def test_full_flow_conserves_money(raw):
    pid = client.post("/api/profiles", json=raw).json()["id"]
    h = _h()
    assert client.get(f"/api/personas/{pid}").status_code == 200
    assert client.get(f"/api/users/{pid}/analysis", headers=h).status_code == 200

    plan = client.post(f"/api/users/{pid}/plan", headers=h, json={})
    assert plan.status_code == 200, plan.text
    plan = plan.json()
    assert plan["funds"]
    assert client.post(f"/api/users/{pid}/simulate", headers=h,
                       json={"plan": plan}).status_code == 200

    before = client.get(f"/api/users/{pid}/state", headers=h).json()
    assert before["wallet_balance"] == ProfileSpec(**raw).balance
    after = client.post(f"/api/users/{pid}/plan/approve", headers=h, json={"plan": plan})
    assert after.status_code == 200, after.text
    after = after.json()
    assert after["wallet_balance"] + sum(f["balance"] for f in after["funds"]) == \
        before["wallet_balance"]

    rescue = client.post(f"/api/users/{pid}/rescue", headers=h,
                         json={"amount": 1_200_000, "reason": "Hỏng xe", "is_need": True})
    assert rescue.status_code == 200, rescue.text
