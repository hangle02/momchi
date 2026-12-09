# Wiki Momchi

Hai phần: **wiki trợ giúp cho người dùng** (chatbot "Hỏi Momchi" tra qua tool `search_help`) và **wiki
kỹ thuật cho đội** (`docs/wiki/dev/`). Luật dự án vẫn ở `AGENTS.md`, `CLAUDE.md`, `.kiro/steering/`;
wiki không thay thế các file đó, chỉ gom lại cho dễ tra.

## 1. Wiki trợ giúp (cho người dùng và chatbot)

Nằm ở `backend/data/help/*.md`, **không** nằm trong `docs/`. Lý do: Lambda chỉ đóng gói thư mục
`backend/` (`infra/template.yaml`, `ApiFunction.Properties.CodeUri: ../backend/`). File ngoài `backend/`
không có mặt khi chạy trên AWS nên `search_help` sẽ trả rỗng. Cùng lý do với `backend/data/plan_cache/`
và `backend/data/personas/`. Trang này chỉ là bản mục lục để người đọc.

| File | Chủ đề | Số mục |
|---|---|---|
| `backend/data/help/quy.md` | Quỹ là gì, 5 loại Quỹ (chi tiêu, Nhà & Hóa đơn, Mục tiêu, Tiết kiệm/Sinh lời, Dự phòng), nhãn Ổn / Cần lưu ý / Cần vun vén, tạo Quỹ, khóa Quỹ, chuyển tiền giữa Quỹ | 12 |
| `backend/data/help/quy-tac.md` | 8 loại quy tắc bằng lời thường, lúc nào chạy (sáng / có tiền về / tối / thứ 2 / chủ nhật), sửa quy tắc | 11 |
| `backend/data/help/vi-dem.md` | Ví đệm và lý do (Grab, Shopee tự trừ), nạp tức thì, đổi mức đệm | 7 |
| `backend/data/help/loi-dan.md` | Lời dặn, Duyệt / Sửa / Bỏ qua, vì sao Momchi không tự làm, nâng mức tự động | 8 |
| `backend/data/help/quyen.md` | 3 mức tự động, hạn mức mỗi lần, Tạm dừng Momchi, hoàn tác 24 giờ, Quỹ khóa | 10 |
| `backend/data/help/can-tien-gap.md` | Ứng cứu 2 lớp, cần và muốn, không chủ động gợi ý vay (hỏi có nên vay thì trả lời thế nào) | 9 |
| `backend/data/help/lua-dao.md` | "Kiểm trước tin sau": người quen nhắn mượn tiền gấp, giả danh công an / ngân hàng / MoMo đòi tiền hay OTP, nạp phí để nhận thưởng, Momchi không tự phát hiện lừa đảo | 4 |
| `backend/data/help/ghi-giao-dich.md` | Ghi giao dịch: chi, thu, tiền mặt, trừ đúng Quỹ | 8 |
| `backend/data/help/tai-khoan.md` | Tài khoản thật, dùng thử, tài khoản demo, ngày thật, Bắt đầu lại, sổ theo dõi | 9 |
| `backend/data/help/faq.md` | 14 câu hỏi thường gặp (có phải app vay, khác Moni, dữ liệu, chuyển tiền thật…) | 14 |
| `backend/data/help/viet-quy-tac.md` | Cho model, không cho người đọc: trường JSON của 8 loại quy tắc (rule của `propose_rule_change`), cách add / update / remove. Ví dụ JSON phải qua được `proposals.RULE` (test `test_rule_json_examples_in_wiki_are_valid_rules`) | 8 |

### Định dạng bắt buộc (do `backend/app/agent/help.py` đọc)

```
---
title: Tiêu đề trang
keywords: từ khóa, không dấu, viết tắt, cách nói khác
---

## Câu hỏi người dùng hay hỏi?
keywords: viết tắt, cách nói khác của riêng mục này (tùy chọn, có dấu hoặc không)
Trả lời 2–4 câu, nói luôn cách làm trong app bằng đúng nhãn trên màn hình.
```

- Frontmatter bắt đầu đúng ở dòng đầu bằng `---`; chỉ đọc hai khóa `title` và `keywords`.
- Mỗi mục bắt đầu bằng `## ` ở đầu dòng. Chữ trước mục đầu tiên bị bỏ qua. Dòng `keywords: …` trong
  một mục là keywords riêng của mục đó (không gửi cho model).
- Chấm điểm mỗi từ của câu hỏi: trùng **tiêu đề mục ×3**, **keywords của mục ×3**, **thân mục ×1**,
  **keywords và title của file ×1** (giống nhau cho mọi mục trong file nên chỉ để phân định khi hòa).
  Trùng đúng cả dấu được 2 điểm, chỉ trùng sau khi bỏ dấu được 1 điểm ("dầu" không ngang "đầu").
  Từ dừng so trên chữ có dấu (`là`, `gì`, `thế`, `vậy`…; "vay", "thẻ", "tối", "đồ", "Momchi" không
  phải từ dừng). Số tiền được chuẩn hóa (`300.000đ`, `300 nghìn` → `300k`). Trả tối đa 2 mục.
- Mỗi mục chỉ gửi cho model **700 ký tự đầu** (`MAX_CHARS`): đặt ý chính lên đầu, giữ mục dưới ~600 ký tự.
- `search_help` có thêm tham số `page` (tên file không đuôi, VD `viet-quy-tac`, hoặc tiêu đề trang): trả cả
  trang, tổng tối đa 4.000 ký tự (`PAGE_MAX_CHARS`). Model dùng khi cần cả một trang, VD đủ trường JSON quy tắc.
- Luật tình huống không cần trong mọi lượt (chi tiết lừa đảo, chính sách vay, JSON quy tắc) để trong wiki, system
  prompt chỉ giữ một dòng và câu dặn gọi `search_help`. Trang mới cho model (như `viet-quy-tac.md`) đặt tiêu đề mục
  kỹ thuật và tên file xếp sau trang cho người đọc, để khi hòa điểm mục giải thích cho người dùng đứng trước.
- Viết tiêu đề mục như câu người dùng sẽ gõ ("Quỹ Dự phòng là gì?"). Viết tắt / cách nói khác chỉ hợp
  với một mục (`qdp`, `undo`, `đổi quỹ`) thì đặt ở dòng `keywords:` của mục đó, không ở frontmatter,
  vì keywords của file không chọn được mục nào.
- Giọng: xưng "Momchi", gọi "bạn", ấm và ngắn, không emoji, tiền VND, dùng chữ "Quỹ".
- Nhãn trong app phải trùng màn hình thật: "Tổng quan", "Quỹ", "Lời dặn", "Hỏi Momchi", "Cần tiền gấp",
  "Quyền của Momchi", "Ghi giao dịch", "Bắt đầu lại", "Tạm dừng Momchi" (xem `frontend/src/components/layout/MobileShell.tsx`,
  `PauseButton.tsx`, `RestartConfirm.tsx`, `components/home/RecordTransaction.tsx`).
- Không bịa tính năng: wiki không nói tới thì prompt dặn model trả lời "Momchi chưa có thông tin đó".
- Kiểm tra: `cd backend && uv run pytest -q tests/test_chat_context.py` (có `test_real_help_pages_parse`).
  Thử tay: `uv run python -c "from app.agent.help import search; print(search('ví đệm là gì'))"`.

Đổi UI hoặc quy tắc (ví dụ mức tự động mặc định, hạn mức 300.000đ, 24 giờ hoàn tác, 7 ngày không hỏi lại)
thì sửa luôn mục tương ứng trong wiki; nguồn sự thật là code (`backend/app/models.py`, `rules/autonomy.py`).

## 2. Wiki kỹ thuật (cho đội)

| Trang | Nội dung |
|---|---|
| [dev/ai-layer.md](dev/ai-layer.md) | Một lượt chat đi qua những đâu, câu trả lời mẫu khi AI lỗi, planner, rescue, phân loại giao dịch lạ, giới hạn lượt, prompt caching, trace / AI Lab, `/api/health` |
| [dev/them-tool.md](dev/them-tool.md) | Thêm một tool cho chat agent (prompt, tools, test, eval) |
| [dev/chay-eval.md](dev/chay-eval.md) | Lệnh eval, cassette, báo cáo trong `docs/eval/`, chi phí tham khảo |
| [dev/aws-local.md](dev/aws-local.md) | Chạy AI thật ở máy local bằng khóa tạm thời của tài khoản hackathon |

Đọc kèm: `.kiro/steering/{product,tech,structure,ai-guidelines}.md`, `design.md`, `docs/accounts-spec.md`.

## 3. Chỗ nguồn không khớp nhau (đã gặp khi viết wiki)

Liệt kê để đội quyết định sửa nguồn nào; wiki bám theo **code**, không theo tài liệu.

1. **Model mặc định** (đã thống nhất 29/11): `config.py`, `backend/.env.example`, `infra/template.yaml`
   và `.kiro/steering/tech.md` đều là Nova Pro (`apac.amazon.nova-pro-v1:0`). Lý do và số liệu:
   `docs/eval/2026-11-29-nova-pro-v1-chat.md`.
2. **AI Lab chỉ có trong Vite dev**: route `/ai-lab` chỉ đăng ký khi `import.meta.env.DEV` (`frontend/src/App.tsx`),
   không có trong bản build.
3. **Trace chỉ chạy với `STORE_BACKEND=memory`** (`backend/app/api/devtrace.py`, `enabled()`): trên Lambda
   (dynamodb) `GET /dev/trace` trả 404.
4. **"Quỹ MoMo thật" so với sổ theo dõi**: `product.md` và `design.md` nói mỗi Quỹ là một Quỹ MoMo thật;
   `docs/accounts-spec.md` và UI (`REAL_DISCLAIMER`) nói Momchi chưa nối ví MoMo thật, số dư là sổ theo dõi.
   Wiki trợ giúp theo cách nói sau.
5. **Màn đăng nhập thiếu khối "Dùng thử"**: `docs/accounts-spec.md` §3.2 yêu cầu khối "Dùng thử không cần
   đăng ký" với 3 thẻ hồ sơ và dòng mật khẩu demo, nhưng `frontend/src/pages/Login.tsx` hiện chỉ có form đăng nhập
   và link "Tạo tài khoản". Khách vào qua deep link `?as=<hồ sơ>` (`frontend/src/main.tsx`). Wiki không nêu mật
   khẩu demo; mật khẩu có trong `scripts/bringup.sh` và `CLAUDE.md`.
6. **Sửa quy tắc ở "Chi tiết Quỹ" chưa áp dụng**: `frontend/src/pages/FundDetail.tsx` (`saveRule`) chỉ lưu câu sửa
   trên máy (`loadActivity` / `saveActivity`), không gửi lên backend. Đổi quy tắc thật phải qua chat → Lời dặn.
7. **Khóa Quỹ chưa bật tắt được trong UI**: `Permissions.tsx` chỉ hiển thị "Đang khóa" / "Momchi được dùng" và
   ghi "Hiện bạn chưa đổi khóa được ở đây"; không có endpoint riêng nào để bật khóa (`ai_locked` chỉ có trong dữ liệu mẫu và trong body kế hoạch).
8. **"Gom & thanh toán" không hoàn tác được**: `rules/rescue.py` ghi `ActionLog` với `undo_until=None`, trong khi
   `design.md` nói mọi việc tự làm hoàn tác được 24 giờ.
9. **`design.md` §7G "tối đa N lời dặn mỗi tuần"** không thấy trong code (chỉ có `snooze_days`, mặc định 7).
10. **Eval chat đang đổi**: `backend/evals/{cases,checks,run}.py` đã sửa và có thêm `chat.py`, `cassette.py`
    (chưa commit khi viết wiki). Báo cáo trong `docs/eval/` (27/11) là của bộ 6 case cũ, chưa có `search_help`.
