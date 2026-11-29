# Eval LLM — apac.amazon.nova-lite-v1:0

- Thời điểm: 2026-11-27T19:06:58
- Tổng lượt gọi: 11 · chi phí: $0.0016
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.0013

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| chat | 11 | 0.0016 | 0.00015 | 10638 | 1387 | 23481 | 4704 | 0 |

## chat

```json
{
 "cases": 6,
 "pass_rate": 1.0,
 "p95_latency_s": 3.56,
 "with_ungrounded": 0
}
```

## Cần xem lại

- **chat freelancer/cash_expense**: `{"banned": ["emoji"], "reply": "Đã ghi cơm trưa 55k tiền mặt vào Quỹ Ăn uống 🍜 để theo dõi chi tiêu. Tiền mặt nằm ngoài MoMo nên số dư các Quỹ và ví giữ nguyên."}`
