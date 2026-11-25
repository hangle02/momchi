"""Analyzer: phân tích lịch sử giao dịch (deterministic, có test).

- analyze.py      analyze(transactions, today) -> Analysis; chi bất thường; insight
- categorize.py   phân loại (routing.classify + lô LLM cho giao dịch lạ)
- income.py       thu nhập theo tháng, regular/variable, dự báo 30 ngày kèm certainty
- recurring.py    khoản định kỳ hằng tháng
- receivables.py  khoản trả hộ nhóm → khoản phải thu
- patterns.py ✅  nhịp chi (đi chợ theo tuần), chu kỳ mua đồ dùng cá nhân, nhắc mua + ngày sale
"""

from app.analyzer.analyze import analyze, label_transactions

__all__ = ["analyze", "label_transactions"]
