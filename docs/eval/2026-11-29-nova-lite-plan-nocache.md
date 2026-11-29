# Eval LLM — apac.amazon.nova-lite-v1:0

- Thời điểm: 2026-11-29T10:49:57
- Tổng lượt gọi: 25 · chi phí: $0.0187
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.001

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| classify_transactions | 1 | 0.0 | 4e-05 | 494 | 32 | 376 | 0 | 0 |
| submit_plan | 24 | 0.0187 | 0.00078 | 156309 | 36650 | 28206 | 1294 | 0 |

## plan

```json
{
 "runs": 18,
 "llm_pass_rate": 1.0,
 "mean_attempts_when_pass": 1.33,
 "p95_latency_s": 14.52,
 "over_latency_limit": 0,
 "with_banned": 0,
 "with_ungrounded": 0
}
```
