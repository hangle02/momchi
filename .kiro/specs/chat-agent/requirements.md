# Requirements: chat-agent (backend)

"Hỏi Momchi" (design.md §7E) + Lời dặn (Proposal) thật. Thay STUB `POST /chat`, `GET /proposals`,
`POST /proposals/{pid}/approve|reject`. Không sửa engine.py / simulator.py / `/simulate` / `/tick`.

## R1 · POST /api/users/{id}/chat {text} → ChatMessage
- R1.1 Vòng lặp tool use qua `get_llm().converse` (Bedrock Converse), tối đa 5 lần gọi LLM / tin nhắn.
- R1.2 Tools: `get_state`, `get_analysis`, `simulate`, `start_rescue`, `propose_fund`,
  `propose_rule_change`, `log_cash_expense`.
- R1.3 Trả `ChatMessage(role="assistant", text, proposals=<Lời dặn mới trong lượt này>, at)`.
- R1.4 System prompt tiếng Việt: giọng Momchi (design.md §8: xưng "Momchi", gọi "bạn", ấm, ngắn,
  kết bằng việc để bạn quyết); chỉ dùng số liệu từ tool; không tư vấn đầu tư; không chủ động gợi ý vay.
- R1.5 Lưu lịch sử chat theo user trong store (tin user + tin Momchi). `GET /chat` trả lịch sử.
  Gửi cho LLM tối đa 6 tin gần nhất (chỉ chữ).
- R1.6 Giới hạn `LLM_DAILY_LIMIT_PER_USER` lần gọi LLM / user / ngày (ngày thật, giờ VN; đổi đồng
  hồ demo không reset). Vượt → câu thân thiện, không gọi LLM (ghi nhanh tiền mặt vẫn chạy bằng code).
- R1.7 LLM lỗi / chưa cấu hình (MockLLM mặc định) → trả lời bằng code: nhận "Cơm trưa 55k"
  (ghi tiền mặt) và "đi Đà Lạt 3 triệu" (đề xuất Quỹ Mục tiêu); còn lại câu gợi ý thân thiện.

## R2 · Tools
- R2.1 `get_state`, `get_analysis`, `simulate` chỉ đọc; trả JSON tóm tắt (không gửi nguyên lịch sử).
- R2.2 `propose_fund`, `propose_rule_change`, `start_rescue` CHỈ tạo Proposal `pending` (có `reason`
  + `if_not`), lưu store, không đổi Quỹ / quy tắc / số dư.
- R2.3 Số do code tính: Quỹ Mục tiêu có target + hạn → code tính mức góp mỗi tuần (làm tròn lên
  10k). Thay đổi phải qua `planner.validator.structural_errors` (chỉ bắt lỗi MỚI so với hiện tại);
  lỗi → tool result `error` để LLM sửa.
- R2.4 `log_cash_expense {description, amount, category?}` → Transaction tiền mặt (kênh có xác nhận:
  user tự khai) → `process_payment` (trừ đúng Quỹ, bảo toàn tiền, có Nhật ký + hoàn tác). Số tiền
  phải xuất hiện trong tin nhắn của user (chống bịa số).
- R2.5 Đề xuất trùng (`payload.key`) đang chờ duyệt → không tạo bản mới. Đã bị bỏ qua trong
  `snooze_days` (tính từ ngày bỏ qua) → không tạo, trừ khi user vừa nhờ lại rõ ràng
  (`user_asked_again`).

## R3 · Lời dặn
- R3.1 `GET /proposals[?status=]`: Lời dặn của phiên, mới nhất trước.
- R3.2 `POST …/{pid}/approve [{fund_id?, remember?}]`: lúc này mới áp dụng; 404 không có, 409 không
  còn chờ duyệt / không áp dụng được (tiền không đủ, quy tắc đã đổi), 422 thiếu lựa chọn.
  - `raise_autonomy` → `apply_raise_autonomy` (đổi mức thật).
  - `routing_confirm` → lưu `RoutingOverride(remember_match → Quỹ chọn)` (khi `remember`, mặc định
    bật) và chuyển tiền để đúng Quỹ chọn chịu khoản chi (bảo toàn tiền), gắn `fund_id` giao dịch.
  - `transfer` → chuyển nội bộ (kể cả `moves`, repay_first → tăng `repaid`), Nhật ký hoàn tác 24h;
    `from_fund` trống → user chọn `fund_id`.
  - `create_fund` / `update_fund` / `add_rule` / `update_rule` / `remove_rule` → áp dụng vào
    UserState qua validator; Quỹ mới số dư 0.
  - `rescue`, `restock_reminder` → chỉ đánh dấu đã duyệt (FE mở màn tương ứng), không chuyển tiền.
  - Sau mỗi lần duyệt gọi `check_raise_autonomy`.
- R3.3 `POST …/reject`: `status=rejected`, `decided_on` = "hôm nay" của đồng hồ demo; snooze tính từ
  `decided_on` (sửa `raise_autonomy_proposals`).
- R3.4 Undo một ActionLog `payment_routing`: Lời dặn `p-<tx>-confirm` đang chờ được cập nhật
  (`charged_fund=None`, bỏ câu "Momchi tạm trừ vào…").

## R4 · Bảo toàn tiền
- Mọi áp dụng chỉ chuyển giữa ví và các Quỹ của user; tổng không đổi (trừ khoản chi tiền mặt đúng
  bằng `amount`). Không Quỹ / ví nào âm. Không chạm Quỹ `ai_locked`.
