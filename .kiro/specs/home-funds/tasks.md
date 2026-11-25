# Tasks: home-funds

- [x] 1. `lib/coverage.ts` + test: `expectedSpend`, `nextIncomeDate`, `fundNeedInfo`, `fundCoverage`,
  `coverageMap`, `safeUntil` (mirror engine.py; ca An → 2.0 "ok"). _(R4, R1.2)_
- [x] 2. `lib/activity.ts` + test: lưu theo `<persona>:<phiên>`, `addRecords`, `mergeActions`,
  `mergeProposals` (bỏ trùng id / nhắc đồ dùng, lọc routing_confirm fixture), `pendingProposals`,
  `canUndo` + `demoNow`, `actionGroup`, `effectiveRules`. _(R1.3, R1.5, R3.2)_
- [x] 3. `lib/payments.ts` + test: `DEMO_PAYMENTS`, `timingInfo`, `fundSources`/`walletPart`,
  `matchKeyFor`, `txLabel`, `prettyMatch`, `fundTransactions`, `spendingCandidates`,
  `walletFloatTarget`. _(R1.6, R3.3)_
- [x] 4. `lib/fundView.ts` + test: `statusSentence`, `openAdvances` (đếm ngược), `rulesOfFund`. _(R3)_
- [x] 5. `lib/userState.ts` (state dùng chung, gộp request), `lib/homeData.ts` (501 → rỗng),
  `formatFullDate`, `clearApproved`. _(R5, R6.1)_
- [x] 6. Components: `DemoBar` (trong `MobileShell`), `FundPicker`, `TryPayment`, `HomeProposals`
  (nhắc đồ dùng + ngày sale, routing_confirm 1 chạm), `ActionLogList` (lọc + Hoàn tác),
  `FundGrid` + `StartOnboarding`; test render. _(R1, R5)_
- [x] 7. `pages/Home.tsx` (tick buổi sáng 1 lần/ngày demo), `pages/Funds.tsx`,
  `pages/FundDetail.tsx`; nối route trong `App.tsx`. _(R1–R3)_
- [x] 8. `Simulate.tsx`: cập nhật state dùng chung sau khi duyệt / đặt lại (không nháy màn chưa duyệt).
- [x] 9. `npm test && npm run build`; `pytest` + `ruff` backend.

## Còn lại (ngoài phạm vi, chờ backend)
- `GET /proposals`, `/actions-log`, approve/reject, undo còn STUB: Lời dặn / Nhật ký của phiên lưu ở
  localStorage; Hoàn tác việc không có trong fixture báo "chưa nối xong".
- Chưa có endpoint đổi Quỹ cho giao dịch đã trừ và lưu quy tắc đã sửa sau khi duyệt: FE chỉ ghi nhãn
  / câu mới ở máy và gọi `/routing-overrides` cho lần sau.
- `/actions` (xem tất cả Lời dặn) vẫn là Placeholder (spec chat-agent).
