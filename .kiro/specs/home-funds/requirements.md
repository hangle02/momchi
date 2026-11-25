# Requirements: home-funds

Màn Tổng quan (`/home`), danh sách Quỹ (`/funds`), chi tiết Quỹ (`/funds/:id`) và thanh demo trên
header, theo design.md §4, §5, §7B, §7F, §7H. Chỉ sửa `frontend/`.

## R1 · Tổng quan `/home`
- R1.1 WHEN `plan_approved = false` (chưa có Quỹ) THEN chỉ hiện lời mời bắt đầu onboarding, nút
  dẫn tới `/insights`.
- R1.2 Tổng tiền trong các Quỹ (kèm số dư ví) + câu "an tâm đến ngày …": số dư Quỹ chi tiêu + ví
  đủ cho nhu cầu theo **nhịp chi thật** đến ngày nào, tối đa tới lần có tiền chắc chắn tiếp theo.
  Không đủ thì nói rõ còn thiếu khoảng bao nhiêu (số do code tính).
- R1.3 Lời dặn của Momchi: tối đa 3 Lời dặn đang chờ (ProposalCard), link "Xem tất cả" tới
  `/actions`. Gồm Lời dặn từ `GET /proposals`, từ lượt chạy quy tắc buổi sáng (`POST /tick`
  phase `morning`, một lần mỗi ngày demo) và từ các lần thử thanh toán. Nhắc đồ dùng sắp hết
  (`restock_reminder`) hiện ngày dự kiến, số đã để dành và ngày sale gần nhất (nếu có).
- R1.4 Lưới FundCard: số dư, StatusBadge theo độ phủ (R4), quy tắc chính, khoản ứng đang mở.
  Chạm vào thẻ → `/funds/:id`.
- R1.5 Nhật ký vun vén: việc Momchi đã làm (ActionLog), mới nhất trước; lọc Tất cả / Chi tiêu /
  Tiết kiệm; nút "Hoàn tác" khi `undo_until` chưa qua và chưa hoàn tác (gọi `POST …/undo`).
- R1.6 "Thử thanh toán" cho giám khảo: GrabFood 85k, GrabBike 45k, GrabMart 156k (ví liên kết),
  QR Phở 60k (có màn xác nhận) → `POST /simulate-payment`. Hiện kết quả: Quỹ bị trừ, câu `note`,
  cách trừ (`timing`: trả thẳng từ Quỹ / ví đệm trả trước rồi nạp lại / nạp tức thì trước khi trừ
  — tính năng đề xuất MoMo), ví sau thanh toán so với mức ví đệm. `needs_confirmation` → thẻ hỏi
  1 chạm chọn Quỹ + "Lần sau … cũng vậy". `failed` có `rescue` → nút mở "Cần tiền gấp".
- R1.7 Sau mỗi thao tác, số dư thẻ Quỹ cập nhật ngay từ `RouteResult.state`.

## R2 · Danh sách Quỹ `/funds`
- R2.1 Mọi Quỹ (Quỹ MoMo thật) với FundCard như R1.4, cộng dòng ví MoMo + mức ví đệm.
- R2.2 Mục "Quỹ nhóm đang tham gia" (chưa có dữ liệu → câu trống ấm áp, gợi ý Cần tiền gấp).
- R2.3 Chưa duyệt kế hoạch → như R1.1.

## R3 · Chi tiết Quỹ `/funds/:id`
- R3.1 Số dư, StatusBadge + câu theo độ phủ, nhu cầu dự kiến và mốc tính (lần có tiền tiếp theo /
  hạn hóa đơn / ngày mua dự kiến), danh mục được trừ tự động, khóa với Momchi.
- R3.2 Quy tắc gắn với Quỹ bằng RuleSentence; chạm phần gạch chân để sửa (RuleFieldEditor, có
  kiểm tra). Quỹ khóa thì không sửa.
- R3.3 Giao dịch của Quỹ: nhãn Quỹ trên từng giao dịch; giao dịch Momchi đã trừ có nút "Đổi Quỹ"
  (chọn Quỹ chi tiêu khác + "Lần sau … cũng vậy" → `POST /routing-overrides`).
- R3.4 Khoản ứng đang mở lấy từ Quỹ này: đã hoàn / tổng, hạn, đếm ngược số ngày.
- R3.5 Id không tồn tại → trạng thái trống + nút về danh sách Quỹ.

## R4 · Độ phủ (mirror `fund_need`/`fund_coverage` ở `backend/app/rules/engine.py`)
- R4.1 Chi tiêu: số dư ÷ Σ nhu cầu theo nhịp chi (`daily_baseline` × số ngày + `typical_lump` cho
  mỗi ngày đi chợ) từ hôm nay tới hôm trước lần có tiền tiếp theo; có `restock_reserve` thì ÷
  `expected_amount`. Nhà & Hóa đơn ÷ tổng hóa đơn; Dự phòng/Mục tiêu ÷ `target`; Sinh lời luôn Ổn.
- R4.2 Lần có tiền tiếp theo: khoản thu dự kiến chắc chắn (certainty ≥ 0.95) đầu tiên SAU hôm nay;
  không có thì khoản bất kỳ đầu tiên sau hôm nay; không có nữa thì hôm nay + 30 ngày.

## R5 · Header demo
- R5.1 Hiện "Hôm nay: 2/11/2026" theo `UserState.today`.
- R5.2 Nút "Đặt lại demo": hỏi xác nhận → `POST /reset` → xóa dữ liệu phiên lưu ở trình duyệt
  (Lời dặn / Nhật ký / đổi Quỹ / sửa quy tắc, nháp onboarding) → về `/home`.

## R6 · Chung
- R6.1 Tải: skeleton; lỗi: ErrorState + Thử lại; endpoint STUB trả 501 (persona không có fixture)
  → coi như danh sách rỗng.
- R6.2 Câu chữ giọng Momchi (design.md §8), màu theo token, trạng thái luôn có nhãn + icon,
  vùng chạm ≥ 44px, số tiền dùng `Money`.
