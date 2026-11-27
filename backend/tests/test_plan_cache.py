"""Kế hoạch LLM đã lưu cho persona demo (data/plan_cache): chỉ dùng khi còn qua validator."""

import json
from datetime import date

import pytest
from conftest import REAL_PLAN_CACHE_DIR

from app.analyzer import analyze
from app.llm.client import MockLLM
from app.models import Direction, PaymentChannel
from app.planner import planner
from app.planner.context import build_context
from app.planner.fallback import fallback_plan
from app.rules.routing import suggest_wallet_float
from app.store.personas import persona_transactions

TODAY = date(2026, 11, 2)


@pytest.fixture(autouse=True)
def _fresh():
    planner.clear_cache()
    yield
    planner.clear_cache()


def _inputs(persona: str):
    """Như route POST /plan: ví đệm chỉ khi có lịch sử ví liên kết."""
    txs = [t for t in persona_transactions(persona) if t.date <= TODAY]
    linked = any(t.direction == Direction.OUT and t.channel == PaymentChannel.LINKED for t in txs)
    return analyze(txs, TODAY, llm=MockLLM()), suggest_wallet_float(txs) if linked else None


def _save_valid(persona: str):
    analysis, wf = _inputs(persona)
    plan = fallback_plan(build_context(analysis, TODAY, None, wf))  # hợp lệ theo validator
    plan = plan.model_copy(update={"summary": "Kế hoạch đã lưu"})
    planner.save_plan(persona, plan, TODAY, wf, "test-model")
    return analysis, wf


def test_saved_plan_served_without_llm():
    analysis, wf = _save_valid("vanphong")
    llm = MockLLM()
    res = planner.generate_plan(analysis, TODAY, None, wf, persona="vanphong", llm=llm)
    assert res.source == "cache" and res.plan.summary == "Kế hoạch đã lưu"
    assert llm.calls == []


@pytest.mark.parametrize("change", ["goal", "day", "wallet_float"])
def test_saved_plan_not_used_when_context_differs(change):
    analysis, wf = _save_valid("vanphong")
    kw = {"goal": None, "today": TODAY, "wallet_float": wf}
    if change == "goal":
        kw["goal"] = "Để dành 3 triệu đi Đà Lạt"
    elif change == "day":
        kw["today"] = date(2026, 11, 3)
    else:
        kw["wallet_float"] = (wf or 0) + 50_000
    res = planner.generate_plan(analysis, kw["today"], kw["goal"], kw["wallet_float"],
                                persona="vanphong", llm=MockLLM())
    assert res.source == "fallback"


def test_saved_plan_rejected_when_invalid():
    analysis, wf = _save_valid("vanphong")
    path = planner.PLAN_CACHE_DIR / "vanphong.json"
    saved = json.loads(path.read_text("utf-8"))
    saved["plan"]["funds"] = saved["plan"]["funds"][:1]  # thiếu Quỹ Dự phòng → validator chặn
    path.write_text(json.dumps(saved), "utf-8")
    res = planner.generate_plan(analysis, TODAY, None, wf, persona="vanphong", llm=MockLLM())
    assert res.source == "fallback"


@pytest.mark.parametrize("path", sorted(REAL_PLAN_CACHE_DIR.glob("*.json")), ids=lambda p: p.stem)
def test_committed_plan_cache_still_valid(path, monkeypatch):
    """Đổi analyzer/planner/validator làm kế hoạch đã lưu hết hợp lệ → chạy lại
    `uv run python -m evals.run --parts plan --write-plan-cache --yes` (Bedrock, tốn tiền)."""
    monkeypatch.setattr(planner, "PLAN_CACHE_DIR", REAL_PLAN_CACHE_DIR)
    saved = json.loads(path.read_text("utf-8"))
    analysis, wf = _inputs(saved["persona"])
    ctx = build_context(analysis, TODAY, None, wf)
    assert planner.load_saved_plan(saved["persona"], ctx, TODAY, None, wf) is not None, (
        f"{path.name} không còn qua validator: chạy lại evals.run --write-plan-cache")
