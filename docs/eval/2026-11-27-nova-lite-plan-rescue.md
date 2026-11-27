# Eval LLM — apac.amazon.nova-lite-v1:0

- Thời điểm: 2026-11-27T19:02:17
- Tổng lượt gọi: 7 · chi phí: $0.0033
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.0011

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| classify_transactions | 1 | 0.0001 | 7e-05 | 955 | 62 | 0 | 0 | 0 |
| submit_plan | 3 | 0.0026 | 0.00088 | 22476 | 5324 | 0 | 0 | 0 |
| submit_rescue_text | 3 | 0.0006 | 0.00021 | 6928 | 925 | 0 | 0 | 0 |

## plan

```json
{
 "runs": 3,
 "llm_pass_rate": 1.0,
 "mean_attempts_when_pass": 1,
 "p95_latency_s": 9.65,
 "over_latency_limit": 0,
 "with_banned": 0,
 "with_ungrounded": 0
}
```

## rescue

```json
{
 "runs": 3,
 "llm_rate": 0.0,
 "with_banned": 0,
 "with_ungrounded": 0
}
```
