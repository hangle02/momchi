# CLAUDE.md — Momchi

Luật dự án (sản phẩm, Quỹ, không web search về Momchi, thứ tự đọc steering) nằm ở **@AGENTS.md** — đọc trước.
File này chỉ thêm phần thực hành cho Claude Code.

## Chạy và kiểm tra

| Việc | Lệnh (từ gốc repo) |
|---|---|
| Bật cả app (cài đặt lần đầu, chờ sẵn sàng, in link) | `./scripts/bringup.sh` (`--bedrock` để dùng AI thật) |
| Backend (LLM giả lập, không tốn tiền) | `cd backend && STORE_BACKEND=file uv run uvicorn app.main:app --port 8000 --reload` (dữ liệu lưu ở `backend/.local/store.json`, không mất khi nạp lại) |
| Frontend dev | `cd frontend && npx vite --port 5173` (proxy `/api` → :8000) |
| Test backend | `cd backend && uv run pytest -q` (~11s) |
| Lint backend | `cd backend && uv run ruff check .` |
| Test + typecheck frontend | `cd frontend && npx tsc -b --noEmit && npx vitest run` (~5s) |
| Build production | `cd frontend && npx vite build` |
| Eval LLM (miễn phí) | `cd backend && uv run python -m evals.run --provider mock` |
| Eval LLM thật (**tốn tiền, hỏi trước**) | `cd backend && LLM_PROVIDER=bedrock uv run python -m evals.run --yes` |

- `LLM_PROVIDER` mặc định là `mock` (`backend/app/config.py`). Chỉ đặt `bedrock` khi người dùng bảo, vì gọi Bedrock tốn tiền thật từ ngân sách 20$.
- Skill dự án: `/run-demo` bật cả hai server, `/check` chạy toàn bộ kiểm tra rồi tóm tắt.
- Hooks (`.claude/settings.json`):
  - Sửa `.py` trong `backend/` thì ruff chạy ngay; sửa `.ts/.tsx` trong `frontend/` thì tsc chạy ngay. Lỗi được trả về để sửa luôn.
  - Trước khi dừng lượt, test của phần code đã đổi được chạy lại (có cache, code không đổi thì bỏ qua). Test đỏ thì sửa, không báo "xong".

## Dữ liệu demo

- Hôm nay của demo: **2/11/2026**. Mọi request gửi header `X-Demo-Session` (frontend tự gắn).
- Ba hồ sơ: `sinhvien` (Bình), `vanphong` (An), `freelancer` (Chi).
- Deep link chọn sẵn hồ sơ: `http://localhost:5173/home?as=vanphong&session=<id>`; `session` tách dữ liệu giữa các phiên (dùng khi chụp màn hình).
- Dữ liệu persona: `backend/data/personas/*.json`, sinh bằng `scripts/gen_synthetic.py`.
- Ba loại người dùng (spec `docs/accounts-spec.md`, gom ở `backend/app/identity.py`):
  - **Khách** ("Dùng thử"): user_id `<persona>:<X-Demo-Session>`, đường dẫn `/users/<persona>/…`, đồng hồ demo, TTL 30 ngày.
  - **Tài khoản demo** `demo_an`/`demo_binh`/`demo_chi` (mật khẩu `momchi2026`, hằng trong code): như khách, persona `vanphong`/`sinhvien`/`freelancer`.
  - **Tài khoản thật**: user_id `acct:<username>`, đường dẫn `/users/acct:<username>/…` + `Authorization: Bearer <token>`; ngày thật giờ VN (`identity.today_vn()`, test monkeypatch), mở lại sau vài ngày thì bù tối đa 7 ngày; `/clock` 403; không TTL. Lịch sử 6 tháng sinh từ câu trả lời (`synth.account_history`, id `h-…`).
- Lịch sử / số dư ban đầu của mọi user đọc qua `Store.history(uid)` / `Store.starting_balance(uid)`, không gọi `persona_of` trực tiếp.

## Quy ước làm việc

- **Không commit, không push** khi người dùng chưa bảo. Không chạy `sam deploy` / `scripts/deploy.sh` khi chưa hỏi (tốn tiền AWS).
- **Không** dùng token/tài khoản Kiro làm API cho backend (vi phạm điều khoản).
- **Không** đọc hay in `backend/.env` (chứa khóa); mẫu ở `backend/.env.example`.
- Sửa logic tiền (`backend/app/{rules,planner,agent,analyzer}`) phải giữ **bảo toàn tiền** (tổng trước = tổng sau) và thêm test. Khi sửa backend, sửa luôn bản phản chiếu ở frontend (`frontend/src/lib/coverage.ts` ↔ `rules/engine.py`).
- Giao diện theo `design.md` và `.taste-skill/app/momchi-ui-spec.md`. Không emoji trong UI, mỗi màn một nút chính màu hồng, câu chữ tiếng Việt thân thiện.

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
