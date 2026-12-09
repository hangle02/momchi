#!/usr/bin/env bash
# Bật Momchi ở máy local: backend FastAPI (:8000) + frontend Vite (:5173).
#
#   ./scripts/bringup.sh            # LLM giả lập (mock), không tốn tiền
#   ./scripts/bringup.sh --gemini   # gọi Gemini thật (GEMINI_API_KEY trong backend/.env)
#   ./scripts/bringup.sh --local    # gọi model tự host (LOCAL_LLM_BASE_URL trong backend/.env)
#   ./scripts/bringup.sh --bedrock  # gọi Bedrock thật (tốn tiền, cần AWS credentials)
#   ./scripts/bringup.sh --reload   # backend tự nạp lại khi sửa code (dữ liệu vẫn giữ)
#
# Lần đầu tự cài thư viện (uv sync, npm install) và tạo backend/.env từ .env.example.
# Dữ liệu (tài khoản, phiên đăng nhập, kế hoạch, giao dịch) lưu ở backend/.local/store.json nên còn
# nguyên khi tắt / nạp lại backend. Xóa file đó để làm lại từ đầu. Ctrl+C để tắt cả hai.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BE_PORT=8000
FE_PORT=5173
PROVIDER=mock
RELOAD=()

for arg in "$@"; do
  case "$arg" in
    --bedrock) PROVIDER=bedrock ;;
    --gemini) PROVIDER=gemini ;;
    --local) PROVIDER=local ;;
    --reload) RELOAD=(--reload) ;;
    -h|--help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Không hiểu tham số: $arg (xem --help)" >&2; exit 1 ;;
  esac
done

say()  { printf '\033[1;35m▸\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

# 1. Công cụ cần có
command -v uv   >/dev/null || fail "Chưa có uv. Cài: curl -LsSf https://astral.sh/uv/install.sh | sh"
command -v node >/dev/null || fail "Chưa có Node.js 20+. Cài: https://nodejs.org"
command -v curl >/dev/null || fail "Chưa có curl."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || fail "Cần Node.js 20+, đang có $(node -v)."

# 2. Cổng phải trống
for p in $BE_PORT $FE_PORT; do
  if lsof -ti tcp:"$p" >/dev/null 2>&1; then
    fail "Cổng $p đang bị dùng (PID $(lsof -ti tcp:"$p" | tr '\n' ' ')). Tắt tiến trình đó rồi chạy lại."
  fi
done

# 3. Cài đặt lần đầu
if [ ! -f "$ROOT/backend/.env" ]; then
  say "Tạo backend/.env từ .env.example"
  cp "$ROOT/backend/.env.example" "$ROOT/backend/.env"
fi
say "Đồng bộ thư viện backend (uv sync)"
(cd "$ROOT/backend" && uv sync --quiet)
if [ ! -d "$ROOT/frontend/node_modules" ]; then
  say "Cài thư viện frontend (npm install), lần đầu mất ~1 phút"
  (cd "$ROOT/frontend" && npm install --no-fund --no-audit)
fi

# 4. Bật server, gắn tiền tố [be]/[fe] cho log
PIDS=()
# Chỉ tắt cây tiến trình do script này bật (uv → uvicorn, npx → vite…), không đụng tiến trình khác
# đang giữ / đang nối tới cổng 8000, 5173.
kill_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$child"; done
  kill "$1" 2>/dev/null || true
}
cleanup() {
  trap - INT TERM EXIT
  echo
  say "Đang tắt server..."
  for pid in "${PIDS[@]+"${PIDS[@]}"}"; do kill_tree "$pid"; done
  wait 2>/dev/null || true
  say "Đã tắt."
}
trap cleanup INT TERM EXIT

prefix() { while IFS= read -r line; do printf '\033[%sm[%s]\033[0m %s\n' "$1" "$2" "$line"; done; }

if [ "$PROVIDER" = bedrock ]; then
  say "LLM_PROVIDER=bedrock: mỗi lượt gọi AI tốn tiền thật."
fi
if [ "$PROVIDER" = gemini ]; then
  say "LLM_PROVIDER=gemini: dùng GEMINI_API_KEY trong backend/.env (gói trả phí tốn tiền thật)."
fi
if [ "$PROVIDER" = local ]; then
  say "LLM_PROVIDER=local: dùng LOCAL_LLM_BASE_URL trong backend/.env (miễn phí, cần máy chủ model đang bật)."
fi
say "Bật backend :$BE_PORT (LLM_PROVIDER=$PROVIDER)"
(cd "$ROOT/backend" && LLM_PROVIDER="$PROVIDER" STORE_BACKEND=file uv run uvicorn app.main:app --port "$BE_PORT" ${RELOAD[@]+"${RELOAD[@]}"} 2>&1 | prefix 36 be) &
PIDS+=($!)

say "Bật frontend :$FE_PORT"
(cd "$ROOT/frontend" && npx vite --port "$FE_PORT" --strictPort 2>&1 | prefix 33 fe) &
PIDS+=($!)

# 5. Chờ sẵn sàng (tối đa 60 giây)
wait_for() {
  local url="$1" name="$2"
  for _ in $(seq 1 60); do
    curl -sf -o /dev/null "$url" && return 0
    sleep 1
  done
  fail "$name không lên sau 60 giây. Xem log [be]/[fe] ở trên."
}
wait_for "http://localhost:$BE_PORT/api/health" "Backend"
wait_for "http://localhost:$FE_PORT/" "Frontend"
wait_for "http://localhost:$FE_PORT/api/health" "Proxy /api của Vite"

URL="http://localhost:$FE_PORT"
cat <<EOF

$(printf '\033[1;32m✓ Momchi đã chạy\033[0m')  (hôm nay của demo: 2/11/2026)

  Đăng nhập:           $URL/   (demo_an · demo_binh · demo_chi, mật khẩu momchi2026)
  Tạo tài khoản:       $URL/signup
  An (văn phòng):      $URL/home?as=vanphong        thử thanh toán trên Tổng quan
  Bình (sinh viên):    $URL/rescue?as=sinhvien      thử "Cần tiền gấp"
  Chi (freelancer):    $URL/simulate?as=freelancer  xem mô phỏng 30 ngày
  API docs:            http://localhost:$BE_PORT/docs

  Thêm &session=<tên> để có dữ liệu riêng. Nút "Đặt lại demo" ở thanh bên.
  Dữ liệu lưu ở backend/.local/store.json: tắt / nạp lại backend vẫn còn. Xóa file để làm lại từ đầu.
  Ctrl+C để tắt.

EOF

wait
