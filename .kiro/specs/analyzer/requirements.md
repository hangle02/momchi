# Requirements: analyzer

Màn "Momchi hiểu bạn" và mọi spec sau (planner, rescue, rule-engine) cần một bản phân tích lịch sử
thanh toán do **code** tính (deterministic, có test). LLM chỉ phân loại lô giao dịch lạ.
Đã có `analyzer/patterns.py` (nhịp chi, chu kỳ mua, nhắc mua): dùng lại, không viết lại.

`analyze(transactions, today, llm=None) -> Analysis` (model trong `app/models.py`). Chỉ dùng giao
dịch có `date <= today`.

## R1 · Thu nhập
- R1.1 `income_by_month`: `'YYYY-MM'` → tổng khoản thu (`direction=in`, category `thu_nhap`).
- R1.2 Tiền bạn bè trả lại (khớp khoản trả hộ ở R6, hoặc người gửi chỉ chuyển 1 lần với mô tả
  "trả tiền/trả lại/hoàn tiền") được gán `chuyen_tien` và **không** tính là thu nhập.
- R1.3 `income_type`: `regular` khi hệ số biến thiên (độ lệch chuẩn ÷ trung bình) của thu nhập các
  tháng đã trọn ≤ 0.10, ngược lại `variable`.
- R1.4 `upcoming_income`: các khoản thu dự kiến trong [today, today + 30]. Nguồn định kỳ (R2) →
  `certainty = 1.0`; nguồn không đều → `certainty < 1` (thường xuyên ≤ 0.8, thưa ≤ 0.5, nhân tỉ lệ
  số tháng có tiền). Nguồn chỉ xuất hiện 1 lần không được dự báo.

## R2 · Khoản định kỳ
- R2.1 Cùng merchant + chiều tiền, số tiền trong ±10% trung vị (hóa đơn điện/nước `nha_o`,
  `hoa_don` cho phép ±35% vì thay đổi theo mùa), mỗi tháng tối đa 1 lần, ≥ 3 tháng, khoảng cách
  trung vị 25–35 ngày, ngày trong tháng lệch ≤ 3 ngày.
- R2.2 Merchant đã là chu kỳ mua (`detect_restock_cycles`) không tính là định kỳ (ngày trôi dần).
- R2.3 Giao dịch thuộc nhóm định kỳ có `is_recurring = true`. `recurring` chỉ gồm khoản **chi**,
  kèm `amount` (trung vị 3 lần gần nhất), `day_of_month`, `category`.

## R3 · Phân loại
- R3.1 Khoản chi: `classify()` của `app/rules/routing.py`. Giao dịch có `confidence < 0.7` được gom
  theo (merchant, mô tả) thành **một lô** gửi LLM qua `get_llm()` (tool có `inputSchema`), chỉ gửi
  tóm tắt (merchant, mô tả, số lần, số tiền trung vị), không gửi danh sách giao dịch.
- R3.2 Output LLM parse bằng Pydantic; lỗi → gửi lại kèm lỗi (tối đa 2 lần) → giữ kết quả từ khóa.
  Kết quả thành công được cache trong process (persona demo dùng chung merchant).
- R3.3 Khoản thu: `thu_nhap`, trừ R1.2.
- R3.4 Trên dữ liệu persona (không cần LLM thật): đúng `labels.category` ≥ 90% giao dịch.

## R4 · Chi tiêu
- R4.1 `spending_by_category`: `'YYYY-MM'` → danh mục → tổng chi.
- R4.2 `rhythms`: `detect_rhythm` cho mỗi danh mục chính (≥ 10 khoản chi không định kỳ trong kỳ,
  trừ `chuyen_tien`), luôn có `an_uong` nếu có chi ăn uống.
- R4.3 `restock_cycles`: `detect_restock_cycles`.

## R5 · Chi bất thường
- R5.1 Khoản chi ≥ 3 × trung vị các khoản **khác** cùng danh mục (danh mục chỉ có 1 khoản thì so với
  trung vị mọi khoản chi), hoặc ≥ 1.000.000đ.
- R5.2 Loại trừ: khoản định kỳ, khoản lặp lại (cùng merchant có khoản khác lệch ≤ 30%), đợt đi chợ
  của nhịp `weekly_lump` (đúng thứ, ≤ 2 × đợt điển hình), merchant chu kỳ mua, khoản trả hộ nhóm.
- R5.3 Gán `is_unexpected = true`; tìm đủ `labels.is_unexpected` của cả 3 persona.

## R6 · Khoản phải thu
- R6.1 Khoản trả hộ: khoản chi có mô tả chứa "trả hộ", "nhóm", "mình trả trước" (không phân biệt
  dấu). Số người lấy từ "N người" (mặc định 2), phần mỗi người = số tiền ÷ N.
- R6.2 Tiền trả lại = khoản thu trong 7 ngày sau đó, từ người gửi không phải nguồn thu thường xuyên,
  số tiền ≈ bội số của phần mỗi người (±5%).
- R6.3 Còn thiếu > 0 → `Receivable(who, amount, since, note)`. `who` = tên sau "trả hộ" nếu có,
  ngược lại "K bạn trong nhóm". Khớp `receivables` (số tiền, ngày) của persona.

## R7 · Insight
- R7.1 3–5 `Insight(kind, data)` chỉ chứa số liệu do code tính, không có câu chữ. Các kind:
  `income_pattern`, `unexpected_total`, `weekly_lump`, `restock_cycle`, `receivables_total`,
  `category_change`, `recurring_total`, `top_category`.

## R8 · API
- R8.1 `GET /api/users/{id}/analysis` dùng `analyze` trên giao dịch của phiên (`CurrentUser`,
  `date <= today`), thay STUB. User không tồn tại → 404.
