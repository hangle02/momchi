"""Bước 2 (docs/proposal/04-cohort-prior-and-blending.md): trộn chi hằng ngày của nền ước tính với
dữ liệu tự ghi của tài khoản thật (planner/blend.py), áp vào build_context và POST /plan."""

import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app import identity
from app.analyzer import analyze, label_transactions
from app.api import auth_routes, routes
from app.main import app
from app.models import Category, Direction, PaymentChannel, Transaction
from app.planner.blend import (
    MIN_OBSERVED_DAYS,
    PRIOR_DAYS,
    ObservedSpend,
    blend_spend,
    observed_spend,
)
from app.planner.context import build_context
from app.planner.planner import cache_key
from app.planner.prompt import SOURCE_DECLARED, _source
from app.store.memory import MemoryStore
from app.store.synth import ProfileSpec, account_history

client = TestClient(app)
SIGNUP = date(2026, 11, 27)
END = SIGNUP - timedelta(days=1)
PASSWORD = "matkhau-dai-123"


def _tx(i: int, d: date, amount: int, cat: Category, *, recurring=False, unexpected=False,
        direction=Direction.OUT, channel=PaymentChannel.CONFIRM, baseline=False) -> Transaction:
    return Transaction(id=f"{'h-' if baseline else 'm-'}{i}", date=d, amount=amount,
                       direction=direction, merchant=f"M{i}", category=cat, channel=channel,
                       is_recurring=recurring, is_unexpected=unexpected)


def _baseline(days: int = 60, food: int = 100_000) -> list[Transaction]:
    start = END - timedelta(days=days - 1)
    return [_tx(i, start + timedelta(days=i), food, Category.FOOD, baseline=True)
            for i in range(days)]


# ---------- observed_spend ----------


def test_prior_is_daily_rate_of_baseline_times_30():
    obs = observed_spend(_baseline(60, 100_000), END, SIGNUP)
    assert obs.prior_monthly == {Category.FOOD: 3_000_000}
    assert obs.days == 0 and obs.observed_monthly == {} and obs.weight == 0


def test_days_counts_only_days_with_a_real_spend():
    real = [_tx(1000 + i, END + timedelta(days=1 + 2 * i), 200_000, Category.FOOD)
            for i in range(10)]  # ghi cách ngày: 10 ngày có ghi trong ~20 ngày
    today = END + timedelta(days=25)
    obs = observed_spend(_baseline() + real, END, today)
    assert obs.days == 10
    # Ngày không ghi không kéo số xuống: 200k/ngày có ghi → 6tr/tháng, không phải 200k×10/24×30.
    assert obs.observed_monthly == {Category.FOOD: 6_000_000}


def test_today_and_days_before_signup_are_not_real_data():
    today = END + timedelta(days=10)
    real = [_tx(2000, today, 500_000, Category.FOOD),  # hôm nay: chưa hết ngày
            _tx(2001, END, 500_000, Category.FOOD)]  # ngày của nền ước tính, không phải "h-"
    obs = observed_spend(_baseline() + real, END, today)
    assert obs.days == 0


def test_recurring_unexpected_income_and_bills_are_not_blended():
    d = END + timedelta(days=1)
    real = [
        _tx(1, d, 100_000, Category.FOOD),
        _tx(2, d, 3_000_000, Category.HOUSING, recurring=True),
        _tx(3, d, 1_500_000, Category.SHOPPING, unexpected=True),  # bất thường tuyệt đối
        _tx(4, d, 50_000, Category.FOOD, recurring=True),
        _tx(5, d, 10_000_000, Category.INCOME, direction=Direction.IN),
        _tx(6, d, 400_000, Category.BILLS),
    ]
    obs = observed_spend(real, END, d + timedelta(days=1))
    assert obs.days == 1
    assert obs.observed_monthly == {Category.FOOD: 3_000_000}
    assert obs.reclaimed == frozenset()


def test_relative_only_unexpected_counts_as_daily_and_is_reclaimed():
    """Analyzer so với trung vị của nền ước tính: người tiêu thật nhiều hơn câu trả lời có khoản
    ghi tay bị coi là bất thường. Dưới ngưỡng tuyệt đối thì vẫn là chi hằng ngày."""
    d = END + timedelta(days=1)
    real = [_tx(1, d, 400_000, Category.FOOD, unexpected=True),
            _tx(2, d, 1_200_000, Category.FOOD, unexpected=True)]
    obs = observed_spend(real, END, d + timedelta(days=1))
    assert obs.observed_monthly == {Category.FOOD: 12_000_000}
    assert obs.reclaimed == frozenset({"m-1"})


# ---------- blend_spend ----------


def test_weight_follows_k_and_minimum_days():
    assert ObservedSpend(days=MIN_OBSERVED_DAYS - 1).weight == 0
    assert ObservedSpend(days=MIN_OBSERVED_DAYS).weight == pytest.approx(
        MIN_OBSERVED_DAYS / (MIN_OBSERVED_DAYS + PRIOR_DAYS))
    assert ObservedSpend(days=PRIOR_DAYS).weight == 0.5
    assert ObservedSpend(days=3 * PRIOR_DAYS).weight == 0.75


def test_blend_unchanged_without_enough_days():
    spend = {Category.FOOD: 3_000_000, Category.HOUSING: 4_000_000}
    obs = ObservedSpend(days=MIN_OBSERVED_DAYS - 1, prior_monthly={Category.FOOD: 1},
                        observed_monthly={Category.FOOD: 9_000_000})
    assert blend_spend(spend, obs) == spend
    assert blend_spend(spend, None) == spend


def test_blend_mixes_daily_categories_keeps_others():
    spend = {Category.FOOD: 3_100_000, Category.HOUSING: 4_000_000, Category.SHOPPING: 600_000}
    obs = ObservedSpend(days=PRIOR_DAYS,
                        prior_monthly={Category.FOOD: 3_000_000, Category.SHOPPING: 600_000},
                        observed_monthly={Category.FOOD: 5_000_000,
                                          Category.ENTERTAINMENT: 400_000})
    out = blend_spend(spend, obs)
    assert out[Category.FOOD] == 4_000_000
    assert out[Category.SHOPPING] == 300_000  # không ghi mua sắm: kéo dần về 0
    assert out[Category.ENTERTAINMENT] == 200_000  # danh mục mới chỉ có ở dữ liệu thật
    assert out[Category.HOUSING] == 4_000_000  # không trộn
    assert Category.TRANSPORT not in out  # 0 ở cả hai phía: không thêm


def test_blend_converges_to_observed():
    obs = ObservedSpend(days=10_000, prior_monthly={Category.FOOD: 3_000_000},
                        observed_monthly={Category.FOOD: 5_000_000})
    assert blend_spend({}, obs)[Category.FOOD] == pytest.approx(5_000_000, rel=0.01)


# ---------- build_context ----------


def _labeled_account(spec: ProfileSpec, real: list[Transaction], today: date):
    txs = account_history(spec, END) + real
    analysis = analyze(txs, today, allow_llm=False)
    labeled, _ = label_transactions(txs, today, allow_llm=False)
    return analysis, observed_spend(labeled, END, today)


def test_build_context_without_observed_is_unchanged():
    spec = ProfileSpec(seed=5, monthly_income=12_000_000, daily_spend=150_000)
    analysis, obs = _labeled_account(spec, [], SIGNUP)
    assert obs.weight == 0
    assert build_context(analysis, SIGNUP, declared=True) == build_context(
        analysis, SIGNUP, declared=True, observed=obs)


def test_build_context_moves_food_toward_recorded_spending_and_buffer_follows():
    spec = ProfileSpec(seed=5, monthly_income=20_000_000, daily_spend=150_000)
    today = END + timedelta(days=31)
    real = [_tx(3000 + i, END + timedelta(days=1 + i), 400_000, Category.FOOD)
            for i in range(30)]
    analysis, obs = _labeled_account(spec, real, today)
    assert obs.days == 30 and obs.weight == 0.5
    plain = build_context(analysis, today, declared=True)
    mixed = build_context(analysis, today, declared=True, observed=obs)
    expected = round(0.5 * obs.prior_monthly[Category.FOOD] + 0.5 * 12_000_000)
    assert mixed.spend_avg[Category.FOOD] == expected
    assert mixed.spend_avg[Category.FOOD] > plain.spend_avg[Category.FOOD]
    assert mixed.buffer_target >= plain.buffer_target  # dự phòng tính sau khi trộn
    # Khoản ghi tay bị analyzer coi là bất thường (so với nền) không bị tính hai lần.
    assert obs.reclaimed and not {t.id for t in mixed.unexpected} & obs.reclaimed
    assert mixed.unexpected_monthly <= plain.unexpected_monthly
    assert mixed.income == plain.income and mixed.recurring == plain.recurring
    assert mixed.observed_days == 30 and plain.observed_days == 0
    # Prompt: chưa trộn giữ đúng chuỗi cũ (khóa cassette eval không đổi), đã trộn nói rõ nguồn.
    assert _source(plain) == SOURCE_DECLARED
    assert "30 ngày" in _source(mixed) and "chưa có lịch sử" not in _source(mixed)


def test_cache_key_unchanged_without_observed_and_changes_with_it():
    spec = ProfileSpec(seed=5)
    analysis, obs = _labeled_account(spec, [], SIGNUP)
    base = cache_key("p", analysis, SIGNUP, None, None)
    assert cache_key("p", analysis, SIGNUP, None, None, None) == base
    assert cache_key("p", analysis, SIGNUP, None, None, obs) != base


# ---------- POST /plan ----------


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    clock = {"today": SIGNUP}
    monkeypatch.setattr(identity, "today_vn", lambda: clock["today"])
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    s.clock = clock
    return s


def _account(profile: dict) -> tuple[str, dict]:
    r = client.post("/api/auth/signup",
                    json={"username": f"u{uuid.uuid4().hex[:10]}", "password": PASSWORD})
    assert r.status_code == 201, r.text
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    r = client.put("/api/auth/me/profile", headers=h, json=profile)
    assert r.status_code == 200, r.text
    return r.json()["user_id"], h


def _food_pct(plan: dict) -> int:
    split = next(r for r in plan["rules"] if r["type"] == "on_income_split")
    food = next(i["fund"]["id"] for i in plan["funds"]
                if "an_uong" in i["fund"].get("categories", []))
    return split["allocations"][food]


def test_api_plan_follows_recorded_spending(store):
    uid, h = _account({"monthly_income": 20_000_000, "daily_spend": 150_000, "rent": 0})
    before = client.post(f"/api/users/{uid}/plan", headers=h)
    assert before.status_code == 200, before.text

    # 30 ngày ghi tay, ăn uống 400k/ngày (gần gấp 4 lần câu trả lời).
    for i in range(30):
        store.append_transaction(uid, _tx(5000 + i, SIGNUP + timedelta(days=i), 400_000,
                                          Category.FOOD))
    store.clock["today"] = SIGNUP + timedelta(days=31)
    after = client.post(f"/api/users/{uid}/plan", headers=h)
    assert after.status_code == 200, after.text
    assert _food_pct(after.json()) > _food_pct(before.json())
    # Lý do không gán số đã trộn cho câu trả lời (bản mẫu; mock LLM không trả kế hoạch).
    reasons = " ".join(i["reason"] for i in after.json()["funds"])
    assert "Theo câu trả lời và 30 ngày bạn ghi lại," in reasons
    assert "Theo câu trả lời," not in reasons
    assert "Theo câu trả lời," in " ".join(i["reason"] for i in before.json()["funds"])

    obs = routes._observed_spend(store, uid, store.get_transactions(uid), SIGNUP + timedelta(31))
    assert obs is not None and obs.days == 30


def test_observed_none_for_guest_and_demo(store):
    assert routes._observed_spend(store, "vanphong:abc", [], SIGNUP) is None
