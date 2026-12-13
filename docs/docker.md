# Chạy Momchi bằng Docker (server tự host)

Hai container:

- `web` (nginx): phục vụ bản build React và chuyển `/api/*` sang `api`. Chỉ cổng này mở ra ngoài.
- `api` (FastAPI + uvicorn): dữ liệu lưu ở `/data/store.json` trên volume `momchi-data`, nên khởi
  động lại hay build lại container vẫn giữ tài khoản và kế hoạch.

## Cài lần đầu

```bash
git clone <repo> momchi && cd momchi
cp backend/.env.example backend/.env   # điền LLM_PROVIDER + khóa AI; bỏ qua thì chạy mock (miễn phí)
docker compose up -d --build
```

Mở `http://<ip-server>:8080`. Đổi cổng: `WEB_PORT=80 docker compose up -d`.

`STORE_BACKEND` trong `backend/.env` bị bỏ qua: compose luôn đặt `file`. Muốn dùng DynamoDB thì chạy
`STORE_BACKEND=dynamodb docker compose up -d` và đưa khóa AWS vào `backend/.env`.

## Dùng model local trên Jetson

Trong `backend/.env` của server:

```bash
LLM_PROVIDER=local
LOCAL_LLM_BASE_URL=http://100.84.111.56:8081/v1   # IP NetBird của Jetson
LOCAL_LLM_API_KEY=...                             # LLAMA_API_KEY trong ~/momchi-llm/.env trên Jetson
LOCAL_LLM_TIMEOUT_S=60
LLM_TIME_BUDGET_S=120   # model nhà chậm hơn API; giữ dưới 300 (timeout của nginx)
# Không đặt LOCAL_LLM_FALLBACK: từ 10/12/2026 không gọi Gemini/Bedrock (xem CLAUDE.md)
```

- **Server khác Jetson**: server phải vào cùng mạng NetBird. Container đi ra ngoài qua mạng của
  máy chủ, nên gọi được `100.84.111.56` mà không cần cấu hình thêm. Kiểm tra trên server:
  `curl http://100.84.111.56:8081/health` phải trả 200.
- **Chạy luôn trên Jetson**: giữ nguyên URL `100.84.111.56`. Đừng dùng `localhost`, vì
  `localhost` trong container là chính container. Jetson là máy dùng chung: chỉ chạy trong thư mục
  của `pd26t2`. Hai container này nhẹ (khoảng 200 MB RAM).
- Sau khi bật, `curl http://localhost:8080/api/health` báo `"llm_provider":"local"`. Mục `ai`
  chuyển sang `ok` sau lượt chat đầu tiên.

## Lịch chạy quy tắc 21:00

Trên AWS, EventBridge gọi `app.jobs`. Trên server tự host thì dùng crontab của user chạy app
(`crontab -e`, không cần sudo). Server chạy giờ UTC nên 21:00 giờ VN là 14:00 UTC:

```cron
0 14 * * * cd /home/pd26t2/momchi && /usr/bin/docker compose exec -T api python -m app.jobs >> /home/pd26t2/momchi/jobs.log 2>&1
```

Mỗi lần chạy in một dòng tóm tắt (`accounts`, `ran`, `actions`, `proposals`, `errors`) vào `jobs.log`.
Chạy lại trong ngày không làm trùng việc, nhưng job chạy cả quy tắc buổi tối (cất tiền thừa), nên
đừng chạy tay giữa ngày trên dữ liệu thật.

## Việc thường làm

| Việc | Lệnh |
|---|---|
| Cập nhật code | `git pull && docker compose up -d --build` |
| Xem log | `docker compose logs -f api` |
| Kiểm tra | `curl http://localhost:8080/api/health` |
| Sao lưu dữ liệu | `docker compose cp api:/data/store.json ./backup-$(date +%F).json` |
| Xóa sạch dữ liệu | `docker compose down -v` (mất hết tài khoản) |

## Dữ liệu người dùng thử (tracking)

Bật sẵn: mỗi request và sự kiện giao diện (màn đã xem, khảo sát cuối, góp ý) ghi vào
`/data/events/YYYY-MM-DD.jsonl` trên volume. Chi tiết: `docs/tracking-plan.md`.

```bash
docker compose cp api:/data/events ./events-$(date +%F)          # lấy về máy
python3 scripts/tracking_report.py ./events-$(date +%F) --out ./bao-cao   # báo cáo + CSV
```

File sự kiện có **nội dung chat** của người dùng: chỉ đội đọc, không đưa lên chỗ công khai.
Tắt tracking: `TRACKING_DIR= docker compose up -d`.

**Trang thống kê** (service `stats`, `scripts/stats_server.py`): xem báo cáo trên trình duyệt,
cập nhật mỗi lần tải trang, có chat, góp ý, khảo sát và nút tải CSV. Không có mật khẩu nên chỉ
mở trên IP mạng riêng: đặt `STATS_BIND=<IP NetBird của server>` trong `./.env` cạnh
`docker-compose.yml` (thiếu thì chỉ mở ở 127.0.0.1). Trên momchi-server: http://100.84.7.90:8090/.
Không trỏ tunnel Cloudflare vào cổng này. Deploy lại thì rsync thêm `scripts/`.

## Lưu ý

- **HTTPS**: container chỉ có HTTP. Nên đặt Caddy, Traefik hoặc nginx của server phía trước để
  có HTTPS, rồi trỏ về cổng `WEB_PORT`.
- **Một worker**: `api` chạy 1 tiến trình vì store file giữ dữ liệu trong RAM. Đủ cho demo và
  nhóm nhỏ; tải lớn thì chuyển sang DynamoDB.
- **Lịch 21:00** (`app.jobs`, trên AWS do EventBridge gọi): bản Docker không chạy lịch này.
  Tài khoản thật vẫn được chạy bù (tối đa 7 ngày) khi người dùng mở app. Đừng chạy
  `docker compose exec api python -m app.jobs` khi server đang chạy: tiến trình server giữ bản
  dữ liệu cũ trong RAM và sẽ ghi đè kết quả của job.
- **Trần lượt AI**: trần mỗi user (`LLM_DAILY_LIMIT_PER_USER`) luôn áp dụng. Trần tổng
  (`LLM_GLOBAL_DAILY_LIMIT`, `LLM_GUEST_DAILY_LIMIT`) chỉ áp cho Gemini/Bedrock, kể cả khi chúng
  là dự phòng của local. Model local miễn phí nên không có trần tổng.
- AI Lab chỉ bật khi store là `memory`, nên bản Docker không có AI Lab.

## Đưa ra Internet bằng Cloudflare Tunnel

Không cần mở cổng router; Cloudflare lo HTTPS.

1. Cloudflare Zero Trust → Networks → Tunnels → tạo tunnel loại Cloudflared, chép token.
2. Trên server: `TUNNEL_TOKEN=<token>` vào `.env.tunnel` cạnh `docker-compose.yml` (quyền 600, không commit).
3. Public Hostname của tunnel: Type **HTTP** (không phải HTTPS), URL `localhost:8080`.
4. `docker compose --profile tunnel up -d --build` (lần deploy sau cũng dùng lệnh này).
