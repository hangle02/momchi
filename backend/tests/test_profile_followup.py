"""Câu hỏi thêm sau form tạo hồ sơ (tài khoản thật): ProfileSpec mới, nền ước tính đổi theo câu
trả lời (`synth._fill_declared`), mục tiêu cho planner (`profile_goal.goal_from_profile`) và
POST /plan của tài khoản thật dùng mục tiêu đó khi không gõ mục tiêu."""

import hashlib
import uuid
from collections import defaultdict
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import identity
from app.analyzer import analyze
from app.api import auth_routes, routes
from app.main import app
from app.models import Direction, FundType, OnIncomeSplit, ProfileSpec
from app.planner import generate_plan
from app.planner.context import daily_amount_hint, wants_daily_allowance, wants_goal_fund
from app.profile_goal import add_months, apply_profile_goal, goal_from_profile, vnd_short
from app.store.memory import MemoryStore
from app.store.synth import (
    account_history,
    decode_profile_id,
    encode_profile_id,
    history_window,
    spend_weights,
)

client = TestClient(app)
TODAY = date(2026, 11, 27)
END = TODAY - timedelta(days=1)
PASSWORD = "matkhau-dai-123"
DAILY_CATS = ("an_uong", "di_chuyen", "mua_sam", "giai_tri")


def _spend(txs, months=None) -> dict[str, int]:
    """Tổng chi theo danh mục trên các tháng trọn (bỏ tháng cuối dở dang)."""
    out: dict[str, int] = defaultdict(int)
    for t in txs:
        if t.direction != Direction.OUT or (months and t.date.strftime("%Y-%m") not in months):
            continue
        out[str(t.category)] += t.amount
    return out


FULL_MONTHS = {f"2026-{m:02d}" for m in range(5, 11)}


# ---------- ProfileSpec ----------


def test_spec_defaults_mean_not_answered_and_old_payload_valid():
    s = ProfileSpec.model_validate({"monthly_income": 8_000_000})
    assert s.spend_focus == [] and s.commute is None and s.runs_short is None
    assert s.surprise_kind is None and s.surprise_amount == 0
    assert s.goal_kind is None and s.goal_text is None
    assert s.goal_amount == 0 and s.goal_months == 0


def test_spec_validation_and_normalisation():
    with pytest.raises(ValidationError):
        ProfileSpec(spend_focus=["an_uong", "di_chuyen", "mua_sam"])
    with pytest.raises(ValidationError):
        ProfileSpec(spend_focus=["an_vat"])
    with pytest.raises(ValidationError):
        ProfileSpec(surprise_amount=1_000_000)  # có số tiền mà không có loại
    with pytest.raises(ValidationError):
        ProfileSpec(goal_amount=1_000_000)
    with pytest.raises(ValidationError):
        ProfileSpec(goal_months=37)
    with pytest.raises(ValidationError):
        ProfileSpec(goal_text="x" * 41)
    with pytest.raises(ValidationError):
        ProfileSpec(commute="bike")

    s = ProfileSpec(surprise_kind="xe", surprise_amount=1_234_567, goal_kind="khac",
                    goal_amount=5_500_999, goal_text="  Mua   xe  mới ", spend_focus=["mua_sam"])
    assert s.surprise_amount == 1_234_000 and s.goal_amount == 5_500_000
    assert s.goal_text == "Mua xe mới"
    assert ProfileSpec(goal_text="   ").goal_text is None
    assert ProfileSpec(surprise_kind="xe").surprise_amount == 0  # loại không kèm số tiền: được


def test_guest_profile_ids_unchanged():
    old = "u_f10000_5_3000_5_1_120_3000_42"
    spec = decode_profile_id(old)
    assert encode_profile_id(spec) == old
    # Câu hỏi thêm không nằm trong mã khách: bị bỏ qua, mã không đổi.
    extra = spec.model_copy(update={"spend_focus": ["mua_sam"], "commute": "ride",
                                    "goal_kind": "du_lich"})
    assert encode_profile_id(extra) == old


# ---------- Nền ước tính ----------


def test_spend_weights_sum_to_100():
    assert spend_weights([]) == {"an_uong": 60, "di_chuyen": 15, "mua_sam": 15, "giai_tri": 10}
    for focus in ([], ["an_uong"], ["di_chuyen"], ["mua_sam", "giai_tri"],
                  ["an_uong", "giai_tri"], ["di_chuyen", "mua_sam"]):
        w = spend_weights(focus)
        assert sum(w.values()) == 100, focus
        for k in focus:
            assert w[k] > spend_weights([])[k]


def _digest(txs) -> str:
    return hashlib.sha256("|".join(
        f"{t.id},{t.date},{t.amount},{t.merchant},{t.category},{t.channel},{t.direction}"
        for t in txs).encode()).hexdigest()[:16]


@pytest.mark.parametrize("kw,digest", [
    # Băm lấy từ synth.py trước khi có câu hỏi thêm: không trả lời gì thì nền giữ y hệt.
    ({"seed": 7}, "18e6d98a04f44254"),
    ({"seed": 7, "cooks": True}, "e64582d06dff3173"),
    ({"seed": 7, "income_kind": "variable"}, "2bc2661d1c6b3663"),  # 1 khoản chính
])
def test_no_followup_answers_keeps_history_identical(kw, digest):
    txs = account_history(ProfileSpec(**kw), END)
    assert _digest(txs) == digest
    assert {t.merchant for t in txs if t.category == "di_chuyen"} == {"Đi lại"}
    assert not any(t.merchant in ("Sửa xe", "Khám bệnh") for t in txs)


def test_focus_shifts_category_totals_and_keeps_daily_total():
    base = ProfileSpec(seed=7, daily_spend=200_000)
    plain = _spend(account_history(base, END), FULL_MONTHS)
    for focus in (["mua_sam"], ["giai_tri", "di_chuyen"]):
        focused = _spend(account_history(base.model_copy(update={"spend_focus": focus}), END),
                         FULL_MONTHS)
        for cat in focus:
            assert focused[cat] > plain[cat] * 1.4, (focus, cat)
        total_plain = sum(plain[c] for c in DAILY_CATS)
        total_focus = sum(focused[c] for c in DAILY_CATS)
        assert abs(total_focus - total_plain) <= total_plain * 0.02
    days = sum((date(2026, m + 1, 1) - date(2026, m, 1)).days for m in range(5, 11))
    assert abs(sum(plain[c] for c in DAILY_CATS) - 200_000 * days) <= 200_000 * days * 0.03


def test_cooks_with_focus_keeps_market_split():
    s = ProfileSpec(seed=3, cooks=True, daily_spend=150_000, spend_focus=["an_uong"])
    txs = account_history(s, END)
    w = spend_weights(["an_uong"])
    eat_out = {t.amount for t in txs if t.merchant == "Ăn uống"}
    market = [t for t in txs if t.merchant == "Đi chợ"]
    assert eat_out == {150_000 * round(w["an_uong"] * 25 / 60) // 100 // 1000 * 1000}
    assert market and all(t.date.weekday() == 6 for t in market)
    plain = _spend(account_history(s.model_copy(update={"spend_focus": []}), END), FULL_MONTHS)
    focused = _spend(txs, FULL_MONTHS)
    assert focused["an_uong"] > plain["an_uong"]
    total = sum(focused[c] for c in DAILY_CATS)
    assert abs(total - sum(plain[c] for c in DAILY_CATS)) <= total * 0.02


@pytest.mark.parametrize("commute,merchant,channel", [
    ("ride", "Grab", "linked"), ("public", "Xe buýt", "confirm"), (None, "Đi lại", "confirm"),
])
def test_commute_daily_variants(commute, merchant, channel):
    txs = account_history(ProfileSpec(seed=1, commute=commute), END)
    moves = [t for t in txs if t.category == "di_chuyen"]
    assert {t.merchant for t in moves} == {merchant}
    assert {str(t.channel) for t in moves} == {channel}
    assert len({t.date for t in moves}) == len(moves) == (END - date(2026, 5, 1)).days + 1


def test_commute_own_vehicle_fuels_every_four_days():
    s = ProfileSpec(seed=1, commute="own", daily_spend=100_000)
    moves = [t for t in account_history(s, END) if t.category == "di_chuyen"]
    assert {t.merchant for t in moves} == {"Đổ xăng"}
    assert {str(t.channel) for t in moves} == {"confirm"}
    gaps = {(b.date - a.date).days for a, b in zip(moves, moves[1:], strict=False)}
    assert gaps == {4}
    share = 100_000 * spend_weights([])["di_chuyen"] * 4 // 100 // 1000 * 1000
    assert {t.amount for t in moves} == {share}
    daily = [t for t in account_history(s.model_copy(update={"commute": None}), END)
             if t.category == "di_chuyen"]
    assert abs(sum(t.amount for t in moves) - sum(t.amount for t in daily)) <= 4 * share


@pytest.mark.parametrize("kind,merchant,category", [
    ("xe", "Sửa xe", "sua_chua"), ("suc_khoe", "Khám bệnh", "suc_khoe"),
    ("thiet_bi", "Sửa điện thoại, laptop", "sua_chua"), ("khac", "Khoản bất ngờ", "khac"),
])
def test_surprise_inside_window_and_flagged(kind, merchant, category):
    s = ProfileSpec(seed=5, surprise_kind=kind, surprise_amount=2_500_000)
    txs = account_history(s, END)
    hits = [t for t in txs if t.merchant == merchant]
    assert len(hits) == 1
    t = hits[0]
    start, _ = history_window(END)
    assert start <= t.date <= END and t.date == date(2026, 8, 12)
    assert str(t.category) == category and not t.is_recurring and t.amount == 2_500_000
    analysis = analyze(txs, TODAY)
    assert [u.merchant for u in analysis.unexpected] == [merchant]


def test_surprise_raises_buffer_in_plan():
    amount = 9_000_000
    s = ProfileSpec(seed=5, monthly_income=12_000_000, surprise_kind="xe",
                    surprise_amount=amount)
    analysis = analyze(account_history(s, END), TODAY)
    plan = generate_plan(analysis, TODAY, None, persona="test-followup-surprise",
                         declared=True).plan
    buffer = next(f for f in plan.funds if f.fund.type == "buffer")
    assert buffer.fund.target >= amount
    assert "Sửa xe" in buffer.reason


@pytest.mark.parametrize("kw,merchant", [
    # 500k dưới ngưỡng tự phát hiện khi tiêu nhiều mỗi ngày / cùng danh mục có khoản đều đặn:
    # người dùng đã kể nên vẫn phải thành khoản ngoài dự kiến.
    ({"daily_spend": 300_000, "surprise_kind": "xe"}, "Sửa xe"),
    ({"daily_spend": 500_000, "surprise_kind": "xe"}, "Sửa xe"),
    ({"daily_spend": 400_000, "commute": "own", "surprise_kind": "xe"}, "Sửa xe"),
    ({"surprise_kind": "suc_khoe", "subscriptions": ["gym"]}, "Khám bệnh"),
    ({"surprise_kind": "khac", "custom_subscriptions": [
        {"name": "Nuôi mèo", "amount": 400_000, "category": "khac"}]}, "Khoản bất ngờ"),
])
def test_small_surprise_still_unexpected_and_in_buffer_reason(kw, merchant):
    s = ProfileSpec(seed=5, monthly_income=12_000_000, surprise_amount=500_000, **kw)
    analysis = analyze(account_history(s, END), TODAY)
    assert merchant in [u.merchant for u in analysis.unexpected]
    plan = generate_plan(analysis, TODAY, None, persona="test-followup-small-surprise",
                         declared=True).plan
    buffer = next(f for f in plan.funds if f.fund.type == "buffer")
    assert merchant in buffer.reason


def test_persona_labels_not_trusted_by_analyzer():
    """Nhãn is_unexpected sẵn có chỉ được giữ cho nền ước tính ("h-…"), không cho dữ liệu khác."""
    txs = account_history(ProfileSpec(seed=5), END)
    small = next(t for t in txs if t.merchant == "Ăn uống")
    fake = [t.model_copy(update={"is_unexpected": True, "id": "x-" + t.id})
            if t.id == small.id else t for t in txs]
    assert analyze(fake, TODAY).unexpected == []


# ---------- Mục tiêu từ câu trả lời ----------


def test_vnd_short():
    assert [vnd_short(a) for a in (5_000_000, 1_500_000, 500_000, 1_250_000, 120_000)] == [
        "5tr", "1,5tr", "500k", "1250k", "120k"]


@pytest.mark.parametrize("kw,text", [
    ({"goal_kind": "du_lich", "goal_amount": 5_000_000, "goal_months": 6},
     "Để dành 5tr đi du lịch trong 6 tháng."),
    ({"goal_kind": "cong_nghe", "goal_amount": 1_500_000}, "Để dành 1,5tr mua đồ công nghệ."),
    ({"goal_kind": "hoc", "goal_months": 3}, "Để dành học thêm trong 3 tháng."),
    ({"goal_kind": "du_lich"}, "Để dành đi du lịch."),
    ({"goal_kind": "khac", "goal_text": "Quà cưới bạn thân"}, "Để dành Quà cưới bạn thân."),
    ({"goal_kind": "khac"}, "Để dành cho mục tiêu riêng."),
])
def test_goal_sentence_parsed_as_goal_fund(kw, text):
    s = ProfileSpec(**kw)
    goal = goal_from_profile(s)
    assert goal == text
    assert wants_goal_fund(goal) and not wants_daily_allowance(goal)


@pytest.mark.parametrize("daily", [120_000, 85_000, 1_000_000, 1_250_000])
def test_runs_short_often_gives_daily_allowance(daily):
    # Không kèm số: planner tự tính mức Quỹ chi hằng ngày chịu được (không "vượt" số chưa gõ).
    goal = goal_from_profile(ProfileSpec(runs_short="often", daily_spend=daily))
    assert goal == "Tiền tiêu mỗi ngày."
    assert wants_daily_allowance(goal) and daily_amount_hint(goal) is None
    assert not wants_goal_fund(goal)


@pytest.mark.parametrize("text", ["tiền tiêu mỗi ngày 50k", "hạn mức ngày"])
def test_goal_text_cannot_turn_on_daily_allowance(text):
    goal = goal_from_profile(ProfileSpec(goal_kind="khac", goal_text=text))
    assert goal == "Để dành cho mục tiêu riêng."
    assert not wants_daily_allowance(goal) and daily_amount_hint(goal) is None


def test_goal_and_daily_together_and_none():
    goal = goal_from_profile(ProfileSpec(runs_short="often", daily_spend=150_000,
                                         goal_kind="du_lich", goal_amount=3_000_000))
    assert goal == "Để dành 3tr đi du lịch. Tiền tiêu mỗi ngày."
    assert wants_goal_fund(goal) and wants_daily_allowance(goal)
    assert daily_amount_hint(goal) is None
    assert goal_from_profile(ProfileSpec()) is None
    assert goal_from_profile(ProfileSpec(runs_short="sometimes")) is None
    assert goal_from_profile(None) is None


# ---------- API ----------


@pytest.fixture
def store(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY)
    monkeypatch.setattr(routes, "get_store", lambda: s)
    monkeypatch.setattr(auth_routes, "get_store", lambda: s)
    return s


def _account(profile: dict) -> tuple[str, dict]:
    r = client.post("/api/auth/signup",
                    json={"username": f"u{uuid.uuid4().hex[:10]}", "password": PASSWORD})
    assert r.status_code == 201, r.text
    res = r.json()
    h = {"Authorization": f"Bearer {res['token']}"}
    r = client.put("/api/auth/me/profile", headers=h, json=profile)
    assert r.status_code == 200, r.text
    return res["account"]["user_id"], h


def _plan(uid: str, h: dict, body: dict | None = None) -> dict:
    r = client.post(f"/api/users/{uid}/plan", headers=h, json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _types(plan: dict) -> tuple[set[str], set[str]]:
    return {f["fund"]["type"] for f in plan["funds"]}, {r["type"] for r in plan["rules"]}


def test_api_profile_followup_rejects_bad_answers(store):
    r = client.post("/api/auth/signup",
                    json={"username": f"u{uuid.uuid4().hex[:10]}", "password": PASSWORD})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    bad = client.put("/api/auth/me/profile", headers=h, json={"surprise_amount": 2_000_000})
    assert bad.status_code == 422
    bad = client.put("/api/auth/me/profile", headers=h,
                     json={"spend_focus": ["an_uong", "mua_sam", "giai_tri"]})
    assert bad.status_code == 422


def test_api_plan_uses_followup_goal(store):
    uid, h = _account({"monthly_income": 12_000_000, "daily_spend": 150_000,
                       "goal_kind": "du_lich", "goal_amount": 6_000_000, "goal_months": 6,
                       "runs_short": "often", "spend_focus": ["an_uong"], "commute": "ride"})
    assert uid.startswith("acct:")
    acct = store.get_account(identity.username_of(uid))
    assert acct.profile.goal_kind == "du_lich" and acct.profile.commute == "ride"
    funds, rules = _types(_plan(uid, h))
    assert "goal" in funds and "daily_allowance" in rules

    # Mục tiêu gõ tay thắng: không nói gì về để dành / hạn mức ngày → không có hai thứ đó.
    funds, rules = _types(_plan(uid, h, {"goal": "Chi tiêu gọn gàng hơn"}))
    assert "goal" not in funds and "daily_allowance" not in rules


def test_api_plan_without_followup_unchanged(store):
    uid, h = _account({"monthly_income": 12_000_000})
    funds, rules = _types(_plan(uid, h))
    assert "goal" not in funds and "daily_allowance" not in rules
    funds, _ = _types(_plan(uid, h, {"goal": "Để dành 3tr đi Đà Lạt"}))
    assert "goal" in funds


def _goal_item(plan: dict) -> dict:
    return next(i for i in plan["funds"] if i["fund"]["type"] == "goal")


def test_api_goal_fund_uses_chosen_name_amount_deadline(store):
    uid, h = _account({"monthly_income": 12_000_000, "daily_spend": 150_000,
                       "goal_kind": "du_lich", "goal_amount": 5_000_000, "goal_months": 6})
    plan = _plan(uid, h)
    item = _goal_item(plan)
    fund = item["fund"]
    assert fund["name"] == "Quỹ Du lịch"
    assert fund["target"] == 5_000_000
    assert fund["deadline"] == add_months(TODAY, 6).isoformat()
    assert item["reason"].startswith("Bạn muốn để dành 5tr đi du lịch trong 6 tháng")
    assert "Tiền tiêu mỗi ngày" not in item["reason"]
    # Không đổi phần chia: góp/tháng trong lý do khớp quy tắc chia thu nhập.
    split = next(r for r in plan["rules"] if r["type"] == "on_income_split")
    assert fund["id"] in split["allocations"]


def test_api_goal_without_amount_and_khac_text(store):
    uid, h = _account({"monthly_income": 12_000_000, "goal_kind": "khac",
                       "goal_text": "Quà cưới bạn thân"})
    item = _goal_item(_plan(uid, h))
    assert item["fund"]["name"] == "Quỹ Quà cưới bạn thân"
    assert item["fund"]["target"] is None and item["fund"]["deadline"] is None
    assert "đặt số tiền và hạn" in item["reason"]


def test_api_typed_goal_keeps_planner_card(store):
    uid, h = _account({"monthly_income": 12_000_000, "goal_kind": "du_lich",
                       "goal_amount": 5_000_000, "goal_months": 6})
    item = _goal_item(_plan(uid, h, {"goal": "Để dành 3tr mua xe đạp"}))
    assert item["fund"]["name"] != "Quỹ Du lịch" and item["fund"]["target"] != 5_000_000


def test_api_runs_short_daily_allowance_not_capped_message(store):
    uid, h = _account({"monthly_income": 12_000_000, "daily_spend": 150_000,
                       "runs_short": "often"})
    plan = _plan(uid, h)
    daily = next(r for r in plan["rules"] if r["type"] == "daily_allowance")
    assert daily["amount"] > 0
    assert "bạn muốn vượt" not in plan["summary"]


def test_apply_profile_goal_reachable_vs_short():
    from app.models import Fund, FundPlanItem, Plan
    def plan(alloc: float) -> Plan:
        return Plan(summary="", expected_monthly_income=10_000_000,
                    funds=[FundPlanItem(fund=Fund(id="muc-tieu", name="x", type=FundType.GOAL),
                                        reason="r")],
                    rules=[OnIncomeSplit(allocations={"muc-tieu": alloc})])
    spec = ProfileSpec(goal_kind="cong_nghe", goal_amount=6_000_000, goal_months=6)
    ok = apply_profile_goal(plan(0.1), spec, TODAY).funds[0]
    assert ok.fund.name == "Quỹ Đồ công nghệ" and "kịp hạn" in ok.reason
    short = apply_profile_goal(plan(0.05), spec, TODAY).funds[0]
    assert "cần khoảng 1tr/tháng" in short.reason
    untouched = plan(0.1)
    assert apply_profile_goal(untouched, ProfileSpec(), TODAY).funds[0].reason == "r"
    assert add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
