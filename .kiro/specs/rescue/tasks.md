# Tasks: rescue

- [x] 1. `models.py`: mở rộng `RescueSource`, `RescuePlan`, `UserState.rescue_plans`; thêm
  `RescueConfirmPlanRequest`, `RescueConfirmResult`; mirror `frontend/src/lib/types.ts`. _(R5)_
- [x] 2. `rescue.py`: khoảng thiếu (`next_money`, `counted_amount`, `essential_need`, `compute_gap`). _(R1)_
- [x] 3. `rescue.py`: lớp 1 (thứ tự needed_by, giữ tiền ăn, điều kiện Quỹ Nhà, InternalAdvance,
  checkpoint D-3). _(R2.1–R2.5)_
- [x] 4. `rescue.py`: lớp 2 theo thứ tự, credit chỉ khi kỳ vọng không đủ; quy tắc "muốn". _(R3)_
- [x] 5. `rescue.py`: `project` qua rule engine, kiểm tra không âm / hoàn kịp → `risks`. _(R2.6)_
- [x] 6. `rescue.py`: `write_texts` (tool + Pydantic + kiểm tra + retry + câu mẫu + cache, tính vào giới
  hạn LLM/ngày). _(R4)_
- [x] 7. `rescue.py`: `confirm_rescue` (adjustments, bảo toàn tiền, repay_first, Lời dặn lớp 2,
  ActionLog, 404/409/422). _(R5.3–R5.4)_
- [x] 8. `routes.py`: thay STUB `/rescue`, `/rescue/{plan_id}/confirm`; thêm `/rescue/confirm`. _(R5)_
- [x] 9. Fixture `freelancer/state-rescue.json`; FE `api.ts` thêm `confirmRescuePlan`.
- [x] 10. `tests/test_rescue.py` (3 persona, confirm, adjustments, LLM MockLLM, API); sửa
  `test_api_contracts.py` (rescue không còn STUB: phiên thật, bỏ case 501 và 3 test dựa
  `rescue.json`).
- [x] 11. Cập nhật `structure.md`.
- [ ] 12. (FE, spec khác) Màn `/rescue`: thanh kéo nguồn, hiện `question`, `risks`, tin nhắn để copy,
  dùng `confirmRescuePlan` để hiện câu kết + Lời dặn lớp 2.
- [ ] 13. (sau) Đắp lại Dự phòng sau sự cố: đề xuất `on_income_split` tạm thời tăng % Dự phòng.
