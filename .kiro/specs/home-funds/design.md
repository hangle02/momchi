# Design: home-funds

## Thành phần

| File | Vai trò |
|---|---|
| `lib/coverage.ts` | Thuần: `expectedSpend`, `nextIncomeDate`, `fundNeed`, `fundCoverage`, `safeUntil` (mirror engine.py) |
| `lib/activity.ts` | Thuần + lưu localStorage theo `<persona>:<phiên>`: Lời dặn / Nhật ký của phiên, đổi Quỹ, sửa quy tắc, trạng thái duyệt; `mergeActions`, `mergeProposals`, `canUndo`, `actionGroup` |
| `lib/payments.ts` | Thuần: 4 khoản thử (`DEMO_PAYMENTS`), `timingInfo`, `matchKeyFor`, `effectiveFundId`, `fundTransactions`, `spendingCandidates` |
| `lib/userState.ts` | Hook `useUserState(user)`: một bản `UserState` dùng chung (header + các màn), `setUserState` để cập nhật sau thanh toán / reset |
| `components/DemoBar.tsx` | "Hôm nay: …" + "Đặt lại demo" trong header `MobileShell` |
| `components/TryPayment.tsx` | Khu "Thử thanh toán" + kết quả trừ đúng Quỹ |
| `components/FundPicker.tsx` | Thẻ hỏi 1 chạm chọn Quỹ (dùng cho `routing_confirm` và "Đổi Quỹ") |
| `components/ActionLogList.tsx` | Nhật ký vun vén + lọc + Hoàn tác |
| `components/HomeProposals.tsx` | Tối đa 3 Lời dặn, nội dung riêng cho `restock_reminder` |
| `pages/Home.tsx`, `pages/Funds.tsx`, `pages/FundDetail.tsx` | 3 màn |

## Luồng dữ liệu
- `/home`: `GET /state` (hook chung) → nếu đã duyệt: song song `GET /analysis`, `GET /proposals`,
  `GET /actions-log`, `GET /transactions` (501 → `[]`), và `POST /tick {phase:"morning"}` một lần
  cho mỗi `today` (ghi ngày đã chạy vào activity; backend cũng idempotent).
- Lời dặn hiển thị = activity.proposals (mới nhất trước) + `GET /proposals`, bỏ trùng theo `id` và
  theo (merchant, ngày dự kiến) cho `restock_reminder`; bỏ `routing_confirm` trỏ tới giao dịch không
  có trong `/transactions` (fixture mẫu). Trạng thái duyệt/bỏ qua áp từ activity.
- Nhật ký = activity.actions + `GET /actions-log`, bỏ trùng theo `id`, sắp theo `at` giảm dần.
- Thử thanh toán: `RouteResult` → `setUserState(res.state)`, lưu `action`/`proposals` vào activity.

## Quyết định / giả định
- `GET /proposals`, `/actions-log` (+ undo, approve/reject) còn STUB đọc fixture, không thấy Lời dặn
  / Nhật ký mới. FE giữ bản phiên ở localStorage và gộp với fixture; khi spec chat-agent/autonomy
  làm thật thì bỏ trùng theo `id` vẫn đúng.
- Hoàn tác / Duyệt gọi đúng endpoint. Lỗi 404 (việc không có trong fixture) → câu giải thích, không
  giả vờ đã hoàn tác (không làm mất/tạo tiền trên UI). Riêng `restock_reminder` (không chuyển tiền)
  được đánh dấu tại chỗ khi endpoint chưa có.
- "Đổi Quỹ" / thẻ hỏi 1 chạm: chưa có endpoint chuyển lại tiền cho giao dịch đã trừ. FE gọi
  `POST /routing-overrides` (thật) khi chọn "Lần sau … cũng vậy" và ghi nhãn Quỹ mới cho giao dịch
  trong activity; câu kết quả nói rõ số dư của đơn này chưa chuyển lại trong bản demo.
- Sửa quy tắc trên chi tiết Quỹ: chưa có endpoint lưu quy tắc sau khi duyệt. FE lưu bản sửa trong
  activity (theo vị trí quy tắc + loại) và ghi rõ "đã lưu trên máy này".
- Độ phủ tính ở FE bằng code thuần (mirror engine.py) từ `analysis.rhythms` + `state`; mốc "lần có
  tiền tiếp theo" chỉ lấy khoản thu chắc chắn để không báo "Ổn" nhờ khoản thu chưa chắc về
  (design.md §7D: thu không đều chỉ tính một phần).
- "An tâm đến ngày": Quỹ chi tiêu không có `restock_reserve` + ví; đi từng ngày theo nhịp chi.
- Quỹ nhóm: `UserState` chưa có Quỹ nhóm → mục trống (spec rescue sẽ tạo Quỹ nhóm tạm).
- Đặt lại demo hỏi xác nhận bằng hộp thoại trong trang (thao tác xóa dữ liệu phiên).
