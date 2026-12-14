# Design: rescue

## Module
`backend/app/rules/rescue.py` (thuần, không đọc store; route lo đọc/ghi):

| Hàm | Việc |
|---|---|
| `next_money(analysis, day)` | lần có tiền kế tiếp: certainty ≥ 0.9 đầu tiên → khoản thu đầu tiên → day+30 |
| `counted_amount(income)` | đều 100%, không đều 50% (`IRREGULAR_FACTOR`) |
| `essential_need(...)` | Ăn uống + Di chuyển theo `expected_spend` (nhịp chi), thiếu nhịp → `category_daily_average` |
| `compute_gap(...)` → `Gap` | `have` = ví + Quỹ thiết yếu; `gap = need + essential − have`; `target = need` (gom đúng khoản cần chi; tiền ăn còn thiếu `max(0, essential − have)` chỉ báo một câu, ví âm trong mức đó không tính là rủi ro: `beyond_food`) |
| `layer1(...)` | thứ tự (tầng, needed_by giảm dần, loại): tầng 0 Sinh lời/Dự phòng/Mục tiêu/Quỹ "muốn" & Đồ dùng (hạn = restock `next_date`) → tầng 1 phần dư ví rồi Quỹ thiết yếu (chỉ phần `have − essential`) → tầng 2 Quỹ Nhà |
| `_bills_allowance` | Quỹ Nhà: Σ counted_amount của khoản thu trong [day, hạn − 2] − khoản ứng đang mở; giữ tiền hóa đơn đến hạn trước khoản thu đầu tiên |
| `layer2(...)` | reduce_need (30%, c=0.3) → frugal_mode (`DailyAllowance` 80% mức thường, `expires_on` = hôm trước lần có tiền) → pause_subscription (gói `dang_ky` đến hạn ≤ 30 ngày) → collect_receivable → group_fund (phần còn thiếu theo kỳ vọng, chỉ "cần") → extra_income (khoản thu không đều × 50%) → credit (chỉ "cần" và khi Σ số tiền × certainty < còn thiếu) |
| `project(...)` | chạy `engine.run_day` (FULL_AUTO như simulator) với thu chắc chắn + hóa đơn định kỳ + chi thiết yếu dự kiến; kiểm tra bảo toàn tiền; trả `risks` (ngày ví âm, khoản ứng hoàn không kịp) |
| `plan_rescue(...)` | ghép tất cả + câu mẫu (`fallback_texts`) |
| `write_texts(plan, state, llm, max_calls)` | tool `submit_rescue_text` (`RescueTexts` schema) → Pydantic + `texts_errors` (câu hỏi kết "?", không "vay/trả sau" khi không có credit, không "Hũ", có tin nhờ gia đình khi có group_fund) → retry 1 lần → giữ câu mẫu; cache theo số liệu |
| `confirm_rescue(state, plan_id, adjustments, now)` | xem dưới |

Hạn khoản ứng (`repay_by`) = hạn Quỹ − 2 ngày; `checkpoint` = hạn sớm nhất − 3 ngày (≥ hôm nay).
Chỉ Quỹ Nhà và Quỹ Mục tiêu có `deadline` tạo `InternalAdvance` (Sinh lời / Dự phòng không có hạn
nên không tạo khoản ứng).

## Confirm
1. Tìm phương án trong `UserState.rescue_plans` (404); `status == confirmed` → 409; `on_date` ≠ hôm
   nay → 409 (số dư đã đổi).
2. Áp `adjustments` lên nguồn lớp 1: 422 nếu âm, Quỹ không tồn tại / khóa, vượt số dư, "muốn" mà dùng
   Dự phòng / Quỹ Nhà. Tính lại khoản ứng, `shortfall`, `layer`, `checkpoint`.
3. Lớp 1 ≥ cần chi (`pay_now`): rút về ví → ví trả khoản cần chi (giao dịch `rescue-pay-<id>`) →
   phần tiền ăn gom thêm vào Quỹ thiết yếu (không để ở ví, tránh bị cất tiền thừa sang Quỹ khác) → thêm khoản ứng
   + `repay_first` đầu danh sách. Assert tổng sau = tổng trước − cần chi, không Quỹ / ví âm.
   Chưa đủ: không rút tiền khỏi Quỹ (tránh tiền nằm ở ví bị quét), chỉ tạo Lời dặn lớp 2.
4. Lời dặn lớp 2: frugal_mode → `add_rule` (duyệt là thêm quy tắc); pause / nhắc nợ / Quỹ nhóm /
   credit → `rescue` (duyệt không chuyển tiền, user tự làm / tự gửi tin).
5. ActionLog `rescue_advance` (`undo_until = None`: tiền đã trả ra ngoài), lý do ghi rõ user bấm
   "Gom & thanh toán" = đồng ý rõ ràng, kể cả ứng Quỹ Nhà (NEVER_AUTO `advance_from_bills`).

## Model (models.py ↔ types.ts)
- `RescueSource.message`, `RescueSource.rule`.
- `RescuePlan.on_date, gap, next_income, pay_now, question, risks, status`.
- `UserState.rescue_plans` (mọi bản đã xác nhận + 3 nháp gần nhất).
- `RescueConfirmPlanRequest {plan, adjustments}`, `RescueConfirmResult`.

## API
- `POST /users/{id}/rescue` (phiên thật, chỉ cho "hôm nay", 422 nếu `on_date` khác) → RescuePlan.
  LLM tính vào `LLM_DAILY_LIMIT_PER_USER` (dùng chung `store.llm_calls` với chat).
- `POST /users/{id}/rescue/confirm` → RescueConfirmResult; `POST /users/{id}/rescue/{plan_id}/confirm`
  → UserState (hợp đồng FE cũ).

## Dữ liệu demo
`data/fixtures/freelancer/state-rescue.json` (mới, viết tay theo kế hoạch fallback): 25/10, Quỹ Nhà
5,6tr giữ tiền nhà hạn 1/11, Dự phòng 1,8tr, Quỹ ăn uống thấp; mọi khoản thu đều < 0.5 certainty.
