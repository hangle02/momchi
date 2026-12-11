"""Thu nhập đổi mức (lương tăng/giảm): analyzer nhận ra, kế hoạch hỏi lại người dùng khi lương
tăng ("save" = chi như cũ, phần tăng vào Dự phòng; "spend" = giữ tỉ lệ nên Quỹ nào cũng tăng),
lương giảm thì theo mức mới. Tiền chia luôn bảo toàn."""

import copy
import json
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import identity
from app.analyzer import analyze
from app.analyzer.recurring import find_recurring
from app.api import auth_routes, routes
from app.main import app
from app.models import (
    Category,
    Direction,
    FundType,
    OnIncomeSplit,
    PaymentChannel,
    ProfileSpec,
    Transaction,
)
from app.planner.income_change import apply_income_change, effective_choice
from app.planner.planner import clear_cache, generate_plan
from app.state import reset_state
from app.store.memory import MemoryStore
from app.store.personas import persona_transactions
from app.store.qltc import history_from_qltc

DATA = json.loads((Path(__file__).resolve().parents[1] / "data" / "imports" / "phong_qltc.json")
                  .read_text("utf-8"))
TODAY = date(2026, 12, 11)
client = TestClient(app)


def _salary(amounts: list[int], merchant: str = "Lương", day: int = 5) -> list[Transaction]:
    out, y, m = [], 2026, 1
    for i, a in enumerate(amounts):
        out.append(Transaction(id=f"s{i}", date=date(y, m, day), amount=a,
                               direction=Direction.IN, merchant=merchant,
                               channel=PaymentChannel.TRANSFER, category=Category.INCOME))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _group(amounts: list[int]):
    groups = [g for g in find_recurring(_salary(amounts)) if g.merchant == "Lương"]
    return groups[0] if groups else None


# ---------- nhận ra đổi mức ----------


@pytest.mark.parametrize("amounts", [
    [2_500_000] * 4 + [6_000_000] * 2,  # mức cũ nhiều hơn
    [2_500_000] * 2 + [6_000_000] * 4,  # mức mới nhiều hơn
    [8_000_000] * 4 + [5_000_000] * 2,  # giảm
])
def test_recurring_income_level_shift_is_one_group_at_the_new_level(amounts):
    g = _group(amounts)
    assert g is not None and len(g.txs) == len(amounts)
    assert g.amount == amounts[-1] and g.previous_amount == amounts[0]
    assert g.level_since == g.txs[-amounts[::-1].index(amounts[0])].date


@pytest.mark.parametrize("amounts", [
    [2_500_000] * 5 + [6_000_000],  # một tháng cao (thưởng) chưa phải đổi mức
    [10_000_000, 10_400_000, 9_800_000, 10_200_000, 9_900_000, 10_300_000],  # lệch trong ±10%
    [6_000_000] * 6,
])
def test_no_level_shift(amounts):
    g = _group(amounts)
    assert g is not None and g.level_since is None and g.previous_amount is None


def _phong_history(income_before: dict, income_after: dict) -> list[Transaction]:
    data = copy.deepcopy(DATA)
    for m, v in data["months"].items():
        v["income"] = dict(income_before if int(m) < 10 else income_after)
    return history_from_qltc(data)


def test_phong_raise_is_detected_and_forecast_uses_the_new_salary():
    a = analyze(history_from_qltc(DATA), TODAY)
    c = a.income_change
    assert c is not None and c.direction == "up" and c.since == "2026-10"
    assert (c.before, c.after) == (6_000_000, 10_000_000)
    assert {s.source: (s.before, s.after) for s in c.sources} == {
        "Lương": (2_500_000, 6_000_000), "Mẹ cho tiền sinh hoạt": (1_000_000, 1_500_000)}
    assert a.income_type == "regular"  # 6tr → 10tr là lên lương, không phải "lên xuống"
    salary = [i for i in a.upcoming_income if i.source == "Lương"]
    assert salary and all(i.amount == 6_000_000 for i in salary)


def test_change_needs_a_complete_month_at_the_new_level():
    # Hôm nay 6/11: lương mới về 5/10 và 5/11 (2 lần), tháng 10 là tháng trọn sau mốc.
    txs = [t for t in history_from_qltc(DATA) if t.date <= date(2026, 11, 5)]
    assert analyze(txs, date(2026, 11, 6)).income_change is not None
    # Mới 1 lần theo mức mới: chưa phải đổi mức.
    txs = [t for t in history_from_qltc(DATA) if t.date <= date(2026, 10, 31)]
    assert analyze(txs, date(2026, 11, 1)).income_change is None


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong", "freelancer"])
def test_demo_personas_have_no_income_change(persona):
    for day in (date(2026, 11, 2), date(2026, 12, 15), date(2027, 1, 20)):
        txs = [t for t in persona_transactions(persona) if t.date <= day]
        assert analyze(txs, day).income_change is None


# ---------- kế hoạch ----------


def _split(plan) -> OnIncomeSplit:
    return next(r for r in plan.rules if isinstance(r, OnIncomeSplit) and r.expires_on is None)


def _buffer(plan) -> str:
    return next(i.fund.id for i in plan.funds if i.fund.type == FundType.BUFFER)


def _monthly(plan) -> dict[str, float]:
    s = _split(plan)
    base = plan.expected_monthly_income - sum(s.fill_to.values())
    return {fid: a * base for fid, a in s.allocations.items()}


@pytest.fixture
def phong_analysis():
    clear_cache()
    return analyze(history_from_qltc(DATA), TODAY)


def test_effective_choice_defaults_to_save_only_for_a_raise(phong_analysis):
    up = phong_analysis.income_change
    assert effective_choice(up, None) == "save"
    assert effective_choice(up, "spend") == "spend"
    assert effective_choice(None, "spend") is None
    assert effective_choice(up.model_copy(update={"direction": "down"}), "save") is None


def test_save_keeps_every_fund_amount_and_puts_the_raise_in_the_buffer(phong_analysis):
    base = generate_plan(phong_analysis, TODAY, real_account=True, income_choice="save").plan
    old = apply_income_change(base.model_copy(update={"expected_monthly_income": 6_000_000}),
                              None, None)
    assert base.expected_monthly_income == 10_000_000 and base.income_choice == "save"
    assert base.income_change == phong_analysis.income_change
    spend = generate_plan(phong_analysis, TODAY, real_account=True, income_choice="spend").plan
    assert spend.expected_monthly_income == 10_000_000 and spend.income_choice == "spend"
    buffer = _buffer(base)
    saved, scaled = _monthly(base), _monthly(spend)
    # "spend" giữ nguyên tỉ lệ của kế hoạch theo mức cũ; "save" giữ nguyên số tiền của mức cũ.
    old_base = 6_000_000 - sum(_split(spend).fill_to.values())
    for fid, a in _split(spend).allocations.items():
        if fid != buffer:
            assert saved[fid] == pytest.approx(a * old_base, abs=1_000)
            assert scaled[fid] > saved[fid]
    assert saved[buffer] > scaled[buffer]
    assert sum(_split(base).allocations.values()) == pytest.approx(
        sum(_split(spend).allocations.values()), abs=1e-4)
    assert _split(base).fill_to == _split(spend).fill_to
    assert "thu nhập tăng từ khoảng 6tr lên 10tr" in base.summary
    assert "khoảng 10tr/tháng" in base.summary
    assert old.expected_monthly_income == 6_000_000  # change None: không đổi gì


def test_apply_is_idempotent(phong_analysis):
    for choice in ("save", "spend"):
        plan = generate_plan(phong_analysis, TODAY, real_account=True, income_choice=choice).plan
        again = apply_income_change(plan, phong_analysis.income_change, choice)
        assert again == plan


def test_raise_plan_keeps_the_current_level_buffer_target(phong_analysis):
    """Lập theo mức cũ (6tr) nhưng mức dự phòng xét theo mức hiện tại (10tr): không rơi về mức
    dự phòng sinh viên."""
    save = generate_plan(phong_analysis, TODAY, real_account=True, income_choice="save").plan
    spend = generate_plan(phong_analysis, TODAY, real_account=True, income_choice="spend").plan
    tgt = {p.income_choice: next(i.fund.target for i in p.funds if i.fund.type == FundType.BUFFER)
           for p in (save, spend)}
    assert tgt["save"] == tgt["spend"] > 2_000_000


def test_income_drop_follows_the_new_level_without_asking():
    clear_cache()
    old = {"Lương": 6_000_000, "Mẹ gửi tiền nhà": 2_500_000, "Mẹ cho tiền sinh hoạt": 1_500_000}
    new = {"Lương": 3_000_000, "Mẹ gửi tiền nhà": 2_500_000, "Mẹ cho tiền sinh hoạt": 1_500_000}
    a = analyze(_phong_history(old, new), TODAY)
    c = a.income_change
    assert c is not None and c.direction == "down" and (c.before, c.after) == (10_000_000,
                                                                                7_000_000)
    plan = generate_plan(a, TODAY, real_account=True, income_choice="save").plan
    assert plan.income_choice is None and plan.income_change == c
    assert plan.expected_monthly_income == 7_000_000


# ---------- API: hỏi, nhớ câu trả lời, bảo toàn tiền ----------


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY)
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    clear_cache()
    return s


def _account(store) -> tuple[str, dict]:
    name = f"u{uuid.uuid4().hex[:10]}"
    r = client.post("/api/auth/signup", json={"username": name, "password": "matkhau-dai-123"})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    history = history_from_qltc(DATA)
    acct = store.get_account(name).model_copy(update={
        "profile": ProfileSpec.model_validate(DATA["profile"]),
        "history_end": max(t.date for t in history), "imported_history": history})
    store.save_account(acct)
    uid = identity.account_user_id(name)
    reset_state(store, uid)
    return uid, h


def test_api_asks_then_remembers_the_answer(store):
    uid, h = _account(store)
    first = client.post(f"/api/users/{uid}/plan", headers=h).json()
    assert first["income_change"]["direction"] == "up" and first["income_choice"] == "save"
    assert store.get_state(uid).income_choice is None  # chưa trả lời: không lưu
    chosen = client.post(f"/api/users/{uid}/plan", headers=h,
                         json={"income_choice": "spend"}).json()
    assert chosen["income_choice"] == "spend"
    rec = store.get_state(uid).income_choice
    assert rec is not None and (rec.since, rec.choice) == ("2026-10", "spend")
    again = client.post(f"/api/users/{uid}/plan", headers=h).json()
    assert again["income_choice"] == "spend" and again == chosen


@pytest.mark.parametrize("choice", ["save", "spend"])
def test_split_and_approve_conserve_money(store, choice):
    uid, h = _account(store)
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={"income_choice": choice}).json()
    before = store.get_state(uid).wallet_balance
    pv = client.post(f"/api/users/{uid}/plan/split-preview", headers=h,
                     json={"plan": plan}).json()
    assert sum(pv["moves"].values()) + pv["wallet_after"] == pv["wallet_before"] == before
    r = client.post(f"/api/users/{uid}/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    st = r.json()
    assert sum(f["balance"] for f in st["funds"]) + st["wallet_balance"] == before
    assert st["expected_monthly_income"] == 10_000_000
    assert {f["id"]: f["balance"] for f in st["funds"]} == {
        k: v for k, v in pv["moves"].items()}


def test_guest_and_demo_plans_have_no_income_change():
    r = client.post("/api/users/vanphong/plan", headers={"X-Demo-Session": uuid.uuid4().hex})
    assert r.status_code == 200
    assert r.json()["income_change"] is None and r.json()["income_choice"] is None


def test_next_payday_forecast_is_unchanged_without_change():
    g = _group([6_000_000] * 6)
    assert g.amount == 6_000_000 and g.current == g.txs
    assert g.txs[-1].date - g.txs[0].date > timedelta(days=100)


# ---------- các lỗi review đã sửa ----------


def test_split_salary_in_one_month_keeps_the_salary_recurring():
    """Lương 10tr, tháng cuối chuyển làm 2 lần 5tr: đổi mức không hợp lệ (2 lần/tháng) → về cách
    cũ, vẫn là khoản định kỳ 10tr."""
    txs = _salary([10_000_000] * 11) + [
        Transaction(id="x1", date=date(2026, 12, 5), amount=5_000_000, direction=Direction.IN,
                    merchant="Lương", channel=PaymentChannel.TRANSFER, category=Category.INCOME),
        Transaction(id="x2", date=date(2026, 12, 6), amount=5_000_000, direction=Direction.IN,
                    merchant="Lương", channel=PaymentChannel.TRANSFER, category=Category.INCOME)]
    g = next(g for g in find_recurring(txs) if g.merchant == "Lương")
    assert g.level_since is None and g.amount == 10_000_000


def test_one_month_after_a_raise_a_steady_salary_stays_regular():
    txs = _salary([10_000_000] * 10 + [12_000_000] * 2)  # tháng 11, 12 lên 12tr
    a = analyze(txs, date(2026, 12, 11))
    assert a.income_change is not None and a.income_change.since == "2026-11"
    assert a.income_type == "regular"


def test_since_follows_the_source_with_the_biggest_change():
    """Lương 10tr → 12tr từ tháng 8; dạy thêm 3tr → 2tr từ tháng 11: mốc là tháng 8."""
    txs = _salary([10_000_000] * 7 + [12_000_000] * 5) + [
        t.model_copy(update={"id": f"d{t.id}"})
        for t in _salary([3_000_000] * 10 + [2_000_000] * 2, merchant="Dạy thêm", day=1)]
    c = analyze(txs, date(2026, 12, 11)).income_change
    assert c is not None and c.direction == "up" and c.since == "2026-08"


def test_save_when_fixed_costs_ate_the_old_income_puts_the_whole_raise_in_the_buffer(
        phong_analysis):
    plan = generate_plan(phong_analysis, TODAY, real_account=True, income_choice="spend").plan
    old = plan.model_copy(update={"expected_monthly_income": 6_000_000, "income_change": None,
                                  "income_choice": None}, deep=True)
    split = _split(old)
    rules = [r.model_copy(update={"fill_to": {"nha": 6_000_000}}) if r is split else r
             for r in old.rules]
    old = old.model_copy(update={"rules": rules})
    out = apply_income_change(old, phong_analysis.income_change, "save")
    alloc = _split(out).allocations
    buffer = _buffer(out)
    assert alloc[buffer] == pytest.approx(sum(split.allocations.values()))
    assert all(v == 0 for k, v in alloc.items() if k != buffer)


def test_save_never_gives_a_fund_less_than_before(phong_analysis):
    """Làm tròn lên: hạn mức ngày đặt sát mức cũ vẫn hợp lệ sau khi đổi sang mức mới."""
    from app.models import DailyAllowance
    from app.planner.validator import structural_errors
    spend = generate_plan(phong_analysis, TODAY, real_account=True, income_choice="spend").plan
    old = spend.model_copy(update={"expected_monthly_income": 6_000_000, "income_change": None,
                                   "income_choice": None}, deep=True)
    s = _split(old)
    base = 6_000_000 - sum(s.fill_to.values())
    limit = s.fill_to.get("an-uong", 0) + s.allocations["an-uong"] * base
    old = old.model_copy(update={"rules": [*old.rules, DailyAllowance(
        from_fund="an-uong", amount=int(limit // 30))]})
    assert not structural_errors(old)
    out = apply_income_change(old, phong_analysis.income_change, "save")
    assert not structural_errors(out)
    assert sum(_split(out).allocations.values()) <= 1 + 1e-9


def test_confirmed_flag(store):
    uid, h = _account(store)
    assert client.post(f"/api/users/{uid}/plan", headers=h).json()[
        "income_choice_confirmed"] is False
    assert client.post(f"/api/users/{uid}/plan", headers=h, json={"income_choice": "save"}).json()[
        "income_choice_confirmed"] is True
    assert client.post(f"/api/users/{uid}/plan", headers=h).json()[
        "income_choice_confirmed"] is True
