# Requirements: autonomy (backend)

Quyền của Momchi (design.md §7G). Thay STUB `GET/PUT /autonomy`, `GET /actions-log`,
`POST /actions-log/{aid}/undo`. Không sửa engine.py / payment.py / routing.py / simulator.py.

## R1 · GET/PUT /api/users/{id}/autonomy
- R1.1 GET trả `UserState.autonomy` của phiên (store thật, không fixture).
- R1.2 PUT lưu AutonomySettings vào state. 422 nếu `per_action` có việc trong `NEVER_AUTO`, loại
  việc không có trong `ActionType`, `max_auto_amount` < 0 hoặc `snooze_days` < 0; lỗi thì không đổi gì.
- R1.3 WHEN `paused=True` THEN mọi việc thành Lời dặn (`level_for` → `suggest_only`; engine và
  payment chỉ tạo Proposal, không chuyển tiền).

## R2 · GET /api/users/{id}/actions-log
- R2.1 Nhật ký vun vén của phiên (store), mới nhất trước.

## R3 · POST /api/users/{id}/actions-log/{aid}/undo
- R3.1 404 nếu không có việc `aid`.
- R3.2 409 nếu đã hoàn tác, không có `undo_until` (VD tạo Quỹ khi duyệt kế hoạch), hoặc
  now > `undo_until`. "now" = `_now(state.today)`: giờ hiện tại đặt vào ngày của đồng hồ demo
  (giống lúc engine/payment ghi `at`).
- R3.3 Đảo ngược đúng chuyển tiền nội bộ trong `payload`:
  - engine: `{from_fund, to_fund, amount}` hoặc `{moves: [...]}` → chuyển ngược lại;
  - payment_routing: `{fund_id, amount}` → trả `amount` về Quỹ, ví chịu khoản chi; bỏ `fund_id`
    của giao dịch đã ghi;
  - repay_advance: giảm `repaid` của khoản ứng tương ứng.
- R3.4 Bảo toàn tiền (tổng ví + Quỹ không đổi), không Quỹ/ví nào âm: nơi nhận không còn đủ tiền
  (đã tiêu) → 409 câu thân thiện, không đổi gì. Quỹ liên quan không còn → 409.
- R3.5 Thành công: lưu state, ghi đè ActionLog với `undone=True`, trả ActionLog.

## R4 · Hỏi nâng mức (raise_autonomy)
- R4.1 Đếm Lời dặn `transfer` đã duyệt theo loại việc (`payload.rule_type` → loại việc;
  có `tx_id` → `payment_routing`), kể từ Lời dặn `raise_autonomy` gần nhất của loại việc đó.
- R4.2 Đủ 10 lần và loại việc chưa ở `auto_notify` → tạo Proposal `raise_autonomy`
  (làm gì · vì sao kèm số lần · nếu không thì sao). Không tạo khi: đang Tạm dừng, đang có một
  Lời dặn nâng mức chờ duyệt, lần hỏi trước chưa qua `snooze_days`.
- R4.3 Không bao giờ tự nâng mức: chỉ `apply_raise_autonomy` (gọi khi user duyệt) đổi `per_action`;
  từ chối với việc trong `NEVER_AUTO`.
