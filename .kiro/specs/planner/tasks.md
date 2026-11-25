# Tasks: planner

- [x] 1. `llm/client.py`: tham số `tool_choice` (Bedrock `toolChoice`, MockLLM ghi lại). _(R1.2)_
- [x] 2. `models.py` + FE `types.ts`: `PlanApproveRequest`, `PlanRequest.goal` max 300. _(R4)_
- [x] 3. `planner/context.py`: `PlanContext`, `build_context`, `wants_daily_allowance`. _(R2, R3)_
- [x] 4. `planner/fallback.py`: template khoản cố định + 50/30/20, lý do giọng Momchi. _(R3, R2.8)_
- [x] 5. `planner/validator.py`: `structural_errors`, `validate_plan`. _(R2, R4.1)_
- [x] 6. `planner/prompt.py` + `planner/planner.py`: tool `submit_plan`, retry ≤ 2, fallback, cache, log token. _(R1)_
- [x] 7. `planner/approve.py`: tạo Quỹ + rules, chia ví, ActionLog. _(R4)_
- [x] 8. `routes.py`: `POST /plan` thật, `POST /plan/approve` (422/409). FE `api.ts`: `approvePlan`. _(R1.1, R4)_
- [x] 9. `tests/test_planner.py`: MockLLM JSON đúng / hỏng → retry / vẫn hỏng → fallback, lỗi mạng, cache,
  validator từng ràng buộc, golden 3 persona, daily_allowance theo goal, API approve bảo toàn tiền.
- [x] 10. Cập nhật `structure.md`.
- [ ] 11. (spec rule-engine) `/simulate` vẫn STUB, chưa nhận `plan` của user; `restock_reserve` và
  `on_income_split` cùng góp vào Quỹ Đồ dùng — rule engine cần chọn một cách tính để không góp đôi.
