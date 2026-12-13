# Requirements: planner

Kế hoạch Quỹ (design.md §7A bước 3): từ `Analysis` (analyzer ✅) + mục tiêu tùy chọn của user, đề xuất
3–6 Quỹ + quy tắc + "Vì sao?". LLM đề xuất, code kiểm tra (ai-guidelines.md §Planner).

## R1 · POST /api/users/{id}/plan {goal?}
- R1.1 Chạy `analyze()` trên giao dịch của phiên tới "hôm nay", ví đệm = `suggest_wallet_float` nếu từng
  chi qua ví liên kết, không thì 200k. Trả `Plan` (không lưu, không đổi số dư).
- R1.2 Gọi LLM qua `get_llm()` với tool `submit_plan` (`inputSchema` = `Plan.model_json_schema()`, ép gọi
  tool). Input = **tóm tắt** do code tính + ràng buộc + bản nháp của code, không gửi danh sách giao dịch.
- R1.3 Output parse bằng Pydantic rồi qua `validator.py`. Fail → gửi danh sách lỗi lại cho LLM, tối đa
  2 lần retry. Vẫn fail (hoặc LLM lỗi mạng) → `fallback.py`.
- R1.4 Cache theo (persona, hash Analysis + mục tiêu + hôm nay + ví đệm): cùng input không gọi LLM lần 2.
- R1.5 Ghi log `input_tokens`/`output_tokens` mỗi lần gọi.

## R2 · Nội dung kế hoạch (validator kiểm tra)
- R2.1 3–6 Quỹ, id duy nhất (không phải `vi`); mỗi danh mục thuộc tối đa 1 Quỹ, chỉ Quỹ `spending`/`bills`
  có `categories`; ăn uống, di chuyển (nếu có chi) thuộc **đúng 1** Quỹ.
- R2.2 Đúng 1 Quỹ `buffer`, không có danh mục; mức góp/tháng ≥ chi bất thường trung bình/tháng và > 0.
- R2.3 Có `on_income_split`, tổng `allocations` ≤ 1, không số âm, mọi `fund_id` tồn tại và đúng loại Quỹ.
- R2.4 Quỹ `bills` đủ trả các khoản định kỳ (allocation × thu nhập/tháng ≥ tổng khoản định kỳ của Quỹ);
  khoản định kỳ nào cũng thuộc một Quỹ.
- R2.5 Đúng 1 `wallet_float` với `target` = mức ví đệm code tính; `sweep_leftover.keep_in_wallet` = target.
  Sau validator, code đặt `sweep_leftover.period = "monthly"` cho mọi nguồn kế hoạch (`sweep_period.py`).
- R2.6 Có `restock_cycles` → Quỹ chứa danh mục đó + `restock_reserve` đúng số của analyzer.
- R2.7 Không có `daily_allowance` trừ khi mục tiêu của user nói thích hạn mức ngày; khi có thì
  `amount × 30` ≤ phần thu chia cho Quỹ nguồn.
- R2.8 `summary` và mọi `reason` khác rỗng, tiếng Việt giọng Momchi, trích số trong Analysis.
- R2.9 `expected_monthly_income` và số dư Quỹ (= 0) do code đặt, không lấy từ LLM.

## R3 · Fallback (template)
- Quỹ theo khoản cố định (Nhà & Hóa đơn) + 50/30/20: "muốn" ≤ 30%, dự phòng ≥ 5%, phần dư vào tiết kiệm.
  Luôn hợp lệ theo R2 với cả 3 persona.

## R4 · POST /api/users/{id}/plan/approve {plan, autonomy?}
- R4.1 Kiểm tra cấu trúc (user được xóa/sửa thẻ nên bỏ các kiểm tra "nội dung" như R2.4, R2.6): sai → 422.
- R4.2 Đã duyệt rồi (hoặc đã có Quỹ) → 409, không đổi gì.
- R4.3 Tạo Quỹ + rules vào UserState, `plan_approved = true`, lưu `autonomy` nếu có.
- R4.4 Chia tiền trong ví: giữ lại mức ví đệm, phần còn lại chia theo `on_income_split` (làm tròn
  xuống nghìn), dư ở lại ví. Bỏ qua `balance` trong body. Tổng (ví + Quỹ) không đổi.
- R4.5 Ghi một `ActionLog` "tạo Quỹ theo kế hoạch bạn duyệt".
