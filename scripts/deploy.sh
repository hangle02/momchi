#!/usr/bin/env bash
# Deploy toàn bộ: backend (SAM) rồi frontend (S3 + CloudFront).
# Yêu cầu: aws CLI đã `aws configure`, sam CLI, uv, node. Lần đầu: chạy `sam deploy --guided`
# trong infra/ để tạo samconfig.toml (stack name gợi ý: quy-autopilot).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STACK="${STACK:-quy-autopilot}"

echo "==> Xuất requirements.txt cho Lambda"
(cd "$ROOT/backend" && uv export --no-dev --no-hashes --format requirements-txt -o requirements.txt >/dev/null)

echo "==> SAM build + deploy"
(cd "$ROOT/infra" && sam build && sam deploy --no-confirm-changeset)

out() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
API_URL="$(out ApiUrl)"
BUCKET="$(out WebBucketName)"
DIST="$(out WebDistributionId)"

echo "==> Build frontend với VITE_API_BASE=$API_URL"
(cd "$ROOT/frontend" && VITE_API_BASE="$API_URL" npm run build)

echo "==> Upload lên S3 + invalidate CloudFront"
aws s3 sync "$ROOT/frontend/dist" "s3://$BUCKET" --delete
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" >/dev/null

echo "==> Xong: $(out WebUrl)"
