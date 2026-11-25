# Requirements: core-state

Trạng thái người dùng và đồng hồ demo của Momchi. Dữ liệu persona chỉ có đến 31/10/2026; demo cần
một "hôm nay" cố định và trạng thái riêng cho từng giám khảo (dùng chung 3 hồ sơ demo).

## R1 · Đồng hồ demo
- R1.1 Settings `DEMO_TODAY` mặc định `2026-11-02` (thứ 2, ngay sau buổi đi chợ chủ nhật của An;
  Watsons của An dự kiến hết 7/11 nên đã tới lúc nhắc). Đổi được bằng env.
- R1.2 WHEN user gọi `POST /api/users/{id}/clock {date}` THEN "hôm nay" của riêng user đó đổi sang
  `date`, số dư không đổi (không tạo/mất tiền), không chạy quy tắc.
- R1.3 IF `date` trước ngày đầu tiên của lịch sử persona hoặc sau `DEMO_TODAY` + 1 năm THEN 422.
- R1.4 `GET /transactions` chỉ trả giao dịch có `date <= hôm nay` (không lộ "tương lai" khi lùi
  đồng hồ về ngày `rescue_scenario.date`).

## R2 · Tiền lúc bắt đầu
- R2.1 Mỗi persona có `starting_balance` (VND): sinhvien 1.200.000, vanphong 3.500.000,
  freelancer 9.000.000. Sinh bởi `scripts/gen_synthetic.py`, không đổi seed/giao dịch.
- R2.2 Trạng thái ban đầu: chưa có Quỹ, chưa có quy tắc, toàn bộ `starting_balance` ở ví,
  `today = DEMO_TODAY`, `plan_approved = false`.
- R2.3 `GET /personas` trả kèm `starting_balance`.

## R3 · Store
- R3.1 Interface `app/store/base.py`: `get_state`/`save_state(UserState)`, `get_transactions`,
  `append_transaction`, `list_proposals`/`save_proposal`, `list_actions`/`append_action`, `reset`.
- R3.2 `memory.py` (local, test) và `dynamo.py` (DynamoDB single-table, `pk=user#<id>`,
  `sk=<loại>#<id>`) cùng hành vi. Chọn bằng `STORE_BACKEND`.
- R3.3 Giao dịch = lịch sử persona (chỉ đọc) + giao dịch phát sinh; trùng id → lỗi.

## R4 · Phiên demo
- R4.1 FE sinh UUID lưu localStorage, gửi header `X-Demo-Session` trong mọi request.
- R4.2 user_id nội bộ = `<persona>:<session>`. Hai phiên khác nhau không thấy dữ liệu của nhau.
- R4.3 Path `<persona>:<session>` cũng được chấp nhận; không header → phiên mặc định `<persona>`.
- R4.4 Persona không tồn tại → 404; session sai định dạng (ngoài `[A-Za-z0-9-]{1,64}`) hoặc khác
  phiên trong path → 422.

## R5 · Reset
- R5.1 `POST /api/users/{id}/reset` xóa trạng thái, giao dịch phát sinh, Lời dặn, nhật ký của
  phiên và trả trạng thái ban đầu (R2.2). Phiên khác không bị ảnh hưởng.

## R6 · Thay STUB
- R6.1 `GET /state` đọc store thật. Các endpoint còn STUB (spec khác) giữ nguyên fixture.
