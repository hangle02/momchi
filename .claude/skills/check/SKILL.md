---
name: check
description: Chạy toàn bộ kiểm tra của Momchi (ruff + pytest backend, tsc + vitest + build frontend) và tóm tắt kết quả. Dùng trước khi báo xong việc, sau khi subagent trả kết quả, hoặc khi người dùng hỏi "test có xanh không".
---

# Kiểm tra toàn bộ

Chạy hai nhóm song song (hai lệnh Bash trong cùng một lượt):

- Backend: `cd backend && uv run ruff check . && LLM_PROVIDER=mock uv run pytest -q 2>&1 | tail -15`
- Frontend: `cd frontend && npx tsc -b --noEmit && npx vitest run 2>&1 | grep -E "Test Files|Tests |FAIL|Error" ; npx vite build 2>&1 | tail -3`

Nếu đối số có `ui` và có skill design-taste-frontend ở `~/.claude/skills/design-taste-frontend`, chạy thêm:
`node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app frontend/src`.
Lỗi emoji nằm trong `*.test.*` là fixture mô phỏng dữ liệu backend, không tính là lỗi.

Báo cáo dạng bảng ngắn:

| Phần | Kết quả |
|---|---|
| ruff | sạch / N lỗi |
| pytest | X passed, Y failed |
| tsc | sạch / N lỗi |
| vitest | X passed, Y failed |
| build | ok / lỗi |

Có đỏ thì liệt kê từng lỗi (`file:dòng` + một câu nguyên nhân), không sửa trừ khi được bảo hoặc đang trong một việc sửa.
