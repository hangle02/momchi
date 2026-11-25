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
  app/analyzer/          ✅ analyze(txs, today) -> Analysis (deterministic; LLM chỉ phân loại lô
                         giao dịch lạ): categorize · income · recurring · receivables · analyze
  app/analyzer/patterns.py ✅ nhịp chi (đi chợ theo tuần), chu kỳ mua đồ dùng, nhắc mua + ngày sale
  app/planner/           ✅ context (số liệu code tính) · fallback (khoản cố định + 50/30/20, cũng là
                         bản nháp gửi LLM) · validator · prompt (tool submit_plan) · planner
                         (generate_plan: LLM → validate → retry ≤ 2 → fallback, cache) · approve
  app/rules/routing.py   ✅ trừ đúng Quỹ khi thanh toán (từ khóa + override) + suggest_wallet_float
  app/rules/routing_llm.py ✅ LLM phân loại lô giao dịch lạ (confidence = 0), cache theo merchant
  app/rules/payment.py   ✅ áp dụng RoutingDecision theo AutonomySettings → RouteResult
                         (cập nhật số dư / ActionLog / Proposal transfer|routing_confirm)
  app/rules/engine.py    ✅ rule engine theo ngày (sáng / giao dịch / tối), cổng AutonomySettings
                         trước mỗi hành động, fund_coverage/fund_status theo nhịp chi
  app/rules/simulator.py ✅ mô phỏng 30 ngày qua engine, bảo toàn tiền (plan_end == baseline)
  app/rules/autonomy.py  ✅ quyền: validate_settings, undo (đảo chuyển nội bộ theo ActionLog.payload),
                         hỏi nâng mức raise_autonomy sau 10 lần duyệt (không tự nâng)
  app/rules/rescue.py    ✅ Cần tiền gấp: khoảng thiếu theo nhịp chi + tiền chắc chắn, ứng nội bộ
                         (lớp 1, InternalAdvance + repay_first), gom bên ngoài (lớp 2), mô phỏng
                         rủi ro qua engine, LLM viết câu hỏi/tóm tắt/tin nhắn, confirm_rescue
  app/agent/             ✅ chat agent: prompt (giọng Momchi, TOOL_SPECS) · tools (đọc / tạo Proposal;
                         log_cash_expense ghi tiền mặt qua process_payment) · loop (run_chat ≤ 5
                         vòng, giới hạn lượt/ngày, fallback bằng code) · proposals (apply_proposal
                         khi user duyệt, reject + snooze từ decided_on, uncharge_confirm sau undo)
  app/llm/client.py      BedrockLLM (Converse API) | MockLLM
  app/state.py           ✅ phiên demo (<persona>:<X-Demo-Session>), trạng thái ban đầu, đồng hồ demo
  app/store/             ✅ base.py (interface) · memory.py (local, test) · dynamo.py (deploy,
                         single-table pk=user#<id>, sk=<loại>#<id>; có chat# + usage# lượt LLM) · personas.py (JSON chỉ đọc);
                         chọn bằng STORE_BACKEND qua app.store.get_store()
  data/personas/*.json   6 tháng giao dịch synthetic + `labels` + `receivables` + `rescue_scenario` + `patterns`
  data/sale_calendar.json lịch sale tham khảo (ngày đôi, giữa tháng, sale lương)
  data/fixtures/<persona>/<endpoint>.json dữ liệu mẫu cho các endpoint `# STUB` (sinhvien, vanphong);
                         state-rescue.json = trạng thái ngay trước sự cố (ngày rescue_scenario)
  tests/                 pytest
frontend/
  src/App.tsx            routes theo design.md §10; màn chưa làm dùng <Placeholder spec=...>
  src/pages/             mỗi màn hình một file
  src/components/        MobileShell (header + bottom nav có FAB "Cần tiền gấp"), …
  src/lib/               api.ts (fetch), types.ts (mirror models + fundStatus), format.ts (VND, user)
  src/index.css          token màu design.md §3 (Tailwind v4 @theme) + dark mode
infra/template.yaml      AWS SAM
scripts/                 gen_synthetic.py, build_sim_fixtures.py, deploy.sh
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
| GET | /api/users/{id}/state | core-state ✅ (trả UserState; id = persona, phiên qua header X-Demo-Session) |
| POST | /api/users/{id}/reset | core-state ✅ (về trạng thái ban đầu) |
| POST | /api/users/{id}/clock | core-state ✅ ({date}: đổi "hôm nay") |
| GET | /api/users/{id}/analysis | analyzer ✅ |
| POST | /api/users/{id}/plan | planner ✅ ({goal?} → Plan, không lưu) |
| POST | /api/users/{id}/plan/approve | planner ✅ ({plan, autonomy?} → UserState: tạo Quỹ, chia ví; 409/422) |
| POST | /api/users/{id}/simulate | rule-engine ✅ |
| POST | /api/users/{id}/tick | rule-engine ✅ ({phase}: chạy quy tắc cho "hôm nay", trả TickResult) |
| POST | /api/users/{id}/route | payment-routing ✅ (trả RouteResult cho một giao dịch mới) |
| POST | /api/users/{id}/simulate-payment | payment-routing ✅ (demo: "Thử đặt GrabFood 85k") |
| POST | /api/users/{id}/routing-overrides | payment-routing ✅ (user dạy Momchi) |
| POST | /api/users/{id}/rescue | rescue ✅ (RescuePlan cho "hôm nay", lưu nháp trong UserState.rescue_plans) |
| POST | /api/users/{id}/rescue/confirm | rescue ✅ ({plan, adjustments} → RescueConfirmResult; 404/409/422) |
| POST | /api/users/{id}/rescue/{plan_id}/confirm | rescue ✅ ({adjustments} → UserState) |
| GET/POST | /api/users/{id}/chat | chat-agent ✅ (GET lịch sử; POST {text} → ChatMessage + Lời dặn mới) |
| GET/POST | /api/users/{id}/proposals[/{pid}/approve\|reject] | chat-agent ✅ (mới nhất trước, ?status=; approve {fund_id?, remember?} mới áp dụng; reject ghi decided_on) |
| GET/PUT | /api/users/{id}/autonomy | autonomy ✅ |
| GET | /api/users/{id}/actions-log, POST …/{aid}/undo | autonomy ✅ (mới nhất trước; undo 409 khi hết hạn/tiền đã tiêu) |
