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
  app/api/auth_routes.py /api/auth/* (đăng ký, đăng nhập, phiên, câu trả lời hồ sơ)
  app/auth.py            băm mật khẩu scrypt, token phiên (store lưu sha256), khóa tạm khi sai 10 lần
  app/identity.py        loại user_id (khách/demo `<persona>:<session>`, thật `acct:<u>`), today_vn()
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
| POST | /api/users/{id}/route-preview | payment-routing ✅ (Quỹ sẽ trừ, hiện sẵn ở "Nguồn tiền" màn Xác nhận thanh toán; không đổi state) |
| POST | /api/users/{id}/routing-overrides | payment-routing ✅ (user dạy Momchi) |
| POST | /api/users/{id}/rescue | rescue ✅ (RescuePlan cho "hôm nay", lưu nháp trong UserState.rescue_plans) |
| POST | /api/users/{id}/rescue/confirm | rescue ✅ ({plan, adjustments} → RescueConfirmResult; 404/409/422) |
| POST | /api/users/{id}/rescue/{plan_id}/confirm | rescue ✅ ({adjustments} → UserState) |
| GET/POST | /api/users/{id}/chat | chat-agent ✅ (GET lịch sử; POST {text} → ChatMessage + Lời dặn mới) |
| GET/POST | /api/users/{id}/proposals[/{pid}/approve\|reject] | chat-agent ✅ (mới nhất trước, ?status=; approve {fund_id?, remember?} mới áp dụng; reject ghi decided_on) |
| GET/PUT | /api/users/{id}/autonomy | autonomy ✅ |
| GET | /api/users/{id}/actions-log, POST …/{aid}/undo | autonomy ✅ (mới nhất trước; undo 409 khi hết hạn/tiền đã tiêu) |
| POST | /api/users/{id}/transactions | accounts ✅ (tự ghi: {direction in/out, amount, merchant, note?, category?, fund_id?, cash?} → RouteResult (+ `actions`); chi qua MoMo trừ đúng Quỹ, tiền mặt chỉ ghi, thu vào ví rồi chạy quy tắc chia; 422 Quỹ không hợp lệ) |
| GET/PUT | /api/users/{id}/family | Nhà Mình ✅ (`app/family_group.py`; nhà user đang ở: role owner/parent/child; PUT {data: FamilyState, version} → 409 khi version cũ, backend cấp mã `NM-XXXXXX` cho con; vai con chỉ sửa phần của mình, 403; sổ tiền từng con do `app/family_ledger.py` kiểm, sai → 422) |
| POST | /api/users/{id}/family/pay | Nhà Mình ✅ ba mẹ chuyển tiền cho con trong một request: {data, version, child_id, incoming_id, fund_id, amount} → trừ Quỹ ba mẹ (kênh chuyển tiền) và lưu Nhà Mình, khoản nhận của con mang `paid` = id giao dịch; hỏng bước nào thì không bước nào được ghi; trả {family, state} |
| POST | /api/users/{id}/family/join \| leave \| remove | Nhà Mình ✅ (remove {member_id}: ba mẹ gỡ một tài khoản, dữ liệu con giữ nguyên, con đó có mã mới; chỉ người tạo nhà gỡ được ba/mẹ cùng quản lý; "Mình là con": {code} mã của con → vai con, mã cùng quản lý → vai ba/mẹ; mỗi user ở một nhà; 404 sai mã, 10 lần sai/giờ → 429) |
| POST | /api/auth/signup | accounts ✅ ({username, password, display_name?} → 201 AuthResult {token, account}; 409 trùng tên, 422 sai định dạng) |
| POST | /api/auth/login | accounts ✅ ({username, password} → AuthResult; 401 sai, 429 khóa 10 phút sau 10 lần sai; `demo_*` + `momchi2026` → tài khoản demo) |
| POST | /api/auth/logout | accounts ✅ (Bearer → 204) |
| GET | /api/auth/me | accounts ✅ (Bearer → AccountView {username, display_name, kind real/demo, persona, has_profile, user_id}) |
| PUT | /api/auth/me/profile | accounts ✅ (Bearer, tài khoản thật; ProfileSpec → AccountView; lịch sử giả lập tới hôm qua, đặt lại dữ liệu; 409 nếu đã duyệt kế hoạch) |

Tài khoản thật: `{id}` = `acct:<username>` (frontend `encodeURIComponent`), bắt buộc `Authorization: Bearer <token>` của đúng tài khoản (401 thiếu/hết hạn, 403 người khác); ngày thật, `/clock` 403, `/reset` giữ tài khoản + câu trả lời.
