# Hướng dẫn làm việc cho đội: Momchi

Đọc kèm:
- [implementation-plan.md](implementation-plan.md): plan tổng
- [../design.md](../design.md): UI/UX, luồng, câu chữ
- [.kiro/steering/](../.kiro/steering/): context cho Kiro

## 1. Cài đặt máy (mỗi người, ~10 phút)

Cần: Python qua [`uv`](https://docs.astral.sh/uv/), Node 20+, Kiro IDE, git. Người làm infra cần thêm AWS CLI + SAM CLI.

```bash
# Backend — terminal 1
cd backend
cp .env.example .env            # mặc định LLM_PROVIDER=mock, không tốn tiền
uv sync
uv run uvicorn app.main:app --reload     # http://localhost:8000/docs

# Frontend — terminal 2
cd frontend
npm install
npm run dev                     # http://localhost:5173 (proxy /api → 8000)
```

Kiểm tra: mở http://localhost:5173, thấy 3 hồ sơ demo, bấm một hồ sơ thì vào màn "Momchi hiểu bạn".

Test trước khi push:
```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

## 2. Làm việc với Kiro

**Steering** (`.kiro/steering/`) đã viết sẵn, Kiro tự đọc ở mọi phiên:

| File | Nội dung |
|---|---|
| `product.md` | Sản phẩm, tính năng, nguyên tắc; tự kéo theo `design.md` |
| `tech.md` | Stack, quy ước, token màu, chi phí LLM |
| `structure.md` | Cấu trúc repo, cách thêm tính năng, danh sách API |
| `ai-guidelines.md` | Chỉ nạp khi sửa `planner/`, `agent/`, `llm/`, `rules/` |

Ai đổi quyết định quan trọng thì cập nhật steering hoặc `design.md`, để cả đội và Kiro cùng biết.

**Quy trình một spec** (cho phần lõi):
1. Mở Kiro, chọn *Spec*, dán prompt ở mục 3. Kiro sinh `requirements.md`.
2. Đọc kỹ, sửa acceptance criteria cho đúng ý rồi duyệt. Kiro sinh `design.md`; duyệt tiếp thì Kiro sinh `tasks.md`.
3. Nhờ 1 người khác review `design.md` của spec (5 phút) trước khi cho Kiro chạy tasks.
4. Chạy từng task, đọc diff, chạy test. Commit theo từng task.

**Tiết kiệm credit Kiro** (mỗi tài khoản 40$, phải đủ 4 tuần):
- Chỉ dùng Spec mode cho các spec lõi bên dưới. Sửa UI nhỏ, đổi text, fix lỗi vặt thì dùng chat ngắn hoặc tự sửa.
- Đưa đúng file liên quan vào context (`#file`), đừng để Kiro quét cả repo.
- Không dùng Kiro để viết slide hay tài liệu dài.
- Có thể thêm **Agent Hook** (Kiro panel → Agent Hooks), VD khi lưu `backend/**/*.py` thì chạy `uv run pytest -q`.
  Chỉ bật nếu credit còn dư, vì hook gọi agent cũng tốn credit.

## 3. Tám spec lõi: chủ sở hữu & prompt khởi tạo

| Spec | Chủ (gợi ý) | Tuần | Phụ thuộc | Ghi chú |
|---|---|---|---|---|
| `analyzer` | AI/Data | 1 | dữ liệu persona (đã có) | |
| `payment-routing` | Backend | 1–2 | models.py | **Lõi đã có** `rules/routing.py` + test; spec để hoàn thiện API, LLM cho giao dịch lạ, override |
| `rule-engine` | Backend | 2 | routing | |
| `planner` | AI/Data | 2 | analyzer | |
| `frontend-core` | Frontend | 1–3 | API (dùng mock JSON trước) | |
| `rescue` | Backend + AI/Data | 3 | rule-engine, analyzer | Điểm nhấn demo |
| `chat-agent` | AI/Data | 3 | planner, rule-engine | |
| `autonomy` | Backend + Frontend | 3 | rule-engine | |

Prompt dán vào Kiro (sửa thêm nếu cần):

**analyzer**
> Tạo spec "analyzer" cho backend/app/analyzer (đã có patterns.py: nhịp chi + chu kỳ mua sắm + nhắc mua; dùng lại, không viết lại): từ list[Transaction] tính (1) thu nhập theo tháng, phân loại đều/biến động (hệ số biến thiên), và **dự báo các khoản thu sắp tới kèm độ chắc chắn** (đều = 1.0, không đều < 1), loại trừ tiền bạn bè trả lại (category chuyen_tien) khỏi thu nhập; (2) phát hiện khoản định kỳ (cùng merchant, số tiền ±10%, lặp hằng tháng) kèm ngày trong tháng; (3) phân loại category: dùng lại `classify` trong app/rules/routing.py, phần confidence thấp gom lại để LLM phân loại theo lô; (4) tổng chi theo danh mục/tháng, chi trung bình/ngày; (5) **phát hiện khoản chi bất thường** (lớn hơn ~3 lần trung vị danh mục hoặc ≥ 1tr không lặp lại) và ước tính chi bất ngờ trung bình/tháng; (6) **phát hiện khoản phải thu**: trả hộ nhóm rồi chỉ được trả lại một phần; (7) 3–5 insight dạng dữ liệu. Endpoint GET /api/users/{id}/analysis. Test bằng `labels` và `receivables` trong backend/data/personas/*.json (category ≥90%, recurring ≥95%, phát hiện đủ is_unexpected).

**payment-routing**
> Tạo spec "payment-routing" dựa trên app/rules/routing.py đã có (đọc kỹ docstring và tests/test_routing.py, nhất là phần ví đệm: timing pay_from_fund / refill_after / topup_before và shortfall). Thêm: (1) endpoint POST /api/users/{id}/route nhận một giao dịch mới, trả RoutingDecision và áp dụng theo AutonomySettings: mức auto_notify thì ghi ActionLog kèm undo 24h, mức thấp hơn thì tạo Proposal; needs_confirmation thì tạo Proposal kind routing_confirm với các Quỹ ứng viên; (2) POST /api/users/{id}/routing-overrides để lưu lựa chọn "lần sau cũng vậy"; (3) LLM phân loại lô cho giao dịch confidence = 0; (4) analyzer đề xuất mức ví đệm = mức chi qua ví liên kết của khoảng 75% số ngày; (5) FE: thẻ xác nhận 1 chạm "Đơn GrabMart 156k tính vào Quỹ nào?", nhãn Quỹ trên mỗi giao dịch, nút "Đổi Quỹ" theo design.md §7F. Không bao giờ lấy phần thiếu từ Quỹ bills/goal/buffer.

**rule-engine**
> Tạo spec "rule-engine" cho backend/app/rules/engine.py + simulator.py: engine áp dụng 8 loại Rule trong app/models.py (kể cả restock_reserve: góp mỗi tuần theo weekly_saving_for + tạo Proposal restock_reminder theo restock_reminder(); wallet_float: nạp ví đệm mỗi sáng + nạp lại sau mỗi thanh toán tự trừ theo RoutingDecision.timing; repay_first; expires_on) lên danh sách Fund theo từng ngày, với ví là fund đặc biệt WALLET_ID. Khoản chi đi qua route_payment để trừ đúng Quỹ. Trước mỗi hành động gọi AutonomySettings.level_for. Simulator chạy lại 30 ngày gần nhất, trả chuỗi số dư theo ngày từng Quỹ + ví, sự kiện (Quỹ cạn, hóa đơn giữ đủ, quét sang sinh lời, khoản ứng được hoàn), độ phủ để tô màu theo design.md §5, và so sánh với baseline không có quy tắc. Endpoint POST /api/users/{id}/simulate. Thuần Python, deterministic, test bằng số tính tay.

**planner**
> Tạo spec "planner" cho backend/app/planner theo .kiro/steering/ai-guidelines.md: nhận output analyzer (+ mục tiêu tùy chọn), gọi LLM qua get_llm() để sinh Plan (3–6 Fund có `categories`, luôn có Quỹ Dự phòng với mức góp dựa trên chi bất ngờ trung bình; rules; reason tiếng Việt giọng Momchi trích số liệu), parse Pydantic, validator.py kiểm tra ràng buộc, retry tối đa 2 lần kèm lỗi, fallback.py khi thất bại, cache theo (user_id, hash input). Endpoint POST /api/users/{id}/plan. Test với MockLLM: JSON đúng; JSON hỏng thì retry; vẫn hỏng thì fallback.

**rescue**
> Tạo spec "rescue" cho backend/app/rules/rescue.py theo design.md §7D và ai-guidelines.md: input (số tiền, lý do, is_need, ngày) + Quỹ hiện tại + dự báo thu từ analyzer. Output RescuePlan: lớp 1 ứng nội bộ (chọn Quỹ có needed_by xa nhất trước, giữ tiền ăn tối thiểu, Quỹ Nhà chỉ ứng khi tiền chắc chắn về trước hạn trừ 2 ngày; tạo InternalAdvance + repay_first); nếu thiếu thì lớp 2 với RescueSource xếp theo mức "ít đau" (reduce_need, frugal_mode, pause_subscription, collect_receivable dùng receivables, group_fund, extra_income; credit chỉ khi các cách khác không đủ); checkpoint D-3; mô phỏng không âm ngày nào. "Muốn" thì không dùng buffer và không ứng Quỹ Nhà. LLM chỉ để hỏi lại nhằm giảm số tiền cần chi, viết summary, soạn tin nhờ gia đình/nhắc nợ cho user tự gửi. API POST /api/users/{id}/rescue và /confirm. Test bằng rescue_scenario của cả 3 persona. FE màn /rescue: 1 câu kết luận + nút "Gom & thanh toán", thanh kéo chỉnh từng nguồn, thẻ đếm ngược hoàn trả.

**chat-agent**
> Tạo spec "chat-agent" cho backend/app/agent và màn /chat + /actions: vòng lặp tool use qua Bedrock Converse (tối đa 5 vòng). Tools: get_funds, get_spending_summary, simulate, start_rescue, propose_fund, propose_rule_change. Tools propose_* chỉ tạo Proposal (pending, kèm reason + if_not), không sửa Quỹ. API POST /api/users/{id}/chat, GET proposals, POST approve/reject (approve mới áp dụng). Proposal bị từ chối thì không đề xuất lại trong snooze_days. Giọng Momchi theo design.md §8. FE: câu hỏi mẫu ("Tháng sau mình đi Đà Lạt 3 triệu", "Sao quỹ ăn uống hết nhanh vậy?", "Cơm trưa 55k"), thẻ đề xuất ngay trong chat, màn Lời dặn duyệt / sửa / bỏ qua.

**autonomy**
> Tạo spec "autonomy" theo design.md §7G: API GET/PUT /api/users/{id}/autonomy (AutonomySettings), GET actions-log, POST undo (chỉ trong undo_until, đảo ngược chuyển nội bộ). Gợi ý nâng mức (Proposal kind raise_autonomy) sau 10 lần duyệt cùng loại việc; không bao giờ tự nâng. NEVER_AUTO luôn thành Proposal. FE màn /permissions: chọn mức theo từng loại việc, khóa Quỹ, hạn mức mỗi lần, nút Tạm dừng Momchi trên header, nhật ký vun vén + nút hoàn tác.

**frontend-core**
> Tạo spec "frontend-core" theo design.md (§3 màu, §4 IA, §5 trạng thái màu, §6 câu quy tắc, §7A onboarding, §8 câu chữ): thay Placeholder các màn /insights, /plan, /simulate, /home, /funds, /funds/:id bằng UI thật mobile-first trong MobileShell. Thẻ Quỹ (emoji, tên, số dư, trạng thái màu + nhãn + icon, quy tắc chính); quy tắc hiển thị thành câu, sửa được; Simulate vẽ biểu đồ Recharts + thẻ "đã có thể dư thêm X"; onboarding hỏi mức tự động và có cho tự trừ đúng Quỹ không. Có loading/error state; tiền dùng formatVND; chữ dùng token *-text. Khi backend chưa xong, dùng mock JSON trong src/mocks/.

## 4. Git & phân công

- Branch `main` luôn deploy được. Mỗi người làm trên `feat/<spec>-<mô-tả>`, PR nhỏ, 1 người review.
- Commit message: `feat(rescue): ứng nội bộ từ Quỹ Nhà`, `fix(fe): …`.
- **Không commit** `.env`, `node_modules/`, `.venv/`, khóa AWS.
- Deploy chỉ do người phụ trách infra chạy (`./scripts/deploy.sh`), sau khi `main` pass test.

## 5. Ngân sách AWS (20$): ai cũng phải biết

- Dev luôn để `LLM_PROVIDER=mock`. Muốn thử prompt thật thì báo nhóm, chạy với 1 persona và ghi lại số token.
- **Ngày 1 (infra):**
  - vào Bedrock console bật quyền dùng model;
  - gọi thử Claude Haiku 4.5 và Nova Lite;
  - kiểm tra trong Billing xem credit có áp dụng cho Claude không (Claude tính phí qua AWS Marketplace).
    Không áp dụng thì đổi `BedrockModelId` sang Nova.
- Budget alarm đã có trong template (25/50/75% của 20$), gửi về `BudgetEmail`.
- Trước buổi chấm: cache kế hoạch của 3 persona và kiểm tra Cost Explorer.

## 6. Definition of Done (mỗi tính năng)

- [ ] Test pass (BE pytest + ruff, FE vitest + build).
- [ ] Chạy được với `LLM_PROVIDER=mock` và đã thử ít nhất 1 lần với Bedrock thật.
- [ ] Câu chữ, màu và luồng đúng `design.md`; có loading/error state; xem ổn ở màn hình 375px, cả sáng và tối.
- [ ] Mọi hành động của Momchi đi qua AutonomySettings; không hành động nào trong NEVER_AUTO bị tự làm.
- [ ] Cập nhật steering/README/design.md nếu thêm lệnh, env var hoặc quyết định mới.

## 7. Kịch bản demo cho giám khảo (dùng để test cuối)

1. Chọn **Bình (sinh viên)**. Xem "Momchi hiểu bạn": thu nhập biến động, phát hiện khoản sửa xe bất ngờ.
2. Xem Kế hoạch Quỹ (có Quỹ Ăn uống, Di chuyển, Nhà, Dự phòng), rồi Mô phỏng, rồi duyệt.
3. Thanh toán GrabFood thì trừ Quỹ Ăn uống, GrabBike thì trừ Quỹ Di chuyển. GrabMart thì Momchi hỏi 1 chạm.
4. Bấm **Cần tiền gấp**: vỡ màn hình 1,5tr. Momchi ứng tạm từ Quỹ Nhà và hoàn trả bằng tiền mẹ chuyển ngày 2/11,
   trước hạn trọ 5/11.
5. Chọn **An (văn phòng)**: Momchi hiểu An đi siêu thị mỗi chủ nhật (~600k), nên Quỹ Ăn uống thấp vào thứ 2 vẫn "Ổn".
   Lời dặn: đồ dùng ở Watsons sắp hết (~7/11, ~513k, đã để dành đủ), gợi ý chờ sale 11.11.
6. Chat: "Tháng sau mình đi Đà Lạt 3 triệu". Momchi tạo Lời dặn, duyệt.
7. Vào Quyền của Momchi: xem nhật ký, bấm hoàn tác, Tạm dừng.

## 8. Checklist bài nộp Tech Day (tuần 4)

- [ ] Link CloudFront mở được từ máy lạ, mạng 4G, chế độ ẩn danh.
- [ ] PDF hướng dẫn **≤1 trang A4**: link sản phẩm, cách chọn hồ sơ demo, kịch bản demo rút gọn ở mục 7.
- [ ] Zip mã nguồn (không có `node_modules`, `.venv`, `.env`, `.aws-sam`) + README đủ mục.
- [ ] Slide **≤10 trang** PDF (không sửa được sau khi nộp, duyệt kỹ).
- [ ] Đã warm-up Lambda và kiểm tra ngân sách còn lại trước giờ chấm.
