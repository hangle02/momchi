---
title: Viết quy tắc dạng JSON
keywords: json, rule, schema, field, propose_rule_change, type, fund_id, rule_index
---

## JSON rule: cách viết chung (add, update, remove)
keywords: json, schema, rule object, propose_rule_change, rule_index, add, update, remove
Mỗi quy tắc là một object có "type" và các trường của loại đó. Id Quỹ (fund_id, from_fund, to_fund, top_up_from) lấy từ get_state. Tiền là số nguyên VND, ngày dạng YYYY-MM-DD, tỉ lệ từ 0 tới 1. Thêm: change "add" kèm rule. Sửa: gọi get_state với rule_index để lấy đủ trường, đổi phần cần đổi, rồi change "update" kèm rule_index và rule đầy đủ. Bỏ: change "remove" kèm rule_index. Đổi phần trăm tiền về thì dùng propose_income_share.

## JSON rule: on_income_split
keywords: allocations, fill_to, expires_on
{"type": "on_income_split", "allocations": {"an-uong": 0.6, "du-phong": 0.2}, "fill_to": {"nha": 8200000}, "min_income": 500000, "expires_on": null}. allocations: id Quỹ → tỉ lệ, tổng không quá 1. fill_to: Quỹ chi tiêu hoặc Quỹ Nhà & Hóa đơn được bù tới mức này trước khi chia. expires_on: ngày hết hạn nếu chỉ áp dụng tạm, không thì null.

## JSON rule: daily_allowance
keywords: from_fund, amount, expires_on
{"type": "daily_allowance", "from_fund": "an-uong", "amount": 150000, "expires_on": "2026-11-30"}. from_fund là Quỹ chi tiêu. Bỏ expires_on nếu dùng lâu dài. amount × 30 không được vượt phần tiền về chia cho Quỹ đó mỗi tháng; nếu có expires_on thì không vượt số dư Quỹ cộng phần được chia trong số ngày còn lại.

## JSON rule: sweep_leftover
keywords: to_fund, period, keep_in_wallet
{"type": "sweep_leftover", "to_fund": "du-phong", "period": "monthly", "keep_in_wallet": 100000}. period là "monthly" (tối ngày cuối tháng, mặc định), "weekly" (tối chủ nhật) hoặc "daily" (mỗi tối). to_fund phải là Quỹ Dự phòng, Tiết kiệm hoặc Mục tiêu. keep_in_wallet phải bằng target của quy tắc wallet_float.

## JSON rule: sweep_surplus
keywords: to_fund, min_income, gom phần vượt mức, ngày nhận lương
{"type": "sweep_surplus", "to_fund": "du-phong", "min_income": 5000000}. Khi có tiền về từ min_income trở lên (0 = mọi lần), trước khi chia, gom phần vượt mức cần của các Quỹ chi tiêu vào to_fund. to_fund phải là Quỹ Dự phòng, Tiết kiệm hoặc Mục tiêu. Chỉ được một rule loại này.

## JSON rule: bill_reserve
keywords: fund_id, name, amount, day_of_month, remind_days_before
{"type": "bill_reserve", "fund_id": "nha", "name": "Tiền nhà", "amount": 4500000, "day_of_month": 6, "remind_days_before": 3}. fund_id phải là Quỹ loại bills. day_of_month từ 1 tới 31.

## JSON rule: goal_contribution
keywords: fund_id, amount, period
{"type": "goal_contribution", "fund_id": "da-lat", "amount": 200000, "period": "weekly"}. period là "weekly" hoặc "monthly". fund_id phải là Quỹ loại goal. Tạo Quỹ Mục tiêu mới thì dùng propose_fund: code tự thêm quy tắc góp.

## JSON rule: restock_reserve
keywords: expected_amount, next_date, interval_days
{"type": "restock_reserve", "fund_id": "do-dung", "name": "Đồ dùng cá nhân (Watsons)", "expected_amount": 513000, "next_date": "2026-11-07", "interval_days": 31, "remind_days_before": 5}. fund_id là Quỹ chi tiêu. Số tiền, ngày và chu kỳ lấy từ get_analysis section restock.

## JSON rule: wallet_float, repay_first
keywords: target, top_up_from, instant_topup
{"type": "wallet_float", "target": 100000, "top_up_from": "an-uong", "instant_topup": true}: chỉ được một rule loại này, top_up_from là Quỹ chi tiêu; đổi target thì sửa luôn keep_in_wallet của sweep_leftover. {"type": "repay_first"} không có trường nào khác.
