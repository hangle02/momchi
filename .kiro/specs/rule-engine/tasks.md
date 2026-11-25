# Tasks: rule-engine

- [x] 1. `models.py`: `TickRequest`, `TickResult`; mirror FE `types.ts`. _(R4.2)_
- [x] 2. `engine.py`: `_Run` + cổng quyền `gate` (level_for, max_auto_amount, NEVER_AUTO, id xác định,
  `reserved`), nguồn được phép (không `ai_locked`, không rút `bills`/`goal`/`buffer`). _(R1.9, R1.10)_
- [x] 3. `engine.py` pha sáng: `wallet_float`, `daily_allowance`, nhắc `restock_reserve`
  (`restock_reminder`, một Lời dặn mỗi chu kỳ). _(R1.1, R1.7, R1.8)_
- [x] 4. `engine.py` trong ngày: khoản thu → `repay_first` → `on_income_split` (ngưỡng, ưu tiên quy tắc
  tạm thời, làm tròn 1.000đ); khoản chi → `route_payment`, `low_balance`, `shortfall` 1 lần/ngày, dời
  chu kỳ đồ dùng theo lần mua thật. _(R1.2, R1.3, R1.7)_
- [x] 5. `engine.py` pha tối: `bill_reserve`, `goal_contribution`, `restock_reserve` (`weekly_saving_for`),
  `sweep_leftover` (chừa `max(keep_in_wallet, wallet_float.target)`). _(R1.4–R1.6)_
- [x] 6. `engine.py`: `fund_need` / `fund_coverage` / `fund_status` theo nhịp chi (`expected_spend`). _(R2)_
- [x] 7. `simulator.py`: `simulation_window`, `start_total`, `initial_balances`, `simulate` qua engine với
  `FULL_AUTO`, kiểm tra bảo toàn. _(R3)_
- [x] 8. `routes.py`: thay STUB `/simulate`; thêm `/tick`. FE `api.ts`: `tick`. _(R4)_
- [x] 9. Test `tests/test_rule_engine.py`: số tính tay từng quy tắc, ca An thứ 2 vẫn "ok", cổng quyền,
  idempotent, simulator ca nhỏ + bảo toàn tiền 3 persona, API.
- [x] 10. Cập nhật `structure.md`, `app/rules/__init__.py`.
- [ ] 11. (spec chat-agent / autonomy) Duyệt Lời dặn `transfer` do engine tạo (payload `from_fund`/`to_fund`
  hoặc `moves`; `from_fund = None` khi user cần chọn nguồn) và hoàn tác ActionLog theo payload.
- [ ] 12. (sau) `/route` dời `next_date` của `restock_reserve` khi user mua thật (hiện chỉ engine/simulator làm);
  lãi Sinh lời trong mô phỏng; dựng lại `simulate.json` fixture bằng simulator thật nếu cần.
