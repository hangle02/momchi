"""Kiểm tra câu chữ và ước tính chi phí của eval."""

from evals.checks import misleading_amounts
from evals.run import PLAN_TOOL, R, demo_session_usd


def test_misleading_amounts():
    assert misleading_amounts("Quỹ sẽ có 1.442 triệu")
    assert not misleading_amounts("1,4tr và 1.442.000 đ và 3 triệu")


def test_session_cost_needs_every_part_and_ignores_cached_plans():
    labels = {PLAN_TOOL: {"usd": 0.002}, R.TOOL_NAME: {"usd": 0.001}, "chat": {"usd": 0.002}}
    # chat: 5 case × 2 lượt = 10 tin → 0.0002/tin
    results = {"plan": [{"source": "llm"}, {"source": "llm"}, {"source": "cache"}],
               "rescue": [{}] * 5, "chat": [{"turns": [{}, {}]}] * 5}
    assert demo_session_usd(labels, results) == 0.0022
    assert demo_session_usd(labels, results | {"chat": []}) is None
