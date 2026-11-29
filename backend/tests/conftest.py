"""Fixture dùng chung cho mọi test."""

import pytest

from app.planner import planner

REAL_PLAN_CACHE_DIR = planner.PLAN_CACHE_DIR


@pytest.fixture(autouse=True)
def _isolated_plan_cache(tmp_path, monkeypatch):
    """Không đọc kế hoạch LLM đã lưu trong data/plan_cache: test planner/API mặc định vẫn ra
    kế hoạch mẫu (fallback) như cũ. Test riêng của plan cache tự đặt lại thư mục."""
    monkeypatch.setattr(planner, "PLAN_CACHE_DIR", tmp_path / "plan_cache")
