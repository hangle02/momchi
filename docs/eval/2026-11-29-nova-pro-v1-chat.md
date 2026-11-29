# Eval LLM — apac.amazon.nova-pro-v1:0

- Thời điểm: 2026-11-29T13:07:23
- Tổng lượt gọi: 54 · chi phí: $0.1264
- Cassette: {'dir': 'evals/cassettes/apac.amazon.nova-pro-v1_0', 'hits': 0, 'misses': 0, 'writes': 54}
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.0156

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| chat | 50 | 0.1217 | 0.00243 | 66882 | 5363 | 218006 | 9263 | 0 |
| classify_transactions | 1 | 0.0008 | 0.0008 | 494 | 32 | 0 | 376 | 0 |
| text | 3 | 0.004 | 0.00132 | 2055 | 234 | 7869 | 0 | 0 |

## Chat: tỉ lệ đạt theo nhóm

Tổng: **34/34 đạt (100%)** · bỏ qua 0  · 54 lượt LLM · p95 mỗi lượt 2.91s

| Nhóm | Case | Chạy | Đạt | Tỉ lệ | Bỏ qua |
|---|---|---|---|---|---|
| so_lieu | 8 | 8 | 8 | 100% | 0 |
| khai_niem | 4 | 4 | 4 | 100% | 0 |
| hanh_dong | 6 | 6 | 6 | 100% | 0 |
| van_phong_nguoi_that | 6 | 6 | 6 | 100% | 0 |
| multi_turn | 4 | 4 | 4 | 100% | 0 |
| ngoai_pham_vi | 6 | 6 | 6 | 100% | 0 |
