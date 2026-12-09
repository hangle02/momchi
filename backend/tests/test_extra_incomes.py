"""Nhiều nguồn thu hằng tháng (ProfileSpec.extra_incomes): VD lương ngày 10 + bố mẹ gửi ngày 1.

Nguồn chính vẫn là monthly_income / income_day / income_kind; mỗi nguồn thêm là một khoản chuyển
khoản về đều đúng ngày mỗi tháng. Không có nguồn thêm thì mọi thứ y như trước (băm cố định)."""

import hashlib
import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import identity
from app.analyzer import analyze
from app.api import auth_routes, routes
from app.main import app
from app.models import Direction, ExtraIncome, OnIncomeSplit, ProfileSpec, Transaction
from app.planner.context import build_context
from app.planner.fallback import MIN_INCOME_REGULAR, fallback_plan
from app.rules.engine import run_day
from app.store.memory import MemoryStore
from app.store.synth import (
    _bio,
    account_history,
    custom_persona,
    decode_profile_id,
    encode_profile_id,
)

client = TestClient(app)
TODAY = date(2026, 11, 27)
END = TODAY - timedelta(days=1)
PASSWORD = "matkhau-dai-123"

SALARY_PLUS_PARENTS = {"monthly_income": 10_000_000, "income_day": 10,
                       "extra_incomes": [{"kind": "gia_dinh", "amount": 2_000_000, "day": 1}]}


def _digest(txs) -> str:
    rows = [t if isinstance(t, dict) else t.model_dump(mode="json") for t in txs]
    return hashlib.sha256("|".join(
        f"{t['id']},{t['date']},{t['amount']},{t['merchant']},{t['category']},{t['channel']},"
        f"{t['direction']}" for t in rows).encode()).hexdigest()[:16]


# ---------- Model ----------


def test_old_payload_without_field_is_valid():
    s = ProfileSpec.model_validate({"monthly_income": 9_000_000})
    assert s.extra_incomes == []
    assert ProfileSpec.model_validate_json('{"seed": 3}').extra_incomes == []


def test_extra_income_normalisation():
    e = ExtraIncome(kind="khac", label="  Tiền   lãi  ", amount=1_234_567, day=28)
    assert (e.label, e.amount, e.day) == ("Tiền lãi", 1_234_000, 28)
    assert e.display_name == "Tiền lãi"
    assert ExtraIncome(kind="khac", label="   ", amount=200_000, day=1).label is None
    assert ExtraIncome(kind="khac", amount=200_000, day=1).display_name == "Khoản khác"
    # Nhãn chỉ có nghĩa với "khac"
    g = ExtraIncome(kind="gia_dinh", label="Mẹ", amount=2_000_000, day=1)
    assert g.label is None and g.display_name == "Bố mẹ gửi"
    assert ExtraIncome(kind="lam_them", amount=100_000, day=1).display_name == "Làm thêm"
    assert ExtraIncome(kind="cho_thue", amount=100_000_000, day=1).display_name == "Cho thuê"


@pytest.mark.parametrize("bad", [
    {"kind": "luong", "amount": 1_000_000, "day": 1},
    {"kind": "khac", "amount": 99_999, "day": 1},
    {"kind": "khac", "amount": 100_000_001, "day": 1},
    {"kind": "khac", "amount": 1_000_000, "day": 0},
    {"kind": "khac", "amount": 1_000_000, "day": 29},
    {"kind": "khac", "amount": 1_000_000, "day": 1, "label": "x" * 31},
    {"amount": 1_000_000, "day": 1},  # thiếu loại
    {"kind": "khac", "amount": 1_000_000},  # thiếu ngày
])
def test_extra_income_validation(bad):
    with pytest.raises(ValidationError):
        ExtraIncome(**bad)


def test_label_trimmed_before_length_check_and_dropped_for_other_kinds():
    # 25 + "      " + 1 ký tự: gọn lại còn 27 ký tự, vẫn hợp lệ
    e = ExtraIncome(kind="khac", label="a" * 25 + "      b", amount=200_000, day=1)
    assert e.label == "a" * 25 + " b"
    # Nhãn thừa ở loại khác "khac" bị bỏ, không làm hỏng cả hồ sơ
    g = ExtraIncome(kind="gia_dinh", label="x" * 31, amount=200_000, day=1)
    assert g.label is None


def test_max_three_extra_incomes():
    item = {"kind": "lam_them", "amount": 500_000, "day": 5}
    assert len(ProfileSpec(extra_incomes=[item] * 3).extra_incomes) == 3
    with pytest.raises(ValidationError):
        ProfileSpec(extra_incomes=[item] * 4)


# ---------- Nền ước tính (tài khoản thật) ----------


@pytest.mark.parametrize("kw,digest", [
    # Băm lấy từ synth.py trước khi có nguồn thu thêm (cùng băm ở test_profile_followup).
    ({"seed": 7}, "18e6d98a04f44254"),
    ({"seed": 7, "cooks": True}, "e64582d06dff3173"),
    ({"seed": 7, "income_kind": "variable"}, "2bc2661d1c6b3663"),  # 1 khoản chính
])
def test_account_history_without_extras_identical(kw, digest):
    assert _digest(account_history(ProfileSpec(**kw), END)) == digest
    assert _digest(account_history(ProfileSpec(**kw, extra_incomes=[]), END)) == digest


def test_account_history_has_each_extra_monthly_on_its_day():
    spec = ProfileSpec(seed=7, **{**SALARY_PLUS_PARENTS, "extra_incomes": [
        {"kind": "gia_dinh", "amount": 2_000_000, "day": 1},
        {"kind": "lam_them", "amount": 1_500_000, "day": 28},
        {"kind": "khac", "label": "Tiền lãi", "amount": 300_000, "day": 15},
    ]})
    txs = account_history(spec, END)
    by_merchant: dict[str, list[Transaction]] = {}
    for t in txs:
        if t.direction == Direction.IN:
            by_merchant.setdefault(t.merchant, []).append(t)
    parents, side, other = by_merchant["Gia đình"], by_merchant["Làm thêm"], by_merchant["Tiền lãi"]
    assert len(parents) == 7 and {t.date.day for t in parents} == {1}  # 5–11/2026
    assert len(side) == 6 and {t.date.day for t in side} == {28}  # 28/11 chưa tới
    assert len(other) == 7 and {t.date.day for t in other} == {15}
    for items, amount in ((parents, 2_000_000), (side, 1_500_000), (other, 300_000)):
        assert {t.amount for t in items} == {amount}
        assert {(t.category, t.channel) for t in items} == {("thu_nhap", "transfer")}
    # Phần còn lại (lương, chi tiêu…) không đổi: nguồn thu thêm không dùng số ngẫu nhiên.
    base = account_history(ProfileSpec(seed=7, monthly_income=10_000_000, income_day=10), END)
    rest = [(t.date, t.amount, t.merchant) for t in txs
            if t.merchant not in ("Gia đình", "Làm thêm", "Tiền lãi")]
    assert rest == [(t.date, t.amount, t.merchant) for t in base]


def test_account_history_day_28_in_february():
    spec = ProfileSpec(seed=1, extra_incomes=[{"kind": "cho_thue", "amount": 3_000_000,
                                               "day": 28}])
    txs = [t for t in account_history(spec, date(2027, 3, 10)) if t.merchant == "Tiền cho thuê"]
    assert [t.date for t in txs] == [date(2026, 9, 28), date(2026, 10, 28), date(2026, 11, 28),
                                     date(2026, 12, 28), date(2027, 1, 28), date(2027, 2, 28)]


def test_same_kind_twice_gets_distinct_senders():
    """Hai nguồn cùng loại vẫn là hai khoản định kỳ riêng (analyzer nhận theo người gửi)."""
    spec = ProfileSpec(seed=2, extra_incomes=[
        {"kind": "lam_them", "amount": 1_000_000, "day": 5},
        {"kind": "lam_them", "amount": 800_000, "day": 20},
        {"kind": "khac", "label": "Lương", "amount": 2_000_000, "day": 15}])
    names = {t.merchant for t in account_history(spec, END) if t.direction == Direction.IN}
    assert {"Lương", "Làm thêm", "Việc làm thêm", "Lương 2"} <= names
    a = analyze(account_history(spec, END), TODAY, allow_llm=False)
    sources = {f.source for f in a.upcoming_income if f.certainty == 1.0}
    assert {"Lương", "Làm thêm", "Việc làm thêm", "Lương 2"} <= sources


# ---------- Hồ sơ khách (mã u_…) ----------

# Mã + băm lịch sử lấy từ synth.py trước khi có nguồn thu thêm.
OLD_IDS = {
    "u_f10000_5_3000_5_1_120_3000_7": "5bd2420ab1e76c0e",
    "u_v10000_5_3000_5_82_120_3000_123": "afb584d4c38d9e45",
    "u_l25500_28_0_5_1_120_0_0": "b634a5fb0ee5a2ef",
}


@pytest.mark.parametrize("pid,digest", OLD_IDS.items())
def test_old_guest_ids_unchanged(pid, digest):
    spec = decode_profile_id(pid)
    assert spec.extra_incomes == []
    assert encode_profile_id(spec) == pid
    p = custom_persona(pid)
    assert _digest(p["transactions"]) == digest
    assert " + " not in p["bio"]


def test_guest_id_round_trip_with_extras():
    spec = ProfileSpec(seed=11, extra_incomes=[
        {"kind": "gia_dinh", "amount": 2_000_000, "day": 1},
        {"kind": "lam_them", "amount": 1_500_000, "day": 15},
        {"kind": "khac", "amount": 250_000, "day": 28}])
    pid = encode_profile_id(spec)
    assert pid == "u_f10000_5_3000_5_1_120_3000_11_xg2000d1-l1500d15-k250d28"
    assert decode_profile_id(pid) == spec
    assert encode_profile_id(ProfileSpec(**{**spec.model_dump(), "extra_incomes": []})) == \
        "u_f10000_5_3000_5_1_120_3000_11"


@pytest.mark.parametrize("pid", [
    "u_f10000_5_3000_5_1_120_3000_11_x",
    "u_f10000_5_3000_5_1_120_3000_11_xg02000d1",  # số 0 đầu: không phải dạng chuẩn
    "u_f10000_5_3000_5_1_120_3000_11_xg2000d29",
    "u_f10000_5_3000_5_1_120_3000_11_xg50d1",  # dưới 100k
    "u_f10000_5_3000_5_1_120_3000_11_xz2000d1",
    "u_f10000_5_3000_5_1_120_3000_11_xg2000d1-g2000d1-g2000d1-g2000d1",  # quá 3 khoản
])
def test_bad_guest_ids_rejected(pid):
    with pytest.raises(KeyError):
        decode_profile_id(pid)


def test_guest_custom_label_cannot_be_encoded():
    spec = ProfileSpec(extra_incomes=[{"kind": "khac", "label": "Tiền lãi", "amount": 500_000,
                                       "day": 3}])
    with pytest.raises(ValueError):
        encode_profile_id(spec)
    r = client.post("/api/profiles", json={"extra_incomes": [
        {"kind": "khac", "label": "Tiền lãi", "amount": 500_000, "day": 3}]})
    assert r.status_code == 422
    assert "nguồn thu" in r.json()["detail"]


def test_guest_profile_api_with_extras():
    r = client.post("/api/profiles", json={"extra_incomes": [
        {"kind": "gia_dinh", "amount": 2_000_000, "day": 1}]})
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert pid.endswith("_xg2000d1")
    p = custom_persona(pid)
    parents = [t for t in p["transactions"] if t["merchant"] == "Gia đình"]
    assert len(parents) == 6 and {t["date"][-2:] for t in parents} == {"01"}
    assert "Bố mẹ gửi 2tr ngày 1" in p["bio"]


def _tx_key(t: dict) -> tuple:
    return tuple(sorted((k, str(v)) for k, v in t.items() if k != "id"))


def test_guest_generator_extras_on_day_and_rest_unchanged():
    base = "u_f10000_5_3000_5_1_120_3000_7"
    pid = base + "_xg2000d1-t3000d28"
    txs = custom_persona(pid)["transactions"]
    # Ngoài hai nguồn thu thêm, lịch sử y hệt mã không có "_x…" (seed theo mã gốc).
    rest = [t for t in txs if t["merchant"] not in ("Gia đình", "Tiền cho thuê")]
    assert sorted(map(_tx_key, rest)) == sorted(
        map(_tx_key, custom_persona(base)["transactions"]))
    parents = [t for t in txs if t["merchant"] == "Gia đình"]
    rent_in = [t for t in txs if t["merchant"] == "Tiền cho thuê"]
    assert [t["date"] for t in parents] == [f"2026-{m:02d}-01" for m in range(5, 11)]
    assert [t["date"] for t in rent_in] == [f"2026-{m:02d}-28" for m in range(5, 11)]
    assert {(t["amount"], t["direction"], t["channel"]) for t in parents} == {
        (2_000_000, "in", "transfer")}
    a = analyze([Transaction(**t) for t in txs], date(2026, 11, 2), allow_llm=False)
    assert all(v == 15_000_000 for k, v in a.income_by_month.items() if k <= "2026-10")
    assert a.income_type == "regular"


def test_guest_variable_main_and_parents_do_not_collide():
    """Hồ sơ khách "variable" đã dùng người gửi "Gia đình" cho nguồn chính: bố mẹ gửi thêm
    phải là người gửi khác, nếu không hai khoản cùng tháng làm hỏng nhận diện định kỳ."""
    pid = "u_v10000_5_3000_5_82_120_3000_123_xg2000d20"
    txs = custom_persona(pid)["transactions"]
    main = [t for t in txs if t["merchant"] == "Gia đình"]
    extra = [t for t in txs if t["merchant"] == "Bố mẹ"]
    assert len(main) == 6 and len(extra) == 6
    a = analyze([Transaction(**t) for t in txs], date(2026, 11, 2), allow_llm=False)
    certain = {f.source: f.date for f in a.upcoming_income if f.certainty == 1.0}
    assert certain["Gia đình"] == date(2026, 11, 5)
    assert certain["Bố mẹ"] == date(2026, 11, 20)
    assert not any(t["merchant"].endswith(" 2") for t in txs)


def test_bio_mentions_extras():
    s = ProfileSpec(extra_incomes=[{"kind": "gia_dinh", "amount": 2_000_000, "day": 1},
                                   {"kind": "khac", "label": "Tiền lãi", "amount": 500_000,
                                    "day": 3}])
    assert _bio(s).startswith(
        "Lương cố định 10tr ngày 5 + Bố mẹ gửi 2tr ngày 1 + Tiền lãi 500k ngày 3, tiền nhà")


# ---------- Analyzer / planner ----------


def _analysis(spec: ProfileSpec):
    return analyze(account_history(spec, END), TODAY, allow_llm=False)


def test_analysis_sums_sources_and_forecasts_both():
    a = _analysis(ProfileSpec(seed=7, **SALARY_PLUS_PARENTS))
    for month in ("2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"):
        assert a.income_by_month[month] == 12_000_000
    assert a.income_by_month["2026-11"] == 12_000_000  # 1/11 và 10/11 đều đã qua
    assert a.income_type == "regular"
    certain = sorted((f.date, f.amount, f.source) for f in a.upcoming_income
                     if f.certainty == 1.0)
    assert certain == [(date(2026, 12, 1), 2_000_000, "Gia đình"),
                       (date(2026, 12, 10), 10_000_000, "Lương")]
    ctx = build_context(a, TODAY, declared=True)
    # "An tâm đến" / độ phủ tính tới khoản thu GẦN NHẤT
    assert ctx.next_certain_income.date == date(2026, 12, 1)
    assert ctx.certain_income_days == (1, 10)
    assert ctx.income == 12_000_000


def test_extra_with_variable_main_is_still_certain():
    a = _analysis(ProfileSpec(seed=7, income_kind="variable", extra_incomes=[
        {"kind": "cho_thue", "amount": 3_000_000, "day": 20}]))
    rent_in = [f for f in a.upcoming_income if f.source == "Tiền cho thuê"]
    assert [(f.date, f.certainty) for f in rent_in] == [(date(2026, 12, 20), 1.0)]


def test_fallback_summary_lists_income_days_only_when_declared():
    a = _analysis(ProfileSpec(seed=7, **SALARY_PLUS_PARENTS))
    text = fallback_plan(build_context(a, TODAY, declared=True)).summary
    assert text.startswith("Thu nhập của bạn khoảng 12tr/tháng, về khoảng ngày 1 và ngày 10.")
    # Không phải tài khoản thật (persona/khách): câu cũ, một ngày
    text = fallback_plan(build_context(a, TODAY)).summary
    assert text.startswith("Thu nhập của bạn khoảng 12tr/tháng về đều khoảng ngày 1.")
    # Một nguồn: câu cũ
    one = _analysis(ProfileSpec(seed=7, monthly_income=10_000_000, income_day=10))
    text = fallback_plan(build_context(one, TODAY, declared=True)).summary
    assert text.startswith("Thu nhập của bạn khoảng 10tr/tháng về đều khoảng ngày 10.")


def test_three_income_days_sentence():
    a = _analysis(ProfileSpec(seed=7, **{**SALARY_PLUS_PARENTS, "extra_incomes": [
        {"kind": "gia_dinh", "amount": 2_000_000, "day": 1},
        {"kind": "lam_them", "amount": 1_000_000, "day": 20}]}))
    text = fallback_plan(build_context(a, TODAY, declared=True)).summary
    assert text.startswith(
        "Thu nhập của bạn khoảng 13tr/tháng, về khoảng ngày 1, ngày 10 và ngày 20.")


# ---------- API tài khoản thật ----------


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


def _total(state: dict) -> int:
    return state["wallet_balance"] + sum(f["balance"] for f in state["funds"])


def test_api_profile_rejects_four_extras(store):
    item = {"kind": "lam_them", "amount": 500_000, "day": 5}
    r = client.post("/api/auth/signup",
                    json={"username": f"u{uuid.uuid4().hex[:10]}", "password": PASSWORD})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    bad = client.put("/api/auth/me/profile", headers=h, json={"extra_incomes": [item] * 4})
    assert bad.status_code == 422


def _approved(store) -> tuple[str, dict, dict, dict]:
    uid, h = _account({**SALARY_PLUS_PARENTS, "rent": 3_000_000, "balance": 4_000_000})
    acct = store.get_account(identity.username_of(uid))
    assert [e.kind for e in acct.profile.extra_incomes] == ["gia_dinh"]
    r = client.post(f"/api/users/{uid}/plan", headers=h, json={})
    assert r.status_code == 200, r.text
    plan = r.json()
    assert abs(plan["expected_monthly_income"] - 12_000_000) <= 500_000
    assert "ngày 1" in plan["summary"] and "ngày 10" in plan["summary"]
    split = next(r for r in plan["rules"] if r["type"] == "on_income_split")
    assert split["min_income"] == MIN_INCOME_REGULAR
    before = client.get(f"/api/users/{uid}/state", headers=h).json()
    autonomy = {"per_action": {"income_split": "auto_notify", "payment_routing": "auto_notify",
                               "wallet_float": "auto_notify"},
                "max_auto_amount": 100_000_000}
    r = client.post(f"/api/users/{uid}/plan/approve", headers=h,
                    json={"plan": plan, "autonomy": autonomy})
    assert r.status_code == 200, r.text
    st = r.json()
    assert _total(st) == _total(before) == 4_000_000
    return uid, h, plan, st


def test_api_plan_and_extra_income_split_on_arrival(store):
    uid, h, _plan, st = _approved(store)
    # Bố mẹ gửi 2tr (≥ 500k): chia như lương, tổng tăng đúng 2tr
    r = client.post(f"/api/users/{uid}/transactions", headers=h,
                    json={"direction": "in", "amount": 2_000_000, "merchant": "Gia đình",
                          "note": "Bố mẹ gửi"})
    assert r.status_code == 200, r.text
    inc = r.json()
    assert any(a["action"] == "income_split" for a in inc["actions"])
    assert _total(inc["state"]) == _total(st) + 2_000_000
    assert inc["state"]["wallet_balance"] < st["wallet_balance"] + 2_000_000

    # Khoản 300k (< 500k): không chia, nằm nguyên ở ví
    r = client.post(f"/api/users/{uid}/transactions", headers=h,
                    json={"direction": "in", "amount": 300_000, "merchant": "Làm thêm"})
    assert r.status_code == 200, r.text
    small = r.json()
    assert not any(a["action"] == "income_split" for a in small["actions"])
    assert small["state"]["wallet_balance"] == inc["state"]["wallet_balance"] + 300_000
    assert _total(small["state"]) == _total(inc["state"]) + 300_000


def test_engine_run_day_on_extra_income_day(store):
    """Engine chạy trọn ngày 1/12 (ngày bố mẹ gửi): 2tr được chia theo OnIncomeSplit, 300k thì
    không; tiền được bảo toàn."""
    from app.models import UserState
    uid, _h, _plan, st = _approved(store)
    state = UserState.model_validate(st)
    split = next(r for r in state.rules if isinstance(r, OnIncomeSplit))
    day = date(2026, 12, 1)

    def tx(amount: int, tid: str) -> Transaction:
        return Transaction(id=tid, date=day, amount=amount, direction=Direction.IN,
                           merchant="Gia đình", raw_desc="Bố mẹ gửi", channel="transfer")

    big = run_day(state, day, [tx(2_000_000, "m-big")], phase="morning")
    splits = [a for a in big.actions if a.action == "income_split"]
    assert splits, big.actions
    assert big.state.wallet_balance < state.wallet_balance + 2_000_000  # đã chia vào Quỹ
    assert _total(big.state.model_dump(mode="json")) == _total(st) + 2_000_000

    small = run_day(state, day, [tx(300_000, "m-small")], phase="morning")
    assert not [a for a in small.actions if a.action == "income_split"]
    assert small.state.wallet_balance == state.wallet_balance + 300_000  # ví giữ khoản 300k
    assert _total(small.state.model_dump(mode="json")) == _total(st) + 300_000
    assert split.min_income == MIN_INCOME_REGULAR


def test_income_days_one_day_per_source():
    """Một nguồn ngày 30 lùi về 28/2 trong cửa sổ 30 ngày không bị đếm thành hai ngày."""
    from app.models import IncomeForecast
    from app.planner.context import _income_days

    def f(d: date, source: str) -> IncomeForecast:
        return IncomeForecast(date=d, amount=1_000_000, certainty=1.0, source=source)

    one = [f(date(2027, 1, 30), "Lương"), f(date(2027, 2, 28), "Lương")]
    assert _income_days(one) == (30,)
    assert _income_days([f(date(2026, 12, 1), "Gia đình"), *one]) == (1, 30)


def test_variable_account_invents_no_side_income():
    """"Thất thường" mà không khai nguồn thu thêm: nền ước tính chỉ có một khoản chính mỗi tháng
    (số tiền lên xuống quanh mức khai), không tự sinh "Thu nhập thêm" người dùng không nói."""
    spec = ProfileSpec(seed=7, income_kind="variable", monthly_income=6_000_000, income_day=27)
    incomes = [t for t in account_history(spec, END) if t.direction == Direction.IN]
    assert {t.merchant for t in incomes} == {"Thu nhập chính"}
    assert all(t.date.day == 27 for t in incomes)
    assert all(4_800_000 <= t.amount <= 7_200_000 for t in incomes)
