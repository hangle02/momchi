# Hướng dẫn làm việc cho đội — Quỹ Autopilot

Đọc kèm: [implementation-plan.md](implementation-plan.md) (plan tổng), [.kiro/steering/](../.kiro/steering/) (context cho Kiro).

## 1. Cài đặt máy (mỗi người, ~10 phút)

Cần: Python qua [`uv`](https://docs.astral.sh/uv/), Node 20+, Kiro IDE, git. Người làm infra cần thêm AWS CLI + SAM CLI.

```bash
# Backend — terminal 1
cd backend
cp .env.example .env            # mặc định LLM_PROVIDER=mock, không tốn tiền
uv sync
uv run uvicorn app.main:app --reload     # http://localhost:8000/docs

# Frontend — terminal 2
cd frontend
npm install
npm run dev                     # http://localhost:5173 (proxy /api → 8000)
```

Kiểm tra: mở http://localhost:5173 → thấy 3 hồ sơ demo → bấm một hồ sơ → vào màn "AI hiểu bạn".

Test trước khi push:
```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

## 2. Làm việc với Kiro

**Steering** (`.kiro/steering/`) đã viết sẵn — Kiro tự đọc ở mọi phiên: `product.md` (sản phẩm, nguyên tắc), `tech.md` (stack, quy ước, chi phí LLM), `structure.md` (cấu trúc, cách thêm tính năng), `ai-guidelines.md` (tự nạp khi sửa planner/agent/llm). Ai đổi quyết định quan trọng thì cập nhật steering để cả đội và Kiro cùng biết.

**Quy trình một spec** (cho phần lõi):
1. Mở Kiro → *Spec* → dán prompt ở mục 3 → Kiro sinh `requirements.md`.
2. Đọc kỹ, sửa acceptance criteria cho đúng ý → duyệt → Kiro sinh `design.md` → duyệt → `tasks.md`.
3. Nhờ 1 người khác review `design.md` (5 phút) trước khi cho Kiro chạy tasks.
4. Chạy từng task, đọc diff, chạy test. Commit theo từng task.

**Tiết kiệm credit Kiro** (mỗi tài khoản 40$, phải đủ 4 tuần):
- Spec mode chỉ cho 5 spec lõi bên dưới. Sửa UI nhỏ, đổi text, fix lỗi vặt → dùng chat/vibe ngắn hoặc tự sửa.
- Đưa đúng file liên quan vào context (`#file`), đừng để Kiro quét cả repo.
- Không dùng Kiro để viết slide/tài liệu dài.
- Có thể thêm **Agent Hook** trong Kiro (Kiro panel → Agent Hooks): khi lưu file `backend/**/*.py` → chạy `uv run pytest -q`. Chỉ bật nếu credit còn dư — hook gọi agent cũng tốn credit.

## 3. Năm spec lõi — chủ sở hữu & prompt khởi tạo

| Spec | Chủ (gợi ý) | Tuần | Phụ thuộc |
|---|---|---|---|
| `analyzer` | AI/Data | 1 | dữ liệu persona (đã có) |
| `rule-engine` | Backend | 2 | models.py (đã có) |
| `planner` | AI/Data | 2 | analyzer |
| `frontend-core` | Frontend | 1–2 | API analyzer/planner (dùng mock JSON trước) |
| `chat-agent` | AI/Data + Backend | 3 | planner, rule-engine |

Prompt dán vào Kiro (sửa thêm nếu cần):

**analyzer**
> Tạo spec "analyzer" cho backend/app/analyzer: từ list[Transaction] tính (1) thu nhập theo tháng và phân loại đều/biến động (hệ số biến thiên), (2) phát hiện khoản định kỳ (cùng merchant, số tiền ±10%, lặp hằng tháng) kèm ngày trong tháng, (3) phân loại category bằng rule theo merchant/mô tả, phần không khớp gom lại để LLM phân loại theo lô, (4) tổng chi theo danh mục/tháng và chi trung bình/ngày cho chi biến đổi, (5) 3–5 insight dạng dữ liệu (chưa phải câu văn). Endpoint GET /api/users/{id}/analysis. Test độ chính xác bằng `labels` trong backend/data/personas/*.json (mục tiêu category ≥90%, recurring ≥95%).

**rule-engine**
> Tạo spec "rule-engine" cho backend/app/rules: engine áp dụng 5 loại Rule trong app/models.py lên một danh sách Fund theo từng ngày, với ví MoMo là một "fund" đặc biệt; simulator chạy lại lịch sử giao dịch 30 ngày gần nhất (chi tiêu trừ vào ví, thu nhập kích hoạt on_income_split), trả về chuỗi số dư theo ngày của từng Quỹ + ví, các sự kiện (quỹ cạn, hóa đơn được giữ đủ, tiền quét sang sinh lời) và so sánh với baseline không có quy tắc. Endpoint POST /api/users/{id}/simulate. Thuần Python, deterministic, test bằng số tính tay.

**planner**
> Tạo spec "planner" cho backend/app/planner theo .kiro/steering/ai-guidelines.md: nhận output analyzer (+ mục tiêu tùy chọn user nhập), gọi LLM qua get_llm() để sinh Plan (3–6 Fund + rules + reason tiếng Việt trích số liệu), parse Pydantic, validator.py kiểm tra ràng buộc, retry tối đa 2 lần kèm lỗi, fallback.py khi thất bại, cache plan theo (user_id, hash input). Endpoint POST /api/users/{id}/plan. Test với MockLLM: JSON đúng, JSON hỏng → retry, vẫn hỏng → fallback.

**frontend-core**
> Tạo spec "frontend-core" cho frontend: thay Placeholder các màn Insights, Plan, Simulate, Funds bằng UI thật mobile-first trong MobileShell; Insights hiển thị số liệu analyzer + insight; Plan hiển thị thẻ Quỹ (emoji, tên, số tiền/tháng, quy tắc, lý do) với nút sửa/xóa/chấp nhận; Simulate vẽ biểu đồ đường Recharts số dư từng Quỹ theo ngày + thẻ "bạn đã có thể dư thêm X"; Funds hiển thị Quỹ đã chấp nhận. Có loading/error state; tiền dùng formatVND. Khi backend chưa xong, dùng mock JSON trong src/mocks/.

**chat-agent**
> Tạo spec "chat-agent" cho backend/app/agent và màn Chat + Action Center: vòng lặp tool use qua Bedrock Converse (tối đa 5 vòng), tools get_funds, get_spending_summary, simulate, propose_fund, propose_rule_change — tool propose_* chỉ tạo Proposal (status pending), không sửa Quỹ. API POST /api/users/{id}/chat, GET proposals, POST approve/reject (approve mới áp dụng thay đổi). Lưu lịch sử chat theo user. FE: màn Chat với gợi ý câu hỏi mẫu ("Tháng sau mình đi Đà Lạt 3 triệu", "Sao quỹ ăn uống hết nhanh vậy?"), màn Action Center duyệt/từ chối.

## 4. Git & phân công

- Branch `main` luôn deploy được. Mỗi người làm trên `feat/<spec>-<mô-tả>`, PR nhỏ, 1 người review.
- Commit message: `feat(analyzer): phát hiện khoản định kỳ`, `fix(fe): …`.
- **Không commit** `.env`, `node_modules/`, `.venv/`, khóa AWS.
- Deploy chỉ do người phụ trách infra chạy (`./scripts/deploy.sh`), sau khi `main` pass test.

## 5. Ngân sách AWS (20$) — ai cũng phải biết

- Dev luôn để `LLM_PROVIDER=mock`. Muốn thử prompt thật: báo nhóm, chạy với 1 persona, ghi lại số token.
- **Ngày 1 (infra):** vào Bedrock console bật quyền dùng model; gọi thử Claude Haiku 4.5 + Nova Lite; kiểm tra trong Billing xem credit có áp dụng cho Claude không (Claude tính phí qua AWS Marketplace). Không áp dụng → đổi `BedrockModelId` sang Nova.
- Budget alarm đã có trong template (25/50/75% của 20$) gửi về `BudgetEmail`.
- Trước buổi chấm: cache kế hoạch của 3 persona, kiểm tra Cost Explorer.

## 6. Definition of Done (mỗi tính năng)

- [ ] Test pass (BE pytest + ruff, FE vitest + build).
- [ ] Chạy được với `LLM_PROVIDER=mock` và đã thử ít nhất 1 lần với Bedrock thật.
- [ ] Text tiếng Việt, có loading/error state, xem ổn ở màn hình 375px.
- [ ] Cập nhật steering/README nếu thêm lệnh, env var hoặc quyết định mới.

## 7. Checklist bài nộp Tech Day (tuần 4)

- [ ] Link CloudFront mở được từ máy lạ, mạng 4G, chế độ ẩn danh.
- [ ] PDF hướng dẫn **≤1 trang A4**: link sản phẩm, cách chọn hồ sơ demo, 3 bước trải nghiệm chính.
- [ ] Zip mã nguồn (không có `node_modules`, `.venv`, `.env`, `.aws-sam`) + README đủ mục. 
- [ ] Slide **≤10 trang** PDF (không sửa được sau khi nộp — duyệt kỹ).
- [ ] Đã warm-up Lambda và kiểm tra ngân sách còn lại trước giờ chấm.
