---
inclusion: always
---

# Tech stack & quy ước (Momchi)

## Stack
- **Backend**: Python 3.12, FastAPI, Pydantic v2, Mangum (chạy trên AWS Lambda). Quản lý gói: `uv`.
- **Frontend**: React 18 + TypeScript + Vite 5, Tailwind CSS v4, React Router 6, Recharts. Font Be Vietnam Pro.
  Màu dùng token trong `src/index.css` (theo design.md §3): chữ dùng `*-text` (`mint-text`, `amber-text`,
  `coral-text`), không dùng `mint`/`amber`/`coral` cho chữ nhỏ; trạng thái luôn có nhãn + icon, không chỉ màu.
- **AI**: từ 10/12/2026 chỉ dùng **model local trên Jetson** (`LLM_PROVIDER=local`: llama-server
  `--jinja`, API kiểu OpenAI, cấu hình `LOCAL_LLM_BASE_URL` / `LOCAL_LLM_API_KEY`; `app/llm/local.py`
  đổi định dạng Converse sang OpenAI). **Không gọi Bedrock hay Gemini bằng API key nữa.** Code vẫn
  viết theo định dạng Converse; `BedrockLLM` / `GeminiLLM` còn trong code nhưng không bật.
- **Hạ tầng** (từ 10/12/2026): Docker Compose trên server tự host (nginx + FastAPI, dữ liệu file trên volume), AI local trên Jetson. Bản AWS cũ: AWS SAM (`infra/template.yaml`): Lambda arm64 + HTTP API + DynamoDB on-demand +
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
- Dev/test: `LLM_PROVIDER=mock`. Cần thử prompt thật thì dùng `local` (miễn phí). Không bật
  `bedrock` / `gemini`, không đặt `LOCAL_LLM_FALLBACK` (sẽ gọi AI trả tiền khi Jetson mất mạng).
- Giới hạn `LLM_DAILY_LIMIT_PER_USER` (mặc định 30, tính cả `/plan`) và `LLM_GLOBAL_DAILY_LIMIT`
  (mặc định 300, tổng mọi user/phiên, chỉ áp dụng khi `bedrock`; hết lượt → `LLMLimitReached`, bên gọi fallback).
- Kế hoạch LLM đã lưu cho persona demo: `backend/data/plan_cache/<persona>.json`, ghi bằng
  `evals.run --write-plan-cache` (bằng model local, không dùng Bedrock); chỉ dùng khi cùng ngày demo, cùng ví đệm, không mục tiêu và còn qua validator.
- Prompt caching Bedrock: `LLM_PROMPT_CACHE` (chỉ có tác dụng với Bedrock, hiện không dùng).
- Gửi cho LLM **bản tóm tắt** do analyzer tính (tổng theo danh mục, khoản định kỳ…), không gửi
  nguyên danh sách hàng trăm giao dịch.
- Không bao giờ dùng token/tài khoản Kiro làm API cho backend (vi phạm ToS, rủi ro khóa tài khoản).

## Lệnh thường dùng
- Backend: `cd backend && uv sync && uv run uvicorn app.main:app --reload` (port 8000)
- Test BE: `cd backend && uv run pytest -q && uv run ruff check .`
- Frontend: `cd frontend && npm install && npm run dev` (port 5173, proxy /api → 8000)
- Test FE: `cd frontend && npm test && npm run build`
- Sinh lại dữ liệu persona: `cd backend && uv run python ../scripts/gen_synthetic.py` (kèm bộ eval phân loại `backend/data/eval/messy.json`)
- Eval LLM: `cd backend && uv run python -m evals.run --provider mock` (miễn phí);
  model local: `LLM_PROVIDER=local uv run python -m evals.run --provider local` (miễn phí, cần Jetson bật).
  Không eval bằng Bedrock / Gemini.
- Deploy (từ 10/12/2026): Docker Compose trên momchi-server (`pd26t2@100.84.7.90`, cổng 8080, thư mục
  `~/momchi`), hướng dẫn `docs/docker.md`. Bản AWS cũ (`./scripts/deploy.sh`, `docs/deploy.md`) không dùng nữa.
