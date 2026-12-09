"""Fixture dùng chung cho mọi test."""

import os

# Test luôn chạy LLM giả lập, kể cả khi backend/.env đặt LLM_PROVIDER=gemini/bedrock để chạy app:
# biến môi trường đè lên .env (pydantic-settings), và phải đặt trước lần đầu get_settings().
os.environ["LLM_PROVIDER"] = "mock"

import pytest  # noqa: E402

from app.planner import planner

REAL_PLAN_CACHE_DIR = planner.PLAN_CACHE_DIR


@pytest.fixture(autouse=True)
def _default_llm_time_budget(monkeypatch):
    """backend/.env có thể đặt LLM_TIME_BUDGET_S (model local chậm): test dùng mặc định của code
    (planner 20s, chat TOTAL_BUDGET_S). Test riêng của setting tự monkeypatch lại."""
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "llm_time_budget_s", None)


@pytest.fixture(autouse=True)
def _isolated_plan_cache(tmp_path, monkeypatch):
    """Không đọc kế hoạch LLM đã lưu trong data/plan_cache: test planner/API mặc định vẫn ra
    kế hoạch mẫu (fallback) như cũ. Test riêng của plan cache tự đặt lại thư mục."""
    monkeypatch.setattr(planner, "PLAN_CACHE_DIR", tmp_path / "plan_cache")
