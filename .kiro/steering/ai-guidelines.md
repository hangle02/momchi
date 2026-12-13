---
inclusion: fileMatch
fileMatchPattern: "backend/app/{planner,agent,llm,rules}/**"
---

# Hướng dẫn khi viết code AI / quy tắc (planner, agent, rules)

## Chia việc: code tính, AI diễn giải
- **Code (deterministic, có test)**:
  - phân tích giao dịch, dự báo khoản thu kèm độ chắc chắn;
  - phân loại theo từ khóa, chọn Quỹ (routing);
  - rule engine, simulator;
  - tính khoảng thiếu và chọn nguồn ứng cứu;
  - validator.
- **AI (LLM)**:
  - suy luận ra cấu trúc Quỹ + quy tắc hợp hoàn cảnh;
  - phân loại lô giao dịch lạ;
  - hỏi lại ngữ cảnh (VD "máy còn bảo hành không?");
  - viết lời giải thích và lời dặn;
  - soạn tin nhờ gia đình / nhắc nợ cho **người dùng tự gửi**;
  - hội thoại.

## Input/Output
- Input cho LLM = **tóm tắt** do analyzer tính (JSON nhỏ), không gửi nguyên danh sách giao dịch.
- System prompt tiếng Việt, gồm:
  - vai trò: Momchi, "mẹ tâm lý", trợ lý tài chính cá nhân trên Quỹ MoMo;
  - chỉ dùng số liệu được cung cấp;
  - không tư vấn đầu tư, chứng khoán; không chủ động gợi ý vay;
  - trả JSON đúng schema.
- Output có cấu trúc: dùng tool với `inputSchema` (từ `Model.model_json_schema()`) để ép cấu trúc, parse bằng Pydantic.

## Planner
Validator (code) kiểm tra tối thiểu:
- tổng `allocations` ≤ 1;
- Quỹ `bills` đủ trả các khoản định kỳ;
- `daily_allowance × 30` không vượt phần thu dành cho chi tiêu;
- mọi `fund_id` tồn tại;
- mỗi danh mục chi chính (ăn uống, di chuyển) thuộc đúng 1 Quỹ `categories`;
- luôn có 1 Quỹ `buffer`;
- không có số âm.

Fail thì retry tối đa 2 lần kèm danh sách lỗi; vẫn fail thì `planner/fallback.py`.

Thu nhập không đều (`income_type != "regular"`): `on_income_split.fill_to` = mức sàn bù trước khi
chia %, theo thứ tự chi thiết yếu (~14 ngày) → hóa đơn cả tháng → đợt mua đồ dùng. Chỉ trỏ Quỹ
spending/bills; tháng ít tiền thì Dự phòng chỉ nhận phần dư. Logic ở `rules/engine.split_income`
(dùng chung cho engine + simulator), mirror ở `frontend/src/lib/coverage.ts` (`settleTodayIncome`).

## Routing (`rules/routing.py`)
- Thứ tự: `RoutingOverride` → từ khóa → LLM phân loại lô giao dịch có `confidence` = 0 (`routing_llm.py`, cache theo merchant).
- Áp dụng theo quyền ở `rules/payment.py` (`process_payment`, thuần); route chỉ lo LLM + lưu store.
- `confidence < 0.7` thì `needs_confirmation`: tạo Proposal `routing_confirm`. User chọn thì lưu `RoutingOverride`.
- **Ví đệm** (`WalletFloat`): tiền đã chia hết vào Quỹ nên ví gần như 0đ. Giữ sẵn `target` trong ví cho ví liên kết.
  - `timing` theo kênh: CONFIRM → `pay_from_fund`; LINKED + ví đủ → `refill_after` (nạp lại từ đúng Quỹ);
    LINKED + ví thiếu → `topup_before` (**tính năng đề xuất MoMo**, MVP mô phỏng).
  - Còn thiếu thì `shortfall` > 0: báo trước + gợi ý "Cần tiền gấp".
  - `sweep_leftover.keep_in_wallet` phải bằng `wallet_float.target`.
  - `sweep_leftover.period`: kế hoạch mới luôn `monthly` (code đặt sau validator, `planner/sweep_period.py`); người dùng tự đổi sang weekly/daily.
- Phần Quỹ không đủ thì ví đệm chịu. **Không bao giờ** tự lấy từ Quỹ `bills`/`goal`/`buffer`. Bỏ qua Quỹ `ai_locked`.

## Nhịp chi & chu kỳ mua (`analyzer/patterns.py` ✅)
- **Không chia đều theo ngày.** Nhu cầu của Quỹ = `expected_spend(rhythm, …)` theo nhịp thật (`daily` / `weekly_lump`).
  Độ phủ dùng `coverage()`. Ngay sau buổi đi chợ, Quỹ thấp vẫn có thể "Ổn".
- `daily_allowance` chỉ đề xuất khi người dùng thích phong cách hạn mức ngày (như persona B), không làm mặc định.
- Chu kỳ mua (`detect_restock_cycles`): cần ≥ 3 lần và khoảng cách đều (cv ≤ 0.25). Planner tạo Quỹ Đồ dùng cá nhân +
  `restock_reserve` (mức góp tuần = `weekly_saving_for`).
- Nhắc (`restock_reminder`): trước 5 ngày, gợi ý sale chỉ khi ≤ 5 ngày sau ngày dự kiến. LLM chỉ viết câu nhắc;
  **không** khuyến khích mua thêm, **không** bịa giá hay khuyến mãi. Lịch sale là tham khảo.
- Dữ liệu chỉ có cửa hàng + số tiền: nói "đồ dùng ở Watsons", không đoán tên món nếu người dùng chưa khai.

## Rescue (`rules/rescue.py`)
- Khoảng thiếu = số tiền cần + chi thiết yếu đến lần có tiền **chắc chắn** kế tiếp − tiền đang có.
- Thu nhập đều = chắc chắn; không đều thì nhân hệ số (VD 0.5).
- **Lớp 1**:
  - lấy từ Quỹ có `needed_by` xa nhất trước;
  - giữ tiền ăn tối thiểu đến lần có tiền kế tiếp;
  - Quỹ Nhà chỉ được ứng khi tiền chắc chắn về trước `needed_by − 2 ngày` ≥ số ứng;
  - tạo `InternalAdvance` + rule `repay_first`.
- **Lớp 2**: các `RescueSource` theo mức "ít đau" tăng dần; `credit` chỉ khi mọi nguồn khác không đủ.
- Đặt `checkpoint` = D-3 trước hạn sớm nhất. Mô phỏng để số dư không âm ngày nào.
- "Muốn" (`is_need=False`): không dùng `buffer`, không ứng Quỹ Nhà.

## Agent & quyền
- Tools chỉ **đọc** hoặc **tạo Proposal**; không tool nào sửa Quỹ trực tiếp.
- Mọi hành động tự động phải qua `AutonomySettings.level_for(action)`.
- Action thuộc `NEVER_AUTO` luôn thành Proposal. Ghi `ActionLog` (kèm `undo_until`) cho mọi việc đã làm.
- Proposal bị từ chối thì không đề xuất lại trong `snooze_days`.
- Câu trả lời nói Momchi "đã ghi / đã soạn / đã chuyển" mà lượt đó không có tool nào chạy: `run_chat` nhắc
  model một lần (`CLAIM_NUDGE`); vẫn nói sai thì bỏ câu đó, dùng câu của code (`claims_action` trong `agent/loop.py`).
- Mọi chữ từ Bedrock đi qua `clean_text()` (`llm/client.py`): bỏ `<thinking>…</thinking>`, thẻ `<response>`
  và emoji (Nova hay viết ra; tên Quỹ trong kết quả tool có emoji).

## Chi phí & test
- Ghi log `input_tokens`/`output_tokens` mỗi lần gọi.
- Mọi test dùng `MockLLM` với `queue` dựng sẵn (cả case JSON hỏng để test retry).
- Mọi chỗ gọi LLM phải bắt lỗi và có đường lui (từ khóa / kế hoạch mẫu / câu mẫu): `GuardedLLM` ném
  `LLMLimitReached` khi hết lượt tổng trong ngày.

## Eval (`backend/evals/`)
- Đổi prompt / schema / validator thì chạy lại phần liên quan: `python -m evals.run --parts plan` (hoặc
  `rescue`, `chat`, `categorize`). Mock để thử harness; Bedrock thật để đo (tốn tiền, `--max-calls` chặn cứng).
- Tiêu chí: planner 100% qua validator sau retry, p95 < 20s; câu chữ không có từ cấm (`evals/checks.py`)
  và mọi số tiền LLM viết phải có trong số liệu code đã gửi.
- Kết quả thật 27/11 (Nova Lite): planner 3/3 lần đầu, p95 9,7s; chat 6/6; phân loại tập khó từ khóa
  7,3% → +LLM 46%; ≈ 0,0011$/phiên demo. Báo cáo: `docs/eval/2026-11-27-*`.
- `data/eval/messy.json` là tập giữ riêng: **không** chỉnh từ khóa analyzer theo tập này.
- Đổi analyzer/planner làm `plan_cache` hết hợp lệ → `test_committed_plan_cache_still_valid` đỏ → chạy lại
  `evals.run --parts plan --write-plan-cache --yes`.
