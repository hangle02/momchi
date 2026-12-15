"""Bộ đếm H1 của scripts/tracking_report.py: số thẻ Quỹ người dùng sửa trước khi duyệt."""

import copy
import importlib.util
from pathlib import Path

_SPEC = importlib.util.spec_from_file_location(
    "tracking_report", Path(__file__).resolve().parents[2] / "scripts" / "tracking_report.py")
tr = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(tr)

FUNDS = [
    {"id": "nha", "type": "bills", "name": "Quỹ Nhà", "target": 6_000_000,
     "categories": ["nha_o"]},
    {"id": "an", "type": "spending", "name": "Quỹ Ăn uống", "target": None,
     "categories": ["an_uong"]},
    {"id": "du-phong", "type": "buffer", "name": "Quỹ Dự phòng", "target": 9_000_000,
     "categories": []},
]
RULES = [
    {"type": "on_income_split", "min_income": 0, "allocations": {"an": 0.3, "du-phong": 0.2},
     "expires_on": None, "fill_to": {"nha": 6_000_000}},
    {"type": "bill_reserve", "fund_id": "nha", "name": "Tiền nhà", "amount": 5_000_000,
     "day_of_month": 5, "remind_days_before": 3},
    {"type": "wallet_float", "target": 200_000, "top_up_from": "an", "instant_topup": True},
    {"type": "sweep_leftover", "to_fund": "du-phong", "period": "monthly",
     "keep_in_wallet": 200_000},
    {"type": "repay_first"},
]


def edits(funds, rules):
    return tr.plan_edits(FUNDS, funds, RULES, rules)


def test_no_change_is_zero():
    assert edits(copy.deepcopy(FUNDS), copy.deepcopy(RULES)) == 0


def test_rule_edit_counts_its_card():
    rules = copy.deepcopy(RULES)
    rules[1]["remind_days_before"] = 5  # "Sửa 3 ngày" trên thẻ Quỹ Nhà
    assert edits(copy.deepcopy(FUNDS), rules) == 1


def test_monthly_amount_with_buffer_rebalance_is_one_card():
    rules = copy.deepcopy(RULES)
    rules[0]["allocations"] = {"an": 0.4, "du-phong": 0.1}
    assert edits(copy.deepcopy(FUNDS), rules) == 1


def test_buffer_only_edit_counts():
    rules = copy.deepcopy(RULES)
    rules[0]["allocations"]["du-phong"] = 0.3
    assert edits(copy.deepcopy(FUNDS), rules) == 1


def test_derived_keep_in_wallet_ignored():
    rules = copy.deepcopy(RULES)
    rules[2]["target"] = 300_000  # sửa ví đệm trên thẻ Ăn uống, app tự đổi keep_in_wallet
    rules[3]["keep_in_wallet"] = 300_000
    assert edits(copy.deepcopy(FUNDS), rules) == 1


def test_rename_and_remove_are_two_cards():
    funds = copy.deepcopy(FUNDS)
    funds[0]["name"] = "Quỹ Thuê nhà"
    funds = [f for f in funds if f["id"] != "an"]
    rules = [r for r in copy.deepcopy(RULES) if r.get("top_up_from") != "an"]
    rules[0]["allocations"] = {"du-phong": 0.5}
    assert edits(funds, rules) == 2


def test_general_rule_edit_counts_once():
    rules = [r for r in copy.deepcopy(RULES) if r["type"] != "repay_first"]
    assert edits(copy.deepcopy(FUNDS), rules) == 1


def test_old_events_without_rules_compare_funds_only():
    old = [{k: v for k, v in f.items() if k != "id"} for f in FUNDS]
    changed = copy.deepcopy(old)
    changed[0]["target"] = 7_000_000
    assert tr.plan_edits(old, changed) == 1
    assert tr.plan_edits(old, copy.deepcopy(old), None, None) == 0
