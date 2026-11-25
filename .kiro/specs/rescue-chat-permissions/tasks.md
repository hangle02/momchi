# Tasks: rescue-chat-permissions (FE)

- [x] 1. Spec: requirements.md, design.md (từ lần chạy trước, giữ nguyên + bổ sung nhỏ).
- [x] 2. `lib/rescue.ts`: parseAmount, tách nguồn lớp 1/2, sliderMax, adjustmentsOf, gathered,
      repaySchedule, scenarioRequest, conclusion, requestFromNav (R1).
- [x] 3. `lib/proposalView.ts`: editMode, proposalTitle, sourceMessage, rescueRequestOf,
      isRestockOnly (R3).
- [x] 4. `lib/autonomyView.ts`: ACTION_ROWS, LEVELS, NEVER_AUTO_TEXT, levelOf, withLevel,
      togglePaused, isDirty, FLOAT_CHOICES + walletFloatAsk (R4).
- [x] 5. `lib/chat.ts`: CHAT_SUGGESTIONS, applyLatest (trạng thái Lời dặn mới nhất theo id), draft từ
      điều hướng (R2).
- [x] 6. Test thuần cho 4 file lib trên (`rescue.test.ts`, `proposalView.test.ts`,
      `autonomyView.test.ts`, `chat.test.ts`).
- [x] 7. Components: `CopyMessage`, `ProposalList` (Duyệt / Sửa / Bỏ qua, chọn Quỹ tại chỗ, lỗi
      backend), `PauseButton` trong header `MobileShell`, nút "Về ngày demo" trong `DemoBar`.
- [x] 8. `pages/Rescue.tsx` (form → phương án → xong; chi tiết có thanh kéo, lịch hoàn trả, D-3, lớp 2).
- [x] 9. `pages/Chat.tsx`, `pages/Actions.tsx`, `pages/Permissions.tsx`.
- [x] 10. `App.tsx`: thay Placeholder bằng 4 màn; test SSR cho component chính.
- [x] 11. Chạy `npm test && npm run build` (xanh), `uv run pytest -q && uv run ruff check .` (xanh),
      smoke test với backend thật.
