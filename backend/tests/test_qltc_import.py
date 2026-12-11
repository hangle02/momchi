"""Lịch sử nhập từ Quản lý chi tiêu MoMo (store/qltc.py, Account.imported_history): khớp đúng số
trên ảnh, hiện ở màn Giao dịch, không dựng nền ước tính chồng lên, "Bắt đầu lại" không làm mất."""

import json
import random
import uuid
from collections import defaultdict
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import identity
from app.api import auth_routes, routes
from app.main import app
from app.models import Direction, ProfileSpec
from app.state import reset_state
from app.store.memory import MemoryStore
from app.store.qltc import KINDS, history_from_qltc, split_exact

DATA = json.loads((Path(__file__).resolve().parents[1] / "data" / "imports" / "phong_qltc.json")
                  .read_text("utf-8"))
client = TestClient(app)
TODAY = date(2026, 12, 11)
PASSWORD = "matkhau-dai-123"


def test_split_exact_keeps_total_and_positive():
    rng = random.Random(1)
    for total in (1_000, 4_800, 18_000, 686_013, 1_296_894, 3_000_000):
        for n in (1, 2, 5, 14):
            parts = split_exact(rng, total, n)
            assert sum(parts) == total and all(p > 0 for p in parts)


def test_every_category_total_matches_the_screenshot_to_the_dong():
    history = history_from_qltc(DATA)
    got: dict[tuple[int, str], int] = defaultdict(int)
    by_cat = {k.category: name for name, k in KINDS.items()}
    for t in history:
        if t.direction == Direction.OUT:
            got[(t.date.month, t.merchant)] += t.amount
    for m, v in DATA["months"].items():
        month = [t for t in history if t.date.month == int(m)]
        spent = sum(t.amount for t in month if t.direction == Direction.OUT)
        assert spent == sum(v["spend"].values()), m
        assert sum(t.amount for t in month if t.direction == Direction.IN) == sum(
            v["income"].values())
        for name, total in v["spend"].items():
            cat = KINDS[name].category
            mine = [t for t in month if t.direction == Direction.OUT and t.category == cat
                    and t.merchant in KINDS[name].merchants]
            assert sum(t.amount for t in mine) == total, (m, name)
    assert by_cat  # mỗi danh mục Momchi ứng với ít nhất một danh mục QLTC
    oct_unclassified = [t for t in history if t.date.month == 10 and t.merchant == "Chưa phân loại"]
    assert len(oct_unclassified) == 3
    assert len({t.id for t in history}) == len(history)
    assert all(t.id.startswith("q-") for t in history)


def test_history_is_deterministic():
    assert history_from_qltc(DATA) == history_from_qltc(DATA)


# ---------- tài khoản ----------


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY)
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    return s


def _imported_account(store) -> tuple[str, dict]:
    name = f"u{uuid.uuid4().hex[:10]}"
    r = client.post("/api/auth/signup", json={"username": name, "password": PASSWORD})
    assert r.status_code == 201, r.text
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    history = history_from_qltc(DATA)
    acct = store.get_account(name).model_copy(update={
        "profile": ProfileSpec.model_validate(DATA["profile"]),
        "history_end": max(t.date for t in history), "imported_history": history})
    store.save_account(acct)
    uid = identity.account_user_id(name)
    reset_state(store, uid)
    return uid, h


def test_imported_history_is_shown_and_replaces_the_baseline(store):
    uid, h = _imported_account(store)
    txs = client.get(f"/api/users/{uid}/transactions", headers=h).json()
    assert len(txs) == len(history_from_qltc(DATA))
    assert not any(t["id"].startswith("h-") for t in txs)  # không dựng nền ước tính chồng lên
    assert routes._observed_spend(store, uid, [], TODAY) is None
    assert routes._declared(store, uid) is False


def test_reset_keeps_imported_history(store):
    uid, h = _imported_account(store)
    before = len(store.get_transactions(uid))
    reset_state(store, uid)
    assert len(store.get_transactions(uid)) == before


def test_plan_from_imported_history_separates_funds_and_uses_real_wording(store):
    uid, h = _imported_account(store)
    r = client.post(f"/api/users/{uid}/plan", headers=h)
    assert r.status_code == 200, r.text
    plan = r.json()
    ids = [i["fund"]["id"] for i in plan["funds"]]
    assert {"an-uong", "di-chuyen"} <= set(ids) and "chi-tieu" not in ids
    reasons = " ".join(i["reason"] for i in plan["funds"])
    assert "Theo câu trả lời" not in reasons
    assert plan["expected_monthly_income"] > 0
