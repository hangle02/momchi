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

## 3. Spec & prompt giao việc cho Kiro

**Toàn bộ prompt (copy được ngay) nằm ở [kiro-prompts.md](kiro-prompts.md)**, sắp theo thứ tự và người phụ trách.

| Mã | Spec / việc | Chủ | Tuần | Chế độ | Phụ thuộc |
|---|---|---|---|---|---|
| 0 | Kiểm tra Kiro hiểu dự án | Mọi người | 1 | Vibe | — |
| B0 | `api-contracts`: response model + stub endpoint + fixture | Backend | 1 (ngày 1) | Vibe | — |
| I0 | Deploy khung lên AWS, kiểm tra Bedrock | Backend/Infra | 1 | Vibe | — |
| B1 | `core-state`: trạng thái user, đồng hồ demo 2/11/2026, reset, DynamoDB | Backend | 1 | Spec | B0 |
| A1 | `analyzer` (dùng lại `patterns.py`) | AI/Data | 1 | Spec | — |
| F0 | `ui-kit`: Money, StatusBadge, FundCard, RuleSentence, ProposalCard… | Frontend | 1 | Vibe | — |
| F1 | `onboarding-screens`: insights → plan → simulate → duyệt | Frontend | 1–2 | Spec | B0, F0 |
| B2 | `payment-routing` (mở rộng `routing.py`) | Backend | 2 | Spec | B1 |
| B3 | `rule-engine` + simulator | Backend | 2 | Spec | B1, A1 |
| A2 | `planner` | AI/Data | 2 | Spec | A1 |
| F2 | `home-funds` + khu "Thử thanh toán" | Frontend | 2 | Spec | F0 |
| B4 | `rescue` | Backend + AI | 3 | Spec | B3, A1 |
| A3 | `chat-agent` | AI/Data | 3 | Spec | A2, B3 |
| B5 | `autonomy` (backend) | Backend | 3 | Spec | B1 |
| F3 | `rescue-chat-permissions` | Frontend | 3 | Spec | B4, A3, B5 |

Nguyên tắc: **B0 làm đầu tiên**. Có hợp đồng API và fixture thì Frontend code song song bằng mock, không phải chờ backend.

## 4. Git & phân công

- Branch `main` luôn deploy được. Mỗi người làm trên `feat/<spec>-<mô-tả>`, PR nhỏ, 1 người review.
- Commit message: `feat(rescue): ứng nội bộ từ Quỹ Nhà`, `fix(fe): …`.
- **Không commit** `.env`, `node_modules/`, `.venv/`, khóa AWS.
- Deploy chỉ do người phụ trách infra chạy (`./scripts/deploy.sh`, xem [deploy.md](deploy.md)), sau khi `main` pass test.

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

Ngày demo mặc định là **thứ 2, 2/11/2026**. Mỗi giám khảo có phiên riêng; nút **Đặt lại demo** trên header đưa phiên về đầu.

**Bình (sinh viên)**
1. Chọn hồ sơ Bình. Xem "Momchi hiểu bạn": thu nhập biến động (mẹ chuyển ngày 2, gia sư, freelance), nhịp đi chợ thứ 7,
   chu kỳ Hasaki ~42 ngày, khoản sửa xe bất ngờ, 2 khoản bạn bè còn nợ.
2. Xem Kế hoạch Quỹ: **5 Quỹ**. Với Bình, ăn uống + di chuyển gộp chung **Quỹ Chi tiêu** (chi di chuyển ít), cùng Quỹ Nhà & Hóa đơn,
   Vui chơi, Đồ dùng, Dự phòng. Không có Quỹ Sinh lời riêng: tiền thừa trong ví cuối tháng vào thẳng Quỹ Dự phòng (đã bật Sinh lời,
   phần vượt mức rút lúc nào cũng được). Bấm Mô phỏng (thẻ "đã để riêng được…"), rồi Duyệt kế hoạch.
3. Ở Tổng quan → **Thử thanh toán**: GrabFood 85k và GrabBike 45k đều trừ Quỹ Chi tiêu (ví đệm trả trước, Momchi nạp lại).
   GrabMart 156k: Momchi hỏi 1 chạm "tính vào Quỹ nào?" → chọn Quỹ, tick "Lần sau cũng vậy". Bấm GrabMart lần nữa: không hỏi lại.
4. Bấm **Cần tiền gấp** → **Dùng tình huống mẫu** (đồng hồ lùi về 28/10, vỡ màn hình 1,5tr) → Lập phương án.
   Momchi gom đúng 1,5tr từ Dự phòng, Đồ dùng, Vui chơi và **ứng tạm 419k từ Quỹ Nhà**, hoàn vào 3/11 bằng tiền mẹ
   chuyển 2/11, kịp tiền trọ 5/11. Mỗi Quỹ một thanh: lấy bao nhiêu, còn bao nhiêu; dòng dưới báo tiền ăn tới 2/11 có
   thể hụt khoảng 328k (chỉ báo, không gom thêm). Bấm **Gom về Ví MoMo** → thẻ kết thúc. Bấm **Về ngày demo**.

**An (văn phòng)** (Đặt lại demo → chọn An)
5. Xem "Momchi hiểu bạn": đi siêu thị mỗi chủ nhật ~600k. Duyệt kế hoạch: 6 Quỹ (An có Quỹ Ăn uống và Quỹ Di chuyển riêng; tiền thừa trong ví cuối tháng vào Quỹ Dự phòng).
   Ở Tổng quan, Quỹ Ăn uống thấp vào thứ 2 vẫn "Ổn" (nhu cầu tính theo nhịp tuần). Lời dặn: đồ dùng ở Watsons sắp hết
   (~7/11, ~513k), Quỹ Đồ dùng đã để dành đủ, gợi ý chờ Sale 11.11.
6. Thử thanh toán GrabFood 85k (để có một việc Momchi tự làm). Vào **Hỏi Momchi**: "Tháng sau mình đi Đà Lạt 3 triệu"
   → Momchi tạo Lời dặn Quỹ Đà Lạt → Duyệt.
7. Vào **Quyền của Momchi**: xem Nhật ký vun vén, bấm **Hoàn tác** lần trừ GrabFood vừa rồi, rồi bấm **Tạm dừng Momchi**
   (thử thanh toán lần nữa: Momchi chỉ gợi ý, không tự chuyển). Bấm Bật lại.

> Chat chạy bằng Bedrock thật khi `LLM_PROVIDER=bedrock`. Ở chế độ mock (dev/test), chat dùng câu trả lời dự phòng:
> vẫn ghi được khoản tiền mặt kiểu "Cơm trưa 55k", nhưng đề xuất Quỹ mới cần LLM thật.

## 8. Checklist nộp bài final

- [ ] Link CloudFront mở được từ máy lạ, mạng 4G, chế độ ẩn danh.
- [ ] PDF hướng dẫn **≤1 trang A4**: link sản phẩm, cách chọn hồ sơ demo, kịch bản demo rút gọn ở mục 7.
- [ ] Zip mã nguồn (không có `node_modules`, `.venv`, `.env`, `.aws-sam`) + README đủ mục.
- [ ] Slide **≤10 trang** PDF (không sửa được sau khi nộp, duyệt kỹ).
- [ ] Đã warm-up Lambda và kiểm tra ngân sách còn lại trước giờ chấm.
