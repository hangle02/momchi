# Design: onboarding-screens

## Module
| File | Vai trò |
|---|---|
| `src/lib/categories.ts` | Tên + emoji tiếng Việt cho `Category` |
| `src/lib/insights.ts` | Thuần: câu cho `Insight`, nhịp chi, chu kỳ mua, chi TB theo danh mục |
| `src/lib/planDraft.ts` | Thuần: nháp kế hoạch (lưu/đọc storage), xóa/đổi tên Quỹ, sửa field quy tắc, tiền/tháng |
| `src/lib/simulation.ts` | Thuần: chọn series (≤ 6), dữ liệu biểu đồ, tóm tắt kết quả, lọc sự kiện |
| `src/lib/onboarding.ts` | Thuần: dựng `AutonomySettings` từ lựa chọn, lưu kế hoạch đã duyệt |
| `src/lib/useAsync.ts` | Hook tải dữ liệu: `loading / error / data / reload` |
| `src/lib/errors.ts` | Câu lỗi thân thiện (501 = chưa có dữ liệu mẫu cho hồ sơ) |
| `src/pages/Insights.tsx`, `Plan.tsx`, `Simulate.tsx` | 3 màn |
| `src/components/RuleFieldEditor.tsx` | Ô sửa một field quy tắc (mở khi chạm phần gạch chân) |
| `src/components/ApproveStep.tsx` | Chọn mức tự động + công tắc trừ đúng Quỹ + "Duyệt kế hoạch" |
| `src/components/FundCard.tsx` | Mở rộng (tương thích ngược): `amountLabel`, `children` |

## Quyết định
- **Nháp kế hoạch**: `sessionStorage["momchi:plan-draft:<persona>"] = {plan, kept[], edited, goal}`.
  Backend chưa có endpoint lưu kế hoạch đã duyệt → lưu `localStorage["momchi:onboarding:<persona>"]`
  (plan + autonomy + approved_at); spec P0 nối với backend.
- **Xóa Quỹ**: bỏ Quỹ, bỏ quy tắc có `ruleFundId === id`, bỏ key trong `on_income_split.allocations`
  (không chia lại tự động — phần % ở lại ví, người dùng tự quyết). Quỹ `buffer` không xóa được.
- **Tiền/tháng** của Quỹ = `allocations[id] × expected_monthly_income` (làm tròn nghìn).
- **Sửa field**: `applyRuleEdit(rule, field, raw)` trả `{rule}` hoặc `{error}`; field theo `ruleSegments`
  (`amount`, `min_income`, `keep_in_wallet`, `target`, `expected_amount`, `day_of_month`,
  `remind_days_before`, `interval_days`, `next_date`, `expires_on`, `period`, `allocations.<fid>`).
  Kiểm tra tổng % ở cấp plan (`editPlanRule`).
- **Màu biểu đồ**: 6 màu Quỹ tách biệt, hợp tông (mint `#1E9E6A`, brand `#D82D8B`, xanh dương `#3B7DD8`,
  amber `#E69B3A`, tím `#7C5CC4`, nâu `#A0613A`) + ví xám `#7A6B72` nét đứt. Mặc định bật ví + 5 Quỹ đầu;
  bật tối đa 6 đường cùng lúc. Màu gán theo thứ tự series cố định để không đổi khi bật/tắt.
- `/simulate` tải lười (`React.lazy`) vì Recharts nặng; bundle chính ~212 kB.
- **Tóm tắt mô phỏng**: `billsAlwaysOk` = không có `low_balance`/`shortfall` ở Quỹ `bills`;
  `lowCount` = số `low_balance`; `shortfallDays` = số ngày ví âm. Tổng cuối kỳ hiện cả plan + baseline;
  chênh lệch (nếu có) gọi là "lãi Sinh lời".
- **Autonomy**: `default_level` = mức chọn; công tắc bật → `payment_routing`, `wallet_float` =
  `auto_notify`; tắt → mức chọn nhưng không cao hơn `ask_first`. Hạn mức 300k, snooze 7 ngày (= default backend).
- **Câu insight**: hỗ trợ kind của analyzer thật (`income_pattern`, `unexpected_total`, `weekly_lump`,
  `restock_cycle`, `receivables_total`, `category_change`, `recurring_total`, `top_category`) và kind cũ
  trong fixture (`income_regular`, `income_variable`, `spend_ratio`, `receivables_open`).
- Test: vitest thuần cho các module `lib/` (repo chưa có testing-library).
