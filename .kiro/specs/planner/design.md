# Design: planner

| File | Vai trò |
|---|---|
| `app/planner/context.py` | Thuần: `build_context(analysis, today, goal, wallet_float)` → `PlanContext` (thu nhập/tháng, chi trung bình theo danh mục, chi bất thường/tháng, mục tiêu dự phòng, ví đệm, `wants_daily`) |
| `app/planner/fallback.py` | Thuần: `fallback_plan(ctx)` template khoản cố định + 50/30/20, `approx_vnd` |
| `app/planner/validator.py` | Thuần: `structural_errors(plan)` (dùng cả khi duyệt) + `validate_plan(plan, ctx)` (đủ R2) |
| `app/planner/prompt.py` | System prompt tiếng Việt, tool `submit_plan`, tin nhắn user (tóm tắt + ràng buộc + nháp) |
| `app/planner/planner.py` | `generate_plan(...)` → `PlanResult(plan, source, attempts)`: LLM → parse → validate → retry ≤ 2 → fallback; cache |
| `app/planner/approve.py` | Thuần: `approve_plan(state, plan, autonomy, now)` → `(UserState, ActionLog)` |
| `app/api/routes.py` | `POST /plan` (thay STUB), `POST /plan/approve` |
| `app/models.py` / `types.ts` | `PlanApproveRequest {plan, autonomy?}`; `PlanRequest.goal` tối đa 300 ký tự |
| `app/llm/client.py` | Thêm tham số tùy chọn `tool_choice` (Converse `toolChoice.tool`) để ép gọi tool |

## Quyết định
- **Id Quỹ chuẩn** (khớp fixture, rescue/simulate STUB): `nha`, `chi-tieu` | `an-uong` + `di-chuyen`,
  `vui-choi`, `do-dung`, `du-phong`, `muc-tieu`, `sinh-loi`. Prompt yêu cầu LLM dùng các id này.
- **Bố cục fallback**: Nhà & Hóa đơn (nếu có khoản cố định) · Ăn uống + Di chuyển tách riêng khi di chuyển
  ≥ 500k/tháng, không thì gộp "Quỹ Chi tiêu" · Vui chơi tự do · Đồ dùng cá nhân (nếu có chu kỳ) · Dự phòng ·
  Mục tiêu (nếu có goal) · Sinh lời. Quá 6 Quỹ thì bỏ Sinh lời (quét dư sang Dự phòng), rồi gộp Ăn uống + Di chuyển.
- **Tỉ lệ (điểm %, tổng = 100)**: Nhà = ⌈max(khoản định kỳ, chi TB nhóm nhà/hóa đơn) / thu⌉; Đồ dùng =
  ⌈tiền/tháng của chu kỳ⌉; Ăn uống/Di chuyển = chi TB thật; "muốn" ≤ 30%; Dự phòng ≥ max(5%, chi bất thường TB).
  Thừa → cắt "muốn" trước, rồi chi tiêu, rồi Mục tiêu. Dư → nửa Dự phòng, nửa Sinh lời/Mục tiêu.
- **Thu nhập/tháng** = TB các tháng đã trọn (trước tháng "hôm nay"). Chi TB bỏ khoản bất thường.
- **Mục tiêu Dự phòng**: thu < 10tr/tháng → 1tr (sinh viên); còn lại 1 tháng chi thiết yếu, làm tròn lên 500k.
- **`wants_daily`**: goal (bỏ dấu) chứa "han muc ngay", "moi ngay", "moi sang", "theo ngay", "rut ... ve vi".
- **LLM nhận bản nháp fallback** làm điểm xuất phát → ít lỗi hơn; LLM chỉnh theo mục tiêu, viết lại lý do.
- **Retry**: có toolUse → trả `toolResult` status `error` kèm lỗi; không có → tin nhắn text kèm lỗi.
  Exception khi gọi LLM → fallback ngay (không retry, không cache).
- **Cache**: dict trong process (tối đa 64 mục); mất khi Lambda cold start — chấp nhận cho demo.
- **Duyệt**: chia `wallet_balance` hiện tại (ban đầu = `starting_balance`). Sinh viên: 1,2tr − 100k ví đệm
  → Nhà 45% = 495k (khớp fixture `state.json`).
