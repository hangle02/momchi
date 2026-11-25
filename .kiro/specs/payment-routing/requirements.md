# Requirements: payment-routing

Trừ đúng Quỹ khi người dùng thanh toán (design.md §7F). Mở rộng `app/rules/routing.py` đã có
(`classify`, `route_payment`, timing `pay_from_fund` / `refill_after` / `topup_before`, `shortfall`),
không viết lại.

## R1 · POST /api/users/{id}/route {transaction}
- R1.1 Chạy `route_payment` với Quỹ, override và **số dư ví thật** trong UserState của phiên.
  Khoản thu → 422. Trùng id giao dịch → 409, không đổi gì.
- R1.2 WHEN `level_for("payment_routing") == auto_notify` và phần Quỹ chịu ≤ `max_auto_amount`
  THEN cập nhật số dư (nạp `topup_before` trước khi ví bị trừ, `refill_after` sau; CONFIRM trả thẳng
  từ Quỹ), ghi giao dịch kèm `fund_id`, ghi `ActionLog` với `undo_until = now + 24h`.
- R1.3 WHEN mức thấp hơn (hoặc vượt hạn mức, hoặc Tạm dừng) THEN Momchi không tự chuyển tiền giữa
  các Quỹ: ví trả nếu đủ và tạo Proposal `transfer` (Quỹ → ví); ví không đủ thì thanh toán thất bại
  và Proposal `transfer` phần cần nạp.
- R1.4 WHEN `needs_confirmation` THEN tạo Proposal `routing_confirm` với các Quỹ ứng viên
  (Quỹ đoán được trước, rồi các Quỹ chi tiêu chưa khóa, tối đa 3) và `remember_match`. Ở mức
  auto_notify vẫn tạm trừ Quỹ đoán được ("bạn đổi lại được trong Nhật ký").
- R1.5 WHEN `shortfall > 0` THEN thanh toán thất bại, không tiền nào di chuyển, trả kèm
  `rescue` (RescueRequest điền sẵn) để mở "Cần tiền gấp".
- R1.6 Không bao giờ lấy phần thiếu từ Quỹ `bills`/`goal`/`buffer`; bỏ qua Quỹ `ai_locked`.
  Theo danh mục chỉ trừ Quỹ `spending`/`bills`; Quỹ `buffer` không bị trừ kể cả qua override.
- R1.7 Tiền không sinh ra, không mất: tổng (ví + Quỹ) sau = trước − số đã thanh toán.

## R2 · POST /api/users/{id}/routing-overrides {match, fund_id}
- R2.1 Lưu vào `UserState.overrides`, thay override cùng `match` (không phân biệt hoa thường).
- R2.2 422 nếu `match` < 2 ký tự, Quỹ không tồn tại, Quỹ đang khóa, hoặc là Quỹ Dự phòng.
- R2.3 Lần thanh toán sau khớp override thì trừ đúng Quỹ đó, không hỏi lại.

## R3 · LLM phân loại lô giao dịch lạ
- R3.1 Chỉ gửi khoản chi `confidence == 0`, chưa có category, không khớp override. Gộp theo merchant.
- R3.2 Gọi qua `get_llm()`, ép schema bằng tool, retry ≤ 2 lần (dùng lại `llm_classify`). Test bằng MockLLM.
- R3.3 Cache theo merchant (lowercase). Lỗi gọi LLM → không cache, dùng từ khóa.
- R3.4 Kết quả LLM có độ tin cậy 0.75 (tự trừ được); `khac` giữ 0.0 (vẫn hỏi).

## R4 · suggest_wallet_float(transactions)
- R4.1 Mức ví đệm = tổng chi kênh `linked` theo ngày, phân vị 75% các ngày có chi qua ví liên kết,
  làm tròn lên bội 50k, tối thiểu 50k.

## R5 · POST /api/users/{id}/simulate-payment {merchant, raw_desc, amount, channel}
- R5.1 Tạo giao dịch giả lập (id `sim-…`, ngày = "hôm nay" của phiên, khoản chi, mặc định `linked`)
  rồi xử lý như R1. Dùng cho nút demo "Thử đặt GrabFood 85k".
