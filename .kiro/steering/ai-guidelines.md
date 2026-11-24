---
inclusion: fileMatch
fileMatchPattern: "backend/app/{planner,agent,llm}/**"
---

# Hướng dẫn khi viết code gọi LLM (planner / agent)

- Input cho LLM = **tóm tắt của analyzer** (JSON nhỏ): thu nhập theo tháng, khoản định kỳ
  (tên, số tiền, ngày), chi theo danh mục, chi trung bình/ngày, mục tiêu user nhập. Không gửi raw list.
- System prompt tiếng Việt, nêu rõ: vai trò trợ lý tài chính cá nhân cho Quỹ MoMo; chỉ dùng số liệu
  được cung cấp; không tư vấn đầu tư/chứng khoán/vay; trả JSON đúng schema.
- Planner: yêu cầu output khớp `app.models.Plan` (đưa JSON schema từ `Plan.model_json_schema()`
  vào prompt hoặc dùng tool với `inputSchema` để ép cấu trúc). Parse bằng Pydantic.
- Validator (code, không phải LLM) kiểm tra tối thiểu:
  - tổng `on_income_split.allocations` ≤ 1;
  - Quỹ `bills` đủ trả mọi khoản định kỳ analyzer tìm được;
  - `daily_allowance × 30` không vượt phần thu nhập dành cho chi tiêu;
  - mọi `fund_id` trong rules tồn tại trong `funds`; không số âm.
- Retry tối đa 2 lần, gửi kèm danh sách lỗi validator; vẫn fail → `planner/fallback.py`
  (template 50/30/20 điều chỉnh theo khoản cố định).
- Chat agent: tools chỉ **đọc** dữ liệu hoặc **tạo Proposal**; không tool nào sửa Quỹ trực tiếp.
- Ghi log `input_tokens`/`output_tokens` mỗi lần gọi để theo dõi chi phí.
- Mọi test dùng `MockLLM` với `queue` các `LLMResponse` dựng sẵn (cả case JSON hỏng để test retry).
