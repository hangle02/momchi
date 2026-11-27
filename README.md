# Momchi: Chi tiêu thông minh như mẹ

**Momchi** là trợ lý AI chạy trên **Quỹ MoMo** có sẵn:
- đọc lịch sử thanh toán của người dùng;
- đề xuất cách chia tiền vào các Quỹ, gắn cho mỗi Quỹ một **quy tắc** dễ hiểu, **mô phỏng** kết quả;
- **trừ đúng Quỹ** khi thanh toán (GrabFood → Quỹ Ăn uống, GrabBike → Quỹ Di chuyển);
- hiểu **nhịp chi thật** (đi chợ mỗi tuần, đồ dùng cá nhân 1–2 tháng mua một đợt), để dành dần và nhắc trước khi đồ sắp hết, kèm ngày sale gần nhất;
- đỡ người dùng khi **cần tiền gấp**: ứng tạm từ chính các Quỹ của họ, tự hoàn trả; nếu vẫn thiếu thì cùng gom từ gia đình, bạn bè qua Quỹ nhóm.

Người dùng luôn là chủ: chọn mức tự động, khóa Quỹ, tạm dừng và hoàn tác. *Bạn đặt luật chơi, Momchi giữ luật giúp bạn.*

> Chủ đề MoMo Tech Day: **Trợ lý AI** (trợ lý tài chính).
> Đây là bản mô phỏng, không phải sản phẩm chính thức của MoMo. Không có tiền thật; dữ liệu giao dịch là dữ liệu giả lập (synthetic).

- **Link dùng thử:** _(điền URL CloudFront sau khi deploy)_
- **Tài khoản thử:**
  - **Dùng thử không cần đăng ký:** màn đầu tiên có 3 thẻ hồ sơ demo: Bình (sinh viên), An (văn phòng), Chi (freelancer).
  - **Tài khoản demo** (đăng nhập được, mật khẩu chung `momchi2026`): `demo_an` (An, văn phòng) · `demo_binh` (Bình, sinh viên) · `demo_chi` (Chi, freelancer). Mỗi trình duyệt một phiên riêng nên nhiều người dùng chung tài khoản demo không đè dữ liệu của nhau; ngày "hôm nay" là ngày demo 2/11/2026 (đổi được).
  - **Tạo tài khoản của bạn:** "Tạo tài khoản" (tên đăng nhập 3–24 ký tự `a-z 0-9 _ .`, mật khẩu 8–128 ký tự) → trả lời vài câu về thu nhập, tiền nhà, chi tiêu → Momchi dựng 6 tháng chi tiêu giả lập giống bạn làm điểm xuất phát (kết thúc hôm qua). Từ đó tài khoản đi theo **ngày thật** (giờ Việt Nam), bạn tự ghi khoản chi, khoản thu, tiền mặt; dữ liệu lưu lâu dài. Momchi không nối ví MoMo thật: số dư và Quỹ là sổ theo dõi bạn tự ghi.

## Chạy local

Yêu cầu: [uv](https://docs.astral.sh/uv/) (tự cài Python 3.12) và Node.js 20+.

```bash
./scripts/bringup.sh            # bật backend :8000 + frontend :5173, LLM giả lập
./scripts/bringup.sh --bedrock  # dùng AI thật trên Bedrock (tốn tiền, cần AWS credentials)
```

Lần đầu script tự chạy `uv sync`, `npm install` và tạo `backend/.env` từ `.env.example`. Khi sẵn sàng, script in link vào thẳng từng hồ sơ demo. Ctrl+C tắt cả hai server.

<details><summary>Chạy tay từng phần</summary>

```bash
# Backend: http://localhost:8000/docs
cd backend && cp .env.example .env && uv sync
uv run uvicorn app.main:app --reload

# Frontend: http://localhost:5173 (terminal khác)
cd frontend && npm install && npm run dev
```
</details>

`.env` mặc định đặt `LLM_PROVIDER=mock`, chạy không cần AWS. Muốn dùng AI thật thì đặt `LLM_PROVIDER=bedrock`, cấu hình AWS credentials và chọn `BEDROCK_MODEL_ID` (xem `backend/.env.example`).

Test:
```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

Sinh lại dữ liệu demo: `cd backend && uv run python ../scripts/gen_synthetic.py`

## Deploy lên AWS

Yêu cầu thêm AWS CLI và SAM CLI.
1. Lần đầu: `cd infra && sam build && sam deploy --guided`. Stack name: `momchi`. Nhập email nhận cảnh báo ngân sách.
2. Các lần sau: `./scripts/deploy.sh`. Script lần lượt build/deploy backend, build frontend với URL API, upload lên S3 và invalidate CloudFront.

Kiến trúc: React (S3 + CloudFront) → API Gateway HTTP API → Lambda (FastAPI + Mangum) → DynamoDB. AI gọi Amazon Bedrock qua Converse API. Ngân sách được giám sát bằng AWS Budgets.

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 4, React Router 6, Recharts, font Be Vietnam Pro (Google Fonts) |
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

Xem [.kiro/steering/structure.md](.kiro/steering/structure.md). Thiết kế UI/UX: [design.md](design.md). Tài liệu cho nhóm nằm trong [docs/](docs/):
- [docs/implementation-plan.md](docs/implementation-plan.md): kế hoạch tổng
- [docs/huong-dan-doi.md](docs/huong-dan-doi.md): cách làm việc, phân công, checklist nộp bài
- [docs/kiro-prompts.md](docs/kiro-prompts.md): prompt giao việc cho Kiro theo thứ tự

## Phần thật, phần mô phỏng và giới hạn

| Thật | Mô phỏng |
|---|---|
| Phân tích giao dịch, AI đề xuất Quỹ + quy tắc, trừ đúng Quỹ, rule engine & mô phỏng, ứng cứu, chat agent, quyền & nhật ký | Quỹ, số dư, thanh toán, chuyển tiền, Quỹ nhóm, gửi tin nhắn (không kết nối MoMo); dữ liệu giao dịch synthetic |

_(Cập nhật bảng này khi hoàn thiện MVP.)_
