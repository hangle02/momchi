# Tasks: onboarding-screens

- [x] 1. `lib/categories.ts`: tên + emoji tiếng Việt cho danh mục. _(R1.3)_
- [x] 2. `lib/insights.ts` + test: câu cho mọi kind insight (analyzer thật + fixture cũ), nhịp chi,
  chu kỳ mua, chi TB theo danh mục, phân tích rỗng. _(R1)_
- [x] 3. `lib/planDraft.ts` + test: lưu/đọc/xóa nháp, xóa Quỹ (bỏ quy tắc + phần %), không xóa Dự phòng,
  đổi tên, tiền/tháng, `applyRuleEdit` có kiểm tra (tiền int, ngày, tổng % ≤ 100%). _(R2)_
- [x] 4. `lib/simulation.ts` + `lib/onboarding.ts` + test: series ≤ 6 + màu, dữ liệu biểu đồ, tóm tắt
  (set_aside, tiền nhà luôn đủ, cuối kỳ = baseline), sự kiện theo ngày, `buildAutonomy`, lưu bản duyệt. _(R3, R4)_
- [x] 5. `lib/useAsync.ts`, `lib/errors.ts` (501 → câu riêng). _(R5)_
- [x] 6. `FundCard`: thêm `amountLabel`, `children` (tương thích ngược). Component `Onboarding.tsx`
  (StepHeader, Section, PrimaryButton), `RuleFieldEditor`, `ApproveStep`. _(R2, R4)_
- [x] 7. `pages/Insights.tsx`. _(R1, R5)_
- [x] 8. `pages/Plan.tsx`: Giữ / Sửa / Xóa, "Vì sao?", sửa phần gạch chân, ô mục tiêu → `POST /plan`,
  "Về kế hoạch gốc", "Mô phỏng". _(R2, R5)_
- [x] 9. `pages/Simulate.tsx`: thẻ kết quả, biểu đồ + legend bật/tắt + bảng, sự kiện, bước duyệt →
  `PUT /autonomy` → `/home`. _(R3, R4, R5)_
- [x] 10. `App.tsx`: nối 3 route (Simulate tải lười); `Login` xóa nháp khi chọn hồ sơ.
- [x] 11. `npm test && npm run build` xanh; `pytest` + `ruff` backend.

## Còn lại (ngoài phạm vi)
- Backend chưa có endpoint lưu kế hoạch đã duyệt / tạo Quỹ thật: FE lưu `localStorage`
  (`momchi:onboarding:<persona>`), spec P0 nối với backend (`plan_approved`).
- `/plan`, `/simulate` còn STUB: `goal` và `plan` đã sửa được gửi lên nhưng backend chưa dùng.
