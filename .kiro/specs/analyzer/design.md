# Design: analyzer

## Module
```
app/analyzer/
  patterns.py      ✅ có sẵn: detect_rhythm, detect_restock_cycles, restock_reminder
  categorize.py    phân loại: classify() + khoản thu + lô LLM (cache trong process)
  receivables.py   khoản trả hộ nhóm → tiền trả lại trong 7 ngày → khoản phải thu
  recurring.py     khoản định kỳ hằng tháng
  income.py        thu nhập theo tháng, regular/variable, dự báo 30 ngày
  analyze.py       analyze(): ghép các bước + chi bất thường + insight
```

## Luồng `analyze(txs, today, llm=None)`
1. Lọc `date <= today`, sắp theo ngày.
2. `find_group_payments` + `match_repayments` (receivables.py) → tập id tiền bạn bè trả lại.
3. `categorize(txs, repayment_ids, llm)` → bản sao giao dịch đã có `category`.
   - khoản thu: `chuyen_tien` nếu là tiền trả lại, ngược lại `thu_nhap`;
   - khoản chi: `classify()`; nhóm `confidence < 0.7` → `llm_classify` (1 lần gọi cho cả lô).
4. `detect_restock_cycles` → `find_recurring(txs, exclude_merchants=restock)` → gán `is_recurring`.
5. `income_summary` → `income_by_month`, `income_type`, `upcoming_income`.
6. `spending_by_category`, `rhythms` (danh mục chính), chi bất thường, receivables, insight.

## Phân loại bằng LLM
- Key = (merchant, raw_desc). Prompt gửi bảng `[{key, merchant, desc, count, median_amount}]`.
- Tool `classify_transactions`, `inputSchema = _LLMBatch.model_json_schema()`:
  `{items: [{key: int, category: Category}]}`. Đọc `tool_calls[0].input`, nếu không có thì thử
  parse `text` là JSON. Category `thu_nhap` hoặc key lạ → lỗi → retry (≤ 2) với thông báo lỗi.
- Hết lượt → giữ kết quả từ khóa (`khac` nếu không có). Log `input_tokens`/`output_tokens`.
- `_CACHE: dict[(merchant, desc), Category]` chỉ lưu kết quả LLM hợp lệ; `clear_cache()` cho test.

## Dự báo thu nhập
| Nguồn | Ngày | certainty |
|---|---|---|
| định kỳ (is_recurring) | `day_of_month` mỗi tháng trong cửa sổ | 1.0 |
| thường xuyên (khoảng cách trung bình ≤ 10 ngày) | mỗi `step` ngày từ lần cuối | 0.8 × tỉ lệ tháng có tiền |
| thưa (≥ 2 lần) | lần cuối + khoảng cách trung vị, dời tới ≥ today | 0.5 × tỉ lệ tháng có tiền |

Tháng "đã trọn" = tháng có dữ liệu và kết thúc trước tháng của `today`; CV tính trên các tháng này
(tháng không có thu nhập tính là 0).

## Quyết định & giả định
- Hóa đơn điện (EVN) dao động tới ±30% giữa các tháng nên nới ±35% cho `nha_o`/`hoa_don`; các khoản
  khác giữ đúng ±10%.
- Thêm vài từ khóa vào `routing.KEYWORDS` (gym/fitness, nha khoa, bảo hiểm → `suc_khoe`;
  "gửi tiền về nhà" → `chuyen_tien`) để routing và analyzer cùng hưởng; test routing cũ vẫn xanh.
- Dữ liệu không có tên người chưa trả (đáp án persona ghi "Minh") → `who` = "1 bạn trong nhóm";
  test so số tiền + ngày, và tên khi mô tả có "trả hộ <tên>".
- Tiền trả lại sau 7 ngày không được khớp (coi là thu nhập/chuyển khoản thường).
- Không có bộ đếm `LLM_DAILY_LIMIT_PER_USER` chung trong repo; analyzer giữ chi phí bằng 1 lô/lần
  gọi + cache process. Bộ đếm chung để cho spec sau (planner/chat).
