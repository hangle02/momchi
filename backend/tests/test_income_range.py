"""Thu nhập thất thường / dồn cục khai theo khoảng "từ … đến …" (góp ý 12/12/2026)."""

from collections import defaultdict
from datetime import date

import pytest
from pydantic import ValidationError

from app.models import Direction, ProfileSpec
from app.store.synth import account_history, custom_persona, decode_profile_id, encode_profile_id

END = date(2026, 11, 20)
# Nguồn thu chính của hồ sơ khách (_fill_profile): thất thường / dồn cục.
MAIN_INCOME = {"Gia đình", "Khách làm thêm", "Agency Mặt Trời", "Studio Cầu Vồng", "Cty Biển Xanh"}


def monthly_main_income(txs, exclude_last: bool = True) -> list[int]:
    by_month: dict[str, int] = defaultdict(int)
    for t in txs:
        if t.direction == Direction.IN and t.category == "thu_nhap":
            by_month[t.date.strftime("%Y-%m")] += t.amount
    months = sorted(by_month)
    return [by_month[m] for m in (months[:-1] if exclude_last else months)]


def test_range_sets_monthly_income_to_midpoint():
    s = ProfileSpec(income_kind="variable", income_min=4_000_000, income_max=9_000_000)
    assert s.monthly_income == 6_500_000
    assert s.income_range == (4_000_000, 9_000_000)


def test_fixed_income_ignores_range():
    s = ProfileSpec(income_kind="fixed", monthly_income=10_000_000,
                    income_min=1_000_000, income_max=2_000_000)
    assert s.income_range is None and s.monthly_income == 10_000_000


def test_only_one_end_is_ignored():
    s = ProfileSpec(income_kind="lump", monthly_income=8_000_000, income_min=3_000_000)
    assert s.income_range is None and s.monthly_income == 8_000_000


def test_min_above_max_rejected():
    with pytest.raises(ValidationError):
        ProfileSpec(income_kind="variable", income_min=9_000_000, income_max=4_000_000)


def test_midpoint_below_minimum_income_rejected():
    with pytest.raises(ValidationError):
        ProfileSpec(income_kind="lump", income_min=0, income_max=1_000_000)


@pytest.mark.parametrize("kind", ["variable", "lump"])
def test_account_history_stays_inside_range(kind):
    s = ProfileSpec(income_kind=kind, income_min=3_000_000, income_max=7_000_000, rent=0,
                    subscriptions=[])
    months = monthly_main_income(account_history(s, END))
    assert len(months) >= 6
    assert all(3_000_000 <= v <= 7_000_000 for v in months), months
    assert max(months) - min(months) > 500_000  # thật sự lên xuống, không đứng yên


def test_guest_profile_id_round_trips_range():
    s = ProfileSpec(income_kind="variable", income_min=5_000_000, income_max=12_000_000,
                    subscriptions=[])
    pid = encode_profile_id(s)
    assert pid.endswith("_r5000-12000")
    back = decode_profile_id(pid)
    assert back.income_range == (5_000_000, 12_000_000) and back.monthly_income == 8_500_000


@pytest.mark.parametrize("kind", ["variable", "lump"])
def test_guest_profile_income_inside_range(kind):
    s = ProfileSpec(income_kind=kind, income_min=4_000_000, income_max=10_000_000,
                    subscriptions=[])
    data = custom_persona(encode_profile_id(s))
    assert "từ 4tr đến 10tr/tháng" in data["bio"]
    by_month: dict[str, int] = defaultdict(int)
    for t in data["transactions"]:
        if t["direction"] == "in" and t["merchant"] in MAIN_INCOME:
            by_month[t["date"][:7]] += t["amount"]
    full = [by_month[m] for m in sorted(by_month)[:-1]]
    assert full and all(4_000_000 <= v <= 10_000_000 + 1000 for v in full), full


def test_old_ids_without_range_unchanged():
    s = ProfileSpec(income_kind="variable", monthly_income=8_000_000, subscriptions=[])
    pid = encode_profile_id(s)
    assert "_r" not in pid
    assert decode_profile_id(pid).income_range is None
