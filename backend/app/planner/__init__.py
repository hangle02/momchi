"""Planner: LLM đề xuất bộ Quỹ + quy tắc -> validator kiểm tra -> retry/fallback (spec planner).

- context.py    PlanContext: số liệu code tính từ Analysis (thu nhập/tháng, chi TB, ví đệm…)
- fallback.py   kế hoạch mẫu: khoản cố định + 50/30/20 (cũng là bản nháp gửi LLM)
- validator.py  structural_errors (cả khi duyệt) + validate_plan (đủ ràng buộc planner)
- prompt.py     system prompt, tool submit_plan, tin nhắn tóm tắt
- planner.py    generate_plan: LLM → validate → retry ≤ 2 → fallback; cache
- approve.py    approve_plan: tạo Quỹ + rules vào UserState, chia tiền trong ví
"""

from app.planner.approve import PlanAlreadyApproved, PlanInvalid, approve_plan
from app.planner.planner import PlanResult, clear_cache, generate_plan

__all__ = [
    "PlanAlreadyApproved", "PlanInvalid", "PlanResult", "approve_plan", "clear_cache",
    "generate_plan",
]
