#!/usr/bin/env bash
# PostToolUse (Write|Edit): kiểm tra ngay file vừa sửa.
#   backend/**/*.py      -> ruff check file đó
#   frontend/**/*.ts(x)  -> tsc -b --noEmit (cả project, ~3s)
# Lỗi -> exit 2: stderr được đưa lại cho Claude để sửa luôn. Không tự format (tránh đổi file sau lưng).
set -u
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
f=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
[ -z "$f" ] && exit 0

case "$f" in
  "$root"/backend/*.py)
    if ! out=$(cd "$root/backend" && uv run --quiet ruff check --quiet "$f" 2>&1); then
      printf 'ruff báo lỗi trong %s:\n%s\n' "${f#"$root"/}" "$out" >&2
      exit 2
    fi
    ;;
  "$root"/frontend/*.ts | "$root"/frontend/*.tsx)
    if ! out=$(cd "$root/frontend" && npx --no-install tsc -b --noEmit 2>&1); then
      printf 'tsc báo lỗi (sau khi sửa %s):\n%s\n' "${f#"$root"/}" "$(printf '%s\n' "$out" | head -25)" >&2
      exit 2
    fi
    ;;
esac
exit 0
