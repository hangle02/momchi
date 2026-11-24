---
inclusion: always
---

# Cấu trúc repo

```
.kiro/steering/          context chung cho Kiro (file này)
.kiro/specs/<feature>/   requirements.md · design.md · tasks.md (Kiro sinh, cả đội review)
backend/
  app/main.py            FastAPI app + Mangum `handler` cho Lambda
  app/config.py          Settings từ env (xem backend/.env.example)
  app/models.py          Transaction, Fund, Rule (5 loại), Plan, Proposal
  app/api/routes.py      HTTP routes, prefix /api
  app/analyzer/          phân tích giao dịch (deterministic)
  app/planner/           LLM → Plan JSON → validator → retry/fallback
  app/rules/             rule engine + simulator
  app/agent/             chat agent + tools (sinh Proposal)
  app/llm/client.py      BedrockLLM (Converse API) | MockLLM
  app/store/             memory.py (local) | dynamo.py (deploy) — cùng interface
  data/personas/*.json   dữ liệu synthetic + nhãn đúng (`labels`) để test analyzer
  tests/                 pytest
frontend/
  src/App.tsx            routes; màn chưa làm dùng <Placeholder spec=...>
  src/pages/             mỗi màn hình một file
  src/components/        MobileShell (khung điện thoại + bottom nav), …
  src/lib/               api.ts (fetch), types.ts (mirror models), format.ts (VND, user)
infra/template.yaml      AWS SAM
scripts/                 gen_synthetic.py, deploy.sh
docs/                    đề bài, implementation-plan.md, huong-dan-doi.md, bài nộp
```

## Thêm một tính năng
1. Backend: logic trong module tương ứng (`analyzer/`, `planner/`…), route trong `api/routes.py`,
   test trong `backend/tests/test_<module>.py`.
2. Frontend: thêm hàm vào `src/lib/api.ts`, màn hình trong `src/pages/`, thay `Placeholder`
   trong `App.tsx`.
3. Model mới/đổi: cập nhật cả `backend/app/models.py` và `frontend/src/lib/types.ts`.

## API (dự kiến)
| Method | Path | Spec |
|---|---|---|
| GET | /api/health, /api/personas | (có sẵn) |
| GET | /api/users/{id}/transactions | (có sẵn) |
| GET | /api/users/{id}/analysis | analyzer |
| POST | /api/users/{id}/plan | planner |
| POST | /api/users/{id}/simulate | rule-engine |
| POST | /api/users/{id}/chat | chat-agent |
| GET/POST | /api/users/{id}/proposals[/{pid}/approve\|reject] | chat-agent |
