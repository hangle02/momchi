---
inclusion: always
---

# Tech stack & quy ước (Momchi)

## Stack
- **Backend**: Python 3.12, FastAPI, Pydantic v2, Mangum (chạy trên AWS Lambda). Quản lý gói: `uv`.
- **Frontend**: React 18 + TypeScript + Vite 5, Tailwind CSS v4, React Router 6, Recharts. Font Be Vietnam Pro.
  Màu dùng token trong `src/index.css` (theo design.md §3): chữ dùng `*-text` (`mint-text`, `amber-text`,
  `coral-text`), không dùng `mint`/`amber`/`coral` cho chữ nhỏ; trạng thái luôn có nhãn + icon, không chỉ màu.
- **AI**: Amazon Bedrock qua **Converse API** (`boto3` `bedrock-runtime`). Model mặc định
  Claude Haiku 4.5 (inference profile), fallback Amazon Nova — đổi bằng env `BEDROCK_MODEL_ID`.
- **Hạ tầng**: AWS SAM (`infra/template.yaml`): Lambda arm64 + HTTP API + DynamoDB on-demand +
  S3/CloudFront + AWS Budgets. Tổng ngân sách AWS: **20$**.

## Quy ước code
- Tiền luôn là `int` VND. Không dùng float cho tiền (tỉ lệ % thì dùng float 0..1).
- Model dùng chung nằm ở `backend/app/models.py`; FE mirror ở `frontend/src/lib/types.ts`
  — sửa một bên thì sửa bên kia.
- Logic tính toán (analyzer, rule engine, validator) phải **thuần, deterministic, có unit test**.
- Mọi output của LLM có cấu trúc phải parse bằng Pydantic và qua `planner/validator.py`;
  fail → gửi lỗi lại cho LLM (tối đa 2 lần) → fallback template.
- Chỉ gọi LLM qua `app.llm.client.get_llm()`. Test dùng `MockLLM` (không gọi mạng).
- Text hiển thị cho user: tiếng Việt, giọng Momchi theo design.md §8 (xưng "Momchi", gọi "bạn"). Dùng chữ "Quỹ",
  không dùng "Hũ". Tên biến/hàm: tiếng Anh.
- Python: ruff (line 100). TS: strict mode.

## Quy tắc chi phí LLM (giữ 20$)
- Dev/test: `LLM_PROVIDER=mock`. Chỉ bật `bedrock` khi cần thử prompt thật.
- Giới hạn `LLM_DAILY_LIMIT_PER_USER` (mặc định 30). Cache kế hoạch đã sinh cho persona demo.
- Gửi cho LLM **bản tóm tắt** do analyzer tính (tổng theo danh mục, khoản định kỳ…), không gửi
  nguyên danh sách hàng trăm giao dịch.
- Không bao giờ dùng token/tài khoản Kiro làm API cho backend (vi phạm ToS, rủi ro khóa tài khoản).

## Lệnh thường dùng
- Backend: `cd backend && uv sync && uv run uvicorn app.main:app --reload` (port 8000)
- Test BE: `cd backend && uv run pytest -q && uv run ruff check .`
- Frontend: `cd frontend && npm install && npm run dev` (port 5173, proxy /api → 8000)
- Test FE: `cd frontend && npm test && npm run build`
- Sinh lại dữ liệu persona: `cd backend && uv run python ../scripts/gen_synthetic.py`
- Deploy: `./scripts/deploy.sh`
