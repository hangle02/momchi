# Design: core-state

## Module
| File | Vai trò |
|---|---|
| `app/config.py` | `demo_today` (DEMO_TODAY), `session_ttl_days` |
| `app/store/personas.py` | đọc `data/personas/*.json` (cache), `starting_balance`, `list_personas` |
| `app/store/base.py` | `Store` (ABC). `get_transactions`/`append_transaction` cài sẵn ở base: ghép lịch sử persona + phần phát sinh, kiểm tra trùng id |
| `app/store/memory.py` | dict theo user_id, lưu bản sao deep |
| `app/store/dynamo.py` | single-table, xem dưới |
| `app/store/__init__.py` | `get_store()` (lru_cache) chọn theo `STORE_BACKEND` |
| `app/state.py` | `resolve_user_id`, `initial_state`, `load_state`, `reset_state`, `set_clock` |
| `app/api/routes.py` | dependency `CurrentUser` (path + header), `/state`, `/reset`, `/clock`, `/transactions` |
| FE `src/lib/session.ts` | `getDemoSession()`: UUID trong localStorage `momchi:session` |

## Phiên
`resolve_user_id(path_id, header)`: tách `persona[:session]` ở path; persona phải có file JSON
(`isidentifier()` chặn path traversal). Phiên lấy từ path hoặc header (hai bên phải trùng nếu có cả
hai), khớp `^[A-Za-z0-9-]{1,64}$` để không chèn được `#`/`:` vào khóa DynamoDB.

## Trạng thái
- Lazy: `load_state` tạo `initial_state` lần đầu và lưu lại.
- `initial_state`: `funds=[]`, `rules=[]`, `wallet_balance=starting_balance`. Chia tiền vào Quỹ là
  việc của `plan/approve` (spec planner). Fixture `state.json` (sinhvien, vanphong) là trạng thái
  mẫu sau khi duyệt và tổng tiền đúng bằng `starting_balance` (có test).
- `set_clock` chỉ đổi `today`; rule engine (B3) sẽ quyết định có "tua" quy tắc khi đổi ngày hay không.

## DynamoDB
`pk = user#<persona>:<session>`, `sk`: `state#current` · `tx#<id>` · `proposal#<id>` ·
`action#<id>`. Item: `data` (JSON của model, tránh Decimal), `seq` (ns, `if_not_exists` để giữ thứ
tự tạo lần đầu khi upsert), `ttl` (epoch, bảng bật TTL; mặc định 30 ngày sau lần ghi cuối).
Tx ghi với `attribute_not_exists(sk)`. `reset` = query theo pk + batch delete. Lịch sử persona
không ghi vào bảng (đóng gói cùng Lambda).

## API
| Method | Path | Body | Trả |
|---|---|---|---|
| GET | /users/{id}/state | — | UserState |
| POST | /users/{id}/reset | — | UserState (ban đầu) |
| POST | /users/{id}/clock | `ClockRequest {date}` | UserState; 422 nếu ngoài khoảng |
| GET | /users/{id}/transactions | — | Transaction[] có `date <= today` |

## Lựa chọn
- Session qua header thay vì nhúng vào path ở FE: URL giữ nguyên `/users/sinhvien/...`, FE không
  phải đổi mọi lời gọi. Path có `:session` vẫn chạy để debug bằng curl.
- Trạng thái ban đầu không lấy từ fixture: yêu cầu ghi rõ tiền ban đầu nằm ở ví; fixture vẫn phục
  vụ các STUB khác cho tới khi spec tương ứng xong.
- Test DynamoDB bằng `moto` (dev dependency, nhẹ, không gọi mạng).
- Infra: bật TTL và `STORE_BACKEND=dynamodb` (Lambda nhiều instance, memory không giữ phiên).
