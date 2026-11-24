"""Nhịp chi & chu kỳ mua sắm, kiểm tra bằng đáp án `patterns` trong dữ liệu persona."""

import json
from datetime import date, timedelta

from app.analyzer.patterns import (
    coverage,
    detect_restock_cycles,
    detect_rhythm,
    expected_spend,
    load_sale_calendar,
    restock_reminder,
    weekly_saving_for,
)
from app.models import Category, SpendingRhythm, Transaction
from app.store.memory import PERSONA_DIR

START, END = date(2026, 5, 1), date(2026, 10, 31)


def persona(pid: str) -> tuple[list[Transaction], dict]:
    data = json.loads((PERSONA_DIR / f"{pid}.json").read_text(encoding="utf-8"))
    return [Transaction(**t) for t in data["transactions"]], data["patterns"]


# ---------- Nhịp chi: đi chợ theo tuần ----------


def test_weekly_grocery_detected_for_cooks():
    for pid in ("vanphong", "sinhvien"):
        txs, truth = persona(pid)
        r = detect_rhythm(txs, Category.FOOD, START, END)
        expected = truth["rhythms"][0]
        assert r.cadence == "weekly_lump", pid
        assert r.lump_weekday == expected["lump_weekday"], pid
        assert abs(r.typical_lump - expected["typical_lump"]) <= 0.15 * expected["typical_lump"]


def test_freelancer_who_eats_out_is_daily():
    txs, _ = persona("freelancer")
    assert detect_rhythm(txs, Category.FOOD, START, END).cadence == "daily"


def test_low_balance_right_after_shopping_is_still_ok():
    """Chủ nhật vừa đi chợ 600k, Quỹ còn 400k, thứ 6 có lương → vẫn đủ (không báo động)."""
    r = SpendingRhythm(category=Category.FOOD, cadence="weekly_lump", daily_baseline=50_000,
                       typical_lump=600_000, lump_weekday=6)
    monday = date(2026, 11, 2)  # thứ 2
    friday = date(2026, 11, 6)
    assert expected_spend(r, monday, friday - timedelta(days=1)) == 4 * 50_000
    assert coverage(400_000, r, monday, friday) >= 1  # "Ổn"
    # Chia đều theo ngày (cách cũ) sẽ tính nhu cầu ≈ (600k + 7×50k)/7 × 4 ≈ 543k → báo sai
    naive = (600_000 + 7 * 50_000) / 7 * 4
    assert 400_000 / naive < 1


def test_expected_spend_includes_upcoming_shopping_day():
    r = SpendingRhythm(category=Category.FOOD, cadence="weekly_lump", daily_baseline=50_000,
                       typical_lump=600_000, lump_weekday=6)
    # thứ 5 → thứ 2 tuần sau: có 1 chủ nhật đi chợ
    assert expected_spend(r, date(2026, 11, 5), date(2026, 11, 9)) == 5 * 50_000 + 600_000


# ---------- Chu kỳ mua đồ dùng cá nhân ----------


def test_restock_cycles_match_ground_truth():
    for pid in ("sinhvien", "vanphong", "freelancer"):
        txs, truth = persona(pid)
        cycles = {c.merchant: c for c in detect_restock_cycles(txs)}
        for expected in truth["restock_cycles"]:
            c = cycles.get(expected["merchant"])
            assert c is not None, (pid, expected["merchant"])
            assert c.category == Category.PERSONAL_CARE
            assert abs(c.interval_days - expected["interval_days"]) <= 4, pid
            got_next = c.next_date
            want_next = date.fromisoformat(expected["next_date"])
            assert abs((got_next - want_next).days) <= 5, pid


def test_random_shopping_is_not_a_cycle():
    for pid in ("sinhvien", "vanphong", "freelancer"):
        txs, truth = persona(pid)
        found = {c.merchant for c in detect_restock_cycles(txs)}
        assert found == {c["merchant"] for c in truth["restock_cycles"]}, pid


def test_weekly_saving_reaches_amount_by_next_date():
    txs, _ = persona("sinhvien")
    cycle = detect_restock_cycles(txs)[0]
    today = cycle.next_date - timedelta(days=28)
    assert weekly_saving_for(cycle, today) * 4 >= cycle.typical_amount


# ---------- Nhắc mua + sale ----------


def test_reminder_suggests_sale_within_window():
    txs, _ = persona("vanphong")
    watsons = next(c for c in detect_restock_cycles(txs) if c.merchant == "Watsons")
    sales = load_sale_calendar()
    too_early = watsons.next_date - timedelta(days=10)
    assert restock_reminder(watsons, too_early, sales) is None

    today = watsons.next_date - timedelta(days=4)
    reminder = restock_reminder(watsons, today, sales, max_wait_days=5)
    assert reminder is not None
    assert reminder["expected_amount"] == watsons.typical_amount
    if reminder["sale"]:
        assert reminder["sale"]["date"] <= watsons.next_date + timedelta(days=5)
