"""Quy tắc `sweep_surplus` (gom phần vượt mức cần khi có tiền về) và `sweep_leftover` theo tháng.

Mọi ca đều kiểm bảo toàn tiền: ví + tổng Quỹ trước = sau (khoản thu cộng thêm đúng một lần).
"""

from datetime import date, datetime, timedelta, timezone

from app.models import (
    AutonomySettings,
    Category,
    Fund,
    FundPlanItem,
    FundType,
    OnIncomeSplit,
    Plan,
    SweepLeftover,
    SweepSurplus,
    Transaction,
    UserState,
)
from app.planner.validator import structural_errors
from app.rules.engine import NeedBasis, fund_need, run_day

VN = timezone(timedelta(hours=7))
TODAY = date(2026, 11, 2)
NOW = datetime(2026, 11, 2, 9, 0, tzinfo=VN)
NEXT_INCOME = TODAY + timedelta(days=10)
DAILY = 20_000  # chi ăn uống trung bình mỗi ngày
BASIS = NeedBasis(daily_by_category={Category("an_uong"): DAILY})
AUTO = AutonomySettings(per_action={"sweep_leftover": "auto_notify",
                                    "income_split": "auto_notify"}, max_auto_amount=10_000_000)


def funds(an=900_000, cafe=50_000, locked=False) -> list[Fund]:
    return [
        Fund(id="an", name="Quỹ Ăn uống", type=FundType.SPENDING, balance=an,
             categories=[Category("an_uong")]),
        Fund(id="cafe", name="Quỹ Cà phê", type=FundType.SPENDING, balance=cafe,
             categories=[Category("an_uong")], ai_locked=locked),
        Fund(id="nha", name="Quỹ Nhà", type=FundType.BILLS, balance=1_000_000),
        Fund(id="dp", name="Quỹ Dự phòng", type=FundType.BUFFER, balance=100_000),
    ]


def state(rules, autonomy=AUTO, **kw) -> UserState:
    return UserState(user_id="sinhvien:t", today=TODAY, funds=funds(**kw), wallet_balance=200_000,
                     rules=rules, autonomy=autonomy, plan_approved=True)


def salary(amount=5_000_000) -> Transaction:
    return Transaction(id="luong", date=TODAY, amount=amount, direction="in", merchant="Lương")


def total(s: UserState) -> int:
    return s.wallet_balance + sum(f.balance for f in s.funds)


def bal(s: UserState, fid: str) -> int:
    return next(f.balance for f in s.funds if f.id == fid)


def run(s: UserState, tx: Transaction, basis=BASIS):
    res = run_day(s, TODAY, [tx], now=NOW, phase="none", incomes=[(NEXT_INCOME, tx.amount)],
                  basis=basis)
    assert total(res.state) == total(s) + tx.amount  # bảo toàn tiền
    return res


def need_of(s: UserState, fid: str) -> int:
    f = next(f for f in s.funds if f.id == fid)
    return fund_need(f, s.rules, [], TODAY, NEXT_INCOME, BASIS.daily_by_category)


# ---------- Engine ----------


def test_sweeps_only_above_need_and_conserves():
    s = state([SweepSurplus(to_fund="dp")])
    need = need_of(s, "an")
    assert 0 < need < 900_000
    res = run(s, salary())
    swept = [a for a in res.actions if a.action == "sweep_leftover"]
    assert len(swept) == 1
    assert bal(res.state, "an") >= need and bal(res.state, "an") - need < 1_000
    assert bal(res.state, "cafe") == 50_000  # dưới mức cần: không bị gom
    assert bal(res.state, "dp") == 100_000 + (900_000 - bal(res.state, "an"))
    assert res.state.wallet_balance == 200_000 + 5_000_000


def test_keeps_split_fill_to_floor():
    floor = 800_000
    s = state([SweepSurplus(to_fund="dp"),
               OnIncomeSplit(allocations={"dp": 0.1}, fill_to={"an": floor})])
    assert need_of(s, "an") < floor
    res = run(s, salary())
    assert bal(res.state, "an") == floor  # gom xuống mức sàn, lần chia không phải bù lại


def test_no_sweep_when_need_unknown():
    s = state([SweepSurplus(to_fund="dp")])
    res = run(s, salary(), basis=None)
    assert res.actions == [] and res.proposals == []
    assert bal(res.state, "an") == 900_000


def test_min_income_threshold():
    s = state([SweepSurplus(to_fund="dp", min_income=3_000_000)])
    small = run(s, salary(500_000))
    assert bal(small.state, "an") == 900_000 and small.actions == []
    big = run(s, salary(3_000_000))
    assert bal(big.state, "an") < 900_000


def test_locked_fund_untouched():
    s = state([SweepSurplus(to_fund="dp")], cafe=600_000, locked=True)
    res = run(s, salary())
    assert bal(res.state, "cafe") == 600_000
    assert bal(res.state, "an") < 900_000


def test_ask_first_or_over_cap_turns_into_one_proposal():
    capped = AutonomySettings(per_action={"sweep_leftover": "auto_notify"})  # hạn mức 300k
    for autonomy in (AutonomySettings(), capped):
        check_one_proposal(state([SweepSurplus(to_fund="dp")], autonomy=autonomy))


def check_one_proposal(s: UserState):
    res = run(s, salary())
    assert res.actions == []
    props = [p for p in res.proposals if p.kind == "transfer"]
    assert len(props) == 1 and props[0].payload.get("rule_type") == "sweep_surplus"
    assert bal(res.state, "an") == 900_000  # chưa duyệt thì không đổi


def test_same_income_not_swept_twice():
    s = state([SweepSurplus(to_fund="dp")])
    once = run(s, salary())
    assert len(once.actions) == 1
    again = run_day(once.state, TODAY, [], now=NOW, phase="none", seen={once.actions[0].id},
                    incomes=[(NEXT_INCOME, 1)], basis=BASIS)
    assert again.actions == [] and again.proposals == []


# ---------- sweep_leftover theo tháng ----------


def test_monthly_sweep_leftover_only_on_last_day():
    rules = [SweepLeftover(to_fund="dp", period="monthly", keep_in_wallet=0)]
    s = state(rules)
    for day, expect in [(date(2026, 11, 29), False), (date(2026, 11, 30), True),
                        (date(2026, 2, 28), True), (date(2026, 12, 30), False)]:
        res = run_day(s.model_copy(update={"today": day}), day, now=NOW, phase="evening")
        swept = any(a.action == "sweep_leftover" for a in res.actions)
        assert swept is expect, day
        assert total(res.state) == total(s)


# ---------- Validator ----------


def plan(*rules) -> Plan:
    return Plan(summary="t", funds=[FundPlanItem(fund=f, reason="t") for f in funds()],
                rules=list(rules), expected_monthly_income=5_000_000)


def test_validator_sweep_surplus():
    def errs(*rules):
        return [e for e in structural_errors(plan(*rules)) if "sweep_surplus" in e]
    assert errs(SweepSurplus(to_fund="dp")) == []
    assert errs(SweepSurplus(to_fund="an"))  # Quỹ chi tiêu không phải nơi để dành
    assert errs(SweepSurplus(to_fund="dp"), SweepSurplus(to_fund="dp"))
    assert errs(SweepSurplus(to_fund="dp", min_income=-1))


# ---------- API: ghi khoản thu ----------


def test_api_income_sweeps_surplus_with_history_need():
    import json
    import uuid
    from pathlib import Path

    from fastapi.testclient import TestClient

    from app.main import app
    from app.store import get_store

    client = TestClient(app)
    session = str(uuid.uuid4())
    fixture = Path(__file__).resolve().parents[1] / "data" / "fixtures" / "sinhvien" / "state.json"
    st = UserState.model_validate(json.loads(fixture.read_text(encoding="utf-8")))
    rich = [f.model_copy(update={"balance": 5_000_000}) if f.id == "chi-tieu" else f
            for f in st.funds]
    st = st.model_copy(update={
        "user_id": f"sinhvien:{session}", "funds": rich,
        "rules": [*st.rules, SweepSurplus(to_fund="du-phong")],
        "autonomy": AutonomySettings(per_action={"sweep_leftover": "auto_notify"},
                                     max_auto_amount=50_000_000)})
    get_store().save_state(st)
    before = total(st)
    r = client.post("/api/users/sinhvien/transactions", headers={"X-Demo-Session": session},
                    json={"direction": "in", "amount": 1_000_000, "merchant": "Lương"})
    assert r.status_code == 200, r.text
    body = r.json()
    after = UserState.model_validate(body["state"])
    swept = [a for a in body["actions"] if a["rule_type"] == "sweep_surplus"]
    assert len(swept) == 1
    assert bal(after, "chi-tieu") < 5_000_000
    assert total(after) == before + 1_000_000  # bảo toàn tiền
