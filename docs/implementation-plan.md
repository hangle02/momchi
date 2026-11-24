# Implementation Plan — "Quỹ Autopilot": Trợ lý AI chia tiền & vận hành Quỹ MoMo cá nhân

## Context

**Cuộc thi (MoMo Tech Day):** sản phẩm AI thuộc ≥1 chủ đề (Trợ lý AI / An ninh mạng / Chống lừa đảo); phải **dùng được online** (giám khảo tự truy cập, không phụ thuộc máy local), **AI là thành phần cốt lõi**. Bài nộp: (1) PDF hướng dẫn ≤1 trang A4 có link + tài khoản thử, (2) .zip mã nguồn + README (cách chạy, công nghệ, tài sản có sẵn, thư viện OSS, công cụ AI đã dùng), (3) slide ≤10 trang PDF, không sửa được sau khi nộp.

**Case Quỹ MoMo (PDF Fulbright):** Quỹ vốn được xây cho tiền nhóm, nhưng người dùng ngày càng dùng **nhiều Quỹ cho riêng mình**. Tỷ lệ chủ Quỹ dùng một mình mà có ≥2 Quỹ/tháng tăng từ 1/5 lên khoảng 1/4. Cặp thường gặp là "Quỹ chi tiêu + Quỹ mục tiêu". Persona **B** (sinh viên, 6 Quỹ, thu nhập biến động) làm thủ công mỗi ngày: rút 280k/ngày từ Quỹ tiêu dùng, cuối ngày chuyển phần dư sang Quỹ sinh lời, theo dõi bằng Apple Notes, tự trả Netflix/iCloud. Insight chính trong case: **"mỗi ngăn đi cùng một quy tắc: lúc nào được chi, được chi bao nhiêu, phần dư chuyển đi đâu"**.

**Đánh giá ý tưởng ban đầu ("AI đọc lịch sử thanh toán → gợi ý chia tiền vào các Quỹ"):** hướng đúng nhưng **chưa đủ khác biệt**:
- MoMo đã có trợ thủ AI **Moni** để phân loại giao dịch, cảnh báo chi bất thường và gợi ý tiết kiệm. Một AI "chỉ gợi ý" dễ bị xem là trùng với Moni.
- Monzo (Salary Sorter) và Revolut đã có tính năng chia lương vào các Pots theo %, nên chia tĩnh không còn mới.
- Đề bài định nghĩa Trợ lý AI là sản phẩm **"hiểu nhu cầu và hành động thay người dùng"**. Chỉ đưa ra một lời gợi ý thì không đáp ứng phần "hành động".

**Đề xuất mở rộng, chọn hướng này:** đi từ *gợi ý chia tiền* sang **AI thiết kế và vận hành hệ thống phong bì có quy tắc** (Quỹ + Rule), tự động hóa đúng việc B đang làm tay:
1. **Hiểu:** phân tích lịch sử để tìm thu nhập (đều hay biến động), các khoản cố định và định kỳ, chi biến đổi theo danh mục.
2. **Đề xuất:** AI tạo một bộ 3–6 Quỹ, mỗi Quỹ kèm **quy tắc** (chia khi có tiền về, hạn mức theo ngày, quét phần dư sang Quỹ sinh lời, giữ trước tiền hóa đơn, mục tiêu có hạn). Mỗi đề xuất được giải thích bằng chính số liệu của người dùng.
3. **Chứng minh:** mô phỏng "nếu áp dụng từ tháng trước" để người dùng thấy họ đã có thể dư hoặc tiết kiệm được bao nhiêu.
4. **Hành động có kiểm soát:** chat bằng ngôn ngữ tự nhiên để chỉnh kế hoạch (ví dụ "tháng sau đi Đà Lạt 3 triệu"). AI dùng tool để sửa Quỹ/quy tắc, **người dùng duyệt trong Action Center** trước khi áp dụng (Human-centered).
5. *(Stretch, để chạm thêm chủ đề Chống lừa đảo)* **Khóa Quỹ mục tiêu:** khi chi từ Quỹ mục tiêu tới người nhận lạ, AI cảnh báo và áp thời gian chờ.

Định vị: *"Moni cho bạn biết tiền đã đi đâu; Quỹ Autopilot quyết định trước tiền sẽ đi đâu, rồi tự làm."* Hướng này bám đúng JTBD trong case, mở rộng từ các capability Quỹ có sẵn (sinh lời, nguồn thanh toán, lời nhắc định kỳ, Action Center) và có thể tái dùng cho Fulbright final project.

**Ràng buộc:** 3–4 tuần, 3–4 người, stack React + Python (FastAPI), 20$ AWS, mỗi thành viên một tài khoản Kiro.

---

## Kiến trúc (tối ưu cho 20$)

```
React (Vite + TS + Tailwind, mobile-first)  ──►  S3 + CloudFront (static, ~0$)
        │ HTTPS
        ▼
API Gateway HTTP API ─► AWS Lambda (FastAPI + Mangum, Python 3.12)   (~free tier)
        │                     ├─ analyzer/   (pandas, deterministic)
        │                     ├─ planner/    (LLM → JSON plan → validator)
        │                     ├─ rules/      (rule engine + simulator)
        │                     └─ agent/      (chat + tool use)
        ▼
DynamoDB on-demand (users, funds, rules, proposals, chat)   (~free tier)
Amazon Bedrock: Claude Haiku 4.5 (chính) | fallback Amazon Nova Lite/Pro
```

- **Deploy:** AWS SAM (`infra/template.yaml`) gồm một Lambda, HTTP API, bảng DynamoDB, bucket S3 và CloudFront. Không dùng EC2 hay App Runner vì chạy 24/7 sẽ ăn hết ngân sách.
- **Chi phí LLM ước tính:** Haiku 4.5 khoảng 1$/M input, 5$/M output. Một phiên demo (tạo kế hoạch + khoảng 4 lượt chat) tốn khoảng 0,03–0,05$, tức 20$ đủ cho khoảng 300–500 phiên. Cách giữ chi phí:
  - Dùng prompt caching cho system prompt và dữ liệu đã phân tích.
  - Cache kế hoạch đã sinh cho các persona mẫu, giám khảo bấm lại không tốn tiền.
  - Rate-limit khoảng 30 lượt gọi LLM/user/ngày.
  - Đặt **AWS Budgets alarm ở 5$/10$/15$**.
  - Lúc dev, code bằng Kiro, không gọi Bedrock trong vòng lặp test (mock LLM).
- ⚠️ **Rủi ro cần kiểm tra ngày 1:** model Anthropic trên Bedrock được tính phí qua AWS Marketplace, và **credit khuyến mãi AWS có thể không áp dụng**. Nếu vậy, chuyển sang **Amazon Nova Pro/Lite** (model first-party, dùng được credit). Lớp `llm/client.py` cần trừu tượng hóa để đổi model chỉ bằng biến môi trường. Đồng thời kiểm tra region (ưu tiên `ap-southeast-1` qua inference profile, hoặc `us-east-1`).

## Nguyên tắc thiết kế AI (quan trọng cho tiêu chí "AI cốt lõi" + độ tin cậy)

- **Hybrid:** việc tính toán (tổng thu, tìm khoản định kỳ, trung vị chi theo ngày) do Python làm, có test, xác định. LLM lo 3 việc: (a) phân loại giao dịch có mô tả mơ hồ, (b) **suy luận ra cấu trúc Quỹ + quy tắc phù hợp với hoàn cảnh** (thu nhập biến động, mục tiêu, thói quen), (c) giải thích bằng tiếng Việt và hội thoại.
- **LLM đề xuất, code kiểm tra:** output của planner là JSON theo schema (Pydantic). `validator.py` kiểm tra:
  - tổng phân bổ ≤ thu nhập dự kiến;
  - các khoản cố định được giữ đủ;
  - không có số âm;
  - các rule không xung đột.
  
  Nếu fail, gửi lỗi lại cho LLM để sửa (tối đa 2 lần). Nếu vẫn fail, dùng kế hoạch theo template 50/30/20 đã điều chỉnh.
- **Không tự động chuyển tiền thật:** mọi thay đổi đều thành *proposal* trong Action Center và chỉ áp dụng khi người dùng bấm duyệt. Ghi rõ trên UI là "mô phỏng, không phải sản phẩm chính thức của MoMo".

## Mô hình dữ liệu & loại quy tắc

- `Transaction {date, amount, direction(in/out), merchant, raw_desc, category, is_recurring}`
- `Fund {id, name, emoji, type(spending|bills|goal|saving|buffer), balance, target?, deadline?, interest_on}`
- `Rule` (5 loại, đủ để tái hiện persona B):
  1. `on_income_split`: khi có tiền về, chia theo % hoặc số cố định vào các Quỹ (xử lý được thu nhập biến động).
  2. `daily_allowance`: mỗi sáng rút X từ Quỹ chi tiêu về ví.
  3. `sweep_leftover`: cuối ngày/tuần chuyển phần dư sang Quỹ sinh lời.
  4. `bill_reserve`: giữ đủ tiền cho hóa đơn/subscription trước hạn N ngày, kèm nhắc "dùng thử sắp hết".
  5. `goal_contribution`: góp định kỳ cho mục tiêu, tự tính mức góp theo hạn.
- `Proposal {id, kind(create_fund|update_rule|...), payload, reason, status}`: chính là Action Center.

## Phạm vi MVP

**P0 (bắt buộc cho demo):**
1. **Đăng nhập demo + 3 persona có sẵn**, mỗi persona có 3 tháng giao dịch synthetic (`scripts/gen_synthetic.py`):
   - Sinh viên B: thu nhập biến động, có Netflix và iCloud.
   - Nhân viên văn phòng: lương cố định, trả tiền trọ.
   - Freelancer: thu nhập dồn cục.
   
   Ngoài ra cho phép **upload CSV** để người dùng thử bằng dữ liệu của mình.
2. **Màn "AI hiểu bạn":** dashboard kết quả phân tích (thu nhập, khoản cố định, khoản định kỳ, top danh mục, chi trung bình/ngày) kèm 3–5 insight bằng lời.
3. **Màn "Kế hoạch Quỹ":** AI đề xuất bộ Quỹ + quy tắc, giải thích "vì sao" cho từng Quỹ; người dùng sửa, xóa hoặc chấp nhận.
4. **Mô phỏng 30 ngày:** chạy rule engine trên lịch sử tháng trước, vẽ biểu đồ số dư từng Quỹ theo ngày và so sánh với cách chi hiện tại ("bạn đã có thể dư thêm X đ").
5. **Chat agent** (tool use: `get_funds`, `get_spending_summary`, `propose_fund`, `propose_rule_change`, `simulate`). Mọi thay đổi đều sinh proposal vào Action Center.
6. **Giao diện Quỹ giống app** (mobile-first): danh sách Quỹ, số dư, quy tắc đang bật, Action Center.

**P1 (nếu kịp ở tuần 4):**
- Check-in hàng tuần: chạy giả lập đến "ngày X". Khi một Quỹ sắp cạn, AI đề xuất cân bằng lại từ Quỹ đang dư.
- Import **ảnh chụp lịch sử giao dịch** bằng vision của Claude, trích ra giao dịch.
- **Khóa Quỹ mục tiêu / cảnh báo lừa đảo** khi chi từ Quỹ mục tiêu tới người nhận lạ (chạm thêm chủ đề Chống lừa đảo).

**Ngoài phạm vi:** tích hợp MoMo thật, chuyển tiền thật, app native.

## Cấu trúc repo

```
quy-autopilot/
├─ .kiro/
│  ├─ steering/  product.md · tech.md · structure.md   (context chung cho cả đội)
│  ├─ specs/     analyzer/ · planner/ · rule-engine/ · chat-agent/ · frontend-core/
│  │             (mỗi spec: requirements.md · design.md · tasks.md)
│  └─ hooks/     chạy pytest/ruff khi save file backend; vitest khi save FE
├─ backend/
│  ├─ app/main.py              FastAPI + Mangum handler
│  ├─ app/api/                 routes: auth, transactions, analysis, plan, simulate, chat, proposals
│  ├─ app/analyzer/            categorize.py · recurring.py · income.py · summary.py
│  ├─ app/planner/             prompt.py · schema.py (Pydantic) · validator.py · fallback.py
│  ├─ app/rules/               models.py · engine.py · simulator.py
│  ├─ app/agent/               tools.py · loop.py
│  ├─ app/llm/client.py        Bedrock Converse API, đổi model qua env, mock khi test
│  ├─ app/store/dynamo.py
│  └─ tests/                   unit test analyzer/rules/validator + golden test planner
├─ frontend/                   Vite React TS, Tailwind, Recharts, React Router
│  └─ src/pages/  Login · Insights · Plan · Simulate · Funds · Chat · ActionCenter
├─ backend/data/personas/*.json  ·  scripts/gen_synthetic.py
├─ infra/template.yaml          AWS SAM
├─ docs/  user-guide.pdf (1 trang) · slides.pdf · validation/
└─ README.md                   cách chạy, tech stack, tài sản có sẵn, OSS, công cụ AI (Kiro, Claude/Bedrock)
```

Backend dùng **Bedrock Converse API** (`boto3`) để cùng một code chạy được cho cả Claude và Nova, kể cả phần tool use.

## Phân vai (4 người; nếu 3 người thì gộp vai 1 và 4)

| Vai | Phụ trách |
|---|---|
| 1. PM / UX / Research | Nghiên cứu người dùng, phỏng vấn, Figma flow, persona data, slide, user guide, test với người dùng |
| 2. Frontend | React app, giao diện kiểu Quỹ, biểu đồ mô phỏng, chat UI |
| 3. Backend + Infra | FastAPI, DynamoDB, rule engine + simulator, SAM deploy, budget alarm |
| 4. AI / Data | Analyzer, prompt planner + validator, agent tools, eval set, kiểm soát chi phí Bedrock |

**Dùng Kiro:** mỗi người sở hữu 1–2 spec trong `.kiro/specs/`, theo quy trình requirements → design → tasks, review chéo trước khi cho Kiro implement. Steering files giữ quy ước chung (tiếng Việt cho UI, format tiền VND, Pydantic schema). Tiết kiệm credit Kiro: dùng spec mode cho phần lõi; việc nhỏ thì làm bằng vibe/chat hoặc tự code.

## Timeline 4 tuần

**Tuần 1: Nền tảng + research**
- D1–2:
  - Chốt concept và viết steering files.
  - Kiểm tra Bedrock access và credit (Claude hay Nova).
  - Dựng skeleton FE/BE, **deploy "hello world" lên AWS ngay ngày 2–3**.
  - Bật Budgets alarm.
- D3–5:
  - Viết `gen_synthetic.py` và 3 persona.
  - Spec + implement analyzer.
  - Phỏng vấn 5–8 người dùng nhiều Quỹ hoặc sinh viên (kiểm chứng JTBD, lấy quotes cho slide).
  - Wireframe các màn chính.

**Tuần 2: AI lõi**
- Planner: prompt, schema, validator, fallback, cùng golden test cho 3 persona.
- Rule engine (5 loại rule) + simulator.
- FE: Login, Insights, Plan, Funds.
- Cuối tuần: có luồng end-to-end Persona → Phân tích → Kế hoạch → Áp dụng.

**Tuần 3: Agent + thử nghiệm**
- Chat agent với tool use, Action Center, màn Simulate.
- **Usability test vòng 1** (8–12 người). Đo: % chấp nhận kế hoạch không cần sửa, thời gian setup so với tự tạo Quỹ thủ công, SUS, mức độ tin vào giải thích của AI.
- Sửa lỗi theo phản hồi.

**Tuần 4: Hoàn thiện + nộp bài**
- P1 nếu kịp (ưu tiên: check-in hàng tuần, sau đó khóa Quỹ mục tiêu).
- Hardening: rate limit, xử lý lỗi LLM, loading states, test trên mobile.
- Đóng băng code D3–4.
- Làm bài nộp:
  - user guide 1 trang (link + tài khoản `demo1/demo2/demo3`);
  - README đầy đủ;
  - slide 10 trang (Vấn đề → Insight/JTBD → Giải pháp → Demo flow → AI hoạt động thế nào → Kết quả test → Giá trị cho MoMo → Roadmap);
  - file zip.
- Test lại từ trình duyệt ẩn danh và mạng 4G.

## Rủi ro & cách giảm

| Rủi ro | Cách giảm |
|---|---|
| Credit AWS không áp dụng cho Claude trên Bedrock | Kiểm tra ngày 1; fallback sang Nova qua env var |
| LLM sinh kế hoạch sai số học | Validator + retry + fallback template; tính toán đều làm trong Python |
| Hết 20$ khi giám khảo dùng | Cache persona, rate limit, budget alarm, Haiku/Nova Lite, prompt caching |
| Lambda cold start làm demo chậm | Bundle nhẹ (không dùng pandas nặng nếu không cần, hoặc dùng layer); ping warm-up trước buổi chấm |
| Bị xem là "trùng Moni" | Slide nhấn mạnh: Moni nhìn lại quá khứ, Autopilot đặt quy tắc cho tương lai và tự vận hành trên Quỹ |

## Verification (kiểm chứng end-to-end)

1. `pytest backend/tests`:
   - analyzer tìm đúng khoản định kỳ và thu nhập trên data synthetic có nhãn;
   - rule engine và simulator cho số dư khớp tính tay;
   - validator bắt được kế hoạch sai.
2. Golden eval planner: chạy 3 persona × 5 lần. 100% output qua validator (sau retry), và giải thích có trích số liệu đúng.
3. `sam build && sam deploy`. Mở URL CloudFront trên điện thoại ở chế độ ẩn danh, đăng nhập `demo1`, đi hết luồng Insights → Plan → Simulate → Chat ("thêm quỹ đi Đà Lạt 3tr trong 2 tháng") → duyệt trong Action Center → Funds cập nhật.
4. Upload một CSV lạ và kiểm tra hệ thống xử lý được hoặc báo lỗi rõ ràng.
5. Kiểm tra AWS Cost Explorer sau usability test và ước lượng chi phí còn lại cho đợt chấm.
6. Checklist bài nộp: PDF hướng dẫn ≤1 trang có link + tài khoản; zip có README đủ mục; slide ≤10 trang PDF.
