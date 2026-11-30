# Chạy AI thật ở máy local (tài khoản hackathon)

Tài khoản AWS của cuộc thi khóa IAM: không tạo được user hay access key dài hạn. Cách dùng được là **khóa tạm
thời lấy từ CloudShell**, dán vào `~/.aws/credentials`. Khóa hết hạn sau khoảng 1 giờ (ghi chú trong
`BedrockLLM._connect`, `backend/app/llm/client.py`); backend tự đọc lại khóa nên **không cần khởi động lại**.

Mỗi lượt gọi Bedrock tốn tiền thật từ ngân sách 20$. Mặc định mọi thứ chạy `LLM_PROVIDER=mock`; chỉ bật
`bedrock` khi cần thử prompt thật và đã được phép (`CLAUDE.md`).

## 1. Lấy khóa tạm trong CloudShell

1. Đăng nhập AWS Console bằng tài khoản hackathon, mở **CloudShell**.
2. Chạy:

   ```bash
   aws configure export-credentials --format env
   ```

   Lệnh in ra các dòng `export AWS_ACCESS_KEY_ID=...`, `export AWS_SECRET_ACCESS_KEY=...`,
   `export AWS_SESSION_TOKEN=...` (và thời điểm hết hạn).

## 2. Dán vào máy local

Mở (hoặc tạo) `~/.aws/credentials` và ghi **cả ba** giá trị, thêm `aws_session_token`:

```ini
[default]
aws_access_key_id = <AWS_ACCESS_KEY_ID>
aws_secret_access_key = <AWS_SECRET_ACCESS_KEY>
aws_session_token = <AWS_SESSION_TOKEN>
```

- Thiếu `aws_session_token` thì Bedrock từ chối (`UnrecognizedClientException` / `InvalidClientTokenId`).
- **Không** để khóa trong `backend/.env`, không commit, không dán vào chat hay log. `backend/.env` chỉ chứa cấu
  hình (provider, model, region…); mẫu ở `backend/.env.example`.
- Nếu shell đang có sẵn biến `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_SESSION_TOKEN` cũ, boto3 ưu tiên
  biến môi trường hơn file, nên khóa mới trong file sẽ không được dùng. `unset` chúng trước.

## 3. Bật backend với AI thật

Model mặc định là Nova Pro (`apac.amazon.nova-pro-v1:0`, region `ap-southeast-1`) ở mọi nơi: code,
`backend/.env.example`, template deploy. Muốn đổi (VD Nova Lite cho rẻ) thì đặt biến môi trường (ưu tiên hơn
`backend/.env` trong pydantic-settings):

```bash
# cả app (backend :8000 + frontend :5173), từ gốc repo
BEDROCK_MODEL_ID=apac.amazon.nova-lite-v1:0 ./scripts/bringup.sh --bedrock  # Lite thay vì Pro

# hoặc chỉ backend
cd backend && LLM_PROVIDER=bedrock BEDROCK_MODEL_ID=apac.amazon.nova-lite-v1:0 \
  uv run uvicorn app.main:app --port 8000
```

`--bedrock` chỉ đặt `LLM_PROVIDER=bedrock` cho backend. Store local là `memory` nên dữ liệu mất khi tắt.

## 4. Kiểm tra khóa còn dùng được không

```bash
curl -s http://localhost:8000/api/health
```

Trường `ai` cho biết lần gọi LLM **gần nhất** (health không tự gọi LLM nên không tốn tiền):

| `ai.status` | Nghĩa |
|---|---|
| `mock` | đang chạy `LLM_PROVIDER=mock` |
| `unknown` | chưa có lượt gọi nào kể từ khi bật backend: gửi một tin "Hỏi Momchi" rồi kiểm tra lại |
| `ok` | lượt gần nhất thành công (`at` là giờ VN) |
| `down` | lượt gần nhất lỗi; `reason` là `auth:<mã>` (khóa) hoặc `error:<mã>` |

Khi `down` với `auth:ExpiredToken…`: lặp lại bước 1 và 2, rồi gửi lại tin nhắn. Trong lúc đó chat trả
`AI_DOWN_TEXT` ("tạm mất kết nối với trợ lý AI"), planner dùng kế hoạch mẫu, rescue dùng câu mẫu; app vẫn chạy.

## 5. Cách backend tự hồi phục

`BedrockLLM._call`: lỗi có mã trong `AUTH_ERROR_CODES` hoặc thiếu khóa thì dựng lại client với
`boto3.DEFAULT_SESSION = None` (đọc lại file khóa từ đầu) và thử lại đúng một lần. Vẫn lỗi thì ghi
`AI_STATUS` = `down` và ném `LLMUnavailable("auth", mã)`. Vì thế lượt đầu sau khi dán khóa mới có thể mất vài giây
nhưng không cần restart.

## Lỗi thường gặp

| Dấu hiệu | Nguyên nhân / cách xử lý |
|---|---|
| `down`, `auth:ExpiredToken` hoặc `ExpiredTokenException` | khóa quá hạn ~1 giờ: lấy khóa mới (bước 1, 2) |
| `down`, `auth:NoCredentials` | chưa có `~/.aws/credentials`, hoặc file sai định dạng |
| `down`, `auth:UnrecognizedClientException` / `InvalidClientTokenId` | thiếu `aws_session_token`, hoặc biến môi trường cũ đang che file |
| `down`, `auth:AccessDeniedException` | **không phải lúc nào cũng hết hạn**: `AccessDeniedException` nằm trong nhóm lỗi khóa nên cũng hiện là `auth`; có thể tài khoản chưa được dùng model đó (Haiku cần Marketplace). Đổi `BEDROCK_MODEL_ID` sang Nova Lite |
| `error:ValidationException` | sai model id hoặc sai region (model `apac.*` dùng ở vùng APAC, mặc định `ap-southeast-1`). Riêng lỗi do `cachePoint` thì code tự tắt prompt caching và thử lại, không cần xử lý |
| `error:ThrottlingException` | gọi dồn dập; chờ rồi thử lại |
| Chat luôn trả "xin nghỉ chút nha" | hết lượt: `LLM_DAILY_LIMIT_PER_USER` (30) mỗi user hoặc `LLM_GLOBAL_DAILY_LIMIT` (300) cả hệ thống trong ngày; đổi phiên (`&session=<tên>` trên deep link) hoặc chờ sang ngày |

## Trace khi thử

Chạy `vite` dev (`npx vite --port 5173` hoặc `bringup.sh`), mở `/ai-lab` để xem từng lượt gọi LLM, token, chi phí.
AI Lab chỉ có ở Vite dev và chỉ ghi trace khi backend chạy `STORE_BACKEND=memory` (mặc định local). Xem
[ai-layer.md](ai-layer.md) mục 9.

## Khi deploy

Trên Lambda không dùng khóa này: `ApiFunction` có chính sách `bedrock:InvokeModel` / `InvokeModelWithResponseStream`
trong `infra/template.yaml`. Không chạy `sam deploy` / `scripts/deploy.sh` khi chưa hỏi (tốn tiền AWS).
