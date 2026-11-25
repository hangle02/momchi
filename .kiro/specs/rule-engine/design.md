# Design: rule-engine

## Module
```
app/rules/engine.py     run_morning · apply_income · apply_payment · run_evening · run_day · tick
                        fund_coverage · fund_status · FULL_AUTO
app/rules/simulator.py  simulation_window · start_total · initial_balances · simulate
app/models.py           + TickRequest, TickResult
app/api/routes.py       POST /simulate (thay STUB), POST /tick
```

## Engine
- `_Run`: bản sao làm việc của một lượt (dict số dư Quỹ, ví, rules, advances) + danh sách
  `ActionLog`, `Proposal`, `SimEvent`, `set_aside`. Kết thúc → `DayResult(state, actions, proposals,
  events, set_aside)`.
- `_gate(key, action, moves, …)`: cổng quyền duy nhất. Id xác định `a-<key>` / `p-<key>`, key =
  `<yyyymmdd>-<idx>-<rule.type>` (giao dịch: `<tx.id>-<idx>-<type>`). Đã có trong `seen` → bỏ qua.
  Tự làm khi `action ∉ NEVER_AUTO`, `level_for(action) == auto_notify` và tổng ≤ `max_auto_amount`;
  ngược lại Proposal `transfer` với `payload = {from_fund, to_fund, amount}` (một lượt chuyển) hoặc
  `{moves: [...], amount}`; tiền ví đã hứa cho Proposal được giữ lại (`reserved`) để sweep không lấy.
- Tiền rảnh trong ví = `ví − mức giữ lại − reserved`, mức giữ lại = `max(keep_in_wallet,
  wallet_float.target)`.
- Map quy tắc → action: `on_income_split→income_split`, `repay_first→repay_advance`, còn lại trùng tên.
- Nguồn tự động hợp lệ: Quỹ tồn tại, không `ai_locked`, không thuộc `bills`/`goal`/`buffer`.
- Khoản chi trong engine là **phát lại lịch sử** (simulator): `route_payment` + áp `sources` vô điều
  kiện (ví được âm). Khoản chi trực tiếp của user vẫn qua `/route` → `process_payment` (payment-routing).
- `tick(state, now, seen, sales, phase)` = `run_day(state, state.today, [], …)` theo pha.

## Simulator
- Cửa sổ `[today−30, today−1]`. Giao dịch đã gán nhãn (`label_transactions`) để danh mục khớp analyzer.
- `start_total = max(0, tổng hiện tại − Σ ròng[start, today])`.
- `initial_balances`: ví đệm → Quỹ bills đủ Σ `bill_reserve` của Quỹ → phần còn lại theo tỉ lệ
  `on_income_split` (chuẩn hóa, bỏ Quỹ bills đã được nạp) → dư làm tròn về ví.
- Mỗi ngày gọi `run_day` với `FULL_AUTO` (mọi action auto_notify, hạn mức vô hạn), không tạo nhắc.
- Kiểm tra bảo toàn ngay trong `simulate` (lệch là lỗi lập trình → `RuntimeError`).
- Coverage cuối kỳ: `fund_coverage` với `rhythms` và lần có tiền kế tiếp từ `analyze()`.

## Quyết định / giả định
- Không mô phỏng lãi Sinh lời → `plan_end == baseline_end`.
- Góp Mục tiêu / Đồ dùng / Nhà chỉ lấy từ tiền rảnh trong ví; không rút Quỹ khác.
- Nhắc đồ dùng chỉ trong khoảng `[next_date − remind, next_date + 5]`, một Lời dặn mỗi chu kỳ.
- Merchant của chu kỳ lấy trong ngoặc ở `RestockReserve.name` ("Đồ dùng cá nhân (Hasaki)" → Hasaki).
