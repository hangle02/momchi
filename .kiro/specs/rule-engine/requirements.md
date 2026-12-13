# Requirements: rule-engine

Rule engine chạy 8 loại quy tắc Quỹ lên `UserState` theo từng ngày (design.md §6, §7B, §7G, §7H) và
simulator "nếu áp dụng từ tháng trước" (§7A bước 4). Ví là `WALLET_ID`. Thuần, deterministic.

## R1 · Engine theo ngày (`app/rules/engine.py`)
- R1.1 Một ngày gồm 3 pha: **sáng** (`wallet_float` nạp ví lên `target` từ `top_up_from`, rồi
  `daily_allowance`, nhắc `restock_reserve`), **trong ngày** (từng giao dịch theo thứ tự), **tối**
  (`bill_reserve` → `goal_contribution` → `restock_reserve` → `sweep_leftover`).
- R1.2 Khoản thu: vào ví; nếu có `repay_first` thì hoàn `InternalAdvance` hạn gần nhất trước, phần
  còn lại mới chia theo `on_income_split` (khoản thu ≥ `min_income`; ưu tiên quy tắc tạm thời có
  `expires_on`).
- R1.3 Khoản chi: luôn đi qua `route_payment` để trừ đúng Quỹ; Quỹ thiếu thì ví chịu phần còn lại
  (event `low_balance`); ví âm thì event `shortfall` (tối đa 1 lần/ngày). Không bỏ qua khoản chi nào.
- R1.4 `sweep_leftover` luôn chừa lại `max(keep_in_wallet, wallet_float.target)`; `weekly` chạy tối
  chủ nhật, `monthly` tối ngày cuối tháng, `daily` mỗi tối. Mặc định (model + kế hoạch mới) là `monthly`.
- R1.5 `bill_reserve`: từ `hạn − remind_days_before` đến trước hạn, Quỹ phải có đủ tổng các hóa đơn
  sắp đến hạn của Quỹ đó; thiếu thì nạp từ tiền rảnh trong ví, còn thiếu thì event `low_balance` +
  Lời dặn (`transfer`, chưa có nguồn — user chọn).
- R1.6 `goal_contribution` (weekly: tối thứ 2, monthly: ngày 1) và `restock_reserve` (tối thứ 2, mức
  `weekly_saving_for` trên phần còn thiếu) lấy từ tiền rảnh trong ví (trên mức ví đệm), không vượt
  `target`/`expected_amount`.
- R1.7 `restock_reserve`: khi `restock_reminder()` trả kết quả (≤ 5 ngày sau ngày dự kiến) tạo một
  Proposal `restock_reminder` cho mỗi chu kỳ. Lần mua thật (≥ ½ `expected_amount` trừ vào Quỹ đó)
  dời `next_date = ngày mua + interval_days`.
- R1.8 Bỏ qua quy tắc có `expires_on < hôm nay`.
- R1.9 Trước MỖI hành động gọi `AutonomySettings.level_for(action)`: `auto_notify` và số tiền ≤
  `max_auto_amount` → làm, ghi `ActionLog` (`undo_until` 24h); ngược lại → Proposal `transfer`.
  Hành động trong `NEVER_AUTO` luôn là Proposal. Quỹ `ai_locked` không bao giờ bị chạm; không lấy
  tiền tự động từ Quỹ `bills`/`goal`/`buffer`.
- R1.10 Idempotent: id ActionLog/Proposal xác định theo ngày + quy tắc; chạy lại cùng ngày bỏ qua
  việc đã làm/đã đề xuất.
- R1.11 Bảo toàn tiền: tổng (ví + Quỹ) sau = trước + thu − chi.

## R2 · Độ phủ (theo nhịp chi thật, design.md §5)
- R2.1 Quỹ chi tiêu: số dư ÷ Σ `expected_spend` các danh mục của Quỹ tới hôm trước lần có tiền kế
  tiếp (không chia đều theo ngày). Quỹ có `restock_reserve`: số dư ÷ `expected_amount`.
- R2.2 Quỹ Nhà & Hóa đơn: số dư ÷ tổng hóa đơn sắp đến hạn. Dự phòng/Mục tiêu: số dư ÷ `target`.
  Sinh lời / không có nhu cầu: 10.0.
- R2.3 Ca An: thứ 2, vừa đi chợ chủ nhật, Quỹ Ăn uống 400k, ăn trưa ~50k/ngày, thứ 6 có lương →
  nhu cầu 200k, độ phủ 2.0, "ok".

## R3 · Simulator (`app/rules/simulator.py`)
- R3.1 Chạy lại 30 ngày lịch sử gần nhất (hôm qua lùi 29 ngày) với một `Plan` qua engine (mọi việc
  coi như đã cho phép tự làm), trả `SimulationResult`.
- R3.2 Số tiền đầu kỳ = tổng tiền hiện tại − dòng tiền ròng từ đầu kỳ tới hôm nay (≥ 0). Đầu kỳ:
  giữ ví đệm trong ví, đủ hóa đơn cho Quỹ Nhà & Hóa đơn, phần còn lại chia theo tỉ lệ `on_income_split`.
- R3.3 Baseline "không có quy tắc": mọi tiền ở ví; `baseline_end_balance = đầu kỳ + thu − chi`.
  `plan_end_balance == baseline_end_balance` (không mô phỏng lãi Sinh lời).
- R3.4 Quỹ không bao giờ âm; ví chỉ âm vào ngày có `shortfall`. `set_aside` = tiền chuyển vào Quỹ
  Dự phòng/Sinh lời/Mục tiêu trong kỳ. `coverage` theo R2 cho mọi Quỹ.
- R3.5 Test bảo toàn tiền cho cả 3 persona.

## R4 · API
- R4.1 `POST /api/users/{id}/simulate {plan?}`: không gửi plan thì dùng kế hoạch đã duyệt, chưa có
  thì kế hoạch mẫu của persona; không có gì → 422.
- R4.2 `POST /api/users/{id}/tick {phase?}` (`morning` | `evening` | `all`, mặc định `all`): chạy
  engine cho "hôm nay", lưu state, ghi ActionLog/Proposal mới, trả `TickResult`.
