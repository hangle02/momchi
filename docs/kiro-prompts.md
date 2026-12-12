# Prompt giao việc cho Kiro: Momchi

Copy từng prompt vào Kiro theo đúng thứ tự. Mỗi prompt ghi rõ **ai làm**, **chế độ** (Spec hay Vibe),
**phụ thuộc** và **cách kiểm tra xong**.

## Cách dùng

- **Spec mode** dùng cho việc lớn. Dán prompt, Kiro sinh `requirements.md`; đọc kỹ và sửa rồi duyệt, Kiro sinh
  `design.md`; duyệt tiếp thì Kiro sinh `tasks.md`; sau đó chạy từng task.
  Nhờ một bạn khác review `design.md` của spec 5 phút trước khi chạy task.
- **Vibe mode** (chat thường) dùng cho việc nhỏ, rõ ràng. Tốn ít credit hơn.
- **Đính kèm context**: trong ô chat gõ `#` rồi chọn file/folder. Các file ghi trong prompt (VD
  `backend/app/models.py`) nên được đính kèm. Steering (`.kiro/steering/`) Kiro tự nạp, không cần đính.
- **Sau mỗi task**:
  - Backend: `cd backend && uv run pytest -q && uv run ruff check .`
  - Frontend: `cd frontend && npm test && npm run build`
  - Đỏ thì dùng prompt sửa lỗi ở cuối file.
- **Không** cho Kiro gọi Bedrock thật khi chạy test (`LLM_PROVIDER=mock`).

## Thứ tự & phân công

```
Tuần 1   [BE] B0 api-contracts ──► [FE] F0 ui-kit ──► F1 onboarding-screens (dùng mock)
         [BE] B1 core-state                          [AI] A1 analyzer
         [Infra] I0 deploy-skeleton
Tuần 2   [BE] B2 payment-routing   [BE] B3 rule-engine   [AI] A2 planner   [FE] F2 home-funds
Tuần 3   [BE+AI] B4 rescue   [AI] A3 chat-agent   [BE+FE] B5 autonomy   [FE] F3 rescue-chat-permissions
Tuần 4   P0 nối dây end-to-end + sửa lỗi (prompt cuối file)
```

Mã người phụ trách: **BE** = Backend + Infra · **AI** = AI/Data · **FE** = Frontend.

---

## Prompt 0: Kiểm tra Kiro đã hiểu dự án (ai cũng chạy 1 lần · Vibe)

```
Đọc steering của dự án và design.md. Trả lời ngắn gọn, không sửa file nào:
1. Momchi là gì, khác Moni ở đâu (1 câu)?
2. Liệt kê 8 loại Rule trong backend/app/models.py và 5 việc Momchi KHÔNG BAO GIỜ tự làm.
3. Ví đệm (wallet_float) giải quyết vấn đề gì?
4. Vì sao không chia tiền đều theo ngày?
5. Quy ước tiền, màu chữ (*-text), và cách gọi LLM trong test.
```
✅ Xong khi Kiro trả lời đúng. Sai thì kiểm tra lại `.kiro/steering/` đã có trong workspace chưa.

---

## Backend

### B0 · api-contracts (BE · Vibe · ngày 1, làm trước tiên để FE không bị chặn)

```
Mục tiêu: chốt hợp đồng API để frontend code song song bằng mock.

1. Trong backend/app/models.py, thêm các response model (Pydantic, tiền là int VND):
   - Analysis: income_by_month, income_type ("regular"|"variable"), upcoming_income
     (list {date, amount, certainty}), recurring (list {merchant, amount, day_of_month,
     category}), spending_by_category, rhythms (list[SpendingRhythm]), restock_cycles
     (list[RestockCycle]), unexpected (list[Transaction]), receivables (list {who, amount,
     since, note}), insights (list {kind, data: dict}).
   - SimulationResult: days (list[date]), balances (dict fund_id -> list[int], có WALLET_ID),
     events (list {date, kind, fund_id, amount, note}), baseline_end_balance,
     plan_end_balance, coverage (dict fund_id -> float).
   - UserState: user_id, today (date), funds (list[Fund]), rules (list[Rule]),
     advances (list[InternalAdvance]), autonomy (AutonomySettings),
     overrides (list[RoutingOverride]), plan_approved (bool).
   - ChatMessage {role, text, proposals: list[Proposal]}.
2. Trong backend/app/api/routes.py, tạo stub cho MỌI endpoint trong bảng API ở
   .kiro/steering/structure.md. Endpoint chưa có logic thì trả dữ liệu mẫu hợp lệ, lấy từ
   backend/data/fixtures/<persona>/<endpoint>.json (bạn tự tạo fixture cho persona "sinhvien" và
   "vanphong", số liệu hợp lý với dữ liệu persona). Đánh dấu mỗi stub bằng
   "# STUB: thay bằng logic thật ở spec <tên>".
3. Mirror toàn bộ model mới sang frontend/src/lib/types.ts. Thêm hàm gọi API tương ứng vào
   frontend/src/lib/api.ts.
4. Thêm test: mọi endpoint stub trả 200 và parse được bằng model tương ứng.
Không sửa logic trong app/rules/routing.py và app/analyzer/patterns.py.
```
✅ Xong khi `pytest` xanh, `/docs` (Swagger) hiển thị đủ endpoint và FE build được.

### B1 · core-state (BE · Spec · tuần 1)

```
Tạo spec "core-state" cho trạng thái người dùng và đồng hồ demo của Momchi.

Bối cảnh: dữ liệu persona chỉ có đến 31/10/2026, demo cần một "hôm nay" cố định và trạng thái
riêng cho từng user (giám khảo dùng chung 3 hồ sơ demo).

Yêu cầu:
- Settings DEMO_TODAY mặc định 2026-11-02 (thứ 2, ngay sau buổi đi chợ chủ nhật của An;
  Watsons của An dự kiến hết 7/11 nên đã tới lúc nhắc).
- Mỗi persona có starting_balance (tổng tiền lúc bắt đầu, nằm ở ví): sinhvien 1_200_000,
  vanphong 3_500_000, freelancer 9_000_000. Thêm field này vào scripts/gen_synthetic.py và sinh
  lại dữ liệu (không đổi seed, không đổi giao dịch).
- Store interface (app/store/base.py): get_state/save_state(UserState), get_transactions,
  append_transaction, list/save proposals, append ActionLog. Hai bản cài đặt:
  memory.py (local, test) và dynamo.py (DynamoDB single-table pk=user#<id>, sk=<loại>#<id>).
  Chọn bằng STORE_BACKEND.
- Mỗi hồ sơ demo có một "phiên" riêng theo header X-Demo-Session (FE sinh UUID lưu
  localStorage), để nhiều giám khảo dùng cùng hồ sơ không đè dữ liệu của nhau.
  user_id nội bộ = <persona>:<session>.
- POST /api/users/{id}/reset: về trạng thái ban đầu. POST /api/users/{id}/clock {date}: đổi
  "hôm nay" (dùng cho kịch bản Cần tiền gấp ở ngày rescue_scenario.date).
- Thay các endpoint state trong routes.py (đang là STUB) bằng logic thật.
- Test với memory store; dynamo.py test bằng moto nếu nhẹ, không thì để test tích hợp thủ công.
```
✅ Xong khi reset và đổi ngày chạy được, 2 session khác nhau không thấy dữ liệu của nhau.

### B2 · payment-routing (BE · Spec · tuần 2 · cần B1)

```
Tạo spec "payment-routing" dựa trên backend/app/rules/routing.py ĐÃ CÓ. Đọc kỹ docstring và
backend/tests/test_routing.py, nhất là phần ví đệm: timing pay_from_fund / refill_after /
topup_before và shortfall. Không viết lại phần đã có, chỉ mở rộng.

Thêm:
1. POST /api/users/{id}/route {transaction}: chạy route_payment với số dư ví thật trong
   UserState, rồi áp dụng theo AutonomySettings.level_for("payment_routing"):
   - auto_notify: cập nhật số dư (topup_before trước, refill_after sau), ghi ActionLog kèm
     undo_until = now + 24h;
   - thấp hơn: tạo Proposal kind "transfer";
   - needs_confirmation: tạo Proposal kind "routing_confirm" với các Quỹ ứng viên;
   - shortfall > 0: trả kèm gợi ý mở "Cần tiền gấp".
2. POST /api/users/{id}/routing-overrides {match, fund_id}: lưu lựa chọn "lần sau cũng vậy".
3. LLM phân loại theo lô cho giao dịch có confidence = 0 (qua get_llm(), test bằng MockLLM),
   kết quả cache theo merchant.
4. Hàm suggest_wallet_float(transactions): mức ví đệm = mức chi qua kênh linked của khoảng 75% số ngày,
   làm tròn lên 50k.
5. POST /api/users/{id}/simulate-payment {merchant, raw_desc, amount, channel}: tạo giao dịch
   giả lập để demo (giám khảo bấm "Thử đặt GrabFood 85k").
Không bao giờ lấy phần thiếu từ Quỹ bills/goal/buffer; bỏ qua Quỹ ai_locked.
```

### B3 · rule-engine (BE · Spec · tuần 2 · cần B1, A1)

```
Tạo spec "rule-engine" cho backend/app/rules/engine.py và simulator.py.

- Engine áp dụng 8 loại Rule trong app/models.py lên UserState theo từng ngày, với ví là
  WALLET_ID:
  - on_income_split (sau repay_first);
  - daily_allowance;
  - sweep_leftover (luôn chừa keep_in_wallet = wallet_float.target);
  - bill_reserve;
  - goal_contribution;
  - restock_reserve (góp mỗi tuần theo weekly_saving_for, tạo Proposal "restock_reminder"
    khi restock_reminder() trả kết quả);
  - wallet_float (nạp ví lên target mỗi sáng từ top_up_from);
  - repay_first (hoàn InternalAdvance hạn gần nhất trước).
  Bỏ qua rule có expires_on < hôm nay.
- Mọi khoản chi đi qua route_payment (app/rules/routing.py) để trừ đúng Quỹ.
- Trước MỖI hành động gọi AutonomySettings.level_for(action): đủ quyền thì làm và ghi
  ActionLog, không đủ thì tạo Proposal. Hành động trong NEVER_AUTO luôn là Proposal.
- Simulator: chạy lại 30 ngày lịch sử gần nhất với một Plan, trả SimulationResult.
  BẢO TOÀN TIỀN: không bỏ qua khoản chi nào, plan_end_balance == baseline_end_balance (+ lãi
  Sinh lời nếu có); Quỹ không đủ thì ví trả phần còn lại (event low_balance), ví âm thì event
  shortfall. Lợi ích đo bằng set_aside + hóa đơn luôn đủ. Xem scripts/build_sim_fixtures.py.
  Coverage của từng Quỹ dùng coverage()/expected_spend() trong app/analyzer/patterns.py
  (KHÔNG chia đều theo ngày). Có baseline "không có quy tắc" để so sánh.
- POST /api/users/{id}/simulate {plan} và POST /api/users/{id}/tick (chạy engine cho "hôm nay").
- Thuần Python, deterministic. Test bằng số tính tay, gồm ca An đi chợ chủ nhật thì thứ 2
  vẫn "ok".
```

### B4 · rescue (BE + AI · Spec · tuần 3 · cần B3, A1)

```
Tạo spec "rescue" cho backend/app/rules/rescue.py theo design.md §7D và
.kiro/steering/ai-guidelines.md (mục Rescue).

Input: số tiền, lý do, is_need, ngày + UserState + Analysis (upcoming_income có certainty,
receivables). Output: RescuePlan.

- Khoảng thiếu = cần chi + chi thiết yếu (expected_spend theo nhịp chi) đến lần có tiền CHẮC
  CHẮN kế tiếp − tiền đang có. Thu nhập không đều nhân hệ số 0.5.
- Lớp 1, ứng nội bộ:
  - lấy từ Quỹ có needed_by xa nhất trước;
  - giữ tiền ăn tối thiểu;
  - Quỹ Nhà chỉ ứng khi tiền chắc chắn về trước needed_by − 2 ngày ≥ số ứng;
  - tạo InternalAdvance + đảm bảo có rule repay_first.
- Lớp 2 (khi còn thiếu): các RescueSource theo thứ tự reduce_need, frugal_mode (rule
  daily_allowance/expires_on), pause_subscription, collect_receivable, group_fund,
  extra_income; credit CHỈ khi tất cả không đủ.
- checkpoint = D-3 trước hạn sớm nhất. Simulator xác nhận không ngày nào âm.
- is_need = False (VD đi Đà Lạt): không dùng buffer, không ứng Quỹ Nhà.
- LLM (MockLLM trong test): 1 câu hỏi lại để giảm số tiền cần chi, summary giọng Momchi, tin
  nhắn nhờ gia đình và nhắc nợ để USER TỰ GỬI.
- API: POST /api/users/{id}/rescue → RescuePlan; POST /api/users/{id}/rescue/confirm
  {plan, adjustments}: thực hiện lớp 1 + tạo Proposal cho lớp 2.
- Test bằng rescue_scenario của cả 3 persona:
  - sinhvien: ứng từ Quỹ Nhà, hoàn bằng tiền mẹ chuyển ngày 2/11, trước hạn trọ 5/11;
  - vanphong: là "muốn", không đụng Dự phòng;
  - freelancer: thu nhập không chắc nên phải sang lớp 2.
```

---

## AI / Data

### A1 · analyzer (AI · Spec · tuần 1)

```
Tạo spec "analyzer" cho backend/app/analyzer. ĐÃ CÓ patterns.py (nhịp chi, chu kỳ mua,
nhắc mua + lịch sale) kèm tests/test_patterns.py: dùng lại, không viết lại.

Viết analyze(transactions, today) -> Analysis (model ở app/models.py), gồm:
1. Thu nhập theo tháng; phân loại regular/variable (hệ số biến thiên); upcoming_income dự báo
   30 ngày tới kèm certainty (đều = 1.0, không đều < 1). Loại tiền bạn bè trả lại
   (category chuyen_tien, direction in) khỏi thu nhập.
2. Khoản định kỳ: cùng merchant, số tiền ±10%, lặp hằng tháng, kèm day_of_month.
3. Phân loại: dùng classify() trong app/rules/routing.py; giao dịch confidence < 0.7 gom lô
   gửi LLM (get_llm(), test bằng MockLLM).
4. Chi theo danh mục/tháng; rhythms (detect_rhythm cho mỗi danh mục chính);
   restock_cycles (detect_restock_cycles).
5. Chi bất thường: ≥ 3 lần trung vị danh mục hoặc ≥ 1tr, không lặp lại, KHÔNG thuộc nhịp đi
   chợ hay chu kỳ mua đã biết.
6. Khoản phải thu: khoản trả hộ nhóm (mô tả có "trả hộ", "nhóm", "mình trả trước") rồi chỉ
   được trả lại một phần trong 7 ngày.
7. 3–5 insight dạng dữ liệu (kind + data). Câu chữ do FE/LLM viết sau.
Endpoint GET /api/users/{id}/analysis (thay STUB). Test với labels, receivables, patterns
trong backend/data/personas/*.json: category ≥ 90%, recurring ≥ 95%, tìm đủ is_unexpected
và receivables.
```

### A2 · planner (AI · Spec · tuần 2 · cần A1)

```
Tạo spec "planner" cho backend/app/planner theo .kiro/steering/ai-guidelines.md.

- Input: Analysis + mục tiêu tùy chọn của user (text). Gọi LLM qua get_llm() với tool có
  inputSchema = Plan.model_json_schema() để ép output đúng cấu trúc.
- Plan có 3–6 Fund, mỗi Fund có categories. Luôn có:
  - Quỹ Dự phòng, mức góp dựa trên chi bất thường trung bình;
  - wallet_float (target từ suggest_wallet_float nếu có, không thì 200k);
  - Quỹ Đồ dùng cá nhân + restock_reserve nếu có restock_cycles.
  KHÔNG mặc định daily_allowance; chỉ thêm khi user nói thích hạn mức ngày.
- reason viết tiếng Việt giọng Momchi (design.md §8), trích số liệu có trong Analysis, không bịa.
- validator.py: các ràng buộc trong ai-guidelines.md + mỗi danh mục chi chính thuộc đúng 1
  Quỹ + sweep_leftover.keep_in_wallet = wallet_float.target. Fail thì retry tối đa 2 lần
  kèm danh sách lỗi; vẫn fail thì fallback.py (template theo khoản cố định + 50/30/20).
- Cache theo (persona, hash Analysis + mục tiêu) để demo không tốn tiền.
- POST /api/users/{id}/plan (thay STUB); POST /api/users/{id}/plan/approve: tạo Quỹ + rules
  vào UserState, chia starting_balance theo kế hoạch.
- Test bằng MockLLM: JSON đúng; JSON hỏng → retry; vẫn hỏng → fallback. Golden test: 3
  persona đều ra plan hợp lệ.
```

### A3 · chat-agent (AI · Spec · tuần 3 · cần A2, B3)

```
Tạo spec "chat-agent" cho backend/app/agent.

- Vòng lặp tool use qua Bedrock Converse (get_llm()), tối đa 5 vòng. Tools:
  get_state, get_analysis, simulate, start_rescue, propose_fund, propose_rule_change,
  log_cash_expense (ghi nhanh khoản tiền mặt, VD "Cơm trưa 55k" → giao dịch + route_payment).
- Tool propose_* CHỈ tạo Proposal (pending, có reason + if_not), không sửa Quỹ.
- System prompt: giọng Momchi (design.md §8); chỉ dùng số liệu từ tool; không tư vấn đầu tư;
  không chủ động gợi ý vay.
- API: POST /api/users/{id}/chat {text} → ChatMessage (kèm proposals mới);
  GET /api/users/{id}/proposals; POST .../{pid}/approve (lúc này mới áp dụng) và .../reject
  (snooze theo AutonomySettings.snooze_days).
- Lưu lịch sử chat theo user (store). Giới hạn LLM_DAILY_LIMIT_PER_USER; vượt thì trả câu
  thân thiện.
- Test bằng MockLLM queue: "Tháng sau mình đi Đà Lạt 3 triệu" → propose_fund goal;
  "Cơm trưa 55k" → log_cash_expense vào Quỹ Ăn uống.
```

---

## Frontend

### F0 · ui-kit (FE · Vibe · tuần 1)

```
Tạo bộ component dùng chung trong frontend/src/components/ theo design.md §3, §5, §6, §8.
Dùng token màu trong src/index.css; chữ dùng *-text; không dùng màu thay cho chữ.

- Money: hiển thị VND (formatVND / formatShortVND), tabular-nums, có aria-label "280 nghìn đồng".
- StatusBadge: props status ok|watch|tight (fundStatus trong lib/types.ts); mỗi trạng thái có
  màu + icon + nhãn "Ổn" / "Cần lưu ý" / "Cần vun vén".
- FundCard: emoji, tên, số dư, StatusBadge, 1 câu quy tắc chính, khoản ứng đang mở nếu có.
- RuleSentence: render từng loại trong 8 loại Rule thành câu theo bảng design.md §6; phần số
  liệu gạch chân, bấm vào sửa được (callback onEdit).
- ProposalCard ("Lời dặn"): làm gì · vì sao · nếu không làm thì sao; nút Duyệt / Sửa / Bỏ qua.
- MomchiBubble: lời nhắn của Momchi (avatar + text) cho insight và chat.
- EmptyState, ErrorState (câu chữ ấm áp), Skeleton loading.
Viết test vitest cho RuleSentence (8 loại) và StatusBadge. Kiểm tra ở 375px, sáng và tối.
```

### F1 · onboarding-screens (FE · Spec · tuần 1–2 · dùng mock từ B0)

```
Tạo spec "onboarding-screens" cho luồng design.md §7A, dùng API trong src/lib/api.ts (B0
đã có stub/fixture, chưa có thì đọc fixture trong backend/data/fixtures).

- /insights "Momchi hiểu bạn": thu nhập (đều/biến động + khoản sắp về), khoản cố định & định
  kỳ, chi theo danh mục, nhịp chi (VD "bạn hay đi siêu thị chủ nhật, ~600k"), chu kỳ mua
  (VD "Watsons ~1 tháng/lần"), khoản bất thường, 3–5 MomchiBubble insight. Nút "Xem kế hoạch".
- /plan: danh sách FundCard + RuleSentence + "Vì sao?" mở rộng; sửa / xóa / giữ từng Quỹ;
  ô nhập mục tiêu ("Mình muốn để dành đi Đà Lạt") rồi gọi lại API plan. Nút "Mô phỏng".
- /simulate: biểu đồ đường Recharts số dư từng Quỹ + ví theo ngày (màu theo
  dataviz: tối đa 6 series, có legend), thẻ "Nếu áp dụng từ tháng trước, bạn đã để riêng được X (set_aside), tiền nhà luôn đủ"
  (KHÔNG nói "dư thêm": tổng tiền cuối kỳ luôn bằng baseline),
  danh sách sự kiện.
- Bước cuối: chọn mức tự động (3 mức, mặc định Hỏi trước) + công tắc "Cho Momchi tự trừ đúng
  Quỹ khi bạn thanh toán?" (bật sẵn, có giải thích) → "Duyệt kế hoạch" → /home.
- Loading / error / empty state cho mọi màn; dùng component F0.
```

### F2 · home-funds (FE · Spec · tuần 2)

```
Tạo spec "home-funds" cho /home, /funds, /funds/:id theo design.md §4, §5, §7B, §7F, §7H.

- /home:
  - tổng tiền + "an tâm đến ngày …";
  - Lời dặn (ProposalCard, tối đa 3, link /actions), gồm cả nhắc đồ dùng sắp hết kèm ngày sale;
  - lưới FundCard;
  - Nhật ký vun vén (ActionLog) với nút hoàn tác;
  - khu "Thử thanh toán" cho giám khảo: nút GrabFood 85k / GrabBike 45k / GrabMart 156k /
    QR Phở 60k → gọi simulate-payment, hiện kết quả trừ đúng Quỹ (note, timing, ví đệm) và
    thẻ xác nhận 1 chạm nếu needs_confirmation.
- /funds: danh sách Quỹ + Quỹ nhóm.
- /funds/:id: số dư, StatusBadge theo coverage, quy tắc (RuleSentence sửa được), giao dịch có
  nhãn Quỹ + nút "Đổi Quỹ", khoản ứng đang mở (đếm ngược hạn hoàn).
- Header: nút "Đặt lại demo" (reset) và hiển thị "Hôm nay: 2/11/2026".
```

### F3 · rescue-chat-permissions (FE · Spec · tuần 3 · cần B4, A3, B5)

```
Tạo spec "rescue-chat-permissions" cho 4 màn theo design.md:

- /rescue (§7D):
  - nhập số tiền + lý do + "cần/muốn" (hoặc nút "Dùng tình huống mẫu" lấy
    persona.rescue_scenario, đổi clock sang ngày đó);
  - hiện 1 câu kết luận + nút "Gom & thanh toán";
  - mở rộng: từng nguồn với thanh kéo, lịch hoàn trả, checkpoint D-3;
  - lớp 2 hiện tin nhắn soạn sẵn để user tự copy/gửi;
  - kết thúc bằng thẻ ấm áp (Peak-End).
- /chat (§7E): khung chat, gợi ý câu hỏi mẫu, ProposalCard ngay trong chat.
- /actions: danh sách Lời dặn: Duyệt / Sửa / Bỏ qua.
- /permissions (§7G): mức tự động theo từng loại việc, khóa Quỹ, hạn mức mỗi lần, mức ví đệm,
  nhật ký + hoàn tác. Nút "Tạm dừng Momchi" đặt trên header MobileShell.
```

### B5 · autonomy (BE · Spec · tuần 3 · cần B1)

```
Tạo spec "autonomy" (phần backend) theo design.md §7G:
GET/PUT /api/users/{id}/autonomy (AutonomySettings), GET /api/users/{id}/actions-log,
POST /api/users/{id}/actions-log/{aid}/undo (chỉ khi now ≤ undo_until; đảo ngược chuyển nội
bộ, đánh dấu undone). Sau 10 lần duyệt cùng loại việc thì tạo Proposal "raise_autonomy";
không bao giờ tự nâng mức. paused=True thì mọi việc thành gợi ý. Test đủ các nhánh.
```

---

## Infra

### I0 · deploy-skeleton (BE/Infra · Vibe · ngày 2–3)

```
Deploy khung hiện tại lên AWS theo README (infra/template.yaml, scripts/deploy.sh).
Lần đầu chạy `cd infra && sam build && sam deploy --guided` (stack momchi, region
ap-southeast-1, nhập BudgetEmail). Nếu lỗi build Python thì kiểm tra backend/requirements.txt
đã được export. Sau khi xong: mở WebUrl, chọn hồ sơ demo phải thấy 3 persona.
Ghi lại ApiUrl và WebUrl vào README mục "Link dùng thử".
Kiểm tra Bedrock: chạy thử một lời gọi Converse với Claude Haiku 4.5 và Nova Lite
(script nhỏ trong scripts/, không commit khóa), báo lại model nào dùng được với credit.
```

---

## Prompt dùng nhiều lần

**Sửa test đỏ (Vibe)**
```
Lệnh `<dán lệnh test>` đang lỗi như sau: <dán output>. Tìm nguyên nhân gốc và sửa code
(không sửa test trừ khi test sai so với spec/design.md, khi đó giải thích vì sao).
Chạy lại test để xác nhận.
```

**Review trước khi merge (Vibe)**
```
Review thay đổi trên branch này so với main (#git diff). Kiểm tra:
(1) đúng spec và design.md;
(2) tiền là int VND;
(3) mọi hành động đi qua AutonomySettings, NEVER_AUTO không bị tự làm;
(4) không chia tiền đều theo ngày;
(5) không gọi LLM thật trong test;
(6) model backend và types.ts khớp nhau;
(7) chữ dùng token *-text.
Liệt kê vấn đề theo mức độ, chưa sửa.
```

**Nối dây end-to-end (tuần 4 · Vibe)**
```
Chạy kịch bản demo trong docs/huong-dan-doi.md §7 từ đầu đến cuối trên local
(LLM_PROVIDER=mock). Tìm mọi chỗ còn STUB, lỗi hoặc màn còn Placeholder. Liệt kê theo thứ tự
kịch bản, rồi sửa từng chỗ, mỗi chỗ một commit.
```

## Nhà Mình (bản thử): việc còn lại

Bối cảnh: trang `/family` chạy ở frontend, dữ liệu lưu localStorage. Logic ở `frontend/src/lib/family.ts`
(hàm thuần, có test `frontend/tests/lib/family.test.ts`). Tiền ba mẹ gửi con đã trừ thật từ Quỹ qua
`frontend/src/lib/familyMoney.ts` (`api.simulatePayment`, merchant `Nhà Mình · <tên con>`).
Đính kèm `#frontend/src/lib/family.ts #frontend/src/lib/familyMoney.ts #frontend/src/components/family`.
Kiểm tra xong: `cd frontend && npx tsc -b --noEmit && npx vitest run && npx vite build`.

**NM-1 · Hoàn tác khoản gửi con (Vibe)**
```
Trong Nhật ký vun vén, khoản "Nhà Mình · <tên con>" có nút Hoàn tác. Hoàn tác trả tiền về Quỹ của ba mẹ
nhưng con vẫn giữ tiền trong Nhà Mình (localStorage), nên tổng không khớp. Ẩn nút Hoàn tác và Đổi Quỹ cho
giao dịch có merchant bắt đầu bằng "Nhà Mình · " (frontend/src/components/home/ActionLogList.tsx và mọi chỗ
hiện nút này), thay bằng dòng muted "Đã gửi cho con, nhờ con gửi lại nếu cần". Thêm test.
```

**NM-2 · Nạp tự động cũng trừ Quỹ ba mẹ (Vibe)**
```
Hiện chỉ khoản ba mẹ bấm gửi mới trừ Quỹ thật. Tiền tháng (depositMonth) và tiền tuần (weeklyTopUp) chạy
trong advanceDay/catchUpTo chỉ cộng cho con. Sửa frontend/src/pages/Family.tsx: sau mỗi lần apply
advanceDay/catchUpTo, so incoming của con trước/sau, khoản mới có from "Ba mẹ" thì gọi payChild với Quỹ
đầu tiên của sourceFunds; trừ lỗi thì hiện một dòng cảnh báo trên đầu trang (không phán xét), không gọi
trùng (lưu id khoản đã trừ trong localStorage). Giữ family.ts thuần, không gọi API trong đó. Thêm test.
```

**NM-3 · Câu chữ và giao diện (Vibe)**
```
Rà frontend/src/components/family/* theo design.md và .taste-skill/app/momchi-ui-spec.md: không emoji,
mỗi màn một nút chính màu hồng, câu chữ tiếng Việt thân thiện, không phán xét. Liệt kê chỗ lệch trước, rồi
sửa. Không đổi logic trong family.ts.
```

**NM-4 · Quỹ Nhà Mình thật cho ba mẹ, backend + UI (Spec mode)**

Đính kèm: `#backend/app/models.py #backend/app/agent/proposals.py #backend/app/agent/tools.py
#backend/app/rules/engine.py #backend/app/rules/routing.py #backend/app/api/routes.py
#frontend/src/lib/types.ts #frontend/src/lib/api.ts #frontend/src/lib/coverage.ts #frontend/src/lib/familyMoney.ts
#frontend/src/pages/Family.tsx #frontend/src/components/family #frontend/src/pages/Funds.tsx #frontend/src/lib/fundStyle.ts`
Phụ thuộc: làm sau NM-1, NM-2.

```
Thêm "Quỹ Nhà Mình": một Quỹ MoMo thật của ba mẹ, để dành tiền cho con. Mọi khoản ba mẹ gửi con
(gửi tay, thưởng, nạp tiền tháng/tuần của Nhà Mình) lấy từ Quỹ này trước.

Backend
1. Không thêm FundType mới: Quỹ Nhà Mình là Fund id "nha-minh", type "spending", tên "Quỹ Nhà Mình",
   categories ["chuyen_tien"]. Viết hằng FAMILY_FUND_ID trong models.py.
2. Tạo Quỹ chỉ qua Lời dặn (Proposal kind "create_fund", create_fund nằm trong NEVER_AUTO): thêm endpoint
   POST /users/{id}/family/fund-proposal {monthly_amount, day} trả Proposal "Tạo Quỹ Nhà Mình, mỗi tháng
   để riêng <x> vào ngày <d>" (làm gì · vì sao · nếu không làm thì sao), tái dùng _create_fund trong
   agent/proposals.py. Đã có Quỹ hoặc đã có Lời dặn đang chờ thì trả 409. Không gọi LLM.
3. Khi duyệt: tạo Quỹ số dư 0 và một quy tắc nạp hằng tháng (dùng loại rule có sẵn: goal_contribution
   hoặc bill_reserve, chọn cái hợp với engine.py, ghi lý do trong design.md của spec).
4. Routing: giao dịch merchant bắt đầu "Nhà Mình · " (kênh transfer) và không có fund_id thì trừ Quỹ
   Nhà Mình; Quỹ không đủ thì theo luật cũ (ví đệm chịu phần thiếu, không lấy Quỹ Nhà/Mục tiêu/Dự phòng).
5. Bảo toàn tiền: tổng trước = tổng sau cho tạo Quỹ, nạp quy tắc, trừ khi gửi con. Test trong
   backend/tests/test_family_fund.py: tạo qua Lời dặn, 409 khi trùng, routing đúng Quỹ, Quỹ thiếu,
   không tự tạo khi autonomy auto_notify.

Frontend
6. types.ts + api.ts: hàm familyFundProposal(user, body). Nếu đổi engine.py thì sửa cả coverage.ts.
7. familyMoney.ts: sourceFunds đưa "nha-minh" lên đầu; payChild không đổi chữ ký.
8. Trang /family (góc Ba mẹ), ngay dưới thẻ của con: thẻ "Quỹ Nhà Mình"
   - chưa có Quỹ: một câu giải thích + MoneyField "Mỗi tháng để riêng" + chọn ngày + nút phụ
     "Gửi thành Lời dặn" (Lời dặn chờ duyệt thì hiện "Đang chờ bạn duyệt trong Lời dặn" + link /actions);
   - đã có: số dư (Money 24/600), quy tắc bằng câu dễ hiểu (RuleSentence), "Đã gửi con tháng này <x>".
9. Trang Quỹ (/funds): thêm nhóm "Nhà Mình" cạnh "Quỹ nhóm đang tham gia": dòng Quỹ Nhà Mình (FundMark
   + số dư) và mỗi con một dòng (Avatar + tên + tổng các ngăn của con từ loadFamily), bấm vào mở
   /family?child=<id>. Chưa có con và chưa có Quỹ thì một câu + link "Mở Nhà Mình".
10. fundStyle.ts: Quỹ "nha-minh" dùng glyph "family" và cặp màu coral (nền #ffe0ea, chữ #8c1d43).
11. Theo design.md: không emoji, mỗi màn một nút chính màu hồng, câu chữ thân thiện. Test component
    cho thẻ Quỹ Nhà Mình (2 trạng thái) và nhóm Nhà Mình ở trang Quỹ.

Xong khi: cd backend && uv run pytest -q && uv run ruff check . ; cd frontend && npx tsc -b --noEmit &&
npx vitest run && npx vite build đều xanh. Không gọi Bedrock thật.
```

**NM-5 · Con đăng nhập từ máy khác: lưu Nhà Mình trên backend (Spec mode)**

> Đã làm (12/12/2026) theo hướng nhóm gia đình: con dùng tài khoản Momchi của mình, vào Nhà Mình >
> "Mình là con" rồi nhập mã; thêm vai ba/mẹ cùng quản lý. Xem `backend/app/family_group.py`. Không có
> token riêng cho con (`/family/child-login`) như đề bài dưới.

Đính kèm: `#backend/app/store #backend/app/api/routes.py #backend/app/identity.py #backend/app/main.py
#frontend/src/lib/familyStore.ts #frontend/src/pages/ChildApp.tsx #frontend/src/pages/Family.tsx #frontend/src/lib/api.ts`

```
Hiện Nhà Mình lưu ở localStorage (familyStore.ts): ba mẹ ở /family, con đăng nhập ở /con bằng mã mời
(NM-xxx) và chỉ chạy được trên cùng trình duyệt. Làm cho con dùng máy khác được.

Backend
1. Store (base.py + memory.py + file.py + dynamo.py): get_family(owner_uid) -> dict | None,
   save_family(owner_uid, data: dict, version: int) (lưu nguyên JSON FamilyState của frontend, kèm
   version tăng dần; ghi với version cũ thì lỗi xung đột), find_family_by_invite(code) -> owner_uid | None.
   Dynamo: thêm item pk "FAMILY#<owner>" và item chỉ mục "INVITE#<code>" trỏ về owner (cùng bảng, không
   thêm bảng). Khách (user_id có session) dùng TTL 30 ngày như dữ liệu khách khác.
2. API (prefix /api):
   - GET/PUT /users/{id}/family (ba mẹ, xác thực như các route /users khác); PUT nhận {data, version},
     409 khi version cũ.
   - POST /family/child-login {code} -> {token, owner, child_id}; token ngắn hạn chỉ đọc/ghi được family
     của owner đó (lưu như AuthSession, kind "child"). Sai mã: 404 với câu tiếng Việt thân thiện;
     giới hạn 10 lần sai/giờ theo IP như đăng nhập.
   - GET/PUT /family (con, header Authorization: Bearer <child token>).
   Không có route nào cho con đọc UserState, giao dịch hay Quỹ của ba mẹ.
3. Test backend/tests/test_family_store.py: lưu/đọc, xung đột version, child-login đúng/sai mã, token của
   con không gọi được /users/{owner}/state, ba store cho kết quả giống nhau.

Frontend
4. familyStore.ts: useFamily đọc/ghi qua API (debounce 500ms, giữ localStorage làm bản đệm offline),
   409 thì tải bản mới rồi áp lại thay đổi cuối; poll 10s khi tab đang mở để thấy thay đổi của bên kia.
   Giữ nguyên chữ ký useFamily/loadFamily để các component không phải sửa.
5. ChildApp.tsx: đăng nhập gọi /family/child-login, lưu token riêng (không đụng phiên của ba mẹ);
   bỏ dòng "Bản thử: con mở trên cùng trình duyệt". ParentSide.tsx: bỏ dòng tương tự ở thẻ mời.
6. family.ts giữ thuần, không gọi API. Không đổi logic tiền.

Xong khi: backend pytest + ruff xanh; frontend tsc + vitest + build xanh; mở /family ở Chrome và /con ở
Safari (hoặc cửa sổ ẩn danh) thấy cùng dữ liệu.

## Video demo bằng Remotion (VD-1 … VD-6)

Thiết kế: `demo-video/README.md` (nhạc, phong cách chữ động, dàn cảnh theo phách). Nội dung cảnh:
`docs/video/kich-ban-video.md`. Mẫu code: video Lyris ở `~/nora/demo-video` (Remotion 4). Kiro không mở được thư mục
ngoài repo, nên trước khi giao VD-1 hãy copy `~/nora/demo-video/{src,scripts,recorder,package.json,tsconfig.json}` vào
`demo-video/_lyris/` (đã copy sẵn; `_lyris/` nằm trong `demo-video/.gitignore`, không commit).
Mọi việc chỉ đụng `demo-video/`. Không commit `ref.MP4`, nhạc, clip.

Thứ tự: VD-1 → VD-2 → VD-3 (cùng sửa Main.tsx nên chạy lần lượt) → VD-5 → VD-6. VD-4 đã xong.

**VD-1 · Khung Remotion + nhạc (Spec mode)**

Đính kèm: `#demo-video/README.md #demo-video/_lyris/src/beats.ts #demo-video/_lyris/src/Root.tsx
#demo-video/_lyris/src/Main.tsx #demo-video/_lyris/src/fonts.ts #demo-video/_lyris/scripts #demo-video/_lyris/package.json`
```
Dựng project Remotion trong demo-video/ theo §5 của demo-video/README.md, lấy khung từ demo-video/_lyris
(chỉ lấy cấu trúc beats/music.json/timeline/fonts/scan-clips; bỏ mọi thứ riêng của Lyris: mocks, Book, Devices,
ComingSoon, theme sáng/tối, font Cormorant và Plus Jakarta).

1. package.json tên "momchi-demo-video", script studio / render (→ out/momchi-demo.mp4) / still / typecheck /
   clips như Lyris. Phụ thuộc: remotion, @remotion/cli, react 18, @fontsource/be-vietnam-pro.
2. Nhạc theo §2: ffmpeg tách ref.MP4 → public/music/ref-source.wav (mono 44.1k); `aubio beat` lấy phách; chọn
   đoạn phách đều (từ ~8,3 s tới ~21 s), lặp theo câu 8 phách bằng atrim + acrossfade d=0.04 đến khi đủ số phách của
   bảng §4 cộng 2 câu dư, xuất public/music/momchi-loop.wav. Viết scripts/make-music.mjs làm việc này để chạy lại
   được, và ghi src/music.json cùng định dạng Lyris (file, audioSeconds, segments, src, ph, _note).
3. src/timeline.ts: chép bảng §4 thành dữ liệu. Mỗi cảnh: id, beats (8/12/4), kind ("text" | "app" | "two"),
   act (0–5), caption { text, accent? (cụm chữ tô hồng) }, chip?, effect? (tên hiệu ứng §3), fx? (zoom/tap/punch
   như Lyris). Thời điểm from/to tính từ music.json bằng cách cộng dồn phách, không ghi tay giây.
   Câu chữ lấy đúng cột "Chữ" và "Chip" của docs/video/kich-ban-video.md.
4. Main.tsx tạm: nền #171215, với mỗi cảnh vẽ id + câu chữ ở giữa (để kiểm tra nhịp), phát nhạc.
5. src/theme.ts: token màu §3.

Xong khi: cd demo-video && npm i && npm run typecheck && npx remotion still src/index.ts MomchiDemo
out/still.png --frame=300 chạy được; in tổng thời lượng (phải < 175 giây). Không thêm gì vào frontend/backend.
```

**VD-2 · Bộ hiệu ứng chữ (Spec mode)**

Đính kèm: `#demo-video/README.md #demo-video/src #frontend/src/components/ui/MomchiMark.tsx`
```
Viết 9 component trong demo-video/src/components/kinetic/ đúng bảng "Bộ hiệu ứng" §3 của demo-video/README.md:
WordReveal, TinyLabel, MarkDraw, AmpPair, WordWall, SphereWipe, BoxZoom, GlitchSlice, Dots.
- Mỗi component nhận props { bf: (n: number) => number } (khung hình của phách n trong cảnh) cộng nội dung chữ;
  mọi chuyển động chỉ dùng useCurrentFrame + interpolate/spring, không CSS animation, không Math.random
  (GlitchSlice dùng random(seed) của remotion).
- MarkDraw: chép path SVG từ frontend/src/components/ui/MomchiMark.tsx, vẽ nét bằng strokeDasharray/offset.
- Màu, font theo theme.ts. Không emoji, không chữ tiếng Anh trên màn.
- Thêm composition "KineticGallery" (1920×1080) xếp lần lượt 9 hiệu ứng, mỗi cái 8 phách, để xem trong studio.
- Gắn vào Main.tsx cho các cảnh kind "text" theo cột hiệu ứng của §4.

Xong khi: npm run typecheck xanh; npx remotion still cho từng hiệu ứng ở phách 2 và 6 ra ảnh không trống
(lưu out/kinetic-*.png). Không sửa timeline ngoài trường effect.
```

**VD-2b · Sửa 4 hiệu ứng sau khi Claude xem ảnh (Vibe)**

Đính kèm: `#demo-video/src/components/kinetic #demo-video/out`
```
Claude đã xem out/kinetic-*-b2.png và -b6.png. Sửa đúng 4 chỗ, không đụng hiệu ứng khác:
1. WordWall: dấu tiếng Việt của hàng này (dấu hỏi trên Ể, dấu nặng dưới Ẹ) chạm vào hàng kế bên. Giảm cỡ chữ
   còn 180px và giãn hàng để khoảng trống giữa đáy dấu nặng hàng trên và đỉnh dấu hỏi hàng dưới ≥ 16px
   (đo bằng ảnh). Được bớt từ 5 hàng xuống 4 hàng nếu cần, các hàng vẫn phủ kín chiều cao màn.
2. SphereWipe: bỏ các hình tròn tối bên trong khối tròn (trông như bánh quy). Khối tròn trơn, tô gradient tròn
   amber (#F2B45A ở tâm lệch trên trái → #E69B3A → #C97F22 ở mép), không chi tiết nào khác bên trong. Số "03"
   giữ nguyên.
3. AmpPair: dấu "&" phải là nhân vật chính như ref (ở ref "&" to gấp ~2,5 lần chữ hai bên): "&" 200px màu
   #B9A9B1 weight 800, chữ hai bên giữ cỡ cũ; đường cong mũi tên vòng quanh "&" to theo (bán kính ~150px),
   vẽ nét trong 2 phách. Chữ hai bên lùi ra cho không chạm đường cong.
4. BoxZoom khi dùng làm thẻ hồi (H4): không thu về góc trên trái để màn trống; thu về giữa màn ở cỡ ~40% lúc
   phóng to nhất, chấm mint vẫn chạy viền. Ở cảnh 5-2 (câu kết) giữ cách cũ nếu đang đẹp.
Sau khi sửa, chụp lại out/kinetic-<tên>-b2.png và -b6.png của 4 hiệu ứng này và mở ảnh kiểm tra.

Xong khi: npm run typecheck xanh và 8 ảnh mới đúng mô tả trên.
```

**VD-2c · Đổi sang giao diện sáng của Momchi (Vibe)**

Đính kèm: `#demo-video/README.md #design.md #demo-video/src/theme.ts #demo-video/src/components`
```
Video đang dùng nền tối (#171215) và chữ trắng: SAI. Phải đúng design.md §3 (giao diện sáng của app).
demo-video/README.md §3 đã sửa thành bảng màu mới: đọc lại và làm theo đúng bảng đó.
1. src/theme.ts: thay COLOR bằng token sáng (bg #FFF5F8, surface #FFFFFF, surfaceSoft #FCE7F0, line #EFE6EA,
   text #2B2126, textSoft #7A6B72, brand #D82D8B, mint #1E9E6A, mintText #177A55, mintSoft #E8F7F0,
   amber #E69B3A, amberText #A8650F). Bỏ token accent hồng nhạt #F48FB1: chữ nhấn dùng brand.
2. Tìm mọi màu viết thẳng trong demo-video/src (grep "#" và rgba): đổi hết về token trong theme.ts. Không còn
   #171215, #FFFFFF dùng làm màu chữ, #B9A9B1, #F48FB1, #4ADE9E.
3. Từng hiệu ứng theo cột "Chuyển động" mới của README §3 (WordWall: hàng giữa ink, hàng khác brand, lóe nền
   brand thì chữ trắng; GlitchSlice: chữ ink, lát lệch lộ bóng brand; BoxZoom: viền ink, chấm mint; Dots: ink;
   MarkDraw: ô brand chữ m trắng như MomchiMark của app, tên "Momchi" ink; SphereWipe: số "03" ink).
4. Caption, PhoneLayer, RentBadge (nếu đã có) cũng theo bảng: khung điện thoại thân trắng viền #EFE6EA bóng
   0 24px 60px rgba(43,33,38,0.10); chip nền trắng viền line; huy hiệu đủ = nền mintSoft chữ mintText, thiếu =
   nền #FDF1E2 chữ amberText, luôn có chữ.
Chụp lại out/kinetic-*-b6.png và MomchiDemo ở frame 300, mở ảnh kiểm tra: nền hồng rất nhạt, chữ than ấm.

Xong khi: npm run typecheck xanh; grep -rn "171215\|B9A9B1\|F48FB1\|4ADE9E" demo-video/src không ra gì.
```

**VD-3 · Lớp điện thoại, chữ cảnh app, huy hiệu (Spec mode)**

Đính kèm: `#demo-video/README.md #demo-video/src #demo-video/_lyris/src/components/PhoneLayer.tsx
#demo-video/_lyris/src/components/Overlays.tsx #demo-video/_lyris/scripts/scan-clips.mjs`
```
Theo §3 "Cảnh app" của demo-video/README.md:
1. components/PhoneLayer.tsx: một hoặc hai điện thoại (kind "app" / "two"); khung bo 48px, màn 390×844, nhãn
   "Mẹ"/"Minh" cho cảnh hai máy. Có clip trong clips.generated.ts thì phát OffthreadVideo, chưa có thì hiện màn
   giữ chỗ: nền #FFF5F8, id cảnh + cột "Trên màn" của kịch bản (để duyệt nhịp trước khi quay).
   Hiệu ứng zoom/tap/punch chép cách làm của Lyris PhoneLayer; target là tên trong <id>.fx.json (rects 390×844).
2. components/Caption.tsx: khối chữ trái (số hồi + tên hồi nhỏ, WordReveal 64px, chip). Cảnh "two": khối chữ
   lên trên giữa.
3. components/RentBadge.tsx: "Trọ của Minh 5/12" gắn góc trên phải khung của con, hiện từ cảnh 2-4; trạng thái
   ok (mint, "đủ") / short (amber, "thiếu 400k") đọc từ trường badge?: "ok" | "short" của cảnh trong timeline.ts
   (3-1 tới 3-3 là short, còn lại ok). Đổi trạng thái thì nảy nhẹ 1 phách.
4. scripts/scan-clips.mjs như Lyris (sinh src/clips.generated.ts, in cảnh còn thiếu clip).

Xong khi: npm run typecheck xanh; render nháp npx remotion render ... --scale=0.5 ra out/draft.mp4 đủ mọi cảnh
(màn giữ chỗ), nhịp cắt đúng phách.
```

**VD-7 · Dàn cảnh theo kịch bản mới + bản nháp (Spec mode)**

Đính kèm: `#docs/video/kich-ban-video.md #demo-video/README.md #demo-video/src`
```
Kịch bản đổi (2/12/2026): người dùng là CÁ NHÂN. Video mở bằng nỗi khổ quản lý chi tiêu, rồi tính năng cho bản
thân, rồi cảnh chuyển "Không chỉ tiền của bạn", rồi Nhà Mình. Bảng cảnh mới ở docs/video/kich-ban-video.md mục
"Câu chuyện" (id, phách, loại, hiệu ứng, chữ, chip). KHÔNG quay app: bản nháp dùng màn giữ chỗ.
1. Clip cũ: chuyển cả demo-video/public/clips/ sang demo-video/public/clips-old/ (giữ nguyên). Rồi copy lại vào
   public/clips/ đúng những clip khớp nội dung mới (cả .mp4 và .fx.json, đổi tên):
   1-1→1-1, 1-2→1-2, 1-3→1-3, 1-4→1-4, 1-5→1-5, 1-6→2-1, 1-7→2-2, 1-8→2-3. Không dùng clip khác.
2. src/timeline.ts: viết lại SCENES đúng bảng mới (34 cảnh, 280 phách). Câu chữ, cụm nhấn (phần in nghiêng trong
   ***…***), chip lấy nguyên văn. act: mở đầu 0, H1/1-x là 1, H2/2-x là 2, B-1/H3/3-x là 3, H4/4-x là 4,
   H5/5-x là 5, 6-x là 6. Tên hồi: 01 Hiểu bạn, 02 Mỗi ngày, 03 Nhà Mình, 04 Khi con hơi kẹt, 05 Tết.
   child: 3-2/3-3 Minh, 3-4 Na, 4-1..4-4 Minh, 5-1/5-2 Bi, 5-3 Minh. "máy của Minh/Bi" = kind "app" có child.
   badge: 3-3 ok; 4-1, 4-2, 4-3 short; 4-4 ok; 5-3 ok; cảnh khác không có.
   Nhãn máy bên trái ở cảnh hai máy là "Bạn" (không phải "Mẹ"). Giữ dòng mở mỗi cảnh dạng
   { id: "…", beats: N, kind: "…", trên một dòng.
3. Hiệu ứng mới cần trong SceneEffects (dùng component có sẵn, không viết hiệu ứng mới):
   - 0-1: WordReveal giữa màn 112px, cụm nhấn màu brand.
   - 0-3: GlitchSlice "Phiền quá." 4 phách đầu → WordReveal "Thôi, kệ." 64px muted → Dots ở phách 6.
   - B-1: WordReveal giữa màn, dòng 2 bắt đầu sau dòng 1 ba phách.
   - H4: WordReveal giữa màn, gap 0.3 phách.
   - 2-5: GlitchSlice "Mượn gấp?" 2 phách đầu rồi mới hiện điện thoại (như 3-6 cũ).
   - 6-1 (kind app): câu "Bạn an tâm. Con tự lập." có cụm nhấn.
4. Màn giữ chỗ: hiện id + cột "Trên màn" của bảng mới; máy của con ghi tên con.
5. Nhạc: chạy `npm run music` (đọc tổng phách mới, cắt lại từ 0:42 của public/music/song-source.wav).
6. Render bản nháp: npx remotion render src/index.ts MomchiDemo out/draft.mp4 --scale=0.5. Chụp still giữa mỗi
   hồi (0-1, 0-3, 0-4, 1-2, 2-5, B-1, 3-3, 4-3, 5-2, 6-2), mở ảnh kiểm tra chữ không tràn, không đè.

Xong khi: npm run typecheck xanh; out/draft.mp4 có tiếng, dài < 175 giây; in thời lượng và danh sách cảnh
dùng clip thật / màn giữ chỗ. Không bật server, không quay app, không sửa frontend/backend.
```

**VD-8 · Chữ chuyển động nhiều hơn (Vibe)**

Đính kèm: `#demo-video/src/components/kinetic #demo-video/src/components/Caption.tsx #demo-video/README.md`
```
Người dùng xem out/draft.mp4: chuyển động mượt là ĐƯỢC, giữ nguyên chuyển cảnh, điện thoại, zoom, huy hiệu.
Chỉ PHẦN CHỮ cần chuyển động nhiều hơn: hiện tại chữ trồi lên rồi đứng im tới hết cảnh.
Chỉ sửa: kinetic/WordReveal.tsx, kinetic/common.ts (thêm easing nếu cần), Caption.tsx, và phần chữ trong các
hiệu ứng ở kinetic/. Không đổi câu chữ, màu, timeline, PhoneLayer, Main.

1. Chữ vào (WordReveal), vẫn mượt (outCubic hoặc out-back nhẹ), mỗi chữ trong ~7 khung:
   - trồi từ dưới lên như cũ, cộng thêm: mờ → rõ (blur 6px → 0), scale 0.9 → 1, nghiêng nhẹ rotate 4° → 0;
   - gap giữ 0.2 phách.
2. Chữ sống trong lúc đứng (sau khi hiện xong tới hết cảnh):
   - cả khối chữ trôi rất chậm: translateY 0 → -8px và scale 1 → 1.03 tuyến tính suốt cảnh (cảm giác máy quay đẩy vào);
   - cụm nhấn (accent): một vệt tô màu brand nhạt (#FCE7F0) chạy từ trái sang phải phía sau cụm chữ trong 8 khung
     ngay sau khi cụm hiện xong (kiểu bút highlight), rồi đứng yên; chữ nhấn nảy nhẹ scale 1 → 1.05 → 1 ở mỗi phách
     chẵn (0, 2, 4…) với biên độ nhỏ, mượt.
3. Chữ ra: 5 khung cuối cảnh, từng chữ bay lên và mờ đi (translateY 0 → -30%, opacity 1 → 0), lệch nhau 1 khung
   mỗi chữ, thay cho việc biến mất cùng lúc. Chip và nhãn hồi ra cùng lúc với chữ cuối.
4. Chip: vào bằng trượt từ trái 16px + mờ → rõ trong 8 khung; nhãn hồi (01 · HIỂU BẠN): chữ hiện từng ký tự
   (0.5 khung mỗi ký tự).
5. Cảnh chữ lớn (0-1, B-1, H4, 0-3 "Thôi, kệ.", 6-2): áp dụng như trên; riêng 0-1 và B-1 cho cả khối trôi mạnh hơn
   (scale 1 → 1.06 suốt cảnh).
6. Không thêm rung, không giật, không đổi chuyển cảnh.

Kiểm tra: npm run typecheck xanh; render out/draft.mp4 --scale=0.5; trích khung ở đầu, giữa, cuối của cảnh 1-2,
B-1, 4-3 (ffmpeg) và mở ảnh xem: đầu cảnh thấy chữ đang trồi + mờ, giữa cảnh thấy vệt highlight sau cụm nhấn,
cuối cảnh thấy chữ đang bay lên. Chữ không tràn khung, không đè điện thoại.
```

**VD-4 · Nhà Mình: xem như Con qua URL (Vibe)** · **Đã xong** (nhánh stella, 4fcd178: `?viewer=`, đồng bộ qua sự kiện storage, trang `/con`). Không giao lại.

Đính kèm: `#frontend/src/lib/familyStore.ts #frontend/src/pages/Family.tsx`
```
Video cần hai iframe cùng tài khoản: một xem như Ba mẹ, một xem như Con. Hiện viewer lưu chung khóa localStorage
momchi:family-viewer:<user> nên hai iframe giành nhau.
Thêm tham số URL ?viewer=parent|child cho trang /family: có tham số thì dùng giá trị đó, KHÔNG ghi localStorage
và ẩn nút đổi "Xem như" trong DemoStrip; không có thì giữ nguyên hành vi cũ. Dữ liệu Nhà Mình vẫn dùng chung
(hai iframe cùng origin đọc chung state; thêm lắng nghe sự kiện "storage" trong useFamily để iframe kia cập nhật
khi iframe này đổi state). Thêm test trong frontend/tests/components/Family.test.tsx cho cả hai trường hợp.

Xong khi: cd frontend && npx tsc -b --noEmit && npx vitest run && npx vite build xanh.
```

**VD-5 · Quay clip app thật (Spec mode)**

Đính kèm: `#demo-video/README.md #docs/video/kich-ban-video.md #docs/video/record.py #demo-video/_lyris/recorder
#demo-video/src/timeline.ts #demo-video/src/music.json #frontend/src/pages/ChildApp.tsx #frontend/src/lib/familyStore.ts`
```
Viết demo-video/recorder/record.mjs (Node, Chrome qua CDP như _lyris/recorder; hoặc Playwright Node) quay app
Momchi thật cho từng cảnh kind "app"/"two" của timeline.ts:
- Tự bật backend LLM_PROVIDER=mock STORE_BACKEND=memory ở cổng 8020 và Vite cổng 5180 (API_TARGET), tắt khi xong.
- Đăng nhập demo_an / momchi2026; xóa localStorage Nhà Mình trước khi quay.
- Màn 390×844, deviceScaleFactor 2; mỗi cảnh xuất public/clips/<id>.mp4 (30fps) dài đúng số phách của cảnh
  theo music.json (thao tác nhanh, chờ thì cắt bớt, không tua chậm), và <id>.fx.json { rects } là toạ độ các phần
  tử fx của cảnh (đo bằng getBoundingClientRect).
- Cảnh "two": quay hai trang song song trong CÙNG một browser context (chung localStorage, tự đồng bộ qua sự kiện
  storage): ba mẹ ở /family?viewer=parent, con ở /con?code=<mã mời của Minh/Na/Bi> (giao diện riêng của con,
  frontend/src/pages/ChildApp.tsx). Xuất <id>-parent.mp4 và <id>-child.mp4.
- Thao tác từng cảnh theo cột "Trên màn" của docs/video/kich-ban-video.md; tái dùng selector và cách bấm của
  docs/video/record.py (cảnh Trừ đúng Quỹ, Cần tiền gấp, chat, Quyền). Nhà Mình: dùng nút "Sang ngày mai",
  "Chủ trọ báo giá mới?", "Thử: … quét QR" có sẵn trên trang.
- Không quay nút Hoàn tác của khoản "Nhà Mình · Minh" (lỗi NM-1 chưa sửa).
- Tham số: node recorder/record.mjs [id ...] chỉ quay lại vài cảnh.
- Log backend có LLMLimitReached hoặc ExpiredTokenException thì in cảnh báo.

Xong khi: chạy hết, npm run clips báo mọi cảnh có clip; liệt kê cảnh nào không làm được đúng kịch bản (VD
Cần tiền gấp của An không ra phương án ứng tạm) thay vì tự đổi kịch bản.
```

**VD-5b · Quay app thật theo dàn cảnh mới (Spec mode)**

Đính kèm: `#docs/video/kich-ban-video.md #demo-video/src/timeline.ts #demo-video/recorder #demo-video/src/music.json
#frontend/src/pages/ChildApp.tsx #frontend/src/lib/familyStore.ts #frontend/src/pages/Rescue.tsx`
```
Người dùng đã duyệt bản nháp. Quay app thật cho mọi cảnh kind "app"/"two" của src/timeline.ts còn thiếu clip.
recorder/record.mjs (bản VD-5 dở) đã có thao tác cho dàn cảnh CŨ: sửa nó theo id MỚI, đừng viết lại từ đầu.

Đã có clip, KHÔNG quay lại: 1-1, 1-2, 1-3, 1-4, 1-5, 2-1, 2-2, 2-3 (public/clips/). Các bước của chúng vẫn phải
chạy (không ghi hình) để dựng trạng thái: đăng nhập demo_an, duyệt kế hoạch, thanh toán QR, Grab, tiền mặt.

Ánh xạ thao tác cũ → id mới (sửa nội dung theo cột "Trên màn" mới của docs/video/kich-ban-video.md):
- cũ 3-5 → 2-4: Cần tiền gấp với lý do "Điện thoại vỡ màn hình", 1.500.000, là "cần" → phương án → ứng tạm có
  lịch hoàn trả. Không còn câu chuyện gửi tiền con.
- cũ 3-6 → 2-5: chat "Bạn thân nhắn Zalo mượn gấp 2 triệu, chuyển giúp mình không?" → câu soạn sẵn → thử chuyển
  (TransferTry) → "Kiểm trước, tin sau". 2 phách đầu là chữ GlitchSlice nên clip bắt đầu chậm 2 phách là được.
- cũ 3-7 → 2-6 (Quyền).
- cũ 2-1 + 2-2 → 3-1: Tổng quan có dải "Tính năng mới: Nhà Mình" → Thêm con → Con học xa nhà, Minh 18 → sửa tiền
  tháng, trọ → QR mời. Tạo Na (13, Tiền tiêu vặt) và Bi (7, Lì xì) ở bước chuẩn bị không ghi hình.
- cũ 2-3 → 3-2 (hai máy), cũ 2-4 → 3-3 (hai máy), cũ 2-5 + 2-6 → 3-4 (hai máy, Na: mua sách 300k → duyệt một
  chạm, rồi nạp game bị chặn "Xin ba mẹ?").
- cũ 3-1 → 4-1, 3-2 → 4-2 (máy của Minh: /con), 3-3 → 4-3, 3-4 → 4-4 (hai máy).
- cũ 4-1 → 5-1 (máy của Bi), 4-2 → 5-2 (hai máy, Bi), 4-3 → 5-3 (hai máy, Minh).
- cũ 5-1 → 6-1 (Tổng quan, thẻ Nhà Mình "Minh đang ổn").
Cảnh hai máy: cùng browser context, bạn ở /family?viewer=parent, con ở /con?code=<mã>; xuất <id>-parent.mp4 và
<id>-child.mp4 (đọc PhoneLayer xem đúng tên file nó cần). Cảnh "máy của con" (4-1, 4-2, 5-1): xuất <id>.mp4 quay /con.
Tết (5-x): trước khi quay, tua đồng hồ demo tới 30/1/2027 (API /clock của khách, hoặc nút "Sang ngày mai" của
Nhà Mình) để dải "Tết còn N ngày" hợp lý; nếu không làm được thì ghi lại.
Độ dài mỗi clip = số phách của cảnh × chu kỳ trong src/music.json. Không sửa frontend/backend.
Log backend có LLMLimitReached/ExpiredTokenException thì in cảnh báo.

Sau khi quay: npm run clips; render out/draft.mp4 --scale=0.5; trích 1 khung giữa mỗi cảnh mới quay, mở ảnh xem đúng
nội dung (không trắng, không trang lỗi, đúng màn của bạn/con).
Xong khi: npm run clips báo mọi cảnh có clip; TÓM TẮT liệt kê cảnh nào app không làm đúng kịch bản (VD Cần tiền gấp
không ra phương án ứng tạm trên mock) kèm ảnh khung giữa cảnh đó.
```

**VD-9 · Hồi 1–2 mới: ít chữ, trọng tâm sau khi chia Quỹ (Spec mode)**

Đính kèm: `#docs/video/kich-ban-video.md #demo-video/src/timeline.ts #demo-video/recorder/record.mjs
#frontend/src/pages/Home.tsx #frontend/src/components/home #frontend/src/pages/Funds.tsx #frontend/src/pages/FundDetail.tsx
#frontend/src/pages/Rescue.tsx`
```
Người dùng thấy phần app nhiều chữ. Hồi 1 và Hồi 2 trong docs/video/kich-ban-video.md đã viết lại: Hồi 1 còn 2 cảnh
(1-1, 1-2), Hồi 2 "Tiền vào, tiền ra" có 9 cảnh (2-1 … 2-9) tập trung vào sau khi đã chia Quỹ. Các hồi khác GIỮ NGUYÊN
(clip 3-x … 6-x đã quay, không quay lại, không chạy lại bước của chúng).

1. src/timeline.ts: thay các cảnh H1, 1-x, H2, 2-x bằng bảng mới (chữ, cụm nhấn, chip nguyên văn; H2 effectText
   "Tiền vào, tiền ra"; 2-9 có GlitchSlice "Mượn gấp?" 2 phách đầu như 2-5 cũ). Tên hồi: 01 Hiểu bạn,
   02 Tiền vào, tiền ra. Giữ dòng mở mỗi cảnh trên một dòng.
2. Clip: chuyển public/clips/{1-*,2-*} sang public/clips-old/v2/ trước. Rồi dùng lại (copy, đổi tên):
   clips-old/v2/1-1 → 1-1, clips-old/v2/1-3 → 1-2, clips-old/v2/2-1 → 2-3, clips-old/v2/2-2 → 2-4.
3. Quay mới (recorder/record.mjs, sửa theo id mới): 2-1, 2-2, 2-5, 2-6, 2-7, 2-8, 2-9. Chỉ chạy bước dựng trạng thái
   của hồi 1–2 (đăng nhập demo_an, duyệt kế hoạch, QR, Grab), không chạy bước Nhà Mình.
   - 2-1 Lương về: ưu tiên dùng "Có tiền về? Ghi tiền vào" trên Tổng quan để ghi lương 15.000.000 rồi quay dòng
     "Hôm nay Momchi đã chia … vào … Quỹ" và số dư các Quỹ đổi; KHÔNG tua đồng hồ nếu cách này chạy được.
   - 2-2: trang /funds, biểu đồ tròn + lưới Quỹ, chạm Quỹ Ăn uống.
   - 2-5: Lịch tiền tới ngày lương trên Tổng quan, chạm ngày đóng tiền nhà rồi ngày tiền về.
   - 2-6: chi tiết Quỹ Đồ dùng cá nhân: chu kỳ Watsons (lần tới 7/11), đã để dành, nhắc trước, ngày sale.
   - 2-7: Nhật ký vun vén / "Hôm nay Momchi đã …" có cất phần dư, giữ tiền hóa đơn (nếu ngày demo chưa có thì
     dùng nút sang ngày của bản demo cho tới khi có, ghi lại đã làm gì).
   - 2-8: Cần tiền gấp "Điện thoại vỡ màn hình" 1.500.000, "cần" → màn "Lấy từ đâu" với các Quỹ gom vào, thanh đầy.
   - 2-9: chat tin nhắn mượn tiền lạ như 2-5 cũ, clip 8 phách (2 phách đầu là chữ).
   Mỗi cảnh app có fx zoom vào đúng con số hoặc chỗ thay đổi (ghi rect trong <id>.fx.json, thêm fx trong timeline),
   để màn bớt cảm giác nhiều chữ.
4. npm run music (tổng phách đổi), npm run clips (mọi cảnh có clip), npx tsc --noEmit.
5. Render bản đầy đủ: npx remotion render src/index.ts MomchiDemo out/momchi-demo.mp4 (1080p). Trích một khung giữa
   mỗi cảnh 1-1 … 2-9, mở ảnh xem đúng nội dung.
Không sửa frontend/backend. Cảnh nào app không làm được đúng thì ghi lại kèm khung hình, không tự đổi kịch bản.
```

**VD-6 · Ghép và render (Vibe)**

Đính kèm: `#demo-video/src #demo-video/public/clips`
```
1. PhoneLayer đọc clip <id>.mp4 / <id>-parent.mp4 / <id>-child.mp4; fx dùng rects trong <id>.fx.json.
2. Xem từng cảnh trong studio, chỉnh beat của zoom/tap cho khớp lúc thao tác thật xảy ra trong clip
   (chỉ sửa trường fx trong timeline.ts).
3. npm run render → out/momchi-demo.mp4. In thời lượng (< 180 giây) và kích thước file.
Không đổi câu chữ, không đổi thứ tự cảnh. Ghi những chỗ thấy lệch nhịp hoặc chữ đọc không kịp vào cuối
demo-video/README.md mục "Ghi chú sau render" để Claude/nhóm xem.
```
