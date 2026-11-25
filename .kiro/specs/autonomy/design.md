# Design: autonomy (backend)

## Module `app/rules/autonomy.py` (thuần, không đọc store)
- `validate_settings(settings) -> list[str]` (R1.2).
- `undo(state, action, now) -> UndoResult(state, action, tx_id)`; lỗi `UndoError(status, message)`.
  `_moves(action)` đọc payload theo nguồn: payment.py (`fund_id`, `amount`: Quỹ → ví), engine.py
  (`from_fund/to_fund/amount` hoặc `moves`). Kiểm tra số dư nơi nhận (gộp theo Quỹ) trước khi đổi
  gì → không bao giờ âm, tổng không đổi. Khoản ứng của repay_advance nhận ra theo id việc
  `a-<tx>-<idx>-repay-<adv.id>` (engine đặt).
- `action_of_proposal(p)`, `raise_autonomy_proposals(settings, proposals, today)` (id
  `p-raise-<action>-<n>`, payload `{action, from_level, to_level, approved_count, date}`; `date` dùng
  cho snooze), `apply_raise_autonomy(settings, proposal)`.

## Store
`Store.replace_transaction(user_id, tx)` (memory: thay trong list; dynamo: `_put` không `new_only`,
giữ `seq`). KeyError nếu không phải giao dịch phát sinh trong phiên.

## Routes
- `check_raise_autonomy(uid)`: tính + lưu Lời dặn nâng mức. Gọi trong GET /autonomy (idempotent
  vì id xác định và bỏ qua khi đang có Lời dặn chờ). Luồng duyệt Lời dặn (spec chat-agent) gọi sau
  mỗi lần duyệt và gọi `apply_raise_autonomy` khi user duyệt `raise_autonomy`.
- PUT /autonomy, GET /actions-log (đảo thứ tự store), POST undo theo requirements.

## Giả định
- Hoàn tác payment_routing không hoàn tiền thanh toán ra ngoài; chỉ chuyển chi phí từ Quỹ sang ví
  (như "Đổi Quỹ" sang ví). Lời dặn `routing_confirm` liên quan giữ nguyên.
- Hoàn tác là việc của user nên được làm cả khi đang Tạm dừng hay Quỹ đang khóa với Momchi.
