# Requirements: rescue (Cần tiền gấp, ứng cứu 2 lớp)

Nguồn: design.md §7D, §7G; `.kiro/steering/ai-guidelines.md` (mục Rescue); product.md §7.

## R1. Khoảng thiếu (code tính, deterministic)
1. Input: số tiền cần chi, lý do, `is_need`, ngày (mặc định "hôm nay" của UserState) + UserState +
   Analysis (`upcoming_income` có `certainty`, `receivables`, `rhythms`, `recurring`).
2. Lần có tiền kế tiếp = khoản thu **chắc chắn** (certainty ≥ 0.9) đầu tiên từ hôm nay; không có thì
   khoản thu dự kiến đầu tiên; không có nữa thì 30 ngày.
3. Chi thiết yếu (Ăn uống, Di chuyển) đến hôm trước lần có tiền kế tiếp tính bằng `expected_spend`
   theo nhịp chi thật (không chia đều); danh mục không có nhịp chi dùng chi trung bình/ngày.
4. Khoảng thiếu = cần chi + chi thiết yếu − tiền đang có (ví + Quỹ chi tiêu thiết yếu).
5. Khoản thu không đều (certainty < 0.9) chỉ được tính 50% khi xét khả năng hoàn trả.

## R2. Lớp 1: ứng nội bộ
1. Lấy từ Quỹ có `needed_by` xa nhất trước (Sinh lời/Dự phòng → Mục tiêu → Quỹ chi tiêu "muốn" /
   Đồ dùng → phần dư Quỹ thiết yếu → Quỹ Nhà sau cùng). Bỏ qua Quỹ `ai_locked`.
2. Luôn giữ lại tiền ăn/đi lại tối thiểu đến lần có tiền kế tiếp (không lấy phần đó của ví / Quỹ thiết yếu).
   Số cần gom = đúng khoản cần chi: phần tiền ăn còn thiếu (`gap − need`) không gom thêm, chỉ báo một câu;
   ví âm trong mức đó khi mô phỏng không tính là rủi ro (không giảm ứng Quỹ Nhà, không chặn thanh kéo).
3. Quỹ Nhà & Hóa đơn chỉ được ứng khi tiền về trước `needed_by − 2 ngày` (tính theo R1.5) ≥ số ứng,
   và không đụng tiền hóa đơn đến hạn trước khoản thu đó.
4. Quỹ Nhà / Mục tiêu có hạn bị ứng → `InternalAdvance` (hạn hoàn = hạn − 2 ngày) + rule `repay_first`.
5. `checkpoint` = D-3 trước hạn sớm nhất của các Quỹ bị ứng.
6. Mô phỏng tiếp các ngày tới (rule engine, khoản thu chắc chắn + hóa đơn + chi thiết yếu dự kiến)
   để xác nhận không ngày nào âm và khoản ứng được hoàn kịp; có rủi ro thì ghi `risks`.

## R3. Lớp 2: gom từ bên ngoài (khi lớp 1 chưa đủ)
1. Thứ tự: `reduce_need` → `frugal_mode` (rule `daily_allowance` có `expires_on`) →
   `pause_subscription` → `collect_receivable` → `group_fund` → `extra_income`.
2. `credit` CHỈ khi tổng kỳ vọng của mọi nguồn trên vẫn không đủ, ghi rõ là phương án cuối.
3. `is_need = False` ("muốn"): không dùng Quỹ Dự phòng, không ứng Quỹ Nhà, không Quỹ nhóm, không vay.

## R4. LLM (diễn giải, không bịa số)
1. Một câu hỏi lại để giảm số tiền cần chi (VD "Máy còn bảo hành không?").
2. `summary` giọng Momchi, nói rõ "chỉ kẹt tiền vài ngày" hay "thật sự thiếu".
3. Soạn tin nhờ gia đình (Quỹ nhóm) và nhắc nợ để **người dùng tự gửi**.
4. Output qua tool + Pydantic; lỗi → retry 1 lần → câu mẫu (fallback). Test dùng MockLLM.

## R5. API
1. `POST /users/{id}/rescue` → RescuePlan (lưu nháp vào phiên).
2. `POST /users/{id}/rescue/{plan_id}/confirm` {adjustments} → UserState (hợp đồng FE có sẵn) và
   `POST /users/{id}/rescue/confirm` {plan, adjustments} → RescueConfirmResult.
3. Confirm: rút tiền lớp 1 vào ví, đủ thì trả khoản cần chi (ghi giao dịch), phần người dùng kéo thêm quá
   khoản cần chi (tối đa phần tiền ăn còn thiếu) vào Quỹ thiết yếu; tạo InternalAdvance + `repay_first`; Lời dặn cho các nguồn lớp 2; ActionLog kèm lý do
   (user bấm "Gom & thanh toán" = đồng ý rõ ràng, kể cả ứng Quỹ Nhà).
4. Bảo toàn tiền, không Quỹ âm; 422 nếu nguồn vượt số dư / Quỹ khóa / trái quy tắc "muốn";
   404 nếu không có phương án; 409 nếu đã xác nhận hoặc phương án đã cũ (khác ngày).
