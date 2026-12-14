"""Gộp Quỹ Sinh lời vào Quỹ Dự phòng (planner/merge_saving.py) + state cũ còn Quỹ Sinh lời."""

import json
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest
from conftest import REAL_PLAN_CACHE_DIR
from fastapi.testclient import TestClient

from app.analyzer import analyze, label_transactions
from app.llm.client import MockLLM
from app.main import app
from app.models import (
    BillReserve,
    DailyAllowance,
    Fund,
    FundPlanItem,
    FundType,
    GoalContribution,
    OnIncomeSplit,
    Plan,
    RestockReserve,
    SimulationResult,
    SweepLeftover,
    UserState,
    WalletFloat,
)
from app.planner import planner
from app.planner.context import build_context
from app.planner.fallback import fallback_plan
from app.planner.merge_saving import MERGE_MARK, merge_saving_into_buffer
from app.planner.validator import structural_errors, validate_plan
from app.rules import rescue as R
from app.rules.engine import category_daily_average, run_day
from app.store.personas import persona_transactions

client = TestClient(app)
DATA = Path(__file__).resolve().parents[1] / "data"
LEGACY = Path(__file__).resolve().parent / "legacy" / "sinhvien-state-rescue-sinh-loi.json"
PERSONAS = ["sinhvien", "vanphong", "freelancer"]
TODAY = date(2026, 11, 2)
FUND_FIELDS = ("fund_id", "from_fund", "to_fund", "top_up_from")


@pytest.fixture(autouse=True)
def _fresh():
    planner.clear_cache()
    R.clear_cache()
    yield
    planner.clear_cache()
    R.clear_cache()


def _ctx(persona: str):
    txs = [t for t in persona_transactions(persona) if t.date <= TODAY]
    return build_context(analyze(txs, TODAY, llm=MockLLM()), TODAY, None, 100_000)


def _with_saving(plan: Plan, share: float = 0.02) -> Plan:
    """Kế hoạch kiểu LLM cũ: thêm Quỹ Sinh lời nhận `share` (bớt từ Vui chơi) + quét dư sang đó."""
    plan = plan.model_copy(deep=True)
    plan.funds.append(FundPlanItem(
        fund=Fund(id="sinh-loi", name="Quỹ Sinh lời", emoji="🌱", type=FundType.SAVING,
                  interest_on=True),
        reason="Phần dư cuối ngày trong ví được chuyển sang đây để sinh lời."))
    rules = []
    for r in plan.rules:
        if isinstance(r, OnIncomeSplit) and r.expires_on is None:
            alloc = dict(r.allocations)
            alloc["vui-choi"] = round(alloc["vui-choi"] - share, 4)
            alloc["sinh-loi"] = share
            r = r.model_copy(update={"allocations": alloc})
        elif isinstance(r, SweepLeftover):
            r = r.model_copy(update={"to_fund": "sinh-loi"})
        rules.append(r)
    return plan.model_copy(update={"rules": rules,
                                   "summary": plan.summary + " Tiền thừa vào Quỹ Sinh lời."})


def _ids(plan: Plan) -> set[str]:
    return {i.fund.id for i in plan.funds}


def _split(plan: Plan) -> OnIncomeSplit:
    return next(r for r in plan.rules if isinstance(r, OnIncomeSplit) and r.expires_on is None)


def _buffer(plan: Plan):
    return next(i for i in plan.funds if i.fund.type == FundType.BUFFER)


def _dangling(plan: Plan) -> list[str]:
    ids = _ids(plan)
    out = []
    for r in plan.rules:
        if isinstance(r, OnIncomeSplit):
            out += [f for f in [*r.allocations, *r.fill_to] if f not in ids]
        out += [getattr(r, k) for k in FUND_FIELDS
                if getattr(r, k, None) is not None and getattr(r, k) not in ids]
    return out


# ---------- Hàm thuần ----------


def test_merge_conserves_allocations_and_retargets_rules():
    ctx = _ctx("sinhvien")  # bản mẫu 5 Quỹ: thêm Quỹ Sinh lời vẫn ≤ 6 Quỹ như LLM hay viết
    raw = _with_saving(fallback_plan(ctx), 0.03)
    assert validate_plan(raw, ctx) == []  # LLM viết kiểu cũ vẫn qua validator
    before = _split(raw).allocations
    merged = merge_saving_into_buffer(raw)
    after = _split(merged).allocations
    assert "sinh-loi" not in _ids(merged) and "sinh-loi" not in after
    assert not any(i.fund.type == FundType.SAVING for i in merged.funds)
    assert after["du-phong"] == pytest.approx(before["du-phong"] + before["sinh-loi"])
    assert sum(after.values()) == pytest.approx(sum(before.values()))
    assert sum(after.values()) <= 1 + 1e-9
    assert {k: v for k, v in after.items() if k != "du-phong"} == {
        k: v for k, v in before.items() if k not in ("du-phong", "sinh-loi")}
    assert next(r for r in merged.rules if isinstance(r, SweepLeftover)).to_fund == "du-phong"
    assert _dangling(merged) == []
    assert structural_errors(merged) == []
    assert validate_plan(merged, ctx) == []
    buf = _buffer(merged)
    assert buf.fund.interest_on and MERGE_MARK in buf.reason
    assert "Quỹ Sinh lời" not in merged.summary and "Quỹ Dự phòng" in merged.summary
    assert sum(i.fund.balance for i in merged.funds) == sum(i.fund.balance for i in raw.funds)


def test_merge_is_idempotent_and_pure():
    raw = _with_saving(fallback_plan(_ctx("sinhvien")))
    snapshot = raw.model_dump()
    once = merge_saving_into_buffer(raw)
    assert raw.model_dump() == snapshot  # không sửa đầu vào
    twice = merge_saving_into_buffer(once)
    assert twice == once
    assert _buffer(twice).reason.count(MERGE_MARK) == 1


def test_no_buffer_plan_unchanged():
    raw = _with_saving(fallback_plan(_ctx("vanphong")))
    no_buffer = raw.model_copy(update={"funds": [i for i in raw.funds
                                                 if i.fund.type != FundType.BUFFER]})
    assert merge_saving_into_buffer(no_buffer) == no_buffer


def test_every_fund_field_retargeted_and_duplicates_dropped():
    funds = [
        FundPlanItem(fund=Fund(id="an", name="Quỹ Ăn", type=FundType.SPENDING), reason=""),
        FundPlanItem(fund=Fund(id="dp", name="Quỹ Dự phòng", type=FundType.BUFFER,
                               target=1_000_000), reason="Để lo việc bất ngờ."),
        FundPlanItem(fund=Fund(id="sl", name="Quỹ Sinh lời", type=FundType.SAVING), reason=""),
        FundPlanItem(fund=Fund(id="sl2", name="Quỹ Tiết kiệm", type=FundType.SAVING), reason=""),
    ]
    rules = [
        OnIncomeSplit(allocations={"an": 0.5, "sl": 0.1, "dp": 0.2, "sl2": 0.1},
                      fill_to={"an": 100_000, "sl": 50_000}),
        SweepLeftover(to_fund="sl", period="daily", keep_in_wallet=0),
        SweepLeftover(to_fund="dp", period="daily", keep_in_wallet=0),  # trùng sau khi đổi → bỏ
        SweepLeftover(to_fund="sl2", period="weekly"),  # khác period → giữ
        GoalContribution(fund_id="sl", amount=10_000),
        BillReserve(fund_id="sl2", name="x", amount=1_000, day_of_month=5),
        RestockReserve(fund_id="sl", name="y", expected_amount=1_000, next_date=TODAY,
                       interval_days=30),
        DailyAllowance(from_fund="sl", amount=1_000),
        WalletFloat(target=1_000, top_up_from="sl2"),
    ]
    plan = Plan(summary="Quỹ Sinh lời và Quỹ Dự phòng giữ tiền thừa.", funds=funds, rules=rules,
                expected_monthly_income=1_000_000)
    out = merge_saving_into_buffer(plan)
    assert _ids(out) == {"an", "dp"} and _dangling(out) == []
    split = out.rules[0]
    assert split.allocations == {"an": 0.5, "dp": pytest.approx(0.4)}
    assert list(split.allocations) == ["an", "dp"]
    assert split.fill_to == {"an": 100_000, "dp": 50_000}
    sweeps = [r for r in out.rules if isinstance(r, SweepLeftover)]
    assert [(s.to_fund, s.period) for s in sweeps] == [("dp", "daily"), ("dp", "weekly")]
    assert len(out.rules) == len(rules) - 1
    assert out.summary == "Quỹ Dự phòng giữ tiền thừa."


def test_float_rounding_keeps_sum_within_one():
    funds = [FundPlanItem(fund=Fund(id=i, name=i, type=t), reason="") for i, t in
             (("a", FundType.SPENDING), ("dp", FundType.BUFFER), ("sl", FundType.SAVING))]
    plan = Plan(summary="", funds=funds, expected_monthly_income=0,
                rules=[OnIncomeSplit(allocations={"a": 0.7, "dp": 0.1, "sl": 0.2})])
    alloc = merge_saving_into_buffer(plan).rules[0].allocations
    assert sum(alloc.values()) <= 1 and alloc["dp"] == 0.3


# ---------- generate_plan: mọi nguồn kế hoạch đều đã gộp ----------


def test_llm_plan_with_saving_is_merged_and_cached_merged():
    ctx_persona = "sinhvien"
    txs = [t for t in persona_transactions(ctx_persona) if t.date <= TODAY]
    analysis = analyze(txs, TODAY, llm=MockLLM())
    raw = _with_saving(fallback_plan(build_context(analysis, TODAY, None, 100_000)))
    from app.llm.client import LLMResponse
    from app.planner.prompt import TOOL_NAME

    llm = MockLLM([LLMResponse(text="", tool_calls=[{"name": TOOL_NAME, "toolUseId": "t1",
                                            "input": raw.model_dump(mode="json")}])])
    res = planner.generate_plan(analysis, TODAY, None, 100_000, persona=ctx_persona, llm=llm)
    assert res.source == "llm"
    assert "sinh-loi" not in _ids(res.plan) and _dangling(res.plan) == []
    again = planner.generate_plan(analysis, TODAY, None, 100_000, persona=ctx_persona, llm=llm)
    assert again.source == "cache" and again.plan == res.plan


@pytest.mark.parametrize("persona", PERSONAS)
def test_committed_plan_cache_served_merged(persona, monkeypatch):
    """plan_cache (sinhvien còn Quỹ Sinh lời) không ghi lại: code gộp lúc đọc."""
    monkeypatch.setattr(planner, "PLAN_CACHE_DIR", REAL_PLAN_CACHE_DIR)
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = Plan.model_validate(client.post(f"/api/users/{persona}/plan", headers=h).json())
    assert not any(i.fund.type == FundType.SAVING for i in plan.funds)
    assert all(r.to_fund == "du-phong" for r in plan.rules if isinstance(r, SweepLeftover))
    assert _dangling(plan) == [] and structural_errors(plan) == []
    assert MERGE_MARK in _buffer(plan).reason and _buffer(plan).fund.interest_on
    if persona == "sinhvien":
        saved = json.loads((REAL_PLAN_CACHE_DIR / "sinhvien.json").read_text("utf-8"))
        assert "sinh-loi" in {f["fund"]["id"] for f in saved["plan"]["funds"]}  # file không đổi


# ---------- Persona: kế hoạch → duyệt → mô phỏng ----------


@pytest.mark.parametrize("persona", PERSONAS)
def test_persona_plan_approve_simulate(persona):
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = Plan.model_validate(client.post(f"/api/users/{persona}/plan", headers=h).json())
    assert not any(i.fund.type == FundType.SAVING for i in plan.funds)
    assert "sinh-loi" not in _ids(plan)
    assert next(r for r in plan.rules if isinstance(r, SweepLeftover)).to_fund == "du-phong"
    assert _dangling(plan) == []

    before = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    r = client.post(f"/api/users/{persona}/plan/approve", headers=h,
                    json={"plan": plan.model_dump(mode="json")})
    assert r.status_code == 200, r.text
    after = UserState.model_validate(r.json())
    assert before.wallet_balance + sum(f.balance for f in before.funds) == (
        after.wallet_balance + sum(f.balance for f in after.funds))
    assert not any(f.type == FundType.SAVING for f in after.funds)

    sim = client.post(f"/api/users/{persona}/simulate", headers=h, json={})
    assert sim.status_code == 200, sim.text
    res = SimulationResult.model_validate(sim.json())
    assert len(res.days) >= 28
    assert res.plan_end_balance >= res.baseline_end_balance  # chỉ có thể thêm lãi Sinh lời
    sweeps = [e for e in res.events if e.kind == "sweep_leftover"]
    assert all(e.fund_id == "du-phong" for e in sweeps)
    assert "sinh-loi" not in res.balances


# ---------- State cũ đã duyệt vẫn còn Quỹ Sinh lời (không migrate) ----------


def _legacy_inputs():
    state = UserState.model_validate(json.loads(LEGACY.read_text("utf-8")))
    sc = json.loads((DATA / "personas" / "sinhvien.json").read_text("utf-8"))["rescue_scenario"]
    day = date.fromisoformat(sc["date"])
    txs = [t for t in persona_transactions("sinhvien") if t.date <= day]
    labeled, _ = label_transactions(txs, day)
    return state, analyze(txs, day), category_daily_average(labeled, day), day, sc


def _total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


def test_legacy_state_with_saving_still_runs_engine_day():
    state, *_ = _legacy_inputs()
    assert any(f.id == "sinh-loi" for f in state.funds)
    auto = state.autonomy.model_copy(update={"default_level": "auto_notify"})
    state = state.model_copy(update={"wallet_balance": 300_000, "autonomy": auto})  # quét dư
    res = run_day(state, state.today)
    assert _total(res.state) == _total(state)
    sl = next(f for f in res.state.funds if f.id == "sinh-loi")
    assert sl.balance > next(f for f in state.funds if f.id == "sinh-loi").balance
    nxt = run_day(res.state, state.today + timedelta(days=1)).state
    assert _total(nxt) == _total(state)


def test_legacy_state_with_saving_rescue_and_confirm():
    state, analysis, daily, day, sc = _legacy_inputs()
    plan = R.plan_rescue(state, analysis, sc["amount"], sc["reason"], True, day,
                         plan_id="rescue-legacy", daily_by_category=daily)
    srcs = [s for s in plan.sources if s.kind == "fund"]
    assert srcs[0].fund_id == "sinh-loi"  # Quỹ Sinh lời cũ vẫn là nguồn đầu (dưới mức Dự phòng)
    assert len({s.fund_id for s in srcs}) == len(srcs)
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, datetime_at(day))
    assert _total(res.state) == _total(state) - plan.need


def datetime_at(day: date):
    from datetime import datetime

    return datetime.combine(day, datetime.min.time()).replace(hour=9)


# ---------- Ứng cứu: phần Dự phòng vượt mức là nguồn lấy trước nhất ----------


def _rescue_state(surplus: int) -> tuple[UserState, object, dict, date, dict]:
    path = DATA / "fixtures" / "sinhvien" / "state-rescue.json"
    state = UserState.model_validate(json.loads(path.read_text("utf-8")))
    funds = [f.model_copy(update={"balance": f.target + surplus}) if f.type == FundType.BUFFER
             else f for f in state.funds]
    _, analysis, daily, day, sc = _legacy_inputs()
    return state.model_copy(update={"funds": funds}), analysis, daily, day, sc


def test_buffer_surplus_is_first_source_and_only_source_when_enough():
    state, analysis, daily, day, _ = _rescue_state(surplus=3_000_000)
    buf = next(f for f in state.funds if f.type == FundType.BUFFER)
    first = R._candidates(state, day, True)[0]
    assert first[3].id == buf.id and first[4] == 3_000_000
    plan = R.plan_rescue(state, analysis, 500_000, "Sửa xe", True, day,
                         plan_id="rescue-surplus", daily_by_category=daily)
    srcs = [s for s in plan.sources if s.kind == "fund"]
    assert srcs[0].fund_id == buf.id
    assert srcs[0].amount == plan.need == 500_000  # gom đúng số cần, vượt mức đủ lo
    assert srcs[0].amount <= 3_000_000 and srcs[0].max_amount == buf.balance
    assert len(srcs) == 1 and plan.advances == []
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, datetime_at(day))
    assert _total(res.state) == _total(state) - plan.need
    left = next(f for f in res.state.funds if f.id == buf.id)
    assert left.balance >= buf.target  # mức dự phòng còn nguyên


def test_buffer_surplus_then_core_merges_into_one_source():
    state, analysis, daily, day, sc = _rescue_state(surplus=100_000)
    buf = next(f for f in state.funds if f.type == FundType.BUFFER)
    plan = R.plan_rescue(state, analysis, sc["amount"], sc["reason"], True, day,
                         plan_id="rescue-surplus2", daily_by_category=daily)
    srcs = [s for s in plan.sources if s.kind == "fund"]
    assert srcs[0].fund_id == buf.id
    assert [s.fund_id for s in srcs].count(buf.id) == 1
    assert srcs[0].amount == buf.balance  # vượt mức trước, rồi phần trong mức (Quỹ không hạn)
    assert sum(s.amount for s in srcs) == plan.need


def test_want_uses_only_buffer_surplus():
    """Khoản "muốn": phần Dự phòng vượt mức (tiền thừa cuối ngày, trước là Quỹ Sinh lời) vẫn là
    nguồn đầu; phần trong mức không đụng, kéo thanh quá phần vượt mức thì 422."""
    state, analysis, daily, day, _ = _rescue_state(surplus=200_000)
    buf = next(f for f in state.funds if f.type == FundType.BUFFER)
    plan = R.plan_rescue(state, analysis, 900_000, "Mua áo", False, day,
                         plan_id="rescue-want", daily_by_category=daily)
    srcs = [s for s in plan.sources if s.kind == "fund"]
    assert srcs[0].fund_id == buf.id
    assert srcs[0].amount == 200_000 and srcs[0].max_amount == 200_000
    assert not any(s.fund_id == buf.id for s in srcs[1:])
    st = R.remember_plan(state, plan)
    with pytest.raises(R.RescueError) as exc:
        R.confirm_rescue(st, plan.id, {buf.id: 200_001}, datetime_at(day))
    assert exc.value.status == 422
    if plan.shortfall == 0:
        res = R.confirm_rescue(st, plan.id, {}, datetime_at(day))
        assert _total(res.state) == _total(state) - plan.need
        assert next(f for f in res.state.funds if f.id == buf.id).balance == buf.target


def test_want_without_surplus_never_uses_buffer():
    state, analysis, daily, day, _ = _rescue_state(surplus=0)
    plan = R.plan_rescue(state, analysis, 300_000, "Mua áo", False, day,
                         plan_id="rescue-want0", daily_by_category=daily)
    assert all(s.fund_id != "du-phong" for s in plan.sources)
    st = R.remember_plan(state, plan)
    with pytest.raises(R.RescueError):
        R.confirm_rescue(st, plan.id, {"du-phong": 1_000}, datetime_at(day))


# ---------- Chat: phần Dự phòng vượt mức rút được (như Quỹ Sinh lời cũ) ----------


def _approved_with_surplus(surplus: int):
    from app.agent.tools import AgentContext
    from app.store import get_store

    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = client.post("/api/users/vanphong/plan", headers=h, json={}).json()
    assert client.post("/api/users/vanphong/plan/approve", headers=h,
                       json={"plan": plan}).status_code == 200
    uid = f"vanphong:{h['X-Demo-Session']}"
    store = get_store()
    st = store.get_state(uid)
    funds = [f.model_copy(update={"balance": f.target + surplus}) if f.type == FundType.BUFFER
             else f for f in st.funds]
    st = st.model_copy(update={"funds": funds})
    store.save_state(st)

    def ctx(text: str, saved: list):
        return AgentContext(state=store.get_state(uid), proposals=[], now=None, user_text=text,
                            current_text=text, save_proposal=saved.append, route=None,
                            simulate=None, analysis=None)
    return uid, h, st, ctx


def test_chat_transfer_from_buffer_only_surplus():
    from app.agent.tools import run_tool

    base = {"from_fund": "Quỹ Dự phòng", "to_fund": "ví", "reason": "r", "if_not": "n"}
    _, _, _, ctx = _approved_with_surplus(0)
    out, ok = run_tool(ctx("rút 200k từ Quỹ Dự phòng về ví", []), "propose_transfer",
                       {**base, "amount": 200_000})
    assert ok and "dưới mức dự phòng" in out["warning"]  # chưa vượt mức: soạn kèm cảnh báo

    _, _, _, ctx = _approved_with_surplus(300_000)
    saved: list = []
    out, ok = run_tool(ctx("rút 200k từ Quỹ Dự phòng về ví", saved), "propose_transfer",
                       {**base, "amount": 200_000})
    assert ok, out
    assert saved[0].payload["from_fund"] == "du-phong" and saved[0].payload["amount"] == 200_000
    out, ok = run_tool(ctx("rút 400k từ Quỹ Dự phòng về ví", []), "propose_transfer",
                       {**base, "amount": 400_000})
    assert ok and "dưới mức dự phòng" in out["warning"]  # quá phần vượt mức: cảnh báo
    saved = []
    out, ok = run_tool(ctx("rút hết Quỹ Dự phòng về ví", saved), "propose_transfer",
                       {**base, "all": True})
    assert ok, out
    assert saved[0].payload["amount"] == 300_000 and "all" not in saved[0].payload


def test_chat_transfer_from_buffer_surplus_approve_conserves_and_rechecks():
    from app.agent.tools import run_tool
    from app.store import get_store

    uid, h, before, ctx = _approved_with_surplus(300_000)
    store = get_store()
    saved: list = []
    args = {"from_fund": "Quỹ Dự phòng", "to_fund": "ví", "reason": "r", "if_not": "n",
            "amount": 200_000}
    out, ok = run_tool(ctx("rút 200k từ Quỹ Dự phòng về ví", saved), "propose_transfer", args)
    assert ok, out
    for p in saved:
        store.save_proposal(uid, p)
    r = client.post(f"/api/users/vanphong/proposals/{saved[0].id}/approve", headers=h, json={})
    assert r.status_code == 200, r.text
    after = store.get_state(uid)
    assert _total(after) == _total(before)
    assert after.wallet_balance == before.wallet_balance + 200_000
    buf = next(f for f in after.funds if f.type == FundType.BUFFER)
    assert buf.balance == buf.target + 100_000

    # soạn lúc còn vượt mức, tới lúc duyệt Dự phòng đã về dưới mức → 409, không đổi tiền
    saved = []
    args["amount"] = 100_000
    out, ok = run_tool(ctx("rút 100k từ Quỹ Dự phòng về ví", saved), "propose_transfer", args)
    assert ok, out
    store.save_proposal(uid, saved[0])
    st = store.get_state(uid)
    store.save_state(st.model_copy(update={"funds": [
        f.model_copy(update={"balance": f.target}) if f.type == FundType.BUFFER else f
        for f in st.funds], "wallet_balance": st.wallet_balance + 100_000}))
    mid = store.get_state(uid)
    r = client.post(f"/api/users/vanphong/proposals/{saved[0].id}/approve", headers=h, json={})
    assert r.status_code == 409
    assert _total(store.get_state(uid)) == _total(mid)


# ---------- "Vì sao?" của Dự phòng sau khi gộp ----------


@pytest.mark.parametrize("persona", PERSONAS)
def test_buffer_reason_reads_consistently(persona, monkeypatch):
    """Không còn câu "chỉ dùng cho việc cần" mâu thuẫn, không nói Sinh lời hai lần."""
    from app.planner.interest import REASON_NOTE

    monkeypatch.setattr(planner, "PLAN_CACHE_DIR", REAL_PLAN_CACHE_DIR)
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = Plan.model_validate(client.post(f"/api/users/{persona}/plan", headers=h).json())
    reason = _buffer(plan).reason
    assert reason.count(MERGE_MARK) == 1
    assert "Quỹ này chỉ dùng khi" not in reason and REASON_NOTE not in reason
    assert "Sinh lời" not in reason.replace("sinh lời", "")  # chỉ "vẫn sinh lời", không tên Quỹ
    assert merge_saving_into_buffer(plan) == plan


def test_buffer_reason_percentage_follows_merged_share():
    ctx = _ctx("sinhvien")
    base = fallback_plan(ctx)
    raw = _with_saving(base, 0.03)
    merged = merge_saving_into_buffer(raw)
    share = _split(merged).allocations["du-phong"]
    assert f"{round(share * 100)}%" in _buffer(merged).reason
    old = f"{round(_split(raw).allocations['du-phong'] * 100)}%"
    assert old not in _buffer(merged).reason


def test_buffer_reason_renames_removed_fund():
    funds = [
        FundPlanItem(fund=Fund(id="an", name="Quỹ Ăn", type=FundType.SPENDING), reason=""),
        FundPlanItem(fund=Fund(id="dp", name="Quỹ Dự phòng", type=FundType.BUFFER, target=1),
                     reason="Khác Quỹ Sinh lời, quỹ này giữ cho việc bất ngờ."),
        FundPlanItem(fund=Fund(id="sl", name="Quỹ Sinh lời", type=FundType.SAVING), reason=""),
    ]
    plan = Plan(summary="", funds=funds, expected_monthly_income=0,
                rules=[OnIncomeSplit(allocations={"an": 0.8, "dp": 0.1, "sl": 0.1})])
    reason = _buffer(merge_saving_into_buffer(plan)).reason
    assert "Quỹ Sinh lời" not in reason
    assert "khoảng 20% mỗi khoản tiền về" in reason  # câu không có số %: thêm phần chia mới


# ---------- Kiểm lại sau khi gộp / duyệt kế hoạch còn Quỹ Sinh lời ----------


def test_llm_plan_invalid_after_merge_falls_back(monkeypatch):
    """VD LLM viết đúng 3 Quỹ, một là Sinh lời: qua validator, gộp xong còn 2 Quỹ (< MIN_FUNDS).
    generate_plan kiểm lại sau chính sách và dùng bản mẫu, không cache kế hoạch hỏng."""
    from app.llm.client import LLMResponse
    from app.planner.prompt import TOOL_NAME

    txs = [t for t in persona_transactions("sinhvien") if t.date <= TODAY]
    analysis = analyze(txs, TODAY, llm=MockLLM())
    raw = _with_saving(fallback_plan(build_context(analysis, TODAY, None, 100_000)))
    seen: list[bool] = []

    def fake_validate(plan, ctx):  # chỉ hợp lệ khi còn Quỹ Sinh lời (= trước khi gộp)
        ok = any(i.fund.type == FundType.SAVING for i in plan.funds)
        seen.append(ok)
        return [] if ok else ["Kế hoạch cần 3–6 Quỹ."]

    monkeypatch.setattr(planner, "validate_plan", fake_validate)
    llm = MockLLM([LLMResponse(text="", tool_calls=[{"name": TOOL_NAME, "toolUseId": "t1",
                                            "input": raw.model_dump(mode="json")}])])
    res = planner.generate_plan(analysis, TODAY, None, 100_000, persona="sinhvien", llm=llm)
    assert seen == [True, False]
    assert res.source == "fallback"
    assert not any(i.fund.type == FundType.SAVING for i in res.plan.funds)


@pytest.mark.parametrize("persona", PERSONAS)
def test_approve_plan_still_having_saving_merges_and_conserves(persona):
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = Plan.model_validate(client.post(f"/api/users/{persona}/plan", headers=h).json())
    stale = _with_saving(plan)  # VD tab mở từ trước khi gộp
    assert any(i.fund.type == FundType.SAVING for i in stale.funds)
    body = {"plan": stale.model_dump(mode="json")}
    prev = client.post(f"/api/users/{persona}/plan/split-preview", headers=h, json=body)
    assert prev.status_code == 200, prev.text
    assert "sinh-loi" not in prev.json()["moves"]
    before = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    r = client.post(f"/api/users/{persona}/plan/approve", headers=h, json=body)
    assert r.status_code == 200, r.text
    after = UserState.model_validate(r.json())
    assert not any(f.type == FundType.SAVING for f in after.funds)
    assert _total(after) == _total(before)
    assert all(r.to_fund == "du-phong" for r in after.rules if isinstance(r, SweepLeftover))
