# Tracking plan: thu dữ liệu trải nghiệm khi cho mọi người dùng thử

Trạng thái: đã chốt (mục 7) và đã làm (10/12/2026). Code: `backend/app/tracking.py`,
`backend/app/api/tracking_routes.py`, `frontend/src/lib/track.ts`, `frontend/src/components/feedback/`,
`scripts/tracking_report.py`.

## 1. Cần trả lời câu hỏi gì

Buổi test có người dẫn (`docs/kich-ban-test.md`) chỉ có 5–8 người. Bản deploy cho nhiều người tự
dùng, không ai ngồi cạnh, nên app phải tự ghi những gì người ghi chép vẫn ghi tay:

| # | Câu hỏi | Lấy từ |
|---|---|---|
| H1 | Người dùng có tin kế hoạch không? (% duyệt mà sửa tối đa 1 thẻ Quỹ) | `plan_approved` |
| H2 | Có muốn trừ đúng Quỹ không? (% bật tự trừ lúc duyệt) | `plan_approved.auto_route` |
| H3 | Có dám dùng ứng cứu không? | `rescue_*` + khảo sát sau ứng cứu |
| H4 | Có mất cảm giác kiểm soát không? (điểm 1–5 trước và sau, mức tự động chọn) | khảo sát `control_before/after`, `autonomy_changed` |
| H5 | "Như mẹ": thấy được chăm sóc hay bị quản lý? | khảo sát cuối |
| H6 | Thẻ "Kiểm trước, tin sau" giúp hay phiền? | `transfer_check_shown` → có chuyển tiếp không + khảo sát 1 câu |
| H7 | Có bật Momchi nếu có trong MoMo không? | khảo sát cuối |
| F | Người dùng rơi ở bước nào: mở app → chọn hồ sơ → có kế hoạch → duyệt → thanh toán thử → quay lại hôm sau | `screen_view`, `plan_*`, `payment_routed`, số ngày có hoạt động |
| AI | Model trên Jetson có đủ nhanh, đủ ổn không? (độ trễ, tỉ lệ rơi về fallback) | `llm_call`, `plan_generated.source` |
| Lỗi | Màn nào lỗi, API nào chậm | `api_request` (status ≥ 400, ms), `client_error` |

## 2. Cách làm

```
Trình duyệt ──(lô sự kiện, sendBeacon)──► POST /api/events ─┐
Backend: middleware ghi mọi request API ────────────────────┼─► /data/events/YYYY-MM-DD.jsonl
Backend: sự kiện nghiệp vụ (duyệt kế hoạch, ứng cứu, LLM…) ─┘          (volume momchi-data)
                                                                            │
                         scripts/tracking_report.py  ◄──────────────────────┘
                         → CSV từng sự kiện + báo cáo H1–H7, phễu, độ trễ AI
```

- **Tự host, không dùng dịch vụ ngoài** (PostHog cloud, GA…): dữ liệu tài chính, dù là hồ sơ
  demo, không rời server; không bị trình chặn quảng cáo chặn; không tốn tiền.
- **File JSONL theo ngày, tách khỏi `store.json`**: chỉ ghi nối thêm, không làm chậm FileStore,
  sao lưu bằng một lệnh `docker compose cp`.
- **Sự kiện quan trọng ghi ở backend** (đã đi qua API nên chắc chắn đúng). Frontend chỉ ghi
  những gì backend không thấy: xem màn nào, bao lâu, mở "Vì sao?", sửa thẻ trước khi duyệt,
  khảo sát.
- Lỗi khi ghi sự kiện không bao giờ làm hỏng request chính (bắt hết, chỉ log cảnh báo).

## 3. Danh tính

| Trường | Ý nghĩa |
|---|---|
| `anon_id` | Id ngẫu nhiên của trình duyệt (localStorage), nối các lần quay lại |
| `session` | `X-Demo-Session` đã có |
| `user_kind` | `guest` / `demo_account` / `account` |
| `persona` | `sinhvien` / `vanphong` / `freelancer` / `custom` / `account` |
| `uid_hash` | Băm (có salt) của user_id: đếm người dùng duy nhất, không đọc ra tên đăng nhập |

Không ghi: tên đăng nhập, mật khẩu, token, IP. **Có ghi nội dung tin chat** (mục 7, câu 1).

## 4. Từ điển sự kiện

Mọi sự kiện có `ts`, `event`, `anon_id`, `session`, `user_kind`, `persona`, `uid_hash`, `app_version`.

### Backend (tự động): một sự kiện `api` cho mỗi request

Không tách thành nhiều tên sự kiện: mỗi request `/api/*` (trừ `/health`, `/events`, AI Lab) ghi một
dòng `event: "api"`, báo cáo tự suy ra "duyệt kế hoạch", "thanh toán thử"… từ `route`.

| Trường | Nội dung |
|---|---|
| `route`, `method`, `status`, `ms` | mẫu route (vd `/api/users/{user_id}/plan`), mã trả về, thời gian xử lý |
| `body` | JSON gửi lên (vd câu chat, số tiền, người nhận). Không ghi với `/auth/*` (mật khẩu) và `/receipt` (ảnh); dài quá 3000 ký tự thì chỉ ghi `_omitted_chars` |
| `llm` | mỗi lượt gọi model trong request: `label` (chat, tên tool ép buộc như `classify_transactions`), `ms`, `ok`, `error`, token |
| `notes` | kết quả route ghi qua `trace.note(...)`, bảng dưới |

| Route | `notes` |
|---|---|
| `POST /plan` | `plan_source` (`llm`/`fallback`/`cache`), `plan_attempts`, `plan_funds` (id, loại, tên, mục tiêu, danh mục từng Quỹ), `plan_rules` (toàn bộ quy tắc) |
| `POST /plan/approve` | `approved_funds`, `approved_rules` (như trên, để so với đề xuất: H1), `autonomy` (H2; màn duyệt chưa có lựa chọn, luôn gửi bật) |
| `POST /simulate-payment` | `pay_status`, `pay_category`, `pay_sources` (Quỹ nào trừ bao nhiêu) |
| `POST /transfer-check` | `transfer_level` (`ok`/`caution`), `transfer_signals`, `transfer_trusted` |
| `POST /rescue` | `rescue_layer`, `rescue_need`, `rescue_is_need`, `rescue_shortfall`, số nguồn / khoản ứng |
| `POST /chat` | `chat_reply` (câu Momchi trả lời), `chat_proposals`, `chat_llm_calls` |

### Frontend

| Sự kiện | Khi nào | Thuộc tính |
|---|---|---|
| `screen_view` | đổi route | `screen`, `from` |
| `screen_time` | rời màn / ẩn tab | `screen`, `ms_visible` |
| `survey_shown` / `survey_dismissed` | khảo sát cuối hiện / bấm "Để sau" | `survey` |
| `survey_answered` | gửi khảo sát cuối | `survey`, `control`, `feeling`, `activate`, `why_not` |
| `feedback_sent` | nút Góp ý | `screen`, `rating`, `text` |
| `client_error` | lỗi JS / API lỗi hiện ra cho người dùng | `screen`, `message` (cắt 200 ký tự) |
| `ui_click` | mọi cú bấm vào nút, link, tab, công tắc, ô chọn (listener chung, pha capture) | `screen`, `label` (`data-track` → `aria-label` → chữ trên nút, cắt 60 ký tự), `tag`, `role`, `named` (có `data-track` không), `href` (đường dẫn nội bộ không kèm query, hoặc `external`) |

`ui_click` ghi tự động, không cần sửa component. Nút cần tên ổn định để phân tích thì gắn
`data-track="ten_su_kien"`; nút không muốn ghi thì `data-track="off"`. Ô nhập chữ không bao giờ bị ghi.

Gửi theo lô (tối đa 20 sự kiện hoặc 10 giây), `navigator.sendBeacon` khi ẩn / đóng tab. Mọi
request API gửi kèm header `X-Anon-Id` để nối với sự kiện backend.

Chưa làm (cần sửa `Plan.tsx`, đang có thay đổi chưa commit): `why_opened`, `persona_chosen`. H1
không cần sự kiện riêng: báo cáo so `plan_funds` + `plan_rules` với `approved_funds` + `approved_rules`,
đếm theo thẻ Quỹ (sửa quy tắc trên thẻ cũng tính). Sự kiện trước 15/12 chưa có quy tắc: chỉ so được
Quỹ, bỏ sót lượt sửa quy tắc.

## 5. Khảo sát trong app

Chỉ làm **khảo sát cuối** và nút **Góp ý** (mục 7, câu 2). H1, H2, H3, H6 đo bằng hành vi; H4 chỉ có
điểm "sau", không có điểm "trước".

- **Khảo sát cuối** (`survey=final`): hiện một lần ở Tổng quan, khi người dùng đã duyệt kế hoạch và
  mở app lại (khác phiên tab) hoặc sau 10 phút dùng. Có "Để lúc khác". Câu hỏi (từ 12/12/2026
  viết lại cho thân thiện, ý và dữ liệu ghi giữ nguyên): "Giờ bạn thấy mình nắm tiền của mình rõ cỡ
  nào?" (`control` 1–5); "Momchi tự nhận là 'chi tiêu thông minh như mẹ'. Dùng rồi, bạn thấy giống…"
  Có người lo giúp mình (`cared`) / Bị quản hơi kỹ (`managed`); "Nếu MoMo có sẵn Momchi, bạn có muốn
  bật lên dùng không?" (`activate` 1–5); "Có gì làm bạn còn lăn tăn không?" (`why_not`, chữ, không
  bắt buộc).
- **Góp ý**: ở màn Tôi, điểm 1–5 và một ô chữ, gửi bao nhiêu lần cũng được.

Theo `design.md`: không emoji, không thêm nút hồng thứ hai trên màn.

## 6. Báo cáo

`cd backend && uv run python ../scripts/tracking_report.py /đường/dẫn/events` in ra:

- Số người (theo `anon_id`), theo hồ sơ, theo khách / tài khoản; số người quay lại ngày sau.
- Phễu: mở app → chọn hồ sơ → có kế hoạch → duyệt → thanh toán thử → ứng cứu / chuyển tiền.
- H1–H7 theo cách tính ở `kich-ban-test.md` mục 5 (ghi rõ n).
- AI: p50 / p95 độ trễ theo `purpose`, % fallback, % lỗi.
- Màn có thời gian xem dài nhất, màn người dùng rời app nhiều nhất, top lỗi.
- Xuất `events.csv` và `feedback.csv` để đội đọc góp ý.

Lấy dữ liệu từ server: `docker compose cp api:/data/events ./events-$(date +%F)`.

## 7. Đã chốt (10/12/2026)

1. **Ghi nội dung tin chat**: `chat_message.text` (câu người dùng) và `reply` (câu Momchi), để đọc
   người dùng hỏi gì và cải thiện prompt. File sự kiện vì vậy có thể chứa thông tin cá nhân: chỉ
   đội đọc, không đưa nguyên file lên chỗ công khai, trích dẫn thì bỏ chi tiết nhận diện.
2. **Khảo sát**: chỉ khảo sát cuối + Góp ý.
3. **Không hiện thông báo thu dữ liệu**, không có nút tắt.

## 8. Bật, tắt, lấy dữ liệu

- Docker bật sẵn: `TRACKING_DIR=/data/events` (volume `momchi-data`). Tắt: `TRACKING_DIR= docker compose up -d`.
- Chạy local: đặt `TRACKING_DIR=.local/events` trong `backend/.env`. Test: mặc định tắt.
- Lấy và đọc: xem `docs/docker.md`, mục "Dữ liệu người dùng thử".
