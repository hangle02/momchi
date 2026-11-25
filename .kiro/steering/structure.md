---
inclusion: always
---

# Cấu trúc repo

```
design.md                UI/UX, màu, luồng, câu chữ của Momchi (nguồn sự thật cho FE)
.kiro/steering/          context chung cho Kiro (file này)
.kiro/specs/<feature>/   requirements.md · design.md · tasks.md (Kiro sinh, cả đội review)
backend/
  app/main.py            FastAPI app + Mangum `handler` cho Lambda
  app/config.py          Settings từ env (xem backend/.env.example)
  app/models.py          Transaction, Fund, Rule (8 loại), RoutingDecision, InternalAdvance,
                         RescuePlan, AutonomySettings, ActionLog, Plan, Proposal
  app/api/routes.py      HTTP routes, prefix /api
  app/analyzer/          phân tích giao dịch (deterministic)
  app/analyzer/patterns.py ✅ nhịp chi (đi chợ theo tuần), chu kỳ mua đồ dùng, nhắc mua + ngày sale
  app/planner/           LLM → Plan JSON → validator → retry/fallback
  app/rules/routing.py   ✅ trừ đúng Quỹ khi thanh toán (từ khóa + override; LLM cho giao dịch lạ: TODO)
  app/rules/engine.py    rule engine (kiểm tra AutonomySettings trước mỗi hành động)
  app/rules/simulator.py mô phỏng số dư theo ngày
  app/rules/rescue.py    Cần tiền gấp: ứng nội bộ (lớp 1) + gom bên ngoài (lớp 2)
  app/agent/             chat agent + tools (chỉ đọc hoặc tạo Proposal)
  app/llm/client.py      BedrockLLM (Converse API) | MockLLM
  app/store/             memory.py (local) | dynamo.py (deploy) — cùng interface
  data/personas/*.json   6 tháng giao dịch synthetic + `labels` + `receivables` + `rescue_scenario` + `patterns`
  data/sale_calendar.json lịch sale tham khảo (ngày đôi, giữa tháng, sale lương)
  tests/                 pytest
frontend/
  src/App.tsx            routes theo design.md §10; màn chưa làm dùng <Placeholder spec=...>
  src/pages/             mỗi màn hình một file
  src/components/        MobileShell (header + bottom nav có FAB "Cần tiền gấp"), …
  src/lib/               api.ts (fetch), types.ts (mirror models + fundStatus), format.ts (VND, user)
  src/index.css          token màu design.md §3 (Tailwind v4 @theme) + dark mode
infra/template.yaml      AWS SAM
scripts/                 gen_synthetic.py, deploy.sh
docs/                    implementation-plan.md, huong-dan-doi.md, kiro-prompts.md, đề bài, bài nộp
```

## Thêm một tính năng
1. Backend: logic trong module tương ứng, route trong `api/routes.py`, test `backend/tests/test_<module>.py`.
2. Frontend: hàm trong `src/lib/api.ts`, màn hình trong `src/pages/`, thay `Placeholder` trong `App.tsx`.
   Màu/câu chữ/luồng theo `design.md`.
3. Model mới/đổi: cập nhật cả `backend/app/models.py` và `frontend/src/lib/types.ts`.

## API (dự kiến)
| Method | Path | Spec |
|---|---|---|
| GET | /api/health, /api/personas | (có sẵn) |
| GET | /api/users/{id}/transactions | (có sẵn) |
| GET | /api/users/{id}/analysis | analyzer |
| POST | /api/users/{id}/plan | planner |
| POST | /api/users/{id}/simulate | rule-engine |
| POST | /api/users/{id}/route | payment-routing (trả RoutingDecision cho một giao dịch mới) |
| POST | /api/users/{id}/routing-overrides | payment-routing (user dạy Momchi) |
| POST | /api/users/{id}/rescue | rescue (trả RescuePlan) |
| POST | /api/users/{id}/rescue/{plan_id}/confirm | rescue |
| POST | /api/users/{id}/chat | chat-agent |
| GET/POST | /api/users/{id}/proposals[/{pid}/approve\|reject] | chat-agent |
| GET/PUT | /api/users/{id}/autonomy | autonomy |
| GET | /api/users/{id}/actions-log, POST …/{aid}/undo | autonomy |
