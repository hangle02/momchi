"""Planner: MockLLM (JSON đúng / hỏng → retry / vẫn hỏng → fallback), validator, golden 3 persona,
duyệt kế hoạch bảo toàn tiền."""

import json
import uuid
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.analyzer import analyze
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import (
    WALLET_ID,
    Category,
    DailyAllowance,
    FundType,
    OnIncomeSplit,
    PaymentChannel,
    Plan,
    SweepLeftover,
    UserState,
    WalletFloat,
)
from app.planner import (
    PlanAlreadyApproved,
    PlanInvalid,
    approve_plan,
    clear_cache,
    generate_plan,
)
from app.planner import planner as planner_mod
from app.planner.context import (
    DEFAULT_WALLET_FLOAT,
    build_context,
    wants_daily_allowance,
    wants_goal_fund,
)
from app.planner.fallback import approx_vnd, fallback_plan, next_due
from app.planner.interest import REASON_NOTE, apply_interest_policy
from app.planner.merge_saving import MERGE_MARK
from app.planner.planner import post_policies
from app.planner.prompt import (
    ITEM_SHAPE,
    SYSTEM_PROMPT,
    TOOL_NAME,
    draft_payload,
    facts,
    plan_schema,
    plan_tool,
    user_message,
)
from app.planner.validator import structural_errors, validate_plan
from app.rules.routing import suggest_wallet_float
from app.state import initial_state
from app.store.personas import persona_transactions

TODAY = date(2026, 11, 2)
PERSONAS = ["sinhvien", "vanphong", "freelancer"]
FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"
client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_cache():
    clear_cache()
    yield
    clear_cache()


@lru_cache
def _analysis(persona: str):
    return analyze(persona_transactions(persona), TODAY)


def _wf(persona: str) -> int:
    return suggest_wallet_float(persona_transactions(persona))


def _ctx(persona: str, goal: str | None = None):
    return build_context(_analysis(persona), TODAY, goal, _wf(persona))


def _tool(plan: dict | Plan, tid: str = "t1") -> LLMResponse:
    data = plan.model_dump(mode="json") if isinstance(plan, Plan) else plan
    return LLMResponse(text="", tool_calls=[{"toolUseId": tid, "name": TOOL_NAME, "input": data}],
                       stop_reason="tool_use", input_tokens=100, output_tokens=50)


def _fixture_plan(persona: str) -> dict:
    return json.loads((FIXTURES / persona / "plan.json").read_text(encoding="utf-8"))


def _gen(persona: str, llm: MockLLM, goal: str | None = None):
    return generate_plan(_analysis(persona), TODAY, goal, _wf(persona), persona=persona, llm=llm)


# ---------- Golden: 3 persona đều ra kế hoạch hợp lệ ----------


@pytest.mark.parametrize("persona", PERSONAS)
def test_golden_fallback_valid(persona):
    ctx = _ctx(persona)
    plan = fallback_plan(ctx)
    assert validate_plan(plan, ctx) == []
    assert 3 <= len(plan.funds) <= 6
    types = [i.fund.type for i in plan.funds]
    assert types.count(FundType.BUFFER) == 1
    rules = {r.type: r for r in plan.rules}
    assert "daily_allowance" not in rules
    assert rules["wallet_float"].target == ctx.wallet_float
    assert rules["sweep_leftover"].keep_in_wallet == rules["wallet_float"].target
    assert sum(rules["on_income_split"].allocations.values()) <= 1 + 1e-9
    # có chu kỳ mua ở cả 3 persona → Quỹ Đồ dùng cá nhân + restock_reserve
    assert ctx.cycles
    do_dung = next(i.fund for i in plan.funds if Category.PERSONAL_CARE in i.fund.categories)
    assert any(r.type == "restock_reserve" and r.fund_id == do_dung.id for r in plan.rules)
    for item in plan.funds:
        assert item.reason and "Hũ" not in item.reason
        assert item.fund.balance == 0
    assert plan.expected_monthly_income == ctx.income


@pytest.mark.parametrize("persona", PERSONAS)
def test_golden_generate_with_default_mock_falls_back(persona):
    """MockLLM mặc định (LLM_PROVIDER=mock) không gọi tool → retry 2 lần → fallback hợp lệ."""
    llm = MockLLM()
    result = _gen(persona, llm)
    assert result.source == "fallback"
    assert result.attempts == 3 and len(llm.calls) == 3
    assert validate_plan(result.plan, _ctx(persona)) == []


def test_fallback_ids_match_fixture_state():
    """Fund id trùng trạng thái mẫu (fixture state.json) mà rescue/simulate STUB dùng."""
    for persona in ("sinhvien", "vanphong"):
        state = json.loads((FIXTURES / persona / "state.json").read_text(encoding="utf-8"))
        plan = fallback_plan(_ctx(persona))
        assert [i.fund.id for i in plan.funds] == [f["id"] for f in state["funds"]]


def test_buffer_contribution_covers_unexpected_average():
    for persona in PERSONAS:
        ctx = _ctx(persona)
        plan = fallback_plan(ctx)
        split = next(r for r in plan.rules if isinstance(r, OnIncomeSplit))
        assert split.allocations["du-phong"] * ctx.income >= ctx.unexpected_monthly
    assert _ctx("sinhvien").buffer_target == 1_000_000  # sinh viên: dự phòng nhỏ
    assert _ctx("vanphong").buffer_target >= 12_000_000  # người đi làm: ≥ 1 tháng thiết yếu


def test_reasons_quote_analysis_numbers():
    plan = fallback_plan(_ctx("sinhvien"))
    reasons = {i.fund.id: i.reason for i in plan.funds}
    assert "Tiền trọ 2,8tr ngày 5" in reasons["nha"]
    assert "Hasaki" in reasons["do-dung"] and "42 ngày" in reasons["do-dung"]
    assert "thứ 7" in reasons["chi-tieu"]  # nhịp đi chợ
    assert "650k" in reasons["du-phong"]


def test_wallet_float_default_when_no_linked_history():
    ctx = build_context(_analysis("sinhvien"), TODAY, None, None)
    assert ctx.wallet_float == DEFAULT_WALLET_FLOAT == 200_000
    plan = fallback_plan(ctx)
    assert validate_plan(plan, ctx) == []


# ---------- daily_allowance + mục tiêu ----------


def test_wants_daily_allowance_detection():
    assert wants_daily_allowance("Mình thích mỗi sáng rút 150k về ví")
    assert wants_daily_allowance("cho minh han muc ngay nhe")
    assert not wants_daily_allowance("Mình muốn để dành đi Đà Lạt 3 triệu")
    assert not wants_daily_allowance(None)


def test_daily_allowance_only_when_user_likes_it():
    ctx = _ctx("sinhvien", "Mình thích hạn mức ngày, mỗi sáng rút tiền về ví")
    plan = fallback_plan(ctx)
    da = [r for r in plan.rules if isinstance(r, DailyAllowance)]
    assert len(da) == 1 and validate_plan(plan, ctx) == []
    # cùng kế hoạch nhưng user không nói thích → validator chặn
    assert any("daily_allowance" in e for e in validate_plan(plan, _ctx("sinhvien")))


@pytest.mark.parametrize("persona", PERSONAS)
def test_goal_adds_goal_fund_within_limit(persona):
    ctx = _ctx(persona, "Mình muốn để dành đi Đà Lạt")
    plan = fallback_plan(ctx)
    assert validate_plan(plan, ctx) == []
    goal = [i for i in plan.funds if i.fund.type == FundType.GOAL]
    assert len(goal) == 1 and "Đà Lạt" in goal[0].reason


# ---------- MockLLM: JSON đúng / hỏng → retry / vẫn hỏng → fallback ----------


def test_llm_valid_json_first_try():
    llm = MockLLM([_tool(_fixture_plan("sinhvien"))])
    result = _gen("sinhvien", llm)
    assert result.source == "llm" and result.attempts == 1
    assert [i.fund.id for i in result.plan.funds][0] == "nha"
    # thu nhập/tháng do code đặt, không lấy từ LLM (fixture ghi 7,5tr)
    assert result.plan.expected_monthly_income == _ctx("sinhvien").income
    call = llm.calls[0]
    assert call["tool_choice"] == TOOL_NAME
    schema = call["tools"][0]["toolSpec"]["inputSchema"]["json"]
    assert schema == plan_schema()
    json.dumps(schema)  # gửi được qua Converse
    text = call["messages"][0]["content"][0]["text"]
    assert ITEM_SHAPE in text
    assert "Chủ trọ cô Lan" in text
    # chỉ gửi tóm tắt: không có id giao dịch nào trong tin nhắn
    assert not any(t.id in text for t in persona_transactions("sinhvien")[:50])


def _conforms(value, schema: dict, path: str = "$") -> list[str]:
    """Kiểm tra tối thiểu `value` theo schema gọn (không có jsonschema trong deps)."""
    if "anyOf" in schema:
        if any(not _conforms(value, o, path) for o in schema["anyOf"]):
            return []
        return [f"{path}: không khớp nhánh anyOf nào"]
    errs: list[str] = []
    if "const" in schema and value != schema["const"]:
        errs.append(f"{path}: {value!r} != const")
    if "enum" in schema and value not in schema["enum"]:
        errs.append(f"{path}: {value!r} ngoài enum")
    kind = schema.get("type")
    if kind == "object":
        if not isinstance(value, dict):
            return [f"{path}: không phải object"]
        props = schema.get("properties")
        errs += [f"{path}.{k}: thiếu" for k in schema.get("required", []) if k not in value]
        for k, v in value.items():
            if props is not None and k in props:
                errs += _conforms(v, props[k], f"{path}.{k}")
            elif props is not None:
                errs.append(f"{path}.{k}: trường không có trong schema")
            elif "additionalProperties" in schema:
                errs += _conforms(v, schema["additionalProperties"], f"{path}.{k}")
    elif kind == "array":
        if not isinstance(value, list):
            return [f"{path}: không phải array"]
        for i, v in enumerate(value):
            errs += _conforms(v, schema["items"], f"{path}[{i}]")
    elif kind == "string" and not isinstance(value, str):
        errs.append(f"{path}: không phải string")
    elif kind == "integer" and (not isinstance(value, int) or isinstance(value, bool)):
        errs.append(f"{path}: không phải integer")
    elif kind == "number" and not isinstance(value, (int, float)):
        errs.append(f"{path}: không phải number")
    return errs


def _walk(node):
    yield node
    if isinstance(node, dict):
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


def test_compact_plan_schema_is_flat_and_keeps_required_and_enums():
    schema = plan_tool()["toolSpec"]["inputSchema"]["json"]
    nodes = list(_walk(schema))
    keys = {k for n in nodes if isinstance(n, dict) for k in n}
    assert not keys & {"$ref", "$defs", "title", "description", "discriminator", "oneOf"}
    assert set(schema["required"]) == {"summary", "funds", "rules"}
    fund = schema["properties"]["funds"]["items"]["properties"]["fund"]
    assert {"id", "name", "type"} <= set(fund["required"])
    assert fund["properties"]["type"]["enum"] == [t.value for t in FundType]
    assert fund["properties"]["categories"]["items"]["enum"] == [c.value for c in Category]
    # trường code ghi đè không hỏi LLM
    assert not {"balance", "interest_on", "ai_locked", "saving_lock"} & set(fund["properties"])
    rules = schema["properties"]["rules"]["items"]["anyOf"]
    kinds = {r["properties"]["type"]["const"] for r in rules}
    assert kinds == {"on_income_split", "daily_allowance", "sweep_leftover", "bill_reserve",
                     "goal_contribution", "restock_reserve", "wallet_float", "repay_first"}
    assert all(r["required"][0] == "type" for r in rules)  # discriminator bắt buộc
    assert plan_tool() == plan_tool()  # ổn định từng byte giữa các lần gọi (prefix cache)


def test_compact_plan_schema_much_smaller_than_full():
    full = len(json.dumps(Plan.model_json_schema(), ensure_ascii=False))
    compact = len(json.dumps(plan_schema(), ensure_ascii=False))
    assert compact < 4000 and compact * 2 < full


@pytest.mark.parametrize("persona", PERSONAS)
@pytest.mark.parametrize("goal", [None, "Mình muốn để dành 3 triệu đi Đà Lạt trong 3 tháng"])
def test_draft_payload_fits_compact_schema_and_round_trips(persona, goal):
    """Bản nháp gửi LLM khớp schema gọn; LLM chép y nguyên thì ra đúng kế hoạch như bản nháp."""
    ctx = _ctx(persona, goal)
    draft = post_policies(fallback_plan(ctx))
    payload = draft_payload(draft)
    assert _conforms(payload, plan_schema()) == []
    llm = MockLLM([_tool(payload)])
    result = generate_plan(_analysis(persona), TODAY, goal, _wf(persona), persona="", llm=llm)
    assert result.source == "llm" and result.attempts == 1, result.errors
    assert validate_plan(Plan.model_validate(result.plan.model_dump()), ctx) == []
    # tiền, Quỹ, quy tắc giống hệt bản nháp (reason Quỹ Dự phòng có thể thêm câu Sinh lời: xem
    # post_policies chạy lần hai)
    assert [i.fund for i in result.plan.funds] == [i.fund for i in draft.funds]
    assert result.plan.rules == draft.rules
    assert result.plan.expected_monthly_income == draft.expected_monthly_income
    assert result.plan.summary == draft.summary


def test_system_prompt_has_no_user_data():
    for persona in PERSONAS:
        ctx = _ctx(persona)
        draft = post_policies(fallback_plan(ctx))
        text = user_message(ctx, draft)
        for value in (str(ctx.income), str(ctx.wallet_float), draft.summary[:30],
                      *(r.merchant for r in ctx.recurring)):
            assert value in text and value not in SYSTEM_PROMPT
        assert "KHÔNG thêm Quỹ Mục tiêu" not in SYSTEM_PROMPT  # điều kiện theo user: ở tin nhắn


def test_time_budget_setting_overrides_constant(monkeypatch):
    from app.config import get_settings

    clock = _Clock()
    monkeypatch.setattr(planner_mod, "_now", lambda: clock.t)
    monkeypatch.setenv("LLM_TIME_BUDGET_S", "60")
    get_settings.cache_clear()
    try:
        assert planner_mod._budget_s() == 60
        llm = _slow_llm(clock, 15, [LLMResponse(text="hỏng")] * 3)
        result = _gen("sinhvien", llm)
        assert len(llm.calls) == 3 and result.source == "fallback"  # 20s mặc định chỉ được 1
    finally:
        monkeypatch.delenv("LLM_TIME_BUDGET_S")
        get_settings.cache_clear()
        # Bản settings mới đọc lại backend/.env (có thể đặt LLM_TIME_BUDGET_S): về mặc định code.
        monkeypatch.setattr(get_settings(), "llm_time_budget_s", None)
    assert planner_mod._budget_s() == planner_mod.TOTAL_BUDGET_S == 20.0


def test_llm_broken_then_retry_with_errors():
    bad = _fixture_plan("sinhvien")
    bad["rules"][1]["allocations"]["chi-tieu"] = 1.5  # tổng > 1
    llm = MockLLM([
        LLMResponse(text="Momchi nghĩ là… {không phải json"),
        _tool(bad, "t2"),
        _tool(_fixture_plan("sinhvien"), "t3"),
    ])
    result = _gen("sinhvien", llm)
    assert result.source == "llm" and result.attempts == 3
    # lần 2: text không có tool → tin nhắn text kèm lỗi
    msgs2 = llm.calls[1]["messages"]
    assert msgs2[-1]["role"] == "user" and "submit_plan" in msgs2[-1]["content"][0]["text"]
    # lần 3: toolResult status error kèm danh sách lỗi
    last = llm.calls[2]["messages"][-1]["content"][0]["toolResult"]
    assert last["toolUseId"] == "t2" and last["status"] == "error"
    assert "tổng allocations" in last["content"][0]["text"]


def test_llm_still_broken_falls_back():
    bad = _fixture_plan("sinhvien")
    bad["funds"] = [f for f in bad["funds"] if f["fund"]["type"] != "buffer"]
    schema_bad = {"summary": "x", "funds": "không phải list"}
    llm = MockLLM([_tool(bad), _tool(schema_bad), LLMResponse(text="")])
    result = _gen("sinhvien", llm)
    assert result.source == "fallback" and result.attempts == 3 and len(llm.calls) == 3
    assert result.plan == post_policies(fallback_plan(_ctx("sinhvien")))
    assert result.errors


def test_llm_exception_falls_back_without_cache():
    class Boom(MockLLM):
        def converse(self, *a, **kw):
            raise RuntimeError("throttled")

    first = _gen("vanphong", Boom())
    assert first.source == "fallback"
    llm = MockLLM([_tool(fallback_plan(_ctx("vanphong")))])
    assert _gen("vanphong", llm).source == "llm"  # không cache kết quả lỗi mạng


def test_cache_by_persona_analysis_goal():
    llm = MockLLM([_tool(_fixture_plan("sinhvien"))])
    first = _gen("sinhvien", llm)
    again = _gen("sinhvien", llm)
    assert again.source == "cache" and again.plan == first.plan and len(llm.calls) == 1
    _gen("sinhvien", llm, goal="Đi Đà Lạt")  # mục tiêu khác → gọi lại (queue rỗng → fallback)
    assert len(llm.calls) == 4


# ---------- Validator ----------


def _rule(plan: Plan, cls):
    return next(r for r in plan.rules if isinstance(r, cls))


def _broken(mutate) -> list[str]:
    ctx = _ctx("sinhvien")
    plan = fallback_plan(ctx).model_copy(deep=True)
    mutate(plan)
    return validate_plan(plan, ctx)


def _fund(plan: Plan, fid: str):
    return next(i.fund for i in plan.funds if i.fund.id == fid)


@pytest.mark.parametrize(("name", "mutate", "needle"), [
    ("allocations > 1", lambda p: _rule(p, OnIncomeSplit).allocations.update({"nha": 0.9}),
     "tổng allocations"),
    ("negative", lambda p: setattr(_fund(p, "du-phong"), "target", -1), "âm"),
    ("unknown fund", lambda p: setattr(_rule(p, WalletFloat), "top_up_from", "khong-co"),
     "không tồn tại"),
    ("no buffer", lambda p: setattr(_fund(p, "du-phong"), "type", FundType.SAVING),
     "Quỹ Dự phòng"),
    ("food twice", lambda p: _fund(p, "vui-choi").categories.append(Category.FOOD),
     "an_uong"),
    ("transport missing",
     lambda p: setattr(_fund(p, "chi-tieu"), "categories", [Category.FOOD]), "di_chuyen"),
    ("keep != float", lambda p: setattr(_rule(p, SweepLeftover), "keep_in_wallet", 50_000),
     "keep_in_wallet"),
    ("float target", lambda p: (setattr(_rule(p, WalletFloat), "target", 500_000),
                                setattr(_rule(p, SweepLeftover), "keep_in_wallet", 500_000)),
     "wallet_float.target phải"),
    ("bills underfunded", lambda p: _rule(p, OnIncomeSplit).fill_to.update({"nha": 100_000}),
     "khoản định kỳ"),
    ("restock missing",
     lambda p: p.rules.__setitem__(slice(None),
                                   [r for r in p.rules if r.type != "restock_reserve"]),
     "restock_reserve"),
    ("buffer too small", lambda p: _rule(p, OnIncomeSplit).allocations.update({"du-phong": 0}),
     "chi bất thường"),
    ("daily not wanted",
     lambda p: p.rules.append(DailyAllowance(from_fund="chi-tieu", amount=50_000)),
     "daily_allowance"),
    ("categories on buffer",
     lambda p: _fund(p, "du-phong").categories.append(Category.REPAIR), "không được có danh mục"),
    ("too few funds", lambda p: p.funds.__setitem__(slice(2, None), []), "3–6"),
    ("empty reason", lambda p: setattr(p.funds[0], "reason", " "), "reason"),
])
def test_validator_catches(name, mutate, needle):
    errors = _broken(mutate)
    assert any(needle in e for e in errors), (name, errors)


def test_daily_allowance_cap_30_days():
    ctx = _ctx("sinhvien", "mỗi sáng rút tiền về ví")
    plan = fallback_plan(ctx)
    _rule(plan, DailyAllowance).amount = 500_000  # 15tr/tháng > phần chia cho Quỹ Chi tiêu
    assert any("× 30" in e for e in validate_plan(plan, ctx))


# ---------- Duyệt kế hoạch ----------


def _total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


@pytest.mark.parametrize("persona", PERSONAS)
def test_approve_conserves_money(persona):
    state = initial_state(persona, TODAY)
    plan = fallback_plan(_ctx(persona))
    plan.funds[0].fund.balance = 99_000_000  # balance gửi lên bị bỏ qua
    new, action = approve_plan(state, plan, datetime(2026, 11, 2, 9))
    assert _total(new) == _total(state)
    assert new.plan_approved and [f.id for f in new.funds] == [i.fund.id for i in plan.funds]
    assert new.wallet_balance >= _rule(plan, WalletFloat).target
    assert all(f.balance >= 0 and f.balance % 1000 == 0 for f in new.funds)
    assert new.rules == plan.rules
    assert action.action == "create_fund" and action.payload["wallet_after"] == new.wallet_balance


def test_approve_sinhvien_bills_fund_gets_no_percent():
    """Quỹ Nhà không nhận phần chia % lúc duyệt: 1,1tr (trừ ví đệm) vào các Quỹ khác."""
    state = initial_state("sinhvien", TODAY)  # 1,2tr trong ví, ví đệm 100k
    new, _ = approve_plan(state, fallback_plan(_ctx("sinhvien")), datetime(2026, 11, 2, 9))
    bal = {f.id: f.balance for f in new.funds}
    assert bal["nha"] == 0
    assert sum(bal.values()) + new.wallet_balance == state.wallet_balance  # bảo toàn tiền


def test_approve_rejects_twice_and_invalid():
    state = initial_state("sinhvien", TODAY)
    plan = fallback_plan(_ctx("sinhvien"))
    new, _ = approve_plan(state, plan, datetime(2026, 11, 2, 9))
    with pytest.raises(PlanAlreadyApproved):
        approve_plan(new, plan, datetime(2026, 11, 2, 9))
    bad = plan.model_copy(deep=True)
    _rule(bad, OnIncomeSplit).allocations["nha"] = 0.99
    with pytest.raises(PlanInvalid):
        approve_plan(state, bad, datetime(2026, 11, 2, 9))


def test_structural_allows_user_deleting_cards():
    """User xóa thẻ Đồ dùng (+ quy tắc của nó): vẫn duyệt được, phần % ở lại ví."""
    plan = fallback_plan(_ctx("sinhvien")).model_copy(deep=True)
    plan.funds = [i for i in plan.funds if i.fund.id != "do-dung"]
    plan.rules = [r for r in plan.rules if getattr(r, "fund_id", None) != "do-dung"]
    _rule(plan, OnIncomeSplit).allocations.pop("do-dung", None)
    _rule(plan, OnIncomeSplit).fill_to.pop("do-dung", None)  # như removeFund ở frontend
    assert structural_errors(plan) == []


# ---------- API ----------


def _h() -> dict[str, str]:
    return {"X-Demo-Session": str(uuid.uuid4())}


@pytest.mark.parametrize("persona", PERSONAS)
def test_api_plan_then_approve(persona):
    h = _h()
    r = client.post(f"/api/users/{persona}/plan", json={"goal": None}, headers=h)
    assert r.status_code == 200, r.text
    plan = Plan.model_validate(r.json())
    assert validate_plan(plan, _ctx(persona)) == []

    before = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    body = {"plan": plan.model_dump(mode="json"),
            "autonomy": {"default_level": "auto_notify", "paused": False}}
    r = client.post(f"/api/users/{persona}/plan/approve", json=body, headers=h)
    assert r.status_code == 200, r.text
    after = UserState.model_validate(r.json())
    assert after.plan_approved and len(after.funds) == len(plan.funds)
    assert _total(after) == _total(before)
    assert after.autonomy.default_level == "auto_notify"
    stored = client.get(f"/api/users/{persona}/state", headers=h).json()
    assert stored == r.json()

    again = client.post(f"/api/users/{persona}/plan/approve", json=body, headers=h)
    assert again.status_code == 409


def test_api_approve_invalid_422():
    h = _h()
    plan = client.post("/api/users/sinhvien/plan", headers=h).json()
    plan["rules"] = [r for r in plan["rules"] if r["type"] != "sweep_leftover"] + [
        {"type": "sweep_leftover", "to_fund": "sinh-loi", "keep_in_wallet": 1}]
    r = client.post("/api/users/sinhvien/plan/approve", json={"plan": plan}, headers=h)
    assert r.status_code == 422
    assert any("keep_in_wallet" in e for e in r.json()["detail"])
    st = client.get("/api/users/sinhvien/state", headers=h).json()
    assert not st["plan_approved"] and st["funds"] == []


def test_api_plan_goal_and_routing_after_approve():
    h = _h()
    plan = client.post("/api/users/vanphong/plan", json={"goal": "Đi Đà Lạt 4 triệu"},
                       headers=h).json()
    assert any(f["fund"]["type"] == "goal" for f in plan["funds"])
    client.post("/api/users/vanphong/plan/approve", json={"plan": plan}, headers=h)
    r = client.post("/api/users/vanphong/simulate-payment", headers=h, json={
        "merchant": "Grab", "raw_desc": "GrabBike - chuyến xe", "amount": 35_000,
        "channel": PaymentChannel.LINKED.value})
    assert r.status_code == 200
    # 6 Quỹ tối đa: có Quỹ Mục tiêu thì Ăn uống + Di chuyển gộp thành Quỹ Chi tiêu
    transport = next(f["fund"]["id"] for f in plan["funds"]
                     if "di_chuyen" in f["fund"]["categories"])
    assert r.json()["decision"]["sources"][0][0] == transport


def test_api_goal_too_long_422():
    r = client.post("/api/users/sinhvien/plan", json={"goal": "x" * 301}, headers=_h())
    assert r.status_code == 422


def test_helpers():
    assert approx_vnd(2_800_000) == "2,8tr" and approx_vnd(15_000_000) == "15tr"
    assert approx_vnd(349_000) == "349k"
    assert next_due(5, date(2026, 11, 2)) == date(2026, 11, 5)
    assert next_due(1, date(2026, 11, 2)) == date(2026, 12, 1)
    assert next_due(31, date(2026, 11, 2)) == date(2026, 11, 30)
    assert WALLET_ID not in {i.fund.id for p in PERSONAS for i in fallback_plan(_ctx(p)).funds}


# ---------- Sửa lỗi review A2 ----------


@pytest.mark.parametrize("text,expected", [
    ("Mình không thích hạn mức ngày", False),
    ("Mình muốn tiết kiệm mỗi ngày một ít để đi Đà Lạt", False),
    ("Mình hay ăn sáng hằng ngày ở quán", False),
    ("Mỗi sáng rút 280k về ví", True),
    ("Mình thích hạn mức ngày", True),
    ("Mình chẳng muốn hạn mức ngày đâu", False),
    ("Tiền tiêu hằng ngày 150k cho mình nhé", True),
])
def test_wants_daily_allowance_explicit_only(text, expected):
    assert wants_daily_allowance(text) is expected


def test_wants_goal_fund():
    assert not wants_goal_fund("Mỗi sáng rút 280k về ví")
    assert not wants_goal_fund("Mình không thích hạn mức ngày")
    assert not wants_goal_fund(None)
    assert wants_goal_fund("Mình muốn để dành đi Đà Lạt")
    assert wants_goal_fund("Đi Đà Lạt 4 triệu")
    assert wants_goal_fund("Mỗi sáng rút 280k về ví và để dành mua laptop")


def test_daily_goal_has_no_goal_fund_and_sweeps_to_buffer():
    ctx = _ctx("sinhvien", "Mỗi sáng rút 280k về ví")
    assert ctx.wants_daily and not ctx.goal_fund
    plan = fallback_plan(ctx)
    assert validate_plan(plan, ctx) == []
    ids = [i.fund.id for i in plan.funds]
    assert "muc-tieu" not in ids and "sinh-loi" not in ids  # Sinh lời gộp vào Dự phòng
    assert not any(i.fund.type in (FundType.GOAL, FundType.SAVING) for i in plan.funds)
    assert _rule(plan, SweepLeftover).to_fund == "du-phong"
    assert "mục tiêu" not in plan.summary.lower()
    assert all("Mục tiêu" not in i.reason for i in plan.funds)


def test_daily_allowance_uses_user_amount_when_it_fits():
    ctx = _ctx("sinhvien", "Mỗi sáng rút 80k về ví")
    plan = fallback_plan(ctx)
    assert _rule(plan, DailyAllowance).amount == 80_000
    assert validate_plan(plan, ctx) == []


def test_daily_allowance_clamped_and_explained_when_over_cap():
    ctx = _ctx("sinhvien", "Mỗi sáng rút 280k về ví")
    assert ctx.daily_amount == 280_000
    plan = fallback_plan(ctx)
    amount = _rule(plan, DailyAllowance).amount
    assert 0 < amount < 280_000 and validate_plan(plan, ctx) == []
    assert "280k" in plan.summary and approx_vnd(amount) in plan.summary


def test_goal_with_saving_intent_still_adds_goal_fund():
    ctx = _ctx("sinhvien", "Mỗi sáng rút 150k về ví để dành đi Đà Lạt")
    assert ctx.wants_daily and ctx.goal_fund
    assert any(i.fund.type == FundType.GOAL for i in fallback_plan(ctx).funds)


def test_prompt_tells_llm_not_to_add_goal_fund():
    ctx = _ctx("sinhvien", "Mỗi sáng rút 280k về ví")
    assert facts(ctx)["muon_quy_muc_tieu"] is False
    llm = MockLLM()
    _gen("sinhvien", llm, goal="Mỗi sáng rút 280k về ví")
    assert "KHÔNG thêm Quỹ Mục tiêu" in llm.calls[0]["messages"][0]["content"][0]["text"]


def test_restock_reason_uses_even_weekly_amount():
    ctx = _ctx("vanphong")
    c = ctx.cycles[0]
    assert (c.next_date - TODAY).days < 7
    reason = next(i.reason for i in fallback_plan(ctx).funds if i.fund.id == "do-dung")
    assert "Mỗi tuần để dành ~513k" not in reason
    assert "chỉ còn 5 ngày" in reason and "~513k" in reason and "~116k/tuần" in reason


def test_restock_reason_far_next_date_weekly():
    ctx = _ctx("sinhvien")
    c = ctx.cycles[0]
    assert (c.next_date - TODAY).days >= 7
    reason = next(i.reason for i in fallback_plan(ctx).funds if i.fund.id == "do-dung")
    weekly = -(-c.typical_amount * 7 // c.interval_days)
    assert f"Mỗi tuần để dành ~{approx_vnd(weekly)}" in reason


def test_facts_lump_weekday_as_text():
    rhythms = facts(_ctx("sinhvien"))["nhip_chi"]
    lump = next(r for r in rhythms if r["kieu"] == "weekly_lump")
    assert lump["thu_dot_lon"] == "thứ 7"
    assert next(r for r in rhythms if r["kieu"] == "daily")["thu_dot_lon"] is None


class _Clock:
    def __init__(self) -> None:
        self.t = 0.0


def _slow_llm(clock: _Clock, seconds: float, queue: list[LLMResponse]) -> MockLLM:
    llm = MockLLM(queue)
    inner = llm.converse

    def slow(*args, **kwargs):
        clock.t += seconds
        return inner(*args, **kwargs)

    llm.converse = slow  # type: ignore[method-assign]
    return llm


def test_slow_llm_skips_retry_and_returns_fallback(monkeypatch):
    clock = _Clock()
    monkeypatch.setattr(planner_mod, "_now", lambda: clock.t)
    llm = _slow_llm(clock, 15, [LLMResponse(text="không phải json")] * 3)
    result = _gen("sinhvien", llm)
    assert len(llm.calls) == 1  # còn 5s < 8s: không retry
    assert result.source == "fallback" and result.attempts == 1
    assert validate_plan(result.plan, _ctx("sinhvien")) == []
    assert planner_mod._CACHE == {}  # chậm do mạng: không cache


def test_fast_llm_still_retries(monkeypatch):
    clock = _Clock()
    monkeypatch.setattr(planner_mod, "_now", lambda: clock.t)
    good = _tool(_fixture_plan("sinhvien"))
    llm = _slow_llm(clock, 5, [LLMResponse(text="hỏng"), good])
    result = _gen("sinhvien", llm)
    assert result.source == "llm" and result.attempts == 2


def test_retry_stops_when_budget_runs_low_midway(monkeypatch):
    clock = _Clock()
    monkeypatch.setattr(planner_mod, "_now", lambda: clock.t)
    llm = _slow_llm(clock, 7, [LLMResponse(text="hỏng")] * 3)
    result = _gen("sinhvien", llm)
    # lần 1: còn 13s → retry; lần 2 xong ở 14s: còn 6s < 8s → dừng
    assert len(llm.calls) == 2 and result.source == "fallback"


def test_bedrock_client_has_short_timeouts_and_no_retries(monkeypatch):
    import boto3

    from app.llm.client import BedrockLLM

    seen = {}

    def fake_client(name, **kwargs):
        seen.update(kwargs)
        return object()

    monkeypatch.setattr(boto3, "client", fake_client)
    BedrockLLM("model", "us-east-1", 100)
    cfg = seen["config"]
    assert cfg.connect_timeout == 3 and cfg.read_timeout == 15
    assert cfg.retries["max_attempts"] == 1


# ---------- Sinh lời cho phần tiền đang chờ (planner/interest.py) ----------


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong", "freelancer"])
def test_interest_on_for_waiting_money_only(persona):
    from app.models import FundType

    result = _gen(persona, MockLLM())  # MockLLM không kịch bản → bản mẫu, vẫn qua chính sách
    plan = result.plan
    for item in plan.funds:
        f = item.fund
        assert f.interest_on, (persona, f.id)  # mọi Quỹ bật Sinh lời
        assert REASON_NOTE not in item.reason, f.id  # không lặp câu trên từng thẻ
        if f.type == FundType.BUFFER:
            assert MERGE_MARK in item.reason
    assert any(i.fund.type == FundType.BILLS and i.fund.interest_on for i in plan.funds)
    assert not validate_plan(plan, _ctx(persona))  # vẫn hợp lệ


def test_interest_policy_overrides_llm_and_is_idempotent():
    raw = Plan.model_validate(_fixture_plan("vanphong"))
    for item in raw.funds:  # LLM tắt bừa, kể cả để lại câu cũ trong lý do
        item.fund.interest_on = False
        item.reason = f"{item.reason} {REASON_NOTE}"
    once = apply_interest_policy(raw)
    assert all(i.fund.interest_on for i in once.funds)
    assert all(REASON_NOTE not in i.reason for i in once.funds)
    twice = apply_interest_policy(once)
    assert twice == once  # không gắn câu giải thích hai lần
    assert sum(i.fund.balance for i in once.funds) == sum(i.fund.balance for i in raw.funds)
