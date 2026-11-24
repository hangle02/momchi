# Quỹ Autopilot

Trợ lý AI cho **Quỹ MoMo**. Ứng dụng đọc lịch sử thanh toán của người dùng, đề xuất cách chia tiền vào nhiều Quỹ, gắn **quy tắc** cho từng Quỹ (hạn mức ngày, quét phần dư sang Quỹ sinh lời, giữ tiền hóa đơn, góp mục tiêu), **mô phỏng** kết quả, rồi vận hành các quy tắc đó. Mọi thay đổi đều do người dùng duyệt.

> Chủ đề MoMo Tech Day: **Trợ lý AI** (trợ lý tài chính).
> Đây là bản mô phỏng, không phải sản phẩm chính thức của MoMo. Không có tiền thật; dữ liệu giao dịch là dữ liệu giả lập (synthetic).

- **Link dùng thử:** _(điền URL CloudFront sau khi deploy)_
- **Tài khoản thử:** không cần đăng ký. Màn đầu tiên cho chọn 1 trong 3 hồ sơ demo: `sinhvien`, `vanphong`, `freelancer`.

## Chạy local

Yêu cầu: [uv](https://docs.astral.sh/uv/) (tự cài Python 3.12) và Node.js 20+.

```bash
# Backend: http://localhost:8000/docs
cd backend && cp .env.example .env && uv sync
uv run uvicorn app.main:app --reload

# Frontend: http://localhost:5173 (terminal khác)
cd frontend && npm install && npm run dev
```

`.env` mặc định đặt `LLM_PROVIDER=mock`, chạy không cần AWS. Muốn dùng AI thật thì đặt `LLM_PROVIDER=bedrock`, cấu hình AWS credentials và chọn `BEDROCK_MODEL_ID` (xem `backend/.env.example`).

Test:
```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

Sinh lại dữ liệu demo: `python3 scripts/gen_synthetic.py`

## Deploy lên AWS

Yêu cầu thêm AWS CLI và SAM CLI.
1. Lần đầu: `cd infra && sam build && sam deploy --guided`. Stack name: `quy-autopilot`. Nhập email nhận cảnh báo ngân sách.
2. Các lần sau: `./scripts/deploy.sh`. Script lần lượt build/deploy backend, build frontend với URL API, upload lên S3 và invalidate CloudFront.

Kiến trúc: React (S3 + CloudFront) → API Gateway HTTP API → Lambda (FastAPI + Mangum) → DynamoDB. AI gọi Amazon Bedrock qua Converse API. Ngân sách được giám sát bằng AWS Budgets.

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 4, React Router 6, Recharts |
| Backend | Python 3.12, FastAPI, Pydantic 2, pydantic-settings, Mangum, boto3 |
| AI | Amazon Bedrock: Claude Haiku 4.5 (Anthropic), dự phòng Amazon Nova |
| Hạ tầng | AWS Lambda, API Gateway, DynamoDB, S3, CloudFront, AWS Budgets, AWS SAM |
| Dev tools | uv, ruff, pytest, vitest |

## Tài sản có sẵn và thư viện mã nguồn mở

- Thư viện mã nguồn mở: các gói trong `backend/pyproject.toml` và `frontend/package.json` (bảng trên), dùng theo license MIT/BSD/Apache-2.0 của từng gói.
- Dữ liệu giao dịch: do nhóm tự sinh bằng `scripts/gen_synthetic.py`. Không dùng dữ liệu thật của MoMo hay của người dùng.
- Bối cảnh sản phẩm: tài liệu case "Quỹ MoMo" do MoMo cung cấp (chỉ dùng cho mục đích học tập).
- _(Bổ sung: icon, font, ảnh, template… nếu có dùng.)_

## Công cụ AI đã dùng

- **Kiro** (AWS): IDE agentic dùng để viết code theo spec (`.kiro/specs/`) và steering (`.kiro/steering/`).
- **Claude Code** (Anthropic): hỗ trợ lập kế hoạch và dựng khung repo.
- **Amazon Bedrock (Claude Haiku 4.5 / Amazon Nova)**: mô hình AI chạy trong sản phẩm (phân tích, lập kế hoạch Quỹ, chat agent).
- _(Bổ sung các công cụ khác nếu có, ví dụ thiết kế bằng Figma AI…)_

## Cấu trúc thư mục

Xem [.kiro/steering/structure.md](.kiro/steering/structure.md). Tài liệu cho nhóm nằm trong [docs/](docs/):
- [docs/implementation-plan.md](docs/implementation-plan.md): kế hoạch tổng
- [docs/huong-dan-doi.md](docs/huong-dan-doi.md): cách làm việc, prompt spec cho Kiro, checklist nộp bài

## Phần thật, phần mô phỏng và giới hạn

| Thật | Mô phỏng |
|---|---|
| Phân tích giao dịch, AI đề xuất Quỹ + quy tắc, rule engine & mô phỏng, chat agent | Quỹ, số dư, chuyển tiền (không kết nối MoMo); dữ liệu giao dịch synthetic |

_(Cập nhật bảng này khi hoàn thiện MVP.)_
