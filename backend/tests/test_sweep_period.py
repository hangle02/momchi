"""Cất tiền thừa trong ví mặc định cuối tháng (`planner/sweep_period.py`): người dùng không chi đều
theo ngày, nên kế hoạch mới không quét ví mỗi tối; người dùng tự đổi chu kỳ được."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    Category,
    DailyAllowance,
    Fund,
    FundPlanItem,
    FundType,
    Plan,
    SweepLeftover,
    Transaction,
    UserState,
    WalletFloat,
)
from app.planner.planner import clear_cache, post_policies
from app.planner.sweep_period import apply_sweep_period
from app.rules.engine import FULL_AUTO, run_day

client = TestClient(app)


def _fund(fid: str, ftype: FundType, balance: int = 0, **kw) -> Fund:
    return Fund(id=fid, name=kw.pop("name", fid), type=ftype, balance=balance, **kw)


def _plan(rules, reason="Phần dư cuối ngày trong ví được chuyển sang đây.",
          summary="Tiền thừa cuối ngày vào Dự phòng.") -> Plan:
    return Plan(summary=summary, expected_monthly_income=5_000_000, rules=rules,
                funds=[FundPlanItem(fund=_fund("du-phong", FundType.BUFFER), reason=reason)])


# ---------- Chính sách ----------


@pytest.mark.parametrize("period", ["daily", "weekly", "monthly"])
def test_policy_sets_monthly_and_rewrites_wording(period):
    plan = _plan([SweepLeftover(to_fund="du-phong", period=period, keep_in_wallet=100_000)])
    out = apply_sweep_period(plan)
    [s] = out.rules
    assert s.period == "monthly" and s.keep_in_wallet == 100_000 and s.to_fund == "du-phong"
    assert out.funds[0].reason == "Phần dư cuối tháng trong ví được chuyển sang đây."
    assert out.summary == "Tiền thừa cuối tháng vào Dự phòng."
    assert apply_sweep_period(out) == out  # idempotent
    assert post_policies(out) == post_policies(post_policies(out))


def test_policy_leaves_plan_without_sweep_untouched():
    plan = _plan([WalletFloat(target=100_000, top_up_from="du-phong")],
                 reason="Chi tiêu cuối ngày.", summary="Không quét.")
    assert apply_sweep_period(plan) == plan


def test_sweep_model_defaults_to_monthly():
    assert SweepLeftover(to_fund="du-phong").period == "monthly"


# ---------- Kế hoạch mới của mọi nguồn (bản mẫu, plan cache) ----------


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong", "freelancer"])
def test_new_plans_sweep_monthly(persona):
    clear_cache()
    r = client.post(f"/api/users/{persona}/plan", headers={"X-Demo-Session": uuid.uuid4().hex})
    assert r.status_code == 200, r.text
    plan = r.json()
    sweeps = [x for x in plan["rules"] if x["type"] == "sweep_leftover"]
    assert sweeps and all(s["period"] == "monthly" for s in sweeps)
    text = plan["summary"] + " ".join(f["reason"] for f in plan["funds"])
    assert "dư cuối ngày" not in text and "thừa cuối ngày" not in text


def test_user_choice_kept_on_approve():
    """Chính sách chỉ chạy lúc lập kế hoạch: người dùng sửa sang "Cuối ngày" rồi duyệt thì giữ."""
    h = {"X-Demo-Session": uuid.uuid4().hex}
    plan = client.post("/api/users/sinhvien/plan", headers=h).json()
    for x in plan["rules"]:
        if x["type"] == "sweep_leftover":
            x["period"] = "daily"
    r = client.post("/api/users/sinhvien/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    sweeps = [x for x in r.json()["rules"] if x["type"] == "sweep_leftover"]
    assert sweeps and all(s["period"] == "daily" for s in sweeps)


# ---------- Engine: tiền chưa tiêu ở lại ví tới cuối tháng ----------


def _spend(day: date, amount: int) -> Transaction:
    return Transaction(id=f"t-{day:%m%d}", date=day, amount=amount, direction="out",
                       merchant="Quán cơm", raw_desc="Cơm trưa", channel="confirm",
                       category=Category.FOOD)


def test_monthly_sweep_lets_unspent_allowance_roll_over_and_conserves_money():
    food = _fund("an-uong", FundType.SPENDING, 3_000_000, categories=[Category.FOOD])
    state = UserState(
        user_id="t", today=date(2026, 11, 1), wallet_balance=100_000, plan_approved=True,
        autonomy=FULL_AUTO, funds=[food, _fund("du-phong", FundType.BUFFER)],
        rules=[DailyAllowance(from_fund="an-uong", amount=50_000),
               WalletFloat(target=100_000, top_up_from="an-uong"),
               SweepLeftover(to_fund="du-phong", period="monthly", keep_in_wallet=100_000)])
    total = state.wallet_balance + sum(f.balance for f in state.funds)
    spent = 0
    day = date(2026, 11, 1)
    while day <= date(2026, 11, 30):
        txs = [_spend(day, 20_000)] if day.day % 3 == 0 else []  # hôm chi, hôm không
        spent += sum(t.amount for t in txs)
        state = run_day(state, day, txs).state
        swept = next(f.balance for f in state.funds if f.id == "du-phong")
        if day.day < 30:
            assert swept == 0, day  # chưa tới cuối tháng: không cất, ví giữ tiền chưa tiêu
        assert state.wallet_balance + sum(f.balance for f in state.funds) == total - spent
        day += timedelta(days=1)
    assert next(f.balance for f in state.funds if f.id == "du-phong") > 0
    assert state.wallet_balance == 100_000  # cuối tháng chỉ giữ lại mức tiền sẵn trong ví
