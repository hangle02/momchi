"""Cất tiền thừa trong ví (`sweep_leftover`) mặc định vào cuối tháng cho mọi kế hoạch mới.

Người dùng không chi đều theo ngày: hôm chi nhiều, hôm chi ít. Quét ví mỗi tối thì tiền chưa tiêu
hôm nay (VD hạn mức ngày còn dư) bị cất đi, mai chi nhiều lại thiếu. Code (không phải LLM) đặt
`period = "monthly"` sau validator, cho kế hoạch LLM, bản mẫu lẫn plan_cache (schema planner vẫn chỉ
cho daily/weekly nên plan cache và cassette eval không phải ghi lại). Câu "dư/thừa cuối ngày" trong
lời giải thích được sửa theo.

Người dùng đổi chu kỳ trên thẻ quy tắc (màn Kế hoạch) hoặc qua chat: chính sách chỉ chạy lúc lập kế
hoạch, không đụng quy tắc đã duyệt. Thuần, idempotent, không di chuyển tiền.
"""

from __future__ import annotations

import re

from app.models import Plan, SweepLeftover

DEFAULT_SWEEP_PERIOD = "monthly"
_DAILY_RE = re.compile(r"\b(dư|thừa) cuối ngày")


def _text(s: str) -> str:
    return _DAILY_RE.sub(r"\1 cuối tháng", s)


def apply_sweep_period(plan: Plan) -> Plan:
    rules = [r.model_copy(update={"period": DEFAULT_SWEEP_PERIOD})
             if isinstance(r, SweepLeftover) and r.period != DEFAULT_SWEEP_PERIOD else r
             for r in plan.rules]
    if not any(isinstance(r, SweepLeftover) for r in rules):
        return plan.model_copy(update={"rules": rules})
    funds = [i.model_copy(update={"reason": _text(i.reason)}) for i in plan.funds]
    return plan.model_copy(update={"rules": rules, "funds": funds,
                                   "summary": _text(plan.summary)})
