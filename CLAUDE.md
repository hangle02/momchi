# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Momchi

Luật dự án (sản phẩm, Quỹ, không web search về Momchi, thứ tự đọc steering) nằm ở **@AGENTS.md** — đọc trước.
File này chỉ thêm phần thực hành cho Claude Code.

## Chạy và kiểm tra

| Việc | Lệnh (từ gốc repo) |
|---|---|
| Bật cả app (cài đặt lần đầu, chờ sẵn sàng, in link) | `./scripts/bringup.sh` (không dùng `--gemini` / `--bedrock`, xem quy ước AI bên dưới) |
| Backend (LLM giả lập, không tốn tiền) | `cd backend && STORE_BACKEND=file uv run uvicorn app.main:app --port 8000 --reload` (dữ liệu lưu ở `backend/.local/store.json`, không mất khi nạp lại) |
| Frontend dev | `cd frontend && npx vite --port 5173` (proxy `/api` → :8000; cổng 8000 bận thì đặt `API_TARGET`) |
| Test backend | `cd backend && uv run pytest -q` (~20s) |
| Một test backend | `cd backend && uv run pytest tests/test_rescue.py -q -k <tên>` |
| Một test frontend | `cd frontend && npx vitest run tests/components/HomeFunds.test.tsx` (test nằm ở `frontend/tests/`, không phải `src/`) |
| Lint backend | `cd backend && uv run ruff check .` |
| Test + typecheck frontend | `cd frontend && npx tsc -b --noEmit && npx vitest run` (~5s) |
| Build production | `cd frontend && npx vite build` |
| Chạy lịch hằng ngày (như EventBridge 21:00) | `cd backend && STORE_BACKEND=file uv run python -m app.jobs` |
| Eval LLM (miễn phí) | `cd backend && uv run python -m evals.run --provider mock` |
| Eval phát lại câu trả lời Bedrock đã ghi (miễn phí, không mạng) | `cd backend && uv run python -m evals.run --provider replay` (cassette ở `evals/cassettes/<model>/`; đổi prompt/tool spec làm khóa đổi → `no_cassette`; không ghi lại bằng Bedrock/Gemini, dùng eval local thay thế) |
| Eval với model local (miễn phí, cần Jetson bật) | `cd backend && LLM_PROVIDER=local uv run python -m evals.run --provider local` |
| ~~Eval LLM thật qua Bedrock/Gemini~~ | **Không chạy nữa** (quy ước AI bên dưới). Dùng eval local. |

- **Quy ước AI (từ 10/12/2026): chỉ dùng AI local trên Jetson (`LLM_PROVIDER=local`). Không gọi Bedrock hay Gemini bằng API key nữa**: không đặt `LLM_PROVIDER=gemini|bedrock`, không đặt `LOCAL_LLM_FALLBACK`, không chạy `bringup.sh --gemini|--bedrock`, không eval/ghi cassette/ghi plan cache bằng Bedrock/Gemini. Việc trước đây cần AI thật thì làm bằng local, không làm được bằng local thì báo người dùng.
- `LLM_PROVIDER` mặc định là `mock` (`backend/app/config.py`); muốn AI thật thì dùng `local`.
- Local (`LLM_PROVIDER=local`, llama-server `--jinja` trên Jetson, API kiểu OpenAI): `LOCAL_LLM_BASE_URL`, `LOCAL_LLM_API_KEY` trong `backend/.env`; `app/llm/local.py` đổi định dạng Converse sang OpenAI. Miễn phí nên không qua `GuardedLLM`. `LOCAL_LLM_FALLBACK=gemini|bedrock` (không dùng, xem quy ước AI) bọc `FallbackLLM`: local mất mạng thì gọi provider đó (qua `GuardedLLM`, tốn tiền, có trần) và 60 giây sau mới thử lại local. Eval local không dùng dự phòng.
- Gemini (không dùng nữa, xem quy ước AI; Google AI Studio, model mặc định `gemini-4-hydrogen`): khóa `GEMINI_API_KEY` nằm trong `backend/.env`. `app/llm/gemini.py` đổi định dạng Converse sang Gemini (schema, `toolUse`/`toolResult`, `thoughtSignature`), nên nơi gọi LLM vẫn viết theo Converse. Cassette eval ghi theo model: đổi model thì `--provider replay` báo `no_cassette`.
- Skill dự án: `/run-demo` bật cả hai server, `/check` chạy toàn bộ kiểm tra rồi tóm tắt.
- Hooks (`.claude/settings.json`):
  - Sửa `.py` trong `backend/` thì ruff chạy ngay; sửa `.ts/.tsx` trong `frontend/` thì tsc chạy ngay. Lỗi được trả về để sửa luôn.
  - Trước khi dừng lượt, test của phần code đã đổi được chạy lại (có cache, code không đổi thì bỏ qua). Test đỏ thì sửa, không báo "xong". Hook chỉ theo dõi `backend/{app,tests,data}` và `frontend/src`: chỉ sửa `frontend/tests/` hay `backend/evals/` thì tự chạy test.
- Đổi analyzer/planner có thể làm `backend/data/plan_cache/` hết hợp lệ (`test_committed_plan_cache_still_valid` đỏ). Trước đây ghi lại bằng `evals.run --parts plan --write-plan-cache --yes` với Bedrock: **không làm nữa** (quy ước AI); thử ghi bằng local, không được thì báo người dùng.

## Kiến trúc tổng quan

Bản đồ module + bảng API: `.kiro/steering/structure.md` (chưa có các phần lớp an toàn, Sinh lời, `/profiles` bên dưới). Phần dưới là luồng chính, phải đọc nhiều file mới thấy:

- **Đường đi của request**: `app/main.py` (FastAPI, Mangum `handler` cho Lambda) → `api/routes.py` / `api/auth_routes.py` (prefix `/api`) → `identity.py` xác định user_id → `store.get_store()` (`STORE_BACKEND`: `memory` local/test, `dynamodb` khi deploy).
- **Tiền đi qua 4 lớp**: `analyzer` (đọc lịch sử, deterministic) → `planner` (LLM đề xuất Quỹ + quy tắc → `validator` → thử lại ≤2 → `fallback` bằng code; `approve` tạo Quỹ) → `rules` (`engine` chạy quy tắc theo ngày, `routing` + `payment` trừ đúng Quỹ khi thanh toán, `simulator` mô phỏng 30 ngày, `rescue` ứng cứu, `autonomy` cổng quyền + undo) → `agent` (chat tool-loop, chỉ tạo **Proposal**; tiền chỉ di chuyển khi user duyệt qua `agent/proposals.py`).
- **Code quyết, không qua LLM** (lớp an toàn và chính sách):
  - `agent/safety.py`: tin chat có dấu hiệu lừa đảo / định vay được `run_chat` trả câu soạn sẵn, không gọi LLM, không tạo Proposal.
  - `rules/transfer_guard.py` (`POST /users/{id}/transfer-check`, UI `TransferTry.tsx`): chấm dấu hiệu trước khi chuyển tiền; chỉ cảnh báo, không chặn, không đổi state.
  - `planner/interest.py`: bật Sinh lời cho mọi Quỹ (cờ hiển thị, không đổi tiền), áp sau validator cho kế hoạch LLM, bản mẫu và plan cache.
  - `planner/merge_saving.py`: chạy ngay sau `interest.py`, gộp Quỹ Sinh lời (`saving`) vào Quỹ Dự phòng (tỉ lệ chia, quy tắc cất tiền thừa), nên kế hoạch mới không có Quỹ Sinh lời riêng dù LLM, prompt hay plan cache còn tạo nó. State đã duyệt từ trước còn Quỹ `sinh-loi` vẫn chạy (không migrate); frontend giữ hỗ trợ loại `saving`.
  - `planner/sweep_period.py`: chạy sau `merge_saving.py`, đặt `sweep_leftover.period = "monthly"` (cất tiền thừa trong ví tối ngày cuối tháng) cho mọi kế hoạch mới, vì người dùng không chi đều theo ngày. Schema planner vẫn chỉ cho daily/weekly (plan cache, cassette giữ nguyên). Người dùng đổi chu kỳ trên thẻ quy tắc hoặc qua chat; chính sách không chạy lại lúc duyệt, state đã duyệt giữ chu kỳ cũ.
  - `rules/rescue.py` (Cần tiền gấp): code tính mọi con số, LLM chỉ viết câu hỏi/tóm tắt. Gom **đúng khoản cần chi** (`Gap.target = need`); tiền ăn còn thiếu (`food_deficit` = `gap − need`) chỉ báo một câu, ví âm trong mức đó bị `beyond_food` bỏ khỏi rủi ro (không giảm ứng Quỹ Nhà), còn Quỹ thiếu tiền hóa đơn vẫn là rủi ro thật. `texts_errors` chặn tóm tắt nói "không đụng Quỹ X" khi phương án có lấy Quỹ X (thử lại 1 lần rồi về câu mẫu). Frontend phản chiếu ở `src/lib/rescue.ts` (`gathered`, `foodShort`, `fundTakeRows` vẽ thanh từng Quỹ).
- **LLM luôn có đường lui bằng code**: `llm/client.py` chọn `GeminiLLM` (`llm/gemini.py`), `BedrockLLM` hoặc `MockLLM` theo `LLM_PROVIDER`; mọi chỗ gọi LLM (planner, routing_llm, rescue, agent) đều có fallback, nên test chạy hết với mock. Giới hạn của mock: chat chỉ trả câu dự phòng (vẫn ghi được khoản tiền mặt), còn đề xuất Quỹ mới qua chat cần AI thật. Không thấy đề xuất ở local thì chưa chắc là bug.
- **Trần lượt LLM** (giữ ngân sách): `GuardedLLM` trong `llm/client.py` giới hạn phần của khách và tổng toàn hệ thống mỗi ngày, còn trần theo từng user do `api/routes.py` tính rồi truyền vào `LLMBudget`/`BudgetedLLM` (`agent/tools.py`); các con số nằm trong `config.py`; `CallerMiddleware` (`main.py`) đánh dấu request không đi qua `/api/users/acct:` là khách. Hết lượt thì ném `LLMLimitReached` và nơi gọi rơi về fallback, nên câu trả lời "ngây ngô" trên bản deploy có thể là do hết trần.
- **Deploy**: bản demo chạy Docker Compose trên server tự host (`web` nginx + `api` FastAPI, store file trên volume, Cloudflare Tunnel ra https://momchi.everus.pro, AI `LLM_PROVIDER=local`): `docs/docker.md`. Job quy tắc 21:00 VN (`app.jobs`) chạy bằng crontab của pd26t2 trên server (`0 14 * * *` vì server chạy UTC), log ở `~/momchi/jobs.log`. Cách AWS cũ (S3 + CloudFront → API Gateway → Lambda → DynamoDB, SAM ở `infra/`) không còn dùng: `docs/deploy.md`.
- **Frontend phản chiếu backend**: `src/lib/types.ts` ↔ `app/models.py`, `src/lib/coverage.ts` ↔ `rules/engine.py`; gọi API qua `src/lib/api.ts`. Đổi model thì đổi cả hai phía.
- **AI Lab** (`api/devtrace.py`, `llm/trace.py`, trang `AiLab.tsx`): ghi vết lời gọi LLM, chỉ bật khi store là `memory`.

## Dữ liệu demo

- Hôm nay của demo: **2/11/2026**. Mọi request gửi header `X-Demo-Session` (frontend tự gắn).
- Ba hồ sơ: `sinhvien` (Bình), `vanphong` (An), `freelancer` (Chi).
- Deep link chọn sẵn hồ sơ: `http://localhost:5173/home?as=vanphong&session=<id>`; `session` tách dữ liệu giữa các phiên (dùng khi chụp màn hình).
- Dữ liệu persona: `backend/data/personas/*.json`, sinh bằng `cd backend && uv run python ../scripts/gen_synthetic.py`.
- Hồ sơ tự tạo cho khách (`POST /api/profiles`): không lưu gì, mã hồ sơ trả về chứa đủ tham số sinh dữ liệu và dùng như id persona.
- Ba loại người dùng (spec `docs/accounts-spec.md`, gom ở `backend/app/identity.py`):
  - **Khách** ("Dùng thử"): user_id `<persona>:<X-Demo-Session>`, đường dẫn `/users/<persona>/…`, đồng hồ demo, TTL 30 ngày.
  - **Tài khoản demo** `demo_an`/`demo_binh`/`demo_chi` (mật khẩu `momchi2026`, hằng trong code): như khách, persona `vanphong`/`sinhvien`/`freelancer`.
  - **Tài khoản thật**: user_id `acct:<username>`, đường dẫn `/users/acct:<username>/…` + `Authorization: Bearer <token>`; ngày thật giờ VN (`identity.today_vn()`, test monkeypatch), mở lại sau vài ngày thì bù tối đa 7 ngày; `/clock` 403; không TTL. Tài khoản mới tinh: không có giao dịch nào hiện ra. Câu trả lời dựng một **nền ước tính** 6 tháng (`synth.account_history` / `_fill_declared`, id `h-…`, không dùng cửa hàng hay cốt truyện của hồ sơ demo) chỉ để analyzer/planner/mô phỏng/ứng cứu tính; `GET /transactions` ẩn nó, `GET /analysis?observed=1` (màn Nhìn lại) bỏ nó.
- Lịch sử / số dư ban đầu của mọi user đọc qua `Store.history(uid)` / `Store.starting_balance(uid)`, không gọi `persona_of` trực tiếp.

## Quy ước làm việc

- **Không commit, không push** khi người dùng chưa bảo. Không chạy `sam deploy` / `scripts/deploy.sh` khi chưa hỏi (tốn tiền AWS).
- **Không** dùng token/tài khoản Kiro làm API cho backend (vi phạm điều khoản).
- **Không** gọi Bedrock / Gemini bằng API key; AI thật chỉ chạy qua model local trên Jetson (`LLM_PROVIDER=local`).
- **Không** đọc hay in `backend/.env` và `api_key.txt` ở gốc repo (chứa khóa); mẫu ở `backend/.env.example`.
- Báo cáo eval ghi vào `docs/eval/<ngày>-<model>.{md,json}`; các lần chạy trước nằm cùng thư mục.
- Sửa logic tiền (`backend/app/{rules,planner,agent,analyzer}`) phải giữ **bảo toàn tiền** (tổng trước = tổng sau) và thêm test. Khi sửa backend, sửa luôn bản phản chiếu ở frontend (`frontend/src/lib/coverage.ts` ↔ `rules/engine.py`).
- Giao diện theo `design.md` và `.taste-skill/app/momchi-ui-spec.md`. Không emoji trong UI, mỗi màn một nút chính màu hồng, câu chữ tiếng Việt thân thiện.

- `docs/proposal/` là bản nháp đề xuất cho đội bàn, chưa quyết, chưa làm: không coi là spec.

## Giao việc cho model rẻ

Model chính (Opus) giữ phần cần phán đoán. Việc **dễ và mô tả được chi tiết** thì giao subagent rẻ hơn qua Agent tool, cho đỡ tốn.

| Ai làm | Loại việc | Ví dụ |
|---|---|---|
| **Model chính** | Thiết kế, quyết định sản phẩm, logic tiền/rule/planner/prompt, debug khó, review cuối | Đổi cách tính độ phủ Quỹ; sửa prompt planner; điều tra test fail không rõ lý do |
| **`sonnet-implementer`** (`.claude/agents/`) | Code theo spec đã rõ: biết file nào, đổi gì, test nào phải xanh | Thêm field vào model + API + type TS; viết component theo mẫu có sẵn; thêm test cho các case đã liệt kê; sửa câu chữ theo `design.md` |
| **`haiku-worker`** (`.claude/agents/`) | Việc cơ học, không cần quyết định | Chạy test và tóm tắt lỗi; tìm mọi chỗ dùng một hàm; đổi tên hàng loạt; cập nhật fixture/chuỗi; kiểm tra file nào còn emoji |

Cách giao:
1. Brief phải đủ để làm mà không cần hỏi lại:
   - file và hàm cần đụng;
   - thay đổi cụ thể (kèm đoạn code mẫu nếu có);
   - việc KHÔNG được làm;
   - điều kiện xong (lệnh test phải xanh).
2. Không viết được brief như vậy nghĩa là việc chưa đủ rõ để giao: model chính tự làm.
3. Có thể chạy song song nhiều subagent rẻ cho các việc độc lập (khác file).
4. Kết quả về, model chính **đọc diff** (`git diff`) và chạy `/check` trước khi báo người dùng. Không tin báo cáo "xong" suông.
