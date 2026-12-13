# Deploy Momchi lên AWS

> **Không còn dùng (từ 10/12/2026).** Bản demo hiện chạy bằng Docker trên server tự host, AI là model tự host
> (`LLM_PROVIDER=local`), không gọi Bedrock: xem `docs/docker.md`. Tài liệu này giữ lại cho cách deploy AWS cũ.

Kiến trúc: React (S3 + CloudFront) → API Gateway HTTP API → Lambda (FastAPI + Mangum, Python 3.12, arm64)
→ DynamoDB; AI gọi Bedrock qua Converse API; AWS Budgets cảnh báo chi phí. Template: `infra/template.yaml`.

**Deploy tốn tiền AWS (ngân sách 20$): chỉ người phụ trách infra chạy, sau khi `main` pass test.**

## Cách khuyên dùng: AWS CloudShell

Account hackathon không cấp access key CLI và không cho upload file vào CloudShell, nên cách gọn nhất là
lấy code từ GitHub thẳng trong CloudShell. CloudShell tự dùng quyền của tài khoản đang đăng nhập console,
không cần access key. Mở CloudShell ở region **Singapore (`ap-southeast-1`)**.

### Lần đầu (một lần)

1. **Token GitHub** (repo private): GitHub → Settings → Developer settings → Personal access tokens →
   Fine-grained → Generate. Chọn *Only select repositories* → `momchi`, quyền *Contents: Read-only*,
   hạn 7 ngày. Khi `git clone` hỏi: Username là tên GitHub, Password là token (dán vào không hiện gì là bình thường).
   Không dán token vào chat hay commit.
2. **Lấy code**:
   ```bash
   cd ~ && git clone https://github.com/hangle02/momchi.git
   ```
   Nếu báo `destination path 'momchi' already exists`: `mv momchi momchi-old` rồi clone lại.
3. **Cài uv** (CloudShell chạy trong virtualenv nên không dùng `--user`):
   ```bash
   pip3 install -q uv
   ```
4. **Tạo `infra/samconfig.toml`** (đã `.gitignore`, `git pull` không đụng tới, chỉ tạo một lần):
   ```bash
   cat > ~/momchi/infra/samconfig.toml <<'EOF'
   version = 0.1
   [default.deploy.parameters]
   stack_name = "momchi"
   region = "ap-southeast-1"
   resolve_s3 = true
   capabilities = "CAPABILITY_IAM"
   confirm_changeset = false
   parameter_overrides = "BudgetEmail=<email-nhan-canh-bao> LambdaRoleArn=<arn-role-lambda-co-san>"
   EOF
   ```
   - `BudgetEmail`: email nhận cảnh báo chi phí (5$ / 10$ / 15$).
   - `LambdaRoleArn`: account hackathon không cho `iam:CreateRole`, nên dùng role Lambda BTC tạo sẵn
     (IAM → Roles, role trust `lambda.amazonaws.com` có quyền Logs, DynamoDB, `bedrock:InvokeModel`).
     Account cho tạo role thì bỏ tham số này, SAM tự tạo.
5. **Deploy**: `cd ~/momchi && ./scripts/deploy.sh`

### Mỗi lần sửa code

1. Trên máy: test xanh (`/check`), commit, push lên `main`.
2. Trong CloudShell:
   ```bash
   cd ~/momchi && git pull && ./scripts/deploy.sh
   ```
3. Mở link script in ra, Cmd+Shift+R để bỏ cache trình duyệt. Câu chat đầu tiên sau deploy có thể chậm
   vài giây (Lambda khởi động lại).

`scripts/deploy.sh` làm lần lượt:
1. Đảm bảo có Python 3.12 (CloudShell chỉ có 3.13; script tự tạo `~/py312` bằng uv).
2. Xuất `backend/requirements.txt` từ `uv.lock`.
3. `sam build` + `sam deploy`.
4. Build frontend với `VITE_API_BASE` = URL API của stack.
5. `s3 sync` lên bucket web, invalidate CloudFront.
6. Gọi thử `/api/health`.

Không có `samconfig.toml` thì truyền thông số qua biến môi trường:
`BUDGET_EMAIL=... LAMBDA_ROLE_ARN=... ./scripts/deploy.sh` (tùy chọn `STACK`, `REGION`).

## Deploy từ máy cá nhân

Cần AWS CLI có quyền (access key tạm từ portal `awsapps.com/start` nếu BTC cấp), SAM CLI, uv, node.
Tạo `infra/samconfig.toml` như trên (hoặc `cd infra && sam deploy --guided` lần đầu), rồi `./scripts/deploy.sh`.

## Kiểm tra sau deploy

```bash
curl -s https://<api-id>.execute-api.ap-southeast-1.amazonaws.com/api/health
```
Phải có `"status":"ok"`, `"store":"dynamodb"`, `"llm_provider":"bedrock"`. `"ai":{"status":"unknown"}` chỉ có
nghĩa là chưa có lượt gọi AI nào từ lúc Lambda khởi động. URL API, bucket, CloudFront xem ở Outputs của stack
(CloudFormation → `momchi` → Outputs) hoặc cuối output của `deploy.sh`.

## Lỗi hay gặp

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `Missing option '--stack-name'` | CloudShell chưa có `infra/samconfig.toml` | Tạo file ở bước 4, hoặc đặt `BUDGET_EMAIL` |
| `Binary validation failed for python ... runtime: python3.12` | Thiếu Python 3.12 | Bản `deploy.sh` mới tự xử lý; chạy tay thì `uv venv --seed -p 3.12 ~/py312 && export PATH=~/py312/bin:$PATH` |
| `requirements.txt file not found. Continuing the build without dependencies` | Chưa xuất requirements (uv lỗi) | **Đừng để deploy chạy tiếp**: Lambda sẽ thiếu FastAPI và API chết. Cài uv rồi deploy lại |
| `Can not perform a '--user' install` | CloudShell chạy trong virtualenv | `pip3 install uv` (bỏ `--user`) |
| `iam:CreateRole ... not authorized` | Account không cho tạo role | Đặt `LambdaRoleArn` |
| `fatal: not a git repository` khi pull | `~/momchi` cũ không phải repo git | `mv momchi momchi-old` rồi clone lại |
| Web vẫn giao diện cũ | Cache CloudFront/trình duyệt | Đợi 1–2 phút, Cmd+Shift+R |
| Chat trả lời "ngây ngô" | Hết trần lượt LLM trong ngày (`config.py`) hoặc Bedrock lỗi | Xem `/api/health` mục `ai`, CloudWatch Logs của `ApiFunction` |
