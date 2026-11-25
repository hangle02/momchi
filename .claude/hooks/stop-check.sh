#!/usr/bin/env bash
# Stop: trước khi Claude kết thúc lượt, chạy test của phần code đã đổi.
#   backend/   đổi -> uv run pytest -q -x            (~11s)
#   frontend/  đổi -> tsc -b --noEmit && vitest run  (~5s)
# Cache theo dấu vân tay nội dung: code không đổi kể từ lần xanh gần nhất thì bỏ qua.
# Test đỏ -> {"decision":"block"} để Claude sửa tiếp thay vì báo xong.
# Không chặn lần hai liên tiếp (stop_hook_active) để không lặp vô hạn.
set -u
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0

cd "$root" || exit 0
cache="$root/.claude/.cache"
mkdir -p "$cache"

# Dấu vân tay = diff đã track + nội dung file chưa track trong thư mục đó.
fingerprint() {
  {
    git diff HEAD -- "$@" 2>/dev/null
    git ls-files --others --exclude-standard -z -- "$@" 2>/dev/null | xargs -0 cat 2>/dev/null
  } | shasum | cut -d' ' -f1
}

failures=""

check() { # name, fingerprint paths..., then command after --
  local name=$1; shift
  local paths=()
  while [ "$1" != "--" ]; do paths+=("$1"); shift; done; shift
  local fp; fp=$(fingerprint "${paths[@]}")
  [ -f "$cache/$name" ] && [ "$(cat "$cache/$name")" = "$fp" ] && return 0
  local out
  if out=$(bash -c "$*" 2>&1); then
    printf '%s' "$fp" > "$cache/$name"
  else
    failures+=$'\n'"[$name] $*"$'\n'"$(printf '%s\n' "$out" | tail -30)"$'\n'
  fi
}

check backend backend/app backend/tests backend/data -- \
  "cd backend && LLM_PROVIDER=mock uv run --quiet pytest -q -x"
check frontend frontend/src -- \
  "cd frontend && npx --no-install tsc -b --noEmit && npx --no-install vitest run"

if [ -n "$failures" ]; then
  jq -n --arg r "Test đang đỏ, sửa trước khi báo xong:$failures" '{decision: "block", reason: $r}'
fi
exit 0
