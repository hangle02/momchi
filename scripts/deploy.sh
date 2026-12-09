#!/usr/bin/env bash
# Deploy toàn bộ: backend (SAM) rồi frontend (S3 + CloudFront).
# Yêu cầu: aws CLI có quyền (CloudShell tự có), sam CLI, uv, node.
#
# Thông số stack lấy theo thứ tự:
#   1. infra/samconfig.toml nếu có (tạo bằng `sam deploy --guided`, đã .gitignore)
#   2. không có thì từ biến môi trường:
#        BUDGET_EMAIL=...        (bắt buộc) email nhận cảnh báo chi phí
#        LAMBDA_ROLE_ARN=...     (tùy chọn) role có sẵn khi account không cho iam:CreateRole
#        GEMINI_API_KEY=...      (tùy chọn) có thì Lambda dùng Gemini thay Bedrock
#        STACK=momchi REGION=ap-southeast-1 (mặc định)
#   VD: BUDGET_EMAIL=ban@gmail.com LAMBDA_ROLE_ARN=arn:aws:iam::...:role/... ./scripts/deploy.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STACK="${STACK:-momchi}"
REGION="${REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$REGION"

# uv: CloudShell khởi động lại là mất (pip cài ngoài thư mục home) → tự cài lại.
if ! command -v uv >/dev/null 2>&1 && [ -x "$HOME/py312/bin/uv" ]; then
  export PATH="$HOME/py312/bin:$PATH"
fi
if ! command -v uv >/dev/null 2>&1; then
  echo "==> Cài uv"
  pip3 install -q uv
fi

# Lambda chạy python3.12; CloudShell chỉ có 3.13 → dùng venv 3.12 tạo bằng uv (tạo nếu chưa có).
if ! command -v python3.12 >/dev/null 2>&1; then
  if [ ! -x "$HOME/py312/bin/python" ]; then
    echo "==> Tạo môi trường Python 3.12 ở ~/py312"
    uv venv --seed -p 3.12 "$HOME/py312" >/dev/null
  fi
  export PATH="$HOME/py312/bin:$PATH"
fi

echo "==> Xuất requirements.txt cho Lambda"
(cd "$ROOT/backend" && uv export --no-dev --no-hashes --format requirements-txt -o requirements.txt >/dev/null)

DEPLOY_ARGS=(--no-confirm-changeset)
if [ ! -f "$ROOT/infra/samconfig.toml" ]; then
  : "${BUDGET_EMAIL:?Chưa có infra/samconfig.toml: đặt BUDGET_EMAIL=... (và LAMBDA_ROLE_ARN=... nếu cần)}"
  PARAMS=("BudgetEmail=$BUDGET_EMAIL")
  [ -n "${LAMBDA_ROLE_ARN:-}" ] && PARAMS+=("LambdaRoleArn=$LAMBDA_ROLE_ARN")
  [ -n "${GEMINI_API_KEY:-}" ] && PARAMS+=("LlmProvider=gemini" "GeminiApiKey=$GEMINI_API_KEY")
  DEPLOY_ARGS+=(--stack-name "$STACK" --region "$REGION" --resolve-s3
                --capabilities CAPABILITY_IAM --parameter-overrides "${PARAMS[@]}")
fi

echo "==> SAM build + deploy (stack $STACK, $REGION)"
(cd "$ROOT/infra" && sam build && sam deploy "${DEPLOY_ARGS[@]}")

out() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
API_URL="$(out ApiUrl)"
BUCKET="$(out WebBucketName)"
DIST="$(out WebDistributionId)"

echo "==> Build frontend với VITE_API_BASE=$API_URL"
(cd "$ROOT/frontend" && npm ci --no-audit --no-fund && VITE_API_BASE="$API_URL" npm run build)

echo "==> Upload lên S3 + invalidate CloudFront"
aws s3 sync "$ROOT/frontend/dist" "s3://$BUCKET" --delete
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" >/dev/null

echo "==> Kiểm tra API"
curl -s "$API_URL/api/health"; echo
echo "==> Xong: $(out WebUrl)"
