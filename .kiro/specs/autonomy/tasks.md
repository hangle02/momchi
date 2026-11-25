# Tasks: autonomy (backend)

- [x] 1. `app/rules/autonomy.py`: `validate_settings`. _(R1.2)_
- [x] 2. `undo` + `UndoError`: đảo payload engine / payment, repay_advance, kiểm tra hạn, đã hoàn
  tác, tiền đã tiêu, Quỹ không còn. _(R3)_
- [x] 3. `raise_autonomy_proposals`, `action_of_proposal`, `apply_raise_autonomy`. _(R4)_
- [x] 4. Store `replace_transaction` (memory + dynamo). _(R3.3)_
- [x] 5. `routes.py`: thay STUB GET/PUT /autonomy, GET /actions-log, POST undo; `check_raise_autonomy`. _(R1, R2, R3, R4)_
- [x] 6. `tests/test_autonomy.py` (thuần + API, gồm Tạm dừng); sửa `test_api_contracts.py` tạo việc
  thật qua /simulate-payment vì /actions-log không còn là STUB.
- [x] 7. Cập nhật `structure.md`.
- [x] 8. (spec chat-agent) Approve Lời dặn: gọi `check_raise_autonomy(uid)` sau mỗi lần duyệt và
  `apply_raise_autonomy` khi duyệt `raise_autonomy`.
