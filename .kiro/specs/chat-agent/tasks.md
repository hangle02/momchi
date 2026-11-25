# Tasks: chat-agent (backend)

- [x] 1. Models: `Proposal.created_on/decided_on`, `ChatMessage.at`, `ProposalDecision`; mirror
  `frontend/src/lib/types.ts`. _(R1.3, R3.2, R3.3)_
- [x] 2. Store: `list_chat/append_chat`, `llm_calls/add_llm_calls` (memory + dynamo); reset giữ
  số lượt LLM. _(R1.5, R1.6)_
- [x] 3. `agent/prompt.py`: SYSTEM_PROMPT + 7 TOOL_SPECS. _(R1.2, R1.4)_
- [x] 4. `agent/tools.py`: AgentContext, 7 tool, `parse_vnd`, mức góp do code tính, chống bịa số,
  trùng / snooze. _(R2)_
- [x] 5. `agent/loop.py`: `run_chat` ≤ 5 vòng, toolResult success/error, hết lượt, fallback
  `quick_reply`. _(R1.1, R1.6, R1.7)_
- [x] 6. `agent/proposals.py`: `apply_proposal` (transfer, routing_confirm, raise_autonomy,
  create/update_fund, add/update/remove_rule, rescue, restock_reminder), `reject_proposal`,
  `is_snoozed`, `uncharge_confirm`. _(R3, R4)_
- [x] 7. `autonomy.py`: snooze `raise_autonomy` tính từ `decided_on`. _(R3.3)_
- [x] 8. `routes.py`: GET/POST `/chat`, GET `/proposals`, approve/reject thật; undo cập nhật
  `p-<tx>-confirm` và hoàn tác "Đổi Quỹ" trả nhãn Quỹ cũ. _(R1, R3)_
- [x] 9. Tests: `tests/test_chat_agent.py` (2 câu mẫu MockLLM queue, vòng lặp, lỗi tool, lịch sử,
  giới hạn, fallback, duyệt từng loại + bảo toàn tiền, snooze, undo); store chat/usage trong
  `test_core_state.py`; sửa `test_api_contracts.py` (Lời dặn đọc từ store).
- [x] 10. FE `api.ts`: `chatHistory`, `proposals(status?)`, `approveProposal(body?)`;
  `structure.md`; autonomy task 8.
- [ ] 11. (sau) Engine `/tick` đọc snooze (`is_snoozed`) để không đề xuất lại Lời dặn bị bỏ qua
  (engine đang sửa song song, ngoài phạm vi việc này).
