# Implementation Plan: Momchi, "Chi tiêu thông minh như mẹ"

> Trợ lý AI chạy trên Quỹ MoMo có sẵn: lập kế hoạch Quỹ, trừ đúng Quỹ khi thanh toán,
> ứng cứu khi cần tiền gấp. Người dùng luôn là chủ.
>
> Tài liệu liên quan:
> - UI/UX: [../design.md](../design.md)
> - Cách làm việc + prompt spec cho Kiro: [huong-dan-doi.md](huong-dan-doi.md)
> - Steering: [../.kiro/steering/](../.kiro/steering/)

## 1. Bối cảnh

**Cuộc thi MoMo Tech Day**
- Sản phẩm AI thuộc chủ đề **Trợ lý AI** (trợ lý tài chính).
- Phải dùng được online: giám khảo tự truy cập, không cần máy local.
- AI là thành phần cốt lõi.
- Bài nộp: PDF hướng dẫn ≤1 trang A4 (link + tài khoản), zip mã nguồn + README, slide ≤10 trang.

**Case Quỹ MoMo (9/2026)**
- Quỹ được xây cho tiền nhóm, nhưng ~1/4 chủ Quỹ dùng một mình có ≥2 Quỹ/tháng.
- Persona B (sinh viên, 6 Quỹ) làm tay mỗi ngày:
  - rút 280k về ví mỗi sáng;
  - cuối ngày quét phần dư sang Quỹ sinh lời;
  - ghi khoản phải thu bằng Apple Notes;
  - cố ý tự trả Netflix và giữ học phí ở ngân hàng để giữ quyền kiểm soát.
- Insight: **mỗi ngăn tiền đi cùng một quy tắc**.

**Vì sao không chỉ "AI gợi ý chia tiền"**
- MoMo đã có trợ thủ Moni (phân loại, cảnh báo, gợi ý tiết kiệm).
- Monzo, Revolut đã chia lương theo %.
- Chia tĩnh thì gặp chuyện đột xuất là vỡ kế hoạch.
- Momchi khác ở chỗ: hiểu **thời điểm** của từng khoản tiền, **hành động** trên Quỹ (có người dùng duyệt), và **đỡ người dùng khi cần tiền gấp**.

**Ràng buộc**: 3–4 tuần, 3–4 người, React + Python (FastAPI), 20$ AWS, mỗi người một tài khoản Kiro (40$).
Không dùng token Kiro cho backend.

## 2. Concept & tính năng

Định vị: *Moni cho bạn biết tiền đã đi đâu; Momchi lo trước tiền sẽ đi đâu. Bạn đặt luật chơi, Momchi giữ luật giúp bạn.*

| # | Tính năng | Giá trị | Ưu tiên |
|---|---|---|---|
| 1 | **Momchi hiểu bạn**: thu nhập đều/biến động + dự báo khoản thu, khoản định kỳ, chi theo danh mục, **chi bất thường**, khoản phải thu | Hiểu tình hình bằng số liệu thật | P0 |
| 2 | **Kế hoạch Quỹ**: 3–6 Quỹ (luôn có Dự phòng) + quy tắc + "vì sao" | Khoảnh khắc ấn tượng đầu tiên, AI cốt lõi | P0 |
| 3 | **Mô phỏng** "nếu áp dụng từ tháng trước" | Bằng chứng để tin kế hoạch | P0 |
| 4 | **Trừ đúng Quỹ**: kênh có màn xác nhận thì trả thẳng từ Quỹ; ví liên kết (Grab, Shopee) dùng **ví đệm** nhỏ, sau mỗi lần trừ thì nạp lại từ đúng Quỹ; đơn lớn hơn ví đệm thì *nạp tức thì trước khi trừ* (đề xuất MoMo bổ sung); mơ hồ thì hỏi 1 lần, nhớ mãi | Quỹ tự động "sống" theo từng giao dịch, không cần đối tác tích hợp | P0 |
| 4b | **Nhịp chi + mua theo chu kỳ**: không chia đều theo ngày (người nấu ăn đi chợ tuần); học chu kỳ mua đồ dùng cá nhân, để dành dần, nhắc trước kèm ngày sale | Khoản lớn có kế hoạch, không báo động sai | P0 (phát hiện + nhắc), P1 (từng món qua chat/hóa đơn) |
| 5 | **Cần tiền gấp, ứng cứu 2 lớp**: ứng nội bộ (kể cả Quỹ Nhà nếu tiền chắc chắn về trước hạn) + tự hoàn trả; D-3 chưa đủ thì gom bên ngoài (Quỹ nhóm nhờ gia đình, nhắc nợ, tằn tiện) | **Điểm nhấn demo**, khác biệt rõ nhất | P0 |
| 6 | **Hỏi Momchi** (chat + tool use): mọi thay đổi thành Lời dặn chờ duyệt | Chỉnh kế hoạch bằng tiếng Việt | P0 |
| 7 | **Quyền của Momchi**: 3 mức tự động theo từng loại việc, Quỹ khóa, hạn mức, Tạm dừng, nhật ký + hoàn tác | Trả lời nỗi lo "AI quá nhiều quyền" | P0 (bản gọn), P1 (đầy đủ) |
| 8 | Tổng kết tuần, gợi ý nâng mức tự động, nhập ảnh chụp lịch sử giao dịch (vision) | Tăng trải nghiệm | P1 |

**Ngoài phạm vi**: tích hợp MoMo thật, tiền thật, gửi tin nhắn thật, app native.

## 3. Kiến trúc (tối ưu cho 20$)

```
React (Vite + TS + Tailwind v4)  ──►  S3 + CloudFront
        │ HTTPS
        ▼
API Gateway HTTP API ─► Lambda arm64 (FastAPI + Mangum, Python 3.12)
                          ├─ analyzer/         (deterministic; patterns.py ✅)
                          ├─ planner/          (LLM → Plan → validator → retry/fallback)
                          ├─ rules/routing.py  (trừ đúng Quỹ) ✅
                          ├─ rules/engine.py + simulator.py
                          ├─ rules/rescue.py   (ứng cứu 2 lớp)
                          └─ agent/            (chat + tool use → Proposal)
        ▼
DynamoDB on-demand   ·   Amazon Bedrock (Converse API): Amazon Nova Lite | Claude Haiku 4.5 khi được bật
```

- **Chi phí LLM (đo thật 27/11, Nova Lite, ap-southeast-1)**: ≈ 0,0011$ một phiên demo
  (1 kế hoạch + 1 rescue + 5 tin chat); 20$ đủ cho khoảng 18.000 phiên. So sánh trên cùng bộ eval:
  Nova 2 Lite ≈ 5×, Nova Pro ≈ 11× chi phí Nova Lite mà không qua eval tốt hơn (báo cáo ở `docs/eval/`).
  Cách giữ chi phí:
  - prompt caching (`LLM_PROMPT_CACHE`, cachePoint sau system prompt + tool schema);
  - kế hoạch LLM đã lưu cho persona demo (`backend/data/plan_cache/`, chỉ dùng khi còn qua validator);
  - 30 lượt gọi/user/ngày (kể cả `/plan`) **và** tổng 300 lượt/ngày cho mọi user (`LLM_GLOBAL_DAILY_LIMIT`):
    phiên do trình duyệt tự đặt nên giới hạn theo user không đủ; hết lượt thì dùng từ khóa / kế hoạch mẫu / câu mẫu;
  - AWS Budgets 25/50/75% (chỉ gửi email, không tự chặn);
  - dev luôn dùng `MockLLM`.
- **Model (27/11)**: sandbox của đội gọi được Nova Micro/Lite/Pro, Nova 2 Lite. Claude Haiku 4.5 bị chặn
  vì IAM user không có quyền `aws-marketplace:Subscribe` (đã hỏi BTC). Mặc định `apac.amazon.nova-lite-v1:0`
  (`BEDROCK_MODEL_ID`); đổi sang Haiku chỉ sau một lượt eval khi BTC bật.
- **Khóa**: IAM user không tạo được access key; chạy local dùng Bedrock API key ngắn hạn (12 giờ) qua
  `AWS_BEARER_TOKEN_BEDROCK`. Lambda cần execution role có `bedrock:InvokeModel` (BE kiểm tra `sam deploy`).

## 4. Nguyên tắc AI & quyền

- **Code tính, AI diễn giải.**
  - Code: số liệu, dự báo, routing, rule engine, simulator, chọn nguồn ứng cứu, validator.
  - AI: thiết kế cấu trúc Quỹ, phân loại giao dịch lạ, hỏi lại ngữ cảnh, giải thích, soạn tin cho người dùng tự gửi, hội thoại.
- **LLM đề xuất, code kiểm tra**: schema Pydantic + validator, retry 2 lần, có fallback.
- **Mức tự động**: chỉ gợi ý / **hỏi trước (mặc định)** / tự làm + báo sau.
  - Trừ đúng Quỹ được người dùng bật riêng ở onboarding, vì là chuyển nội bộ và hoàn tác được.
  - **Momchi không bao giờ tự làm**: chi ra ngoài các Quỹ, ứng từ Quỹ Nhà, tạo/đóng Quỹ, gửi tin cho người khác, vay.
- Giọng "mẹ tâm lý". Mỗi đề xuất có 3 phần: làm gì · vì sao · nếu không làm thì sao.

## 5. Mô hình dữ liệu (đã có trong `backend/app/models.py`)

| Model | Trường / nội dung chính |
|---|---|
| `Transaction` | `channel` (confirm/linked/transfer), `is_unexpected`, `fund_id` |
| `Fund` | `categories` (cho routing), `needed_by` (cho rescue), `ai_locked` |
| `Rule` (8 loại) | `on_income_split`, `daily_allowance`, `sweep_leftover`, `bill_reserve`, `goal_contribution`, `restock_reserve`, `wallet_float`, `repay_first` (+ `expires_on` cho quy tắc tạm thời) |
| `RoutingDecision`, `RoutingOverride` | Kết quả trừ đúng Quỹ, quy tắc người dùng dạy |
| `InternalAdvance`, `RescueSource`, `RescuePlan` | Ứng cứu 2 lớp |
| `AutonomySettings`, `NEVER_AUTO`, `ActionLog` | Quyền và nhật ký |
| `Plan`, `Proposal` | Kế hoạch, Lời dặn (`if_not`) |

**Dữ liệu demo** (`scripts/gen_synthetic.py`, 6 tháng × 3 persona, có nhãn đúng, kể cả đáp án nhịp chi và chu kỳ mua):

| Persona | Đặc điểm | Sự cố trong lịch sử | Tình huống "Cần tiền gấp" |
|---|---|---|---|
| Bình (sinh viên) | Chi sát thu; có khoản phải thu; đi Bách Hóa Xanh thứ 7; Hasaki ~42 ngày/lần | Sửa xe | Vỡ màn hình 1,5tr ngày 28/10; mẹ chuyển 2/11; trọ hạn 5/11 |
| An (văn phòng) | Gần hết lương; **tự nấu ăn**, siêu thị mỗi chủ nhật ~600k; Watsons ~31 ngày/lần (~7/11, gần sale 11.11) | Khám răng | "Muốn" đi Đà Lạt 4tr |
| Chi (freelancer) | Thu nhập dồn cục; ăn ngoài (nhịp chi theo ngày); Hasaki ~53 ngày/lần | Sửa laptop | Hỏng laptop 3,5tr |

Merchant "Grab" dùng chung cho đồ ăn, xe và tạp hóa, để kiểm tra routing.

## 6. Hiện trạng repo (cập nhật 26/11/2026)

| Đã xong | Còn lại |
|---|---|
| analyzer (phân loại, thu nhập + dự báo, định kỳ, chi bất thường, khoản phải thu, nhịp chi, chu kỳ mua) | `/simulate` chưa nhận `plan` của user (rule-engine task 11) |
| planner (LLM → validator → retry → fallback) + cache trong process + **kế hoạch LLM đã lưu cho persona demo** (`backend/data/plan_cache/`) | Duyệt Lời dặn `transfer` do engine tạo; engine `/tick` đọc snooze |
| rule engine, simulator, payment routing + ví đệm, rescue 2 lớp + câu chữ LLM, chat agent + Lời dặn, autonomy | Thử `/reset`, `/clock` trên DynamoDB thật (sau deploy) |
| `store/dynamo.py`, phiên demo `X-Demo-Session`, đồng hồ demo | Chạy eval Bedrock thật lần đầu, điền số đo vào §3 |
| **Chặn chi phí LLM**: giới hạn/user + **giới hạn tổng/ngày** (`LLM_GLOBAL_DAILY_LIMIT`), `/plan` tính lượt, prompt caching | P1: tổng kết tuần, nhập ảnh lịch sử (vision) |
| **Eval LLM** `backend/evals/` (planner, rescue, chat, phân loại trên bộ khó `data/eval/messy.json`) | |
| FE: mọi màn theo design.md | |
| BE ~550 test, FE ~270 test | |

## 7. Phân vai (4 người; nếu 3 người thì gộp vai 1 và 4)

| Vai | Phụ trách | Spec |
|---|---|---|
| 1. PM / UX / Research | Phỏng vấn (kiểm tra tên "như mẹ", mức tự động), Figma theo design.md, test người dùng, slide, user guide | — |
| 2. Frontend | Mọi màn theo design.md | frontend-core, phần FE của rescue/autonomy/routing |
| 3. Backend + Infra | API, DynamoDB, deploy, budget | payment-routing, rule-engine, autonomy, rescue (lớp 1) |
| 4. AI / Data | Prompt, validator, eval | analyzer, planner, rescue (lớp 2 + câu chữ), chat-agent |

## 8. Timeline 4 tuần

**Tuần 1: Nền tảng + research**
- Kiểm tra Bedrock/credit, deploy khung lên AWS (ngày 2–3), bật Budgets.
- Spec `analyzer` và `payment-routing` (API + override).
- Phỏng vấn 5–8 người: JTBD, phản ứng với "như mẹ", mức tự động mong muốn, cách xoay khi kẹt tiền.
- Wireframe/Figma theo design.md.

**Tuần 2: AI lõi**
- `planner` (prompt, validator, fallback), `rule-engine` + `simulator` (dùng routing).
- FE: onboarding (insights, plan, simulate), home, funds.
- Cuối tuần có luồng xuyên suốt: chọn persona → phân tích → kế hoạch → mô phỏng → duyệt → giao dịch được trừ đúng Quỹ.

**Tuần 3: Điểm nhấn + thử nghiệm**
- `rescue` (2 lớp + FE /rescue), `chat-agent` + Lời dặn, `autonomy` bản gọn (mức, Tạm dừng, nhật ký + hoàn tác).
- **Usability test** với 8–12 người. Đo:
  - % chấp nhận kế hoạch không sửa;
  - thời gian setup so với tự tạo Quỹ;
  - % người hiểu và tin việc ứng từ Quỹ Nhà;
  - tỉ lệ bấm "Đổi Quỹ" (routing đoán sai);
  - mức tự động được chọn;
  - câu "Tôi kiểm soát tiền của mình" (thang 1–5) trước và sau;
  - SUS.

**Tuần 4: Hoàn thiện + nộp bài**
- Sửa theo phản hồi; làm P1 nếu kịp.
- Hardening: rate limit, lỗi LLM, mobile, dark mode.
- Đóng băng code ngày 3–4. Hoàn thành user guide, README, slide 10 trang, file zip.
- Slide theo thứ tự: Vấn đề → Insight → Momchi → Demo (kế hoạch, trừ đúng Quỹ, cần tiền gấp) → AI hoạt động thế nào → Quyền chủ động → Kết quả test → Giá trị cho MoMo → Roadmap.

## 9. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Credit AWS không áp dụng cho Claude | Kiểm tra ngày 1; chuyển Nova qua env |
| LLM sai số học | Mọi số do code tính; validator + fallback |
| Hết 20$ lúc chấm | Cache persona, rate limit, Budgets, Haiku/Nova Lite |
| Ứng từ Quỹ Nhà làm trễ tiền trọ | Chỉ tính tiền chắc chắn về, 2 ngày an toàn, checkpoint D-3 mở lớp 2 |
| Routing đoán sai Quỹ | Ngưỡng tin cậy thì hỏi 1 lần; override; nút Đổi Quỹ; hoàn tác |
| Báo động sai với người chi theo đợt (đi chợ tuần) | Độ phủ tính theo nhịp chi thật, không chia đều theo ngày |
| Nhắc sale bị xem là dụ mua sắm | Chỉ nhắc đúng chu kỳ, trong khoản đã để dành; không gửi thông báo sale ngoài chu kỳ |
| Ví 0đ vì tiền đã chia hết vào Quỹ, Grab trừ thất bại | Ví đệm ~1–2 ngày chi; nạp lại sau mỗi giao dịch; đơn lớn thì nạp tức thì (đề xuất MoMo); báo trước khi thiếu |
| "Như mẹ" bị hiểu thành bị quản lý | Giọng "mẹ tâm lý", mức mặc định hỏi trước, kiểm tra ở phỏng vấn tuần 1 |
| Bị xem là trùng Moni | Nhấn vào kế hoạch + quy tắc + thời điểm + hành động trên Quỹ |
| Lambda cold start | Bundle nhẹ, warm-up trước buổi chấm |

## 10. Kiểm chứng

1. `cd backend && uv run pytest -q && uv run ruff check .`:
   - analyzer khớp `labels`;
   - routing ≥ 90%;
   - nhịp chi và chu kỳ mua khớp đáp án `patterns` (chu kỳ ±4 ngày, ngày mua tới ±5 ngày);
   - rule engine/simulator khớp số tính tay;
   - rescue cho 3 `rescue_scenario` không âm ngày nào, và Quỹ Nhà đủ trước hạn;
   - validator bắt được kế hoạch sai.
2. Golden eval planner: 3 persona × 5 lần, 100% qua validator sau retry:
   `cd backend && LLM_PROVIDER=bedrock uv run python -m evals.run --runs 5 --yes` (tốn tiền, hỏi trước;
   thử miễn phí bằng `--provider mock`). Báo cáo ở `docs/eval/`. Cùng lần chạy đo câu chữ rescue,
   chat (gọi đúng tool, từ chối vay/đầu tư, không tự đổi Quỹ, số tiền có căn cứ) và phân loại trên bộ khó.
3. `cd frontend && npm test && npm run build`. Xem màn 375px, sáng và tối.
4. `./scripts/deploy.sh`, rồi chạy kịch bản demo ở [huong-dan-doi.md §7](huong-dan-doi.md) trên điện thoại, chế độ ẩn danh, mạng 4G.
5. Kiểm tra Cost Explorer sau usability test. Rà checklist nộp bài.
