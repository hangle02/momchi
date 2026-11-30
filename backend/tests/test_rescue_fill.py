"""Cần tiền gấp ứng Quỹ Nhà khi Quỹ Nhà được bù tới mức (fill_to, không %): không được đưa ra
phương án "trả ngay" mà biết trước Quỹ Nhà sẽ thiếu tiền hóa đơn; câu chữ không nói "0%"."""

from __future__ import annotations

import app.rules.rescue as R
from app.models import OnIncomeSplit
from tests.test_rescue import inputs

NEW_SPLIT = OnIncomeSplit(
    min_income=200_000,
    allocations={"do-dung": 0.0545, "chi-tieu": 0.7272, "vui-choi": 0.1272, "du-phong": 0.0909},
    fill_to={"chi-tieu": 1_320_000, "nha": 3_400_000, "do-dung": 306_000},
)


def _sinhvien(mom: int):
    state, an, daily, day, sc = inputs("sinhvien")
    rules = [NEW_SPLIT if r.type == "on_income_split" else r for r in state.rules]
    state = state.model_copy(update={"rules": rules})
    inc = [i.model_copy(update={"amount": mom}) if i.amount == 4_500_000 else i
           for i in an.upcoming_income]
    return state, an.model_copy(update={"upcoming_income": inc}), daily, day, sc


def test_no_pay_now_plan_that_leaves_rent_short():
    """Mẹ chỉ chuyển 3,5tr: bù Chi tiêu trước rồi mới tới Quỹ Nhà, không đủ trọ 5/11 nếu ứng
    nhiều. Phương án phải ứng ít lại (lớp 2), không 'trả ngay' kèm rủi ro thiếu tiền trọ."""
    state, an, daily, day, sc = _sinhvien(3_500_000)
    plan = R.plan_rescue(state, an, 1_500_000, sc["reason"], True, day, daily_by_category=daily)
    assert not any("Quỹ Nhà" in r and "thiếu" in r for r in plan.risks), plan.risks
    if plan.pay_now:
        assert plan.risks == []


def test_split_note_mentions_fill_not_zero_percent():
    state, an, daily, day, sc = _sinhvien(4_500_000)
    plan = R.plan_rescue(state, an, 1_500_000, sc["reason"], True, day, daily_by_category=daily)
    assert plan.advances and plan.advances[0].from_fund == "nha"
    temp = NEW_SPLIT.model_copy(update={
        "allocations": {**NEW_SPLIT.allocations, "nha": 0.2}, "expires_on": day})
    note = R._split_note(plan.model_copy(update={"income_split": temp}), state)
    assert "thay vì 0%" not in note
    assert "ngoài phần bù cho đủ 3,4tr" in note and "20%" in note
