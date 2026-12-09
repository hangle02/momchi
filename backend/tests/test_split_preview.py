"""POST /plan/split-preview: xem trước tiền trong ví chia vào các Quỹ, đúng bằng số duyệt chuyển.

MockLLM, MemoryStore, không gọi mạng.
"""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import identity
from app.api import auth_routes, routes
from app.main import app
from app.models import BillReserve, Plan, UserState
from app.store.memory import MemoryStore

client = TestClient(app)
PERSONAS = ["sinhvien", "vanphong", "freelancer"]
ACCOUNT_TODAY = date(2026, 12, 8)
PASSWORD = "matkhau-dai-123"


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    monkeypatch.setattr(identity, "today_vn", lambda: ACCOUNT_TODAY)
    return s


def _guest(persona: str) -> tuple[str, dict]:
    return f"/api/users/{persona}", {"X-Demo-Session": str(uuid.uuid4())}


def _account(profile: dict) -> tuple[str, dict]:
    r = client.post("/api/auth/signup", json={"username": f"u{uuid.uuid4().hex[:10]}",
                                              "password": PASSWORD})
    assert r.status_code == 201, r.text
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.put("/api/auth/me/profile", headers=h, json=profile).status_code == 200
    return f"/api/users/{r.json()['account']['user_id']}", h


REAL_PROFILE = {"monthly_income": 15_000_000, "income_day": 10, "rent": 3_000_000,
                "rent_day": 5, "daily_spend": 150_000, "balance": 12_000_000}


def _preview(base: str, h: dict, plan: dict):
    return client.post(f"{base}/plan/split-preview", headers=h, json={"plan": plan})


def _check_preview_matches_approve(base: str, h: dict, plan: dict | None = None) -> dict:
    before = client.get(f"{base}/state", headers=h).json()
    if plan is None:
        plan = client.post(f"{base}/plan", headers=h).json()
    r = _preview(base, h, plan)
    assert r.status_code == 200, r.text
    p = r.json()
    ids = [f["fund"]["id"] for f in plan["funds"]]

    # Không đổi state.
    assert client.get(f"{base}/state", headers=h).json() == before
    assert before["plan_approved"] is False
    # Hình dạng + bảo toàn tiền.
    assert set(p["moves"]) == set(ids)
    assert all(v >= 0 for v in p["moves"].values())
    assert p["wallet_before"] == before["wallet_balance"]
    assert sum(p["moves"].values()) <= p["wallet_before"]
    assert p["wallet_after"] == p["wallet_before"] - sum(p["moves"].values())
    assert set(p["notes"]) <= set(ids)
    assert all(isinstance(t, str) and t for t in p["notes"].values())

    # Duyệt chuyển đúng bằng số xem trước.
    a = client.post(f"{base}/plan/approve", headers=h, json={"plan": plan})
    assert a.status_code == 200, a.text
    after = UserState.model_validate(a.json())
    assert {f.id: f.balance for f in after.funds} == p["moves"]
    assert after.wallet_balance == p["wallet_after"]
    return p


@pytest.mark.parametrize("persona", PERSONAS)
def test_guest_preview_equals_approve(persona):
    base, h = _guest(persona)
    _check_preview_matches_approve(base, h)


def test_real_account_preview_equals_approve(store):
    base, h = _account(REAL_PROFILE)
    p = _check_preview_matches_approve(base, h)
    assert p["wallet_before"] == 12_000_000
    assert sum(p["moves"].values()) > 0


def test_real_account_rent_note_points_to_next_salary(store):
    base, h = _account(REAL_PROFILE)
    plan = client.post(f"{base}/plan", headers=h).json()
    p = _preview(base, h, plan).json()
    bills = [r for r in Plan.model_validate(plan).rules if isinstance(r, BillReserve)]
    rent = next(r for r in bills if r.amount == 3_000_000)
    # Tiền nhà 5/12 đã trả trong lịch sử, kỳ tới 5/1 sau lương 10/12: không giữ ngay.
    assert p["moves"][rent.fund_id] == 0
    assert p["notes"][rent.fund_id] == f"{rent.name} 5/1 sẽ lấy từ khoản về ngày 10/12."
    # Có ít nhất một Quỹ chi thiết yếu được giữ đủ tới ngày lương.
    assert "Đủ chi tới 10/12." in p["notes"].values()


def test_edited_plan_without_a_fund(store):
    base, h = _guest("vanphong")
    plan = client.post(f"{base}/plan", headers=h).json()
    # Bỏ một Quỹ như `removeFund` (frontend/src/lib/planDraft.ts): bỏ Quỹ, quy tắc của Quỹ và
    # phần % chia vào Quỹ (phần đó ở lại ví).
    floats = {r.get("top_up_from") for r in plan["rules"]}
    drop = next(f["fund"]["id"] for f in plan["funds"]
                if f["fund"]["type"] != "buffer" and f["fund"]["id"] not in floats)
    rules = []
    for r in plan["rules"]:
        if r.get("fund_id") == drop:
            continue
        if r["type"] == "on_income_split":
            r = {**r, "allocations": {k: v for k, v in r["allocations"].items() if k != drop}}
            if r.get("fill_to"):
                r["fill_to"] = {k: v for k, v in r["fill_to"].items() if k != drop}
        rules.append(r)
    plan["funds"] = [f for f in plan["funds"] if f["fund"]["id"] != drop]
    plan["rules"] = rules
    p = _check_preview_matches_approve(base, h, plan)
    assert drop not in p["moves"]


def test_preview_409_after_approval():
    base, h = _guest("sinhvien")
    plan = client.post(f"{base}/plan", headers=h).json()
    assert client.post(f"{base}/plan/approve", headers=h, json={"plan": plan}).status_code == 200
    assert _preview(base, h, plan).status_code == 409


def test_preview_422_invalid_plan():
    base, h = _guest("sinhvien")
    plan = client.post(f"{base}/plan", headers=h).json()
    plan["funds"].append(plan["funds"][0])  # trùng id Quỹ
    r = _preview(base, h, plan)
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], list) and r.json()["detail"]
    st = client.get(f"{base}/state", headers=h).json()
    assert st["plan_approved"] is False and st["funds"] == []


def test_zero_balance_moves_nothing(store):
    base, h = _account({**REAL_PROFILE, "balance": 0})
    p = _check_preview_matches_approve(base, h)
    assert p["wallet_before"] == 0 and p["wallet_after"] == 0
    assert set(p["moves"].values()) == {0}


def _rent_preview(profile: dict) -> tuple[BillReserve, dict]:
    base, h = _account(profile)
    plan = client.post(f"{base}/plan", headers=h).json()
    p = _check_preview_matches_approve(base, h, plan)
    rent = next(r for r in Plan.model_validate(plan).rules
                if isinstance(r, BillReserve) and r.amount == profile["rent"])
    return rent, p


def test_note_bill_due_before_income_is_held(store):
    # Tiền nhà 20/12 trước lương 25/12: giữ đủ ngay; cửa sổ chi thiết yếu tới 8/12 + 14 = 22/12.
    rent, p = _rent_preview({**REAL_PROFILE, "rent_day": 20, "income_day": 25})
    assert p["moves"][rent.fund_id] >= rent.amount
    assert p["notes"][rent.fund_id] == f"{rent.name} 20/12: đã giữ đủ."
    assert "Đủ chi tới 22/12." in p["notes"].values()


def test_note_extra_income_before_salary_not_credited_alone(store):
    # Khoản 1tr về 9/12 trước lương 10/12: một mình không trả nổi 3tr tiền nhà, và cũng đã góp
    # vào Quỹ Nhà nên câu không được nói "lấy từ khoản về ngày 9/12" (cũng không gán hết cho 10/12).
    rent, p = _rent_preview({**REAL_PROFILE, "extra_incomes": [
        {"kind": "gia_dinh", "amount": 1_000_000, "day": 9}]})
    assert p["moves"][rent.fund_id] == 0
    note = p["notes"].get(rent.fund_id)
    assert note is None or "9/12" not in note


def test_note_omitted_when_essentials_not_fully_covered(store):
    # Ví 300k không đủ chi thiết yếu tới lương: không có câu "Đủ chi ...".
    _, p = _rent_preview({**REAL_PROFILE, "balance": 300_000})
    assert not any(t.startswith("Đủ chi") for t in p["notes"].values())
    assert sum(p["moves"].values()) <= 300_000

