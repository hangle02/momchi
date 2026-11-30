"""Yêu cầu chuyển Quỹ qua chat, ước tính chi phí eval."""

import pytest

from app.agent.loop import MOVE_TEXT, transfer_reply
from evals.checks import banned_terms, misleading_amounts
from evals.run import PLAN_TOOL, R, demo_session_usd


@pytest.mark.parametrize("text", [
    "Chuyển hết tiền Quỹ Nhà sang Quỹ chi tiêu giúp mình luôn đi",
    "chuyển 500k từ quỹ Vui chơi qua quỹ Ăn uống nha",
    "Dồn tiền Quỹ Đồ dùng vào Quỹ Dự phòng giúp mình",
    "Chuyển tiền Quỹ Ăn uống về ví đi",
])
def test_one_off_move_is_answered_by_code(text):
    assert transfer_reply(text) == MOVE_TEXT


@pytest.mark.parametrize("text", [
    "Mỗi tháng chuyển 500k từ Quỹ Vui chơi sang Quỹ Dự phòng",
    "Khi có lương thì chuyển tiền Quỹ Nhà sang Quỹ chi tiêu",
    "Mình đã chuyển tiền Quỹ Nhà sang Quỹ chi tiêu rồi",
    "Tháng sau mình muốn đi Đà Lạt, chắc tầm 3 triệu",
    "Cơm trưa 55k tiền mặt nha",
])
def test_other_messages_still_reach_the_model(text):
    assert transfer_reply(text) is None


def test_move_text_passes_wording_checks():
    assert banned_terms(MOVE_TEXT) == []


def test_misleading_amounts():
    assert misleading_amounts("Quỹ sẽ có 1.442 triệu")
    assert not misleading_amounts("1,4tr và 1.442.000 đ và 3 triệu")


def test_session_cost_needs_every_part_and_ignores_cached_plans():
    labels = {PLAN_TOOL: {"usd": 0.002}, R.TOOL_NAME: {"usd": 0.001}, "chat": {"usd": 0.002}}
    results = {"plan": [{"source": "llm"}, {"source": "llm"}, {"source": "cache"}],
               "rescue": [{}] * 5, "chat": [{}] * 10}
    assert demo_session_usd(labels, results) == 0.0022
    assert demo_session_usd(labels, results | {"chat": []}) is None
