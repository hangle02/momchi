"""Spec rescue: Cần tiền gấp, ứng cứu 2 lớp (rules/rescue.py + API). MockLLM, không gọi mạng.

Dùng `rescue_scenario` của cả 3 persona trên trạng thái ngay trước sự cố
(data/fixtures/<persona>/state-rescue.json).
"""

import json
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.analyzer import analyze, label_transactions
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import (
    WALLET_ID,
    Analysis,
    FundType,
    IncomeForecast,
    Receivable,
    RescueConfirmResult,
    RescuePlan,
    RescueSource,
    UserState,
)
from app.rules import rescue as R
from app.rules.engine import category_daily_average
from app.store.personas import persona_transactions

DATA = Path(__file__).resolve().parents[1] / "data"
client = TestClient(app)
LAYER2_ORDER = ["reduce_need", "frugal_mode", "pause_subscription", "collect_receivable",
                "group_fund", "extra_income", "credit"]


@pytest.fixture(autouse=True)
def _clear_cache():
    R.clear_cache()
    yield
    R.clear_cache()


def scenario(persona: str) -> dict:
    return json.loads((DATA / "personas" / f"{persona}.json").read_text("utf-8"))["rescue_scenario"]


def rescue_state(persona: str) -> UserState:
    path = DATA / "fixtures" / persona / "state-rescue.json"
    return UserState.model_validate(json.loads(path.read_text("utf-8")))


def inputs(persona: str) -> tuple[UserState, Analysis, dict, date, dict]:
    sc = scenario(persona)
    day = date.fromisoformat(sc["date"])
    txs = [t for t in persona_transactions(persona) if t.date <= day]
    labeled, _ = label_transactions(txs, day)
    return rescue_state(persona), analyze(txs, day), category_daily_average(labeled, day), day, sc


def make_plan(persona: str, **kw) -> tuple[RescuePlan, UserState, Analysis]:
    state, analysis, daily, day, sc = inputs(persona)
    plan = R.plan_rescue(state, analysis, sc["amount"], sc["reason"], sc["is_need"], day,
                         plan_id=f"rescue-{persona}", daily_by_category=daily, **kw)
    return plan, state, analysis


def total(st: UserState) -> int:
    return st.wallet_balance + sum(f.balance for f in st.funds)


def fund_sources(plan: RescuePlan) -> list:
    return [s for s in plan.sources if s.kind == "fund"]


def l1_total(plan: RescuePlan) -> int:
    return sum(s.amount for s in fund_sources(plan))


def now(day: date) -> datetime:
    return datetime.combine(day, datetime.min.time()).replace(hour=9)


# ---------- R1: khoảng thiếu ----------


def test_counted_amount_irregular_income_half():
    d = date(2026, 11, 1)
    assert R.counted_amount(IncomeForecast(date=d, amount=1_000_000, certainty=1.0)) == 1_000_000
    assert R.counted_amount(IncomeForecast(date=d, amount=1_000_000, certainty=0.8)) == 500_000


def test_gap_uses_rhythm_until_next_certain_income():
    state, analysis, daily, day, sc = inputs("sinhvien")
    gap = R.compute_gap(state, analysis, sc["amount"], day, daily)
    assert gap.next_income == date(2026, 11, 2)  # tiền mẹ (chắc chắn), không phải gia sư 30/10
    assert gap.essential == R.essential_need(analysis, day, gap.next_income, daily) > 0
    chi_tieu = next(f for f in state.funds if f.id == "chi-tieu")
    assert gap.have == state.wallet_balance + chi_tieu.balance
    assert gap.gap == sc["amount"] + gap.essential - gap.have


# ---------- sinhvien: ứng Quỹ Nhà, hoàn bằng tiền mẹ 2/11 trước hạn trọ 5/11 ----------


def test_sinhvien_advances_from_bills_repaid_by_mom_before_rent():
    plan, state, analysis = make_plan("sinhvien")
    assert plan.is_need and plan.layer == 1 and plan.shortfall == 0 and plan.pay_now
    srcs = fund_sources(plan)
    assert srcs[0].fund_id == "du-phong"  # không có hạn (needed_by xa nhất) trước
    assert srcs[-1].fund_id == "nha"  # Quỹ Nhà sau cùng
    assert "chi-tieu" not in {s.fund_id for s in srcs}  # giữ tiền ăn tối thiểu
    assert l1_total(plan) == plan.need  # gom đúng số cần chi, không gom thêm tiền ăn
    # tiền ăn tới 2/11 còn thiếu: chỉ báo một câu
    assert R.food_deficit(plan) == plan.gap - plan.need > 0
    assert f"có thể hụt khoảng {R.money(R.food_deficit(plan))}" in plan.summary
    [adv] = plan.advances
    nha = next(s for s in srcs if s.fund_id == "nha")
    assert adv.from_fund == "nha" and adv.amount == nha.amount
    assert adv.repay_by == date(2026, 11, 3)  # hạn trọ 5/11 − 2 ngày
    mom = next(i for i in analysis.upcoming_income if i.source == "Mẹ")
    assert mom.date == date(2026, 11, 2) and mom.date <= adv.repay_by
    assert R.counted_amount(mom) >= adv.amount
    assert plan.checkpoint == date(2026, 11, 2)  # D-3 trước hạn 5/11
    assert "kẹt tiền" in plan.summary and "2/11" in plan.summary
    assert not any("Khoản ứng" in r for r in plan.risks)  # mô phỏng: hoàn kịp
    assert plan.question.endswith("?")


def test_sinhvien_confirm_conserves_money_and_projection_repays_on_mom_day():
    plan, state, analysis = make_plan("sinhvien")
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, now(st.today))
    assert total(res.state) == total(state) - plan.need
    assert all(f.balance >= 0 for f in res.state.funds) and res.state.wallet_balance >= 0
    assert res.transaction is not None and res.transaction.amount == plan.need
    assert [a.from_fund for a in res.state.advances] == ["nha"]
    assert res.state.rules[0].type == "repay_first"
    assert res.action is not None and res.action.undo_until is None
    assert "Quỹ Nhà" in res.action.reason
    assert "Bạn đã xác nhận \"Gom & thanh toán\"" in res.action.reason
    assert "đồng ý rõ ràng" not in res.action.reason
    assert res.proposals == []
    # không gom thêm tiền ăn: Quỹ thiết yếu giữ nguyên
    before = next(f for f in state.funds if f.id == "chi-tieu").balance
    after = next(f for f in res.state.funds if f.id == "chi-tieu").balance
    assert after == before
    # Chạy tiếp rule engine: tiền mẹ 2/11 hoàn đủ khoản ứng; ngoài phần tiền ăn vốn đã thiếu
    # (đã báo trước) không rủi ro nào khác.
    _, _, daily, day, _ = inputs("sinhvien")
    risks = R.project_detail(res.state, analysis, day, date(2026, 11, 6), daily)
    assert not any(r.kind == "unrepaid" for r in risks)
    assert R.beyond_food(risks, R.food_deficit(plan)) == []


def test_confirm_twice_409_and_stale_409():
    plan, state, _ = make_plan("sinhvien")
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, now(st.today))
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(res.state, plan.id, {}, now(st.today))
    assert e.value.status == 409
    later = st.model_copy(update={"today": st.today + timedelta(days=1)})
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(later, plan.id, {}, now(later.today))
    assert e.value.status == 409
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(st, "nope", {}, now(st.today))
    assert e.value.status == 404


def test_adjustments_validated_and_recomputed():
    plan, state, _ = make_plan("sinhvien")
    st = R.remember_plan(state, plan)
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(st, plan.id, {"du-phong": 10_000_000}, now(st.today))
    assert e.value.status == 422
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(st, plan.id, {"khong-co": 1}, now(st.today))
    assert e.value.status == 422
    locked = st.model_copy(update={"funds": [
        f.model_copy(update={"ai_locked": f.id == "vui-choi"}) for f in st.funds]})
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(locked, plan.id, {"vui-choi": 1_000}, now(st.today))
    assert e.value.status == 422
    # user kéo Quỹ Nhà lên thêm 100k, bớt Dự phòng 100k: khoản ứng = số rút từ Quỹ Nhà, chia tạm
    # tính lại cho khoản ứng mới, mô phỏng lại không ngày nào âm
    _, analysis, daily, day, _ = inputs("sinhvien")
    nha = next(s.amount for s in fund_sources(plan) if s.fund_id == "nha")
    du = next(s.amount for s in fund_sources(plan) if s.fund_id == "du-phong")
    res = R.confirm_rescue(st, plan.id, {"nha": nha + 100_000, "du-phong": du - 100_000},
                           now(st.today), analysis, daily)
    assert res.state.advances[0].amount == nha + 100_000
    assert total(res.state) == total(state) - plan.need
    risks = R.project_detail(res.state, analysis, day, date(2026, 11, 6), daily)
    assert R.beyond_food(risks, R.food_deficit(plan)) == []


# ---------- vanphong: "muốn" → không đụng Dự phòng / Quỹ Nhà ----------


def test_vanphong_want_never_touches_buffer_or_bills():
    plan, state, _ = make_plan("vanphong")
    assert not plan.is_need
    used = {s.fund_id for s in plan.sources if s.fund_id}
    types = {f.id: f.type for f in state.funds}
    assert not any(types.get(fid) in (FundType.BUFFER, FundType.BILLS) for fid in used)
    assert plan.advances == []
    assert plan.layer == 2 and not plan.pay_now
    kinds = [s.kind for s in plan.sources]
    assert "group_fund" not in kinds and "credit" not in kinds
    assert "Dự phòng" in plan.summary
    st = R.remember_plan(state, plan)
    with pytest.raises(R.RescueError) as e:
        R.confirm_rescue(st, plan.id, {"du-phong": 100_000}, now(st.today))
    assert e.value.status == 422
    # chưa đủ trả: không rút tiền khỏi Quỹ, chỉ tạo Lời dặn lớp 2
    res = R.confirm_rescue(st, plan.id, {}, now(st.today))
    assert res.state.funds == state.funds and res.state.wallet_balance == state.wallet_balance
    assert res.transaction is None and res.action is None and res.proposals
    assert any(p.kind == "add_rule" and p.payload["rule"]["type"] == "daily_allowance"
               and p.payload["rule"]["expires_on"] for p in res.proposals)


# ---------- freelancer: thu nhập không chắc → lớp 2 ----------


def test_freelancer_uncertain_income_goes_to_layer2():
    plan, state, analysis = make_plan("freelancer")
    assert analysis.income_type == "variable"
    assert all(i.certainty < R.CERTAIN for i in analysis.upcoming_income)
    assert plan.layer == 2 and plan.shortfall > 0
    assert "nha" not in {s.fund_id for s in plan.sources}  # không tiền chắc chắn → không ứng
    kinds = [s.kind for s in plan.sources if s.kind != "fund"]
    assert kinds == sorted(kinds, key=LAYER2_ORDER.index)
    extra = [s for s in plan.sources if s.kind == "extra_income"]
    assert extra and all(s.certainty < R.CERTAIN for s in extra)
    by_source = {}
    for i in analysis.upcoming_income:
        by_source[i.source] = by_source.get(i.source, 0) + R.counted_amount(i)
    assert sum(s.amount for s in extra) == sum(by_source.values())  # chỉ tính 50%
    assert l1_total(plan) + plan.shortfall == plan.need  # không gom thêm tiền ăn
    assert f"có thể hụt khoảng {R.money(R.food_deficit(plan))}" in plan.summary
    group = next(s for s in big_freelancer_plan().sources if s.kind == "group_fund")
    assert group.message  # tin nhờ gia đình, user tự gửi
    assert group.message.endswith(R.VERIFY_LINE)  # "Kiểm trước tin sau" cho người thân


def big_freelancer_plan() -> RescuePlan:
    """Freelancer cần số lớn (các cách lớp 2 khác không đủ) → có nguồn nhờ gia đình."""
    state, analysis, daily, day, sc = inputs("freelancer")
    return R.plan_rescue(state, analysis, 9_000_000, sc["reason"], sc["is_need"], day,
                         plan_id="rescue-freelancer", daily_by_category=daily)


def test_verify_line_added_once_even_when_llm_rewrites_family_message():
    plan = big_freelancer_plan()
    rewritten = R.RescueTexts(question="Máy còn bảo hành không?", summary="x" * 30,
                              family_message="Cả nhà ơi, con cần nhà mình góp giúp nha.")
    group = next(s for s in R._with_texts(plan, rewritten).sources if s.kind == "group_fund")
    assert group.message == f"Cả nhà ơi, con cần nhà mình góp giúp nha. {R.VERIFY_LINE}"
    assert R.with_verify_line(group.message) == group.message  # không gắn hai lần
    assert R.with_verify_line("") == ""


def test_layer1_sources_never_exceed_balances_for_all_personas():
    for persona in ("sinhvien", "vanphong", "freelancer"):
        plan, state, _ = make_plan(persona)
        bal = {f.id: f.balance for f in state.funds} | {WALLET_ID: state.wallet_balance}
        for s in fund_sources(plan):
            assert 0 < s.amount <= bal[s.fund_id], (persona, s)
        assert l1_total(plan) + plan.shortfall == plan.need, persona


# ---------- Quỹ Nhà chỉ khi tiền chắc chắn về kịp; credit chỉ khi mọi cách khác không đủ ----


def test_no_bills_advance_without_income_before_due():
    state, analysis, daily, day, sc = inputs("sinhvien")
    no_mom = analysis.model_copy(update={"upcoming_income": [
        i for i in analysis.upcoming_income if i.source != "Mẹ"]})
    plan = R.plan_rescue(state, no_mom, sc["amount"], sc["reason"], True, day,
                         daily_by_category=daily)
    # gia sư 0.8 chỉ tính 50%: không đủ hoàn số cần ứng → ứng ít hơn hẳn, phải sang lớp 2
    nha = sum(s.amount for s in fund_sources(plan) if s.fund_id == "nha")
    tutoring = sum(R.counted_amount(i) for i in no_mom.upcoming_income
                   if day <= i.date <= date(2026, 11, 3))
    assert nha <= tutoring
    assert plan.layer == 2


def test_credit_only_when_everything_else_short():
    state, analysis, daily, day, _ = inputs("sinhvien")
    empty = analysis.model_copy(update={"upcoming_income": [], "receivables": [],
                                        "recurring": []})
    plan = R.plan_rescue(state, empty, 20_000_000, "Ốm phải nhập viện", True, day,
                         daily_by_category=daily)
    kinds = [s.kind for s in plan.sources]
    assert kinds[-1] == "credit" and kinds.count("credit") == 1
    small = R.plan_rescue(state, analysis, 200_000, "Thuốc", True, day, daily_by_category=daily)
    assert small.layer == 1 and all(s.kind == "fund" for s in small.sources)
    want = R.plan_rescue(state, empty, 20_000_000, "Mua máy ảnh", False, day,
                         daily_by_category=daily)
    assert "credit" not in {s.kind for s in want.sources}


def test_receivables_become_messages_user_sends():
    state, analysis, daily, day, _ = inputs("sinhvien")
    recv = analysis.model_copy(update={"receivables": [
        Receivable(who="Linh", amount=95_000, since=date(2026, 9, 26), note="Vé xem phim")]})
    no_mom = recv.model_copy(update={"upcoming_income": []})
    plan = R.plan_rescue(state, no_mom, 3_000_000, "Sửa xe", True, day, daily_by_category=daily)
    src = next(s for s in plan.sources if s.kind == "collect_receivable")
    assert src.amount == 95_000 and "Linh" in src.message
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, now(day))
    p = next(p for p in res.proposals if p.payload["source"]["kind"] == "collect_receivable")
    assert p.kind == "rescue" and p.status == "pending"


# ---------- LLM: câu hỏi lại, tóm tắt, tin nhắn (MockLLM) ----------


def _tool(data) -> LLMResponse:
    return LLMResponse(text="", tool_calls=[{"toolUseId": "t1", "name": R.TOOL_NAME,
                                             "input": data}])


GOOD = {"question": "Máy còn bảo hành không bạn?",
        "summary": "Bạn chỉ kẹt tiền vài ngày thôi, Momchi lo được. Bạn xem rồi quyết nhé.",
        "family_message": "", "receivable_messages": {}}


def test_llm_texts_replace_fallback():
    plan, state, _ = make_plan("sinhvien")
    llm = MockLLM([_tool(GOOD)])
    out, calls = R.write_texts(plan, state, llm)
    assert calls == 1 and out.question == GOOD["question"] and out.summary == GOOD["summary"]
    assert out.sources == plan.sources  # số liệu không đổi
    assert llm.calls[0]["tool_choice"] == R.TOOL_NAME
    sent = llm.calls[0]["messages"][0]["content"][0]["text"]
    assert "khoan_ung" in sent and "transactions" not in sent  # chỉ gửi tóm tắt do code tính
    # cache: lần 2 không gọi LLM
    R.write_texts(plan, state, llm)
    assert len(llm.calls) == 1


def test_llm_prompt_system_stable_hint_in_user_message():
    """SYSTEM_PROMPT bất biến giữa các loại lý do (prefix cache); chỉ gợi ý của loại hiện tại nằm
    trong tin nhắn user, facts gọn một dòng, không gửi nháp question."""
    state, analysis, daily, day, sc = inputs("sinhvien")
    sent = {}
    for reason, is_need in (("Sửa xe", True), ("Đóng học phí", True), ("Đi chơi cuối tuần", False)):
        R.clear_cache()
        plan = R.plan_rescue(state, analysis, 1_000_000, reason, is_need, day,
                             plan_id="p-" + reason, daily_by_category=daily)
        llm = MockLLM([_tool(GOOD)])
        R.write_texts(plan, state, llm)
        sent[R.need_kind(reason, is_need)] = (llm.calls[0]["system"],
                                              llm.calls[0]["messages"][0]["content"][0]["text"])
    assert set(sent) == {"repair", "study", "want"}
    assert {system for system, _ in sent.values()} == {R.SYSTEM_PROMPT}  # system giống hệt nhau
    for kind, (_, user) in sent.items():
        assert f"loai_ly_do={kind}): {R.QUESTION_HINTS[kind]}" in user
        assert not any(h in user for k, h in R.QUESTION_HINTS.items() if k != kind)
        facts, draft = user.split("\nBản nháp câu chữ:\n")
        assert "\n " not in facts  # facts không thụt dòng
        assert '"question"' not in draft


def test_llm_retry_then_fallback():
    plan, state, _ = make_plan("sinhvien")
    bad = {**GOOD, "summary": "Bạn cứ vay trả sau cho nhanh nhé, Momchi thấy ổn đó."}
    llm = MockLLM([LLMResponse(text="không phải JSON"), _tool(GOOD)])
    assert R.write_texts(plan, state, llm)[0].summary == GOOD["summary"]
    assert len(llm.calls) == 2
    R.clear_cache()
    llm = MockLLM([_tool(bad), _tool({"question": "x"})])
    out, calls = R.write_texts(plan, state, llm)
    assert out.summary == plan.summary  # hỏng cả 2 lần → giữ câu mẫu
    assert len(llm.calls) == 2 == calls
    R.clear_cache()
    llm = MockLLM([_tool(GOOD)])
    assert R.write_texts(plan, state, llm, max_calls=0) == (plan, 0)  # hết lượt/ngày
    assert llm.calls == []


def _buffer_plan(is_need: bool = True) -> tuple[RescuePlan, UserState]:
    """Phương án lấy 1tr từ Quỹ Dự phòng (ảnh người dùng gửi 13/12/2026: "Xem phim", chọn Cần)."""
    plan, state, _ = make_plan("sinhvien")
    src = RescueSource(kind="fund", label="Quỹ Dự phòng", amount=1_000_000,
                         available_on=date(2026, 11, 2),
                         certainty=1.0, fund_id="du-phong")
    upd = {"sources": [src], "is_need": is_need, "reason": "Xem phim"}
    return plan.model_copy(update=upd), state


SAID_SPARED = ("Momchi đã tính được phương án lấy 1tr từ Quỹ Dự phòng để bạn đi xem phim. "
               "Vì đây là khoản chi theo sở thích nên Momchi sẽ không đụng vào Quỹ Dự phòng "
               "hay Quỹ Nhà đâu nè. Bạn xem lại rồi quyết định nhé!")


def test_summary_must_not_deny_a_fund_the_plan_uses():
    plan, _ = _buffer_plan()
    bad = R.RescueTexts(question="Chọn suất chiếu rẻ hơn được không?", summary=SAID_SPARED)
    errors = R.texts_errors(bad, plan)
    assert any("không đụng Quỹ Dự phòng" in e for e in errors)
    assert any("khoản \"cần\"" in e for e in errors)  # người dùng chọn Cần, không gọi là sở thích
    ok = R.RescueTexts(question="Chọn suất chiếu rẻ hơn được không?",
                       summary="Momchi lấy 1tr từ Quỹ Dự phòng cho khoản này, không đụng Quỹ Nhà "
                               "nè. Bạn xem rồi quyết nhé!")
    assert R.texts_errors(ok, plan) == []


def test_want_plan_may_say_it_spares_funds_it_does_not_use():
    plan, _ = _buffer_plan(is_need=False)
    plan = plan.model_copy(update={"sources": [s.model_copy(update={
        "label": "Quỹ Vui chơi", "fund_id": "vui-choi"}) for s in plan.sources]})
    t = R.RescueTexts(question="Đổi sang suất chiếu sáng nhé?",
                      summary="Đây là khoản muốn nên Momchi không đụng Quỹ Dự phòng và Quỹ Nhà. "
                              "Bạn xem rồi quyết nhé!")
    assert R.texts_errors(t, plan) == []


def test_contradicting_summary_retries_then_keeps_template():
    plan, state = _buffer_plan()
    bad = {**GOOD, "summary": SAID_SPARED}
    llm = MockLLM([_tool(bad), _tool(bad)])
    out, calls = R.write_texts(plan, state, llm)
    assert calls == 2 and out.summary == plan.summary  # sai cả 2 lần → câu mẫu của code
    feedback = llm.calls[1]["messages"][-1]["content"][0]["toolResult"]["content"][0]["text"]
    assert "Quỹ Dự phòng" in feedback


# ---------- API ----------


def _session(persona: str) -> dict:
    """Luồng demo thật: phiên mới → /reset → /clock tới rescue_scenario.date. POST /rescue đầu
    tiên trên phiên chưa đụng tới sẽ nạp trạng thái mẫu (không ghi store trực tiếp)."""
    h = {"X-Demo-Session": str(uuid.uuid4())}
    assert client.post(f"/api/users/{persona}/reset", headers=h).status_code == 200
    r = client.post(f"/api/users/{persona}/clock", headers=h,
                    json={"date": scenario(persona)["date"]})
    assert r.status_code == 200, r.text
    return h


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong", "freelancer"])
def test_api_rescue_and_confirm(persona):
    h = _session(persona)
    sc = scenario(persona)
    r = client.post(f"/api/users/{persona}/rescue", headers=h, json={
        "amount": sc["amount"], "reason": sc["reason"], "is_need": sc["is_need"]})
    assert r.status_code == 200, r.text
    plan = RescuePlan.model_validate(r.json())
    before = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    assert plan.id.startswith("rescue-") and plan.on_date == before.today
    r = client.post(f"/api/users/{persona}/rescue/confirm", headers=h,
                    json={"plan": plan.model_dump(mode="json"), "adjustments": {}})
    assert r.status_code == 200, r.text
    res = RescueConfirmResult.model_validate(r.json())
    paid = plan.need if res.plan.pay_now else 0
    assert total(res.state) == total(before) - paid
    assert all(f.balance >= 0 for f in res.state.funds)
    assert res.plan.status == "confirmed"
    txs = client.get(f"/api/users/{persona}/transactions", headers=h).json()
    assert any(t["id"] == f"rescue-pay-{plan.id}" for t in txs) == res.plan.pay_now
    pids = {p["id"] for p in client.get(f"/api/users/{persona}/proposals", headers=h).json()}
    assert {p.id for p in res.proposals} <= pids
    if res.action:
        log = client.get(f"/api/users/{persona}/actions-log", headers=h).json()
        assert log[0]["id"] == res.action.id
    # confirm lại (cả đường dẫn có plan_id) → 409, không đổi tiền
    again = client.post(f"/api/users/{persona}/rescue/{plan.id}/confirm", headers=h, json={})
    assert again.status_code == 409
    st = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    assert total(st) == total(res.state)


def test_api_plan_id_path_returns_state_and_422_over_balance():
    h = _session("sinhvien")
    plan = client.post("/api/users/sinhvien/rescue", headers=h,
                       json={"amount": 1_500_000, "reason": "Vỡ màn hình"}).json()
    bad = client.post(f"/api/users/sinhvien/rescue/{plan['id']}/confirm", headers=h,
                      json={"adjustments": {"du-phong": 99_000_000}})
    assert bad.status_code == 422
    ok = client.post(f"/api/users/sinhvien/rescue/{plan['id']}/confirm", headers=h, json={})
    assert ok.status_code == 200
    state = UserState.model_validate(ok.json())
    assert [a.from_fund for a in state.advances] == ["nha"]
    assert any(r.type == "repay_first" for r in state.rules)
    assert client.post("/api/users/sinhvien/rescue/nope/confirm", headers=h).status_code == 404


def test_api_rescue_only_for_today():
    h = _session("sinhvien")
    r = client.post("/api/users/sinhvien/rescue", headers=h,
                    json={"amount": 100_000, "reason": "x", "on_date": "2026-10-01"})
    assert r.status_code == 422


# ---------- Lỗi review B4 ----------


def _nha_after_mom(st: UserState, analysis: Analysis, daily: dict, day: date, until: date) -> dict:
    """Số dư Quỹ Nhà (đầu ngày) theo rule engine với tiền chắc chắn + chi dự kiến."""
    from app.rules.engine import FULL_AUTO, run_day
    txs = R._future_transactions(analysis, day, until, daily)
    sim = st.model_copy(update={"autonomy": FULL_AUTO})
    out = {}
    d = day
    while d <= until:
        out[d] = next(f.balance for f in sim.funds if f.id == "nha")
        sim = run_day(sim, d, [t for t in txs if t.date == d]).state
        d += timedelta(days=1)
    return out


# Quy tắc chia kiểu cũ (Quỹ Nhà nhận 45%, chưa có mức bù): vẫn phải chạy đúng với kế hoạch cũ
# người dùng đã duyệt trước khi Quỹ Nhà chuyển sang bù tới mức.
OLD_SPLIT = {"nha": 0.45, "chi-tieu": 0.42, "vui-choi": 0.03, "do-dung": 0.03, "du-phong": 0.07}


def _old_style(state: UserState) -> UserState:
    rules = [r.model_copy(update={"allocations": OLD_SPLIT, "fill_to": {}})
             if r.type == "on_income_split" else r for r in state.rules]
    return state.model_copy(update={"rules": rules})


def test_bills_fund_with_fill_covers_rent_without_temp_split():
    """Kế hoạch mới (Quỹ Nhà bù tới 3,5tr): tiền mẹ 2/11 bù Quỹ Nhà đủ trọ 5/11, không cần
    chia tạm, phương án không có rủi ro."""
    plan, state, analysis = make_plan("sinhvien")
    assert plan.risks == [] and plan.layer == 1 and plan.income_split is None
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, now(st.today))
    _, _, daily, day, _ = inputs("sinhvien")
    nha = _nha_after_mom(res.state, analysis, daily, day, date(2026, 11, 6))
    assert nha[date(2026, 11, 5)] >= 2_800_000


def test_bug1_bills_fund_covers_rent_after_repay_and_split():
    state, analysis, daily, day, sc = inputs("sinhvien")
    state = _old_style(state)
    plan = R.plan_rescue(state, analysis, sc["amount"], sc["reason"], sc["is_need"], day,
                         plan_id="rescue-sinhvien", daily_by_category=daily)
    assert plan.risks == [] and plan.layer == 1
    split = plan.income_split
    assert split is not None and split.expires_on == date(2026, 11, 5)
    base = next(r for r in state.rules if r.type == "on_income_split")
    assert split.allocations["nha"] > base.allocations["nha"]
    assert sum(split.allocations.values()) <= 1 + 1e-9
    spending = {f.id for f in state.funds if f.type == FundType.SPENDING}
    for fid, r in base.allocations.items():  # chỉ bớt phần Quỹ chi tiêu
        if fid not in spending and fid != "nha":
            assert split.allocations[fid] == r
    assert "48%" in plan.summary or "%" in plan.summary
    st = R.remember_plan(state, plan)
    res = R.confirm_rescue(st, plan.id, {}, now(st.today))
    assert any(r.type == "on_income_split" and r.expires_on for r in res.state.rules)
    risks = R.project_detail(res.state, analysis, day, date(2026, 11, 6), daily)
    assert R.beyond_food(risks, R.food_deficit(plan)) == []
    nha = _nha_after_mom(res.state, analysis, daily, day, date(2026, 11, 6))
    assert nha[date(2026, 11, 5)] >= 2_800_000  # đủ tiền trọ trước khi trừ
    # Không có chia tạm thì Quỹ Nhà thiếu thật 112k → câu rủi ro đúng bản chất
    no_split = res.state.model_copy(update={"rules": [
        r for r in res.state.rules if not (r.type == "on_income_split" and r.expires_on)]})
    risks = R.project(no_split, analysis, day, date(2026, 11, 6), daily)
    assert any(r.startswith("Quỹ Nhà & Hóa đơn thiếu") and r.endswith("cho Tiền trọ 5/11.")
               for r in risks), risks


def test_bug1_without_split_room_reduces_bills_advance():
    state, analysis, daily, day, sc = inputs("sinhvien")
    # Quỹ chi tiêu không còn trong quy tắc chia → không chia tạm được → giảm ứng Quỹ Nhà
    rules = [r.model_copy(update={"allocations": {"nha": 0.45, "du-phong": 0.55}, "fill_to": {}})
             if r.type == "on_income_split" else r for r in state.rules]
    st = state.model_copy(update={"rules": rules})
    plan = R.plan_rescue(st, analysis, sc["amount"], sc["reason"], True, day,
                         daily_by_category=daily)
    assert plan.income_split is None
    nha = sum(s.amount for s in fund_sources(plan) if s.fund_id == "nha")
    # 1tr + 45% × (4,5tr − ứng) ≥ 2,8tr tiền trọ → ứng ≤ 500k; phần còn lại sang lớp 2
    assert 0 < nha <= 500_000 and plan.shortfall > 0 and plan.layer == 2
    assert 1_000_000 + int(0.45 * (4_500_000 - nha)) >= 2_800_000
    assert not any("Khoản ứng" in r for r in plan.risks)


def test_bug2_uncertain_income_never_opens_bills_advance():
    state, analysis, daily, day, sc = inputs("sinhvien")
    weak = analysis.model_copy(update={"upcoming_income": [
        i.model_copy(update={"certainty": 0.1}) if i.source == "Mẹ" else i
        for i in analysis.upcoming_income]})
    plan = R.plan_rescue(state, weak, sc["amount"], sc["reason"], True, day,
                         daily_by_category=daily)
    assert "nha" not in {s.fund_id for s in plan.sources}
    assert plan.advances == [] and plan.layer == 2
    fund = next(f for f in state.funds if f.id == "nha")
    assert R._bills_allowance(fund, state, weak, day, date(2026, 11, 5))[0] == 0


def test_bug3_max_amount_and_adjust_validation():
    plan, state, analysis = make_plan("sinhvien")
    _, _, daily, day, _ = inputs("sinhvien")
    caps = {s.fund_id: s.max_amount for s in fund_sources(plan)}
    bal = {f.id: f.balance for f in state.funds}
    assert caps["nha"] == bal["nha"]  # allowance: tiền mẹ đủ hoàn, không hóa đơn trước 2/11
    assert caps["du-phong"] == bal["du-phong"]
    assert all(s.max_amount is not None and s.amount <= s.max_amount for s in fund_sources(plan))
    st = R.remember_plan(state, plan)
    with pytest.raises(R.RescueError) as e:  # vượt max_amount
        R.confirm_rescue(st, plan.id, {"nha": caps["nha"] + 1_000}, now(day), analysis, daily)
    assert e.value.status == 422
    with pytest.raises(R.RescueError) as e:  # Quỹ không có trong phương án
        R.confirm_rescue(st, plan.id, {"chi-tieu": 50_000}, now(day), analysis, daily)
    assert e.value.status == 422
    # bớt Quỹ Nhà 100k: chưa đủ trả máy → không rút tiền, còn thiếu đúng 100k
    nha = next(s.amount for s in fund_sources(plan) if s.fund_id == "nha")
    res = R.confirm_rescue(st, plan.id, {"nha": nha - 100_000}, now(day), analysis, daily)
    assert res.transaction is None and res.plan.shortfall == 100_000
    # essential fund cap = phần dư sau tiền ăn tối thiểu
    small = R.plan_rescue(state.model_copy(update={"funds": [
        f.model_copy(update={"balance": 2_000_000}) if f.id == "chi-tieu" else f
        for f in state.funds]}), analysis, 200_000, "Thuốc", True, day, daily_by_category=daily)
    gap = R.compute_gap(state.model_copy(update={"funds": [
        f.model_copy(update={"balance": 2_000_000}) if f.id == "chi-tieu" else f
        for f in state.funds]}), analysis, 200_000, day, daily)
    ess = [s for s in fund_sources(small) if s.fund_id in ("chi-tieu", WALLET_ID)]
    assert sum(s.amount for s in ess) <= gap.surplus
    assert all(s.max_amount <= gap.surplus for s in ess)


def test_api_adjust_negative_day_422():
    h = _session("sinhvien")
    plan = client.post("/api/users/sinhvien/rescue", headers=h,
                       json={"amount": 1_500_000, "reason": "Vỡ màn hình"}).json()
    nha = next(s for s in plan["sources"] if s.get("fund_id") == "nha")
    r = client.post(f"/api/users/sinhvien/rescue/{plan['id']}/confirm", headers=h,
                    json={"adjustments": {"nha": nha["max_amount"] + 1_000}})
    assert r.status_code == 422
    r = client.post(f"/api/users/sinhvien/rescue/{plan['id']}/confirm", headers=h,
                    json={"adjustments": {"chi-tieu": 1_000}})
    assert r.status_code == 422


def test_bug4_no_credit_when_other_sources_suffice():
    state, analysis, daily, day, _ = inputs("sinhvien")
    no_mom = analysis.model_copy(update={"upcoming_income": [
        i for i in analysis.upcoming_income if i.source != "Mẹ"]})
    plan = R.plan_rescue(state, no_mom, 3_000_000, "Sửa xe", True, day, daily_by_category=daily)
    kinds = [s.kind for s in plan.sources]
    assert "group_fund" in kinds and "credit" not in kinds
    group = next(s for s in plan.sources if s.kind == "group_fund")
    others = [s for s in plan.sources if s.kind not in ("fund", "credit")]
    assert group.amount <= plan.shortfall  # định cỡ cho phần còn thiếu
    assert sum(s.amount for s in others) >= plan.shortfall
    for persona in ("sinhvien", "vanphong", "freelancer"):
        p, _, _ = make_plan(persona)
        assert "credit" not in {s.kind for s in p.sources}, persona


def test_bug5_income_today_not_arrived_keeps_today_food():
    state, analysis, daily, _, _ = inputs("sinhvien")
    day = date(2026, 11, 2)
    txs = [t for t in persona_transactions("sinhvien") if t.date <= day]
    a = analyze(txs, day)
    mom_today = [i for i in a.upcoming_income if i.date == day]
    if not mom_today:  # bảo đảm có khoản dự báo đúng hôm nay
        a = a.model_copy(update={"upcoming_income": [
            IncomeForecast(date=day, amount=4_500_000, certainty=1.0, source="Mẹ"),
            *a.upcoming_income]})
    # chưa có giao dịch IN hôm nay → vẫn là "sắp về"
    pending = R.pending_income(a, [t for t in txs if t.date < day], day)
    assert any(i.date == day for i in pending.upcoming_income)
    nxt, inc = R.next_money(pending, day)
    assert nxt == day and inc is not None
    assert R.essential_need(pending, day, day, daily) > 0  # vẫn giữ tiền ăn hôm nay
    # đã về (có IN hôm nay) → bỏ khỏi dự báo
    from app.models import Category, Direction, Transaction
    got = Transaction(id="in-today", date=day, amount=4_500_000, direction=Direction.IN,
                      merchant="Mẹ", category=Category.INCOME)
    arrived = R.pending_income(pending, [got], day)
    assert not any(i.date == day and i.source == "Mẹ" for i in arrived.upcoming_income)


def test_bug5_api_default_day_keeps_food_money():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    client.post("/api/users/sinhvien/reset", headers=h)
    plan = client.post("/api/users/sinhvien/plan", headers=h, json={}).json()
    st = client.post("/api/users/sinhvien/plan/approve", headers=h, json={"plan": plan})
    assert st.status_code == 200, st.text
    state = UserState.model_validate(st.json())
    assert state.today == date(2026, 11, 2)  # không đổi clock
    r = client.post("/api/users/sinhvien/rescue", headers=h,
                    json={"amount": 1_500_000, "reason": "Vỡ màn hình"})
    assert r.status_code == 200, r.text
    rp = RescuePlan.model_validate(r.json())
    ess = {f.id for f in state.funds if R.is_essential_fund(f)} | {WALLET_ID}
    have = state.wallet_balance + sum(f.balance for f in state.funds if f.id in ess - {WALLET_ID})
    taken = sum(s.amount for s in fund_sources(rp) if s.fund_id in ess)
    assert rp.next_income == state.today and rp.gap > rp.need - have  # tiền ăn hôm nay > 0
    assert have - taken > 0  # không lấy sạch tiền ăn


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong", "freelancer"])
def test_bug6_demo_flow_reset_clock_rescue(persona):
    sc = scenario(persona)
    h = _session(persona)
    r = client.post(f"/api/users/{persona}/rescue", headers=h, json={
        "amount": sc["amount"], "reason": sc["reason"], "is_need": sc["is_need"]})
    assert r.status_code == 200, r.text
    plan = RescuePlan.model_validate(r.json())
    st = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    fixture = rescue_state(persona)
    assert st.today == date.fromisoformat(sc["date"]) and st.user_id.startswith(f"{persona}:")
    assert [f.id for f in st.funds] == [f.id for f in fixture.funds]
    assert total(st) == total(fixture)
    assert [p.id for p in st.rescue_plans] == [plan.id]
    types = {f.id: f.type for f in st.funds}
    used = {s.fund_id for s in plan.sources if s.fund_id}
    if persona == "sinhvien":
        assert plan.layer == 1 and [a.from_fund for a in plan.advances] == ["nha"]
        assert plan.risks == []
    elif persona == "vanphong":
        assert plan.layer == 2 and not plan.is_need
        assert not any(types.get(f) in (FundType.BUFFER, FundType.BILLS) for f in used)
    else:
        assert plan.layer == 2 and plan.advances == []
    # /clock sang ngày khác rồi quay lại: phiên đã có dữ liệu → không nạp đè
    client.post(f"/api/users/{persona}/clock", headers=h, json={"date": "2026-11-02"})
    back = client.post(f"/api/users/{persona}/clock", headers=h, json={"date": sc["date"]}).json()
    assert len(back["rescue_plans"]) == 1


def test_bug6_scenario_flag_loads_fixture():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    sc = scenario("sinhvien")
    r = client.post("/api/users/sinhvien/rescue", headers=h, json={
        "amount": sc["amount"], "reason": sc["reason"], "scenario": True})
    assert r.status_code == 200, r.text
    plan = RescuePlan.model_validate(r.json())
    assert plan.on_date == date.fromisoformat(sc["date"]) and plan.layer == 1


def test_bug7_no_certain_income_uses_30_days():
    plan, state, analysis = make_plan("freelancer")
    _, _, daily, day, _ = inputs("freelancer")
    assert plan.next_income == day + timedelta(days=R.NO_INCOME_DAYS)
    nxt, inc = R.next_money(analysis, day)
    assert inc is None and nxt == day + timedelta(days=R.NO_INCOME_DAYS)
    first_uncertain = min(i.date for i in analysis.upcoming_income)
    assert nxt != first_uncertain  # không lấy ngày khoản thu không chắc làm mốc
    assert any(s.kind == "extra_income" for s in plan.sources)


def test_shortage_gathers_only_need_and_warns_food_and_uncertain_income():
    """Người dùng nhập 3,5tr thì chỉ gom 3,5tr (trước đây báo cần 7,99tr vì cộng tiền ăn, khó
    hiểu). Tiền ăn còn thiếu chỉ là một câu báo trước; khoản thu chưa chắc nói rõ là chưa tính."""
    plan, state, analysis = make_plan("freelancer")
    need, food, l1, short = R.family_numbers(plan)
    assert need == 3_500_000 and food == 0 and l1 + short == need
    assert "tiền ăn tối thiểu" not in plan.summary
    assert (f"Tiền ăn tới {R._d(plan.next_income)} có thể hụt khoảng "
            f"{R.money(R.food_deficit(plan))}") in plan.summary
    first = min(i.date for i in analysis.upcoming_income)
    assert f"dự kiến ngày {R._d(first)} chưa chắc chắn" in plan.summary
    facts = R._facts(plan, state)
    assert facts["tach_so_can_gom"] is None and facts["khoan_thu_chua_tinh"]
    assert facts["khoang_thieu"] == R.money(need)
    assert facts["tien_an_co_the_thieu"] == R.money(R.food_deficit(plan))


def test_breakdown_absent_when_no_food_money_needed():
    plan, state, _ = make_plan("vanphong")  # khoản "muốn": không gom thêm tiền ăn vào câu
    assert "tiền ăn tối thiểu" not in plan.summary
    assert R._facts(plan, state)["khoan_thu_chua_tinh"] is None


@pytest.mark.parametrize("reason,is_need,kind", [
    ("Đi bệnh viện", True, "health"), ("Sửa răng", True, "health"),
    ("Thuốc cho mẹ", True, "health"),
    ("Sửa điện thoại", True, "repair"), ("laptop hỏng màn hình, cần để làm việc", True, "repair"),
    ("Sửa xe", True, "repair"), ("Học phí kỳ này", True, "study"), ("Đám giỗ ông", True, "other"),
    ("Mua máy ảnh", False, "want"),
])
def test_need_kind(reason, is_need, kind):
    assert R.need_kind(reason, is_need) == kind


def test_hospital_never_gets_repair_advice():
    """Demo 30/11: "Đi bệnh viện" 10tr được khuyên "tìm tiệm sửa chữa uy tín"."""
    state, analysis, daily, day, _ = inputs("freelancer")
    plan = R.plan_rescue(state, analysis, 10_000_000, "Đi bệnh viện", True, day,
                         plan_id="rescue-hospital", daily_by_category=daily)
    texts = [plan.question, plan.summary, *(s.label for s in plan.sources)]
    assert not any(w in t.lower() for t in texts for w in ("bảo hành", "sửa", "tiệm"))
    assert "BHYT" in plan.question
    reduce = next(s for s in plan.sources if s.kind == "reduce_need")
    assert reduce.label.startswith("Hỏi BHYT")
    assert R._facts(plan, state)["loai_ly_do"] == "health"


def test_family_message_short_and_matches_card():
    """Demo 30/11: tin nhờ "Con cần 1,7tr, tổng 1,7tr", thẻ ghi 1,2tr mà tin ghi 1,22tr, 6 câu."""
    state, analysis, daily, day, _ = inputs("freelancer")
    plan = R.plan_rescue(state, analysis, 5_000_000, "Sửa điện thoại", True, day,
                         plan_id="rescue-family", daily_by_category=daily)
    group = next(s for s in plan.sources if s.kind == "group_fund")
    assert group.amount % 100_000 == 0  # thẻ (1 chữ số lẻ) và tin cùng một số
    body = group.message.removesuffix(R.VERIFY_LINE).strip()
    assert "tổng" not in body and "còn thiếu" not in body
    assert body.count(".") + body.count("!") <= 4
    assert R.money(group.amount) in body
