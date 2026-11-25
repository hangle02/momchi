# Tasks: core-state

- [x] 1. `scripts/gen_synthetic.py`: thêm `starting_balance` (1,2tr / 3,5tr / 9tr), sinh lại dữ liệu;
  kiểm tra phần còn lại của 3 file JSON không đổi. _(R2.1)_
- [x] 2. `config.py`: `demo_today = 2026-11-02`, `session_ttl_days`; `.env.example` có `DEMO_TODAY`. _(R1.1)_
- [x] 3. `store/personas.py` + `store/base.py` (interface, ghép lịch sử + giao dịch phát sinh). _(R3.1, R3.3)_
- [x] 4. `store/memory.py` cài `Store`; `store/dynamo.py` single-table; `store.get_store()` chọn theo
  `STORE_BACKEND`. _(R3.2)_
- [x] 5. `app/state.py`: phiên, trạng thái ban đầu, reset, đồng hồ. _(R2.2, R4, R5, R1.2–R1.3)_
- [x] 6. `routes.py`: dependency `CurrentUser`; `/state` thật, `/reset`, `/clock`, `/transactions`
  lọc theo hôm nay, `/personas` kèm `starting_balance`; model `ClockRequest`. _(R1.4, R2.3, R6)_
- [x] 7. FE: `lib/session.ts` + header `X-Demo-Session` trong `api.ts`, `api.reset`, `api.setClock`;
  types `Persona.starting_balance`, `ClockRequest`; test vitest. _(R4.1)_
- [x] 8. Test `tests/test_core_state.py`: API (phiên tách biệt, reset, clock, 404/422) + hợp đồng
  store chạy cho cả memory và DynamoDB (moto). Sửa `test_fixture_plan_and_state_consistent` đọc
  fixture trực tiếp vì `/state` không còn là STUB.
- [x] 9. Infra: TTL cho bảng, `STORE_BACKEND=dynamodb`; cập nhật `structure.md`.
- [ ] 10. (thủ công, sau deploy) Thử `/reset`, `/clock` trên DynamoDB thật với 2 trình duyệt.
