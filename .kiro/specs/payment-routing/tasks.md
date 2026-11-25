# Tasks: payment-routing

- [x] 1. `routing.py`: tham số `classification`, chỉ trừ Quỹ `spending`/`bills` theo danh mục,
  override không trỏ vào `buffer`; `match_key`, `find_override`. _(R1.6, R1.4, R2.3)_
- [x] 2. `routing.py`: `suggest_wallet_float` (phân vị 75%, làm tròn lên 50k, tối thiểu 50k). _(R4)_
- [x] 3. `routing_llm.py`: `classify_unknown` lô theo merchant, cache, dùng lại `llm_classify`. _(R3)_
- [x] 4. `models.py`: `RouteResult`, `SimulatePaymentRequest`, `ActionLog.payload`; mirror FE `types.ts`. _(R1, R5)_
- [x] 5. `payment.py`: `process_payment` theo mức tự động, hạn mức, Tạm dừng, shortfall, Proposal
  `transfer`/`routing_confirm`, ActionLog 24h. _(R1.2–R1.7)_
- [x] 6. `routes.py`: thay STUB `/route`, `/routing-overrides`; thêm `/simulate-payment`; 409/422. _(R1.1, R2, R5)_
- [x] 7. FE `api.ts`: `route` trả `RouteResult`, thêm `simulatePayment`. _(R5)_
- [x] 8. Test `tests/test_payment_routing.py` (bảo toàn tiền theo ma trận mức × ví × giao dịch, MockLLM,
  API); sửa `test_api_contracts.py` dùng phiên có trạng thái mẫu vì 2 endpoint không còn là STUB.
- [x] 9. Cập nhật `structure.md`, `ai-guidelines.md`.
- [ ] 10. (spec chat-agent / autonomy) `GET /proposals`, `/actions-log` vẫn là STUB đọc fixture: chưa
  hiện Lời dặn / Nhật ký do routing tạo; approve `transfer`/`routing_confirm` và undo theo payload.
