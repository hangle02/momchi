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
```
