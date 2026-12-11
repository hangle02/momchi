"""Bước 1 (docs/proposal/04-cohort-prior-and-blending.md): ước tính ban đầu theo nhóm người (số liệu
KSMS 2024, app/benchmarks.py), dùng cho gợi ý mức chi mỗi ngày và tỉ lệ chi của nền ước tính."""

import math
from datetime import date

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import benchmarks
from app.benchmarks import (
    DAILY_MAX,
    DAILY_MIN,
    INCOME_ELASTICITY,
    cohort_prior,
    cohort_weights,
    income_group,
)
from app.main import app
from app.models import Direction, ProfileSpec
from app.store.synth import (
    SPEND_BASE_WEIGHTS,
    account_history,
    base_weights,
    encode_profile_id,
    spend_weights,
)

client = TestClient(app)
END = date(2026, 11, 26)


# ---------- số liệu ----------


def test_data_has_sources_and_official_basis():
    data = benchmarks.load()
    assert all(s["url"].startswith("https://www.nso.gov.vn/") for s in data["sources"])
    assert data["level"]["basis"] == "official" and data["quintiles"]["basis"] == "official"
    assert data["multipliers"]["basis"] == "assumption"
    for g in data["quintiles"]["groups"]:
        assert 0 < sum(g["structure"].values()) <= 100


def test_elasticity_matches_the_data():
    """β trong code phải khớp số liệu: ln(chi nhóm 5 / nhóm 1) / ln(thu nhập nhóm 5 / nhóm 1)."""
    g = benchmarks.load()["quintiles"]["groups"]
    beta = math.log(g[4]["spend"] / g[0]["spend"]) / math.log(g[4]["income"] / g[0]["income"])
    assert INCOME_ELASTICITY == pytest.approx(beta, abs=0.01)


# ---------- nhóm thu nhập, tỉ lệ ----------


def test_income_group_picks_nearest_by_log_and_is_monotone():
    assert income_group(0) == 1
    assert income_group(1_600_000) == 1
    assert income_group(4_500_000) == 3
    assert income_group(12_000_000) == 5
    assert income_group(200_000_000) == 5
    groups = [income_group(x) for x in range(500_000, 30_000_000, 250_000)]
    assert groups == sorted(groups)


@pytest.mark.parametrize("income,expected", [
    (12_000_000, {"an_uong": 57, "di_chuyen": 20, "mua_sam": 19, "giai_tri": 4}),
    (4_500_000, {"an_uong": 65, "di_chuyen": 15, "mua_sam": 19, "giai_tri": 1}),
])
def test_cohort_weights_examples_from_spec(income, expected):
    assert cohort_weights(income) == expected


def test_cohort_weights_sum_to_100_for_any_income():
    for income in (0, 1_000_000, 3_000_000, 5_000_000, 7_000_000, 20_000_000, 200_000_000):
        w = cohort_weights(income)
        assert sum(w.values()) == 100 and set(w) == set(SPEND_BASE_WEIGHTS)
        assert all(v >= 0 for v in w.values())


# ---------- gợi ý mức chi mỗi ngày ----------


def test_examples_from_spec():
    assert cohort_prior(15_000_000, region="ha_noi", occupation="van_phong",
                        age_band="23_30").daily_spend == 160_000
    assert cohort_prior(4_000_000, region="ha_noi", occupation="sinh_vien",
                        age_band="duoi_23").daily_spend == 60_000


def test_daily_spend_bounds_and_rounding():
    for income in range(0, 200_000_001, 2_500_000):
        p = cohort_prior(income, region="thanh_thi")
        assert DAILY_MIN <= p.daily_spend <= DAILY_MAX and p.daily_spend % 5_000 == 0
        assert DAILY_MIN <= p.cohort_daily <= DAILY_MAX and p.cohort_daily % 5_000 == 0


@pytest.mark.parametrize("kw", [
    {}, {"region": "thanh_thi", "occupation": "sinh_vien"},
    {"region": "nong_thon", "occupation": "van_phong", "age_band": "tren_45"},
    {"rent": 3_000_000, "fixed_monthly": 300_000, "region": "ha_noi"},
])
def test_higher_income_never_lowers_the_suggestion(kw):
    """Quét từng 1.000đ qua mọi ranh giới nhóm thu nhập (1,5tr–20tr)."""
    prev = 0
    for income in range(1_500_000, 20_000_000, 1_000):
        d = cohort_prior(income, **kw).daily_spend
        assert d >= prev, income
        prev = d


def test_suggestion_never_exceeds_80_percent_of_what_is_left():
    for income in range(2_000_000, 40_000_000, 7_000):
        for rent in (0, 2_000_000, 5_000_000):
            for fixed in (0, 300_000):
                p = cohort_prior(income, rent, fixed, "thanh_thi")
                if p.daily_spend > DAILY_MIN:
                    assert p.daily_spend * 30 <= 0.8 * (income - rent - fixed), (income, rent)


def test_capped_keeps_the_group_figure_separately():
    free = cohort_prior(15_000_000, region="ha_noi", occupation="van_phong", age_band="23_30")
    assert not free.capped and free.cohort_daily == free.daily_spend == 160_000
    tight = cohort_prior(15_000_000, rent=11_000_000, region="ha_noi", occupation="van_phong",
                         age_band="23_30")
    assert tight.capped and tight.cohort_daily == 160_000 and tight.daily_spend == 105_000
    # Tiền nhà gần bằng thu nhập: vẫn không dưới mức sàn của ProfileSpec.
    floor = cohort_prior(5_000_000, rent=5_000_000)
    assert floor.daily_spend == DAILY_MIN and floor.capped


def test_region_area_and_basis():
    assert cohort_prior(10_000_000, region="ha_noi") == cohort_prior(10_000_000,
                                                                      region="thanh_thi")
    city = cohort_prior(10_000_000, region="thanh_thi")
    rural = cohort_prior(10_000_000, region="nong_thon")
    assert city.area == "thanh_thi" and rural.area == "nong_thon"
    assert rural.daily_spend < city.daily_spend
    assert cohort_prior(10_000_000).area == "ca_nuoc"
    assert city.basis == "official"
    assert cohort_prior(10_000_000, occupation="tu_do").basis == "mixed"


# ---------- ProfileSpec + nền ước tính ----------


def test_profile_without_cohort_keeps_old_weights_and_history():
    s = ProfileSpec(seed=9, monthly_income=12_000_000, daily_spend=150_000)
    assert not s.has_cohort and base_weights(s) == SPEND_BASE_WEIGHTS
    assert spend_weights([], SPEND_BASE_WEIGHTS) == spend_weights([])


def test_profile_with_cohort_uses_income_group_weights_in_baseline():
    s = ProfileSpec(seed=9, monthly_income=12_000_000, daily_spend=200_000, region="ha_noi")
    assert s.has_cohort and base_weights(s) == cohort_weights(12_000_000)
    plain = ProfileSpec(seed=9, monthly_income=12_000_000, daily_spend=200_000)
    out = {k: 0 for k in SPEND_BASE_WEIGHTS}
    for t in account_history(s, END):
        if t.direction == Direction.OUT and str(t.category) in out:
            out[str(t.category)] += t.amount
    total = sum(out.values())
    for k, w in cohort_weights(12_000_000).items():
        assert out[k] / total == pytest.approx(w / 100, abs=0.02)
    # Câu nhóm chỉ đổi tỉ lệ chi: thu nhập, tiền nhà, khoản đăng ký giữ nguyên.
    def fixed(spec):
        return [(t.date, t.amount, t.merchant) for t in account_history(spec, END)
                if t.is_recurring or t.direction == Direction.IN]
    assert fixed(s) == fixed(plain)


def test_extra_incomes_count_for_income_group():
    s = ProfileSpec(monthly_income=3_000_000, occupation="sinh_vien",
                    extra_incomes=[{"kind": "gia_dinh", "amount": 9_000_000, "day": 1}])
    assert base_weights(s) == cohort_weights(12_000_000)


def test_guest_profile_id_ignores_cohort_answers():
    a = ProfileSpec(monthly_income=9_000_000)
    b = a.model_copy(update={"region": "tp_hcm", "age_band": "31_45", "occupation": "khac"})
    assert encode_profile_id(a) == encode_profile_id(b)


def test_profile_rejects_unknown_cohort_values():
    with pytest.raises(ValidationError):
        ProfileSpec(region="da_nang")
    with pytest.raises(ValidationError):
        ProfileSpec(occupation="ca_si")


# ---------- API ----------


def test_api_suggest_no_auth_and_validates():
    r = client.post("/api/benchmarks/suggest",
                    json={"monthly_income": 15_000_000, "region": "ha_noi",
                          "occupation": "van_phong", "age_band": "23_30"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["daily_spend"] == 160_000 and sum(body["weights"].values()) == 100
    assert body["basis"] == "mixed" and "Cục Thống kê" in body["source"]
    assert client.post("/api/benchmarks/suggest",
                       json={"monthly_income": 1, "region": "sao_hoa"}).status_code == 422
    assert client.post("/api/benchmarks/suggest", json={}).status_code == 422
