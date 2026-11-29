"""Quỹ Nhà & Hóa đơn được bù tới đúng tiền nhà + hóa đơn dự đoán của một tháng, không chia %.

Trước đây Quỹ Nhà của An nhận 54% mỗi khoản tiền về và cả 54% phần dư lúc duyệt kế hoạch
(1.442k ngày 2/11) dù lương 5/11 đã đủ lo tiền nhà 6/11, nên Quỹ còn dư ~2,5tr sau khi trả
hết hóa đơn. Giờ mỗi lần lương về Quỹ Nhà chỉ được bù cho đủ 8,2tr (tháng hóa đơn cao nhất 8.132k,
làm tròn lên 100k), phần còn lại chia cho các Quỹ khác.
"""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.models import OnIncomeSplit, Plan
from app.planner.planner import _fill_bills
from app.planner.validator import validate_plan
from app.rules.engine import FULL_AUTO
from tests.test_planner import _ctx

client = TestClient(app)
U = "/api/users/vanphong"
FILL = 8_200_000


def _split(plan: dict) -> dict:
    return next(r for r in plan["rules"] if r["type"] == "on_income_split")


def _total(state: dict) -> int:
    return state["wallet_balance"] + sum(f["balance"] for f in state["funds"])


def _record(h: dict, day: str, amount: int, direction: str, merchant: str,
            fund_id: str | None = None) -> dict:
    assert client.post(f"{U}/clock", headers=h, json={"date": day}).status_code == 200
    body = {"amount": amount, "direction": direction, "merchant": merchant}
    if fund_id:
        body["fund_id"] = fund_id
    r = client.post(f"{U}/transactions", headers=h, json=body)
    assert r.status_code == 200, r.text
    return r.json()["state"]


def test_bills_fund_tops_up_to_forecast_and_never_piles_up():
    h = {"X-Demo-Session": str(uuid.uuid4())}
    plan = client.post(f"{U}/plan", headers=h, json={}).json()
    assert _split(plan)["fill_to"].get("nha") == FILL
    assert "nha" not in _split(plan)["allocations"]
    r = client.post(f"{U}/plan/approve", headers=h,
                    json={"plan": plan, "autonomy": FULL_AUTO.model_dump(mode="json")})
    assert r.status_code == 200, r.text
    state = r.json()
    nha = lambda s: next(f["balance"] for f in s["funds"] if f["id"] == "nha")  # noqa: E731
    # 2/11: lương 5/11 về trước hạn 6/11 → không giữ trước, phần dư không chia cho Quỹ Nhà.
    assert nha(state) == 0
    total = _total(state)

    state = _record(h, "2026-11-05", 15_000_000, "in", "Cty TNHH ABC")
    assert nha(state) == FILL
    total += 15_000_000
    assert _total(state) == total  # bảo toàn tiền

    bills = [("2026-11-06", 4_500_000, "Chủ nhà anh Tuấn"), ("2026-11-06", 2_000_000, "Mẹ"),
             ("2026-11-12", 527_000, "EVN HCMC"), ("2026-11-14", 220_000, "FPT Telecom"),
             ("2026-12-01", 500_000, "California Fitness")]
    for day, amount, merchant in bills:
        state = _record(h, day, amount, "out", merchant, fund_id="nha")
        total -= amount
    left = FILL - sum(a for _, a, _ in bills)
    assert nha(state) == left > 0

    # Lương tháng sau: chỉ bù phần thiếu, Quỹ Nhà lại đúng 8,2tr (trước đây: dư + 54% × 15tr).
    state = _record(h, "2026-12-05", 15_000_000, "in", "Cty TNHH ABC")
    assert nha(state) == FILL
    assert _total(state) == total + 15_000_000


def test_llm_plan_with_bills_percent_is_converted_to_fill():
    """LLM vẫn chia % cho Quỹ Nhà: code bỏ % đó, đặt mức bù và nâng tỉ lệ các Quỹ khác để mỗi
    Quỹ nhận gần đúng số tiền LLM định; kế hoạch vẫn hợp lệ."""
    ctx = _ctx("vanphong")
    from app.planner.fallback import fallback_plan
    base = fallback_plan(ctx)
    old = base.model_copy(deep=True)
    split = next(r for r in old.rules if isinstance(r, OnIncomeSplit))
    # Kiểu cũ: Nhà 54%, các Quỹ khác là tỉ lệ của cả thu nhập.
    others = {fid: round(r * (ctx.income - FILL) / ctx.income, 4)
              for fid, r in split.allocations.items()}
    split.allocations = {"nha": 0.54, **others}
    split.fill_to = {}
    new = _fill_bills(Plan.model_validate(old.model_dump()), ctx)
    s = next(r for r in new.rules if isinstance(r, OnIncomeSplit))
    assert s.fill_to == {"nha": FILL}
    assert "nha" not in s.allocations
    old_total = 0.54 + sum(others.values())
    assert abs(sum(s.allocations.values()) - old_total) < 1e-6  # vẫn chia hết như kế hoạch cũ
    total = sum(others.values())
    for fid, r in others.items():  # tỉ lệ giữa các Quỹ khác giữ nguyên
        assert abs(s.allocations[fid] / sum(s.allocations.values()) - r / total) < 1e-3
    assert validate_plan(new, ctx) == []


def test_fill_bills_keeps_new_style_plan_unchanged():
    ctx = _ctx("vanphong")
    from app.planner.fallback import fallback_plan
    plan = fallback_plan(ctx)
    assert _fill_bills(plan, ctx).rules == plan.rules


def test_fill_bills_does_not_hide_overfull_split():
    """Tổng tỉ lệ > 1 là lỗi của LLM: không nâng tỉ lệ, validator vẫn báo để LLM sửa."""
    ctx = _ctx("vanphong")
    from app.planner.fallback import fallback_plan
    plan = fallback_plan(ctx).model_copy(deep=True)
    split = next(r for r in plan.rules if isinstance(r, OnIncomeSplit))
    split.allocations = {**split.allocations, "nha": 0.5, "an-uong": 0.9}
    out = _fill_bills(plan, ctx)
    assert any("tổng allocations" in e for e in validate_plan(out, ctx))


def test_converted_plan_rewrites_bills_reason():
    ctx = _ctx("vanphong")
    from app.planner.fallback import fallback_plan
    old = fallback_plan(ctx).model_copy(deep=True)
    split = next(r for r in old.rules if isinstance(r, OnIncomeSplit))
    split.allocations = {"nha": 0.54, **{k: v * 0.46 for k, v in split.allocations.items()}}
    split.fill_to = {}
    old.funds[0].reason = "Quỹ này nhận 54% mỗi khoản tiền về để luôn đủ trước hạn."
    new = _fill_bills(old, ctx)
    reason = next(i.reason for i in new.funds if i.fund.id == "nha")
    assert "54%" not in reason and "8,2tr" in reason


def test_bills_target_matches_fill():
    ctx = _ctx("vanphong")
    from app.planner.fallback import fallback_plan
    plan = fallback_plan(ctx).model_copy(deep=True)
    plan.funds[0].fund.target = 8_100_000  # kế hoạch cũ / LLM đặt mục tiêu khác mức bù
    out = _fill_bills(plan, ctx)
    assert next(i.fund.target for i in out.funds if i.fund.id == "nha") == FILL


def test_bills_peak_is_capped_against_double_payment_month():
    """Một tháng lỡ trả 2 kỳ tiền nhà không được đẩy mức bù lên gấp rưỡi."""
    from dataclasses import replace

    from app.models import Category
    from app.planner.fallback import bills_forecast, bills_monthly
    ctx = _ctx("vanphong")
    cats = [Category.HOUSING, Category.BILLS, Category.SUBSCRIPTION, Category.HEALTH,
            Category.TRANSFER]
    months = list(ctx.spend_months)
    months[-1] = {**months[-1], Category.HOUSING: months[-1].get(Category.HOUSING, 0) + 4_500_000}
    spiky = replace(ctx, spend_months=tuple(months))
    assert bills_forecast(spiky, cats) <= round(bills_monthly(spiky, cats) * 1.15) + 100_000


def test_low_income_plan_still_valid():
    """Thu nhập ≈ tiền trọ + hóa đơn: kế hoạch mẫu vẫn hợp lệ, tiền ăn không bị cắt về 1%."""
    from dataclasses import replace

    from app.planner.fallback import fallback_plan
    from app.planner.validator import validate_plan
    ctx = replace(_ctx("sinhvien"), income=3_800_000)
    plan = fallback_plan(ctx)
    assert validate_plan(plan, ctx) == []
    split = next(r for r in plan.rules if isinstance(r, OnIncomeSplit))
    assert split.allocations.get("chi-tieu", 0) >= split.allocations.get("do-dung", 0)


def test_variable_income_essentials_first_by_category_not_id():
    """Kế hoạch LLM kiểu cũ đặt id khác ('an-uong-di-lai'): vẫn bù tiền ăn trước Quỹ Nhà."""
    from app.planner.fallback import fallback_plan
    from app.rules.engine import split_income
    ctx = _ctx("sinhvien")
    raw = fallback_plan(ctx).model_dump(mode="json")
    for item in raw["funds"]:
        if item["fund"]["id"] == "chi-tieu":
            item["fund"]["id"] = "an-uong-di-lai"
    for r in raw["rules"]:
        for key in ("fund_id", "from_fund", "top_up_from"):
            if r.get(key) == "chi-tieu":
                r[key] = "an-uong-di-lai"
        if r["type"] == "on_income_split":
            alloc = {("an-uong-di-lai" if k == "chi-tieu" else k): v
                     for k, v in r["allocations"].items()}
            r["allocations"] = {"nha": 0.45, **{k: v * 0.55 for k, v in alloc.items()}}
            r["fill_to"] = {}
    out = _fill_bills(Plan.model_validate(raw), ctx)
    s = next(r for r in out.rules if isinstance(r, OnIncomeSplit))
    assert list(s.fill_to)[0] == "an-uong-di-lai" and "nha" in s.fill_to
    got = split_income(1_500_000, s, {}, lambda _f: True)
    assert got.get("an-uong-di-lai", 0) >= 1_000_000  # khoản về nhỏ không vào hết Quỹ Nhà
