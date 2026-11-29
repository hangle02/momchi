"""Thu nhập không đều: on_income_split.fill_to bù Quỹ thiết yếu trước khi chia %.

Chi (freelancer) trước khi có fill_to: Quỹ Dự phòng còn 5,7tr mà tiền nhà 1/11 thiếu 1,52tr.
"""

from datetime import date, datetime, time

import pytest

from app.models import (
    WALLET_ID,
    Fund,
    FundType,
    OnIncomeSplit,
    Plan,
    Transaction,
    UserState,
)
from app.planner.fallback import fallback_plan
from app.planner.validator import structural_errors
from app.rules.engine import FULL_AUTO, run_day, split_income
from tests.test_planner import _ctx

ALL = lambda fid: True  # noqa: E731


def _split(fill_to: dict[str, int]) -> OnIncomeSplit:
    return OnIncomeSplit(allocations={"an-uong": 0.3, "nha": 0.4, "du-phong": 0.3},
                         fill_to=fill_to)


def test_without_fill_to_is_plain_percent_split():
    out = split_income(1_000_500, _split({}), {}, ALL)
    assert out == {"an-uong": 300_000, "nha": 400_000, "du-phong": 300_000}


def test_fill_first_in_order_then_percent_of_rest():
    bal = {"an-uong": 200_000, "nha": 1_000_000}
    out = split_income(5_000_000, _split({"an-uong": 1_200_000, "nha": 3_000_000}), bal, ALL)
    # bù 1tr + 2tr, còn 2tr chia %
    assert out == {"an-uong": 1_000_000 + 600_000, "nha": 2_000_000 + 800_000,
                   "du-phong": 600_000}
    assert sum(out.values()) <= 5_000_000


def test_lean_income_only_reaches_first_floor_and_buffer_gets_nothing():
    out = split_income(800_000, _split({"an-uong": 1_200_000, "nha": 3_000_000}), {}, ALL)
    assert out == {"an-uong": 800_000}


def test_fund_already_above_floor_gets_only_its_percent():
    bal = {"an-uong": 5_000_000}
    out = split_income(1_000_000, _split({"an-uong": 1_200_000}), bal, ALL)
    assert out["an-uong"] == 300_000


def test_locked_fund_is_skipped():
    out = split_income(1_000_000, _split({"an-uong": 900_000}), {},
                       lambda fid: fid != "an-uong")
    assert "an-uong" not in out and out["nha"] == 400_000


def test_engine_income_conserves_money_with_fill_to():
    funds = [Fund(id="an-uong", name="Quỹ Ăn uống", type=FundType.SPENDING, balance=100_000,
                  categories=[]),
             Fund(id="nha", name="Quỹ Nhà", type=FundType.BILLS, balance=0),
             Fund(id="du-phong", name="Quỹ Dự phòng", type=FundType.BUFFER, balance=0)]
    rule = _split({"an-uong": 1_000_000, "nha": 2_000_000})
    state = UserState(user_id="t", today=date(2026, 11, 2), funds=funds, wallet_balance=0,
                      rules=[rule], autonomy=FULL_AUTO, plan_approved=True)
    tx = Transaction(id="in1", date=date(2026, 11, 2), amount=4_000_000, direction="in",
                     merchant="Khách", raw_desc="", channel="confirm")
    res = run_day(state, tx.date, [tx], now=datetime.combine(tx.date, time(7)), phase="all")
    bal = {f.id: f.balance for f in res.state.funds}
    assert bal["an-uong"] == 1_000_000 + 330_000  # bù 900k, phần còn lại 1,1tr × 30%
    assert bal["nha"] == 2_000_000 + 440_000
    assert sum(bal.values()) + res.state.wallet_balance == 100_000 + 4_000_000
    assert any("bù trước" in a.reason for a in res.actions)


@pytest.mark.parametrize("persona", ["sinhvien", "freelancer"])
def test_fallback_sets_fill_to_for_variable_income(persona):
    plan = fallback_plan(_ctx(persona))
    split = next(r for r in plan.rules if isinstance(r, OnIncomeSplit))
    order = list(split.fill_to)
    assert order and order.index("nha") > 0  # chi thiết yếu trước, hóa đơn sau
    assert order[-1] == "do-dung"
    assert split.fill_to["nha"] >= sum(r.amount for r in plan.rules
                                       if getattr(r, "type", "") == "bill_reserve")
    assert structural_errors(plan) == []


def test_fallback_regular_income_fills_only_bills_fund():
    """Thu nhập đều: Quỹ Nhà không nhận %, chỉ được bù tới tiền nhà + hóa đơn dự đoán/tháng
    (An: tháng hóa đơn cao nhất 8.132k → 8,2tr); các Quỹ khác chia % phần còn lại."""
    split = next(r for r in fallback_plan(_ctx("vanphong")).rules
                 if isinstance(r, OnIncomeSplit))
    assert split.fill_to == {"nha": 8_200_000}
    assert "nha" not in split.allocations
    assert abs(sum(split.allocations.values()) - 1) < 1e-9


def test_validator_rejects_fill_to_on_buffer_or_unknown_fund():
    plan = fallback_plan(_ctx("freelancer")).model_copy(deep=True)
    split = next(r for r in plan.rules if isinstance(r, OnIncomeSplit))
    split.fill_to = {"du-phong": 1_000_000, "khong-co": 1}
    errors = structural_errors(plan)
    assert any("du-phong" in e and "fill_to" in e for e in errors)
    assert any("khong-co" in e for e in errors)


def test_freelancer_simulation_rent_no_longer_short():
    """Chi, 30 ngày (3/10–1/11), chỉ 2 khoản về: tiền nhà 1/11 đủ, tiền không mất đi đâu."""
    from fastapi.testclient import TestClient

    from app.main import app

    c = TestClient(app)
    h = {"X-Demo-Session": "fill-to-freelancer"}
    c.post("/api/users/freelancer/reset", headers=h)
    plan = Plan.model_validate(
        c.post("/api/users/freelancer/plan", json={"goal": None}, headers=h).json())
    r = c.post("/api/users/freelancer/plan/approve",
               json={"plan": plan.model_dump(mode="json")}, headers=h)
    assert r.status_code == 200, r.text
    sim = c.post("/api/users/freelancer/simulate", headers=h).json()
    assert sim["plan_end_balance"] == sim["baseline_end_balance"]
    assert not [e for e in sim["events"] if e["kind"] == "bill_reserve"]
    assert min(sim["balances"]["nha"]) >= 0 and WALLET_ID in sim["balances"]
