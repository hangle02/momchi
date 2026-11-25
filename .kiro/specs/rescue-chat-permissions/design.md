# Design: rescue-chat-permissions (FE)

## Luồng dữ liệu
- UserState dùng chung qua `lib/userState.ts`. Sau mọi thao tác đổi tiền / quy tắc / quyền (confirm
  rescue, approve, reject, undo, PUT /autonomy, clock, chat): `refreshState(user)` = `api.state` →
  `setUserState` (header, Home, Funds cập nhật theo).
- Lỗi backend: `decisionFailure(err, retryText)` (errors.ts) lấy `detail` tiếng Việt cho 4xx, câu
  thử lại cho mạng/5xx.

## lib mới (thuần, có test)
- `lib/rescue.ts`
  - `DEMO_TODAY = "2026-11-02"`, `parseAmount("1,5tr") → 1_500_000`.
  - `layer1Sources(plan)` / `layer2Sources(plan)` (tách theo `kind === "fund"`).
  - `sliderMax(source, state, isNeed)`: số dư Quỹ/ví; 0 nếu Quỹ khóa hoặc khoản "muốn" dùng Quỹ
    Dự phòng / Nhà.
  - `adjustmentsOf(plan, values)`: chỉ những nguồn đã đổi so với phương án.
  - `gathered(plan, values)` → {total, target = max(need, gap), shortfall}.
  - `repaySchedule(plan, values, funds, today)`: hạn hoàn từng khoản ứng, số tiền theo thanh kéo,
    còn N ngày.
  - `scenarioRequest(persona)`, `conclusion(plan)` (summary, không có thì câu mẫu theo layer).
- `lib/proposalView.ts`
  - `editMode(p)`: `pick_fund` (routing_confirm / transfer thiếu `from_fund`) | `chat` (câu nháp).
  - `proposalTitle(p, funds)`: câu "làm gì" cho create_fund, rescue (source.label / request),
    transfer, raise_autonomy.
  - `sourceMessage(p)`: tin soạn sẵn trong `payload.source.message`.
  - `rescueRequestOf(p)`: `payload.request` của Lời dặn rescue từ chat.
- `lib/autonomyView.ts`
  - `ACTION_ROWS` (mirror `ActionType` + `ACTION_LABELS` backend), `LEVELS`, `NEVER_AUTO_TEXT`.
  - `levelOf`, `withLevel` (bỏ key nếu bằng default), `togglePaused`, `isDirty`.
  - `walletFloatAsk(amount)` → câu gửi chat.
- `lib/chat.ts`: `CHAT_SUGGESTIONS`, `latestStatus(messages, proposals)` (áp trạng thái mới nhất
  theo id).

## Components mới
- `ProposalList`: danh sách ProposalCard + xử lý Duyệt / Sửa / Bỏ qua gọi backend, chọn Quỹ tại chỗ
  (`InlineFundChoice`), tin soạn sẵn (`CopyMessage`), link mô phỏng tùy chọn. Dùng ở /actions,
  /chat, /permissions. Ghi `activity.decided` để Lời dặn trên Tổng quan khớp.
- `CopyMessage`: khối tin + nút "Sao chép" (navigator.clipboard, lỗi thì chọn sẵn chữ).
- `PauseButton`: trong header MobileShell.

## Màn
- `pages/Rescue.tsx`: bước `form → plan → done`; chi tiết mở bằng nút `aria-expanded`.
- `pages/Chat.tsx`, `pages/Actions.tsx`, `pages/Permissions.tsx`.
- `App.tsx`: thay Placeholder bằng 4 màn.

## Quyết định
- Khóa Quỹ chỉ hiển thị: không có endpoint đổi `ai_locked`, không lưu cục bộ để tránh UI nói "đã
  khóa" trong khi backend vẫn trừ.
- Mức ví đệm đổi qua Lời dặn từ chat (Momchi viết nháp, người dùng duyệt). Với `LLM_PROVIDER=mock`
  chat không hiểu câu này → hiện câu trả lời của Momchi, không có thẻ.
- Danh sách Lời dặn lấy từ backend (nguồn sự thật); `activity.decided` chỉ để đồng bộ Tổng quan.

## Cập nhật khi implement
- Backend trả thêm `RescueSource.max_amount` (trần thanh kéo: Quỹ Nhà = phần được ứng, Quỹ thiết yếu
  = phần dư sau tiền ăn) và `RescuePlan.income_split`; `sliderMax` nhận `maxAmount` và không bao giờ
  vượt số dư. Nguồn lớp 1 có thể là ví (`fund_id == "vi"`).
- `userState.refreshState(user)`: tải lại state sau mọi thao tác đổi tiền / quy tắc / quyền.
- Nút "Về ngày demo" nằm trong `DemoBar` (mọi màn), không riêng /rescue.
- `RestockWhat` của `HomeProposals` được export để `ProposalList` dùng lại cho nhắc đồ dùng.
- `ProposalList` gọi `approveProposal` với `{fund_id, remember}` khi chọn Quỹ tại chỗ (khác
  `FundPicker`, vốn chỉ lưu RoutingOverride cho thẻ "Đổi Quỹ").
- Thẻ kết thúc /rescue có hai dạng theo kết quả backend: đã thanh toán (🌸 "Xong rồi!") hoặc chưa rút
  tiền vì lớp 1 chưa đủ (🫶 "Các Quỹ vẫn giữ nguyên" + link Lời dặn).
- Test: `lib/{rescue,proposalView,autonomyView,chat}.test.ts` (thuần) và
  `components/RescueChatPermissions.test.tsx` (SSR: ProposalList, CopyMessage, Pause, PlanView,
  DoneCard, ChatView, ActionsView, PermissionsView).
