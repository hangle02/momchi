# Spec: Tài khoản thật (đăng ký, đăng nhập, ngày thật, tự ghi giao dịch)

Quyết định của người dùng (27/11/2026):
- Đăng nhập bằng **tên đăng nhập + mật khẩu** (không gửi email/SMS).
- Tài khoản mới: **trả lời câu hỏi** (ProfileSpec, `backend/app/store/synth.py`) → Momchi sinh lịch sử
  6 tháng làm điểm xuất phát; sau đó người dùng **tự ghi giao dịch thật** (chi và thu).
- **Sửa 2/12/2026:** tài khoản mới là **mới tinh**. Không hiện lịch sử nào, không dùng cửa hàng hay
  cốt truyện của hồ sơ demo (Hasaki, sửa xe, Bánh mì…). Câu trả lời chỉ dựng một nền ước tính ẩn
  (§2.3) để lập kế hoạch; màn Giao dịch và Nhìn lại chỉ có khoản người dùng tự ghi.
- 3 hồ sơ mẫu thành **3 tài khoản demo** (đăng nhập được) **và** vẫn có lối "Dùng thử không cần đăng ký".

Giới hạn giữ nguyên: Momchi không nối ví MoMo thật. Số dư/Quỹ là sổ theo dõi người dùng tự ghi.
Dòng "Bản mô phỏng — không phải sản phẩm chính thức của MoMo" vẫn hiển thị (product.md bắt buộc).

---

## 1. Ba loại người dùng

| Loại | user_id nội bộ | Đường dẫn API | Ngày "hôm nay" | Dữ liệu |
|---|---|---|---|---|
| Khách ("Dùng thử") | `<persona>:<X-Demo-Session>` | `/users/<persona>/...` | đồng hồ demo (2/11/2026, đổi được) | như hiện tại, TTL 30 ngày |
| Tài khoản demo (`demo_an`, `demo_binh`, `demo_chi`) | như khách (`<persona>:<session>`) | `/users/<persona>/...` | đồng hồ demo | như khách: mỗi trình duyệt một phiên riêng để giám khảo dùng chung tài khoản không đè nhau |
| Tài khoản thật | `acct:<username>` | `/users/acct:<username>/...` (frontend `encodeURIComponent`) | **ngày thật giờ VN** | lưu lâu dài, **không TTL** |

Persona của tài khoản demo: `demo_an`→`vanphong`, `demo_binh`→`sinhvien`, `demo_chi`→`freelancer`.
Mật khẩu chung tài khoản demo: `momchi2026`. Tài khoản demo **không lưu trong store**: là hằng trong code
(hash mật khẩu tính sẵn hoặc so sánh hằng thời gian); không đổi mật khẩu được.

Hồ sơ `u_...` (POST /api/profiles, khách) giữ nguyên ở backend để không phá test, frontend thôi dùng.

## 2. Backend

### 2.1 Tài khoản & phiên đăng nhập — `backend/app/auth.py` (mới)
- `Account` (pydantic, đặt trong `models.py`):
  `username: str` (chuẩn hóa chữ thường), `display_name: str` (1–40 ký tự, mặc định = username),
  `password_hash: str` (dạng `scrypt$<n>$<r>$<p>$<salt_b64>$<hash_b64>`), `created_at: datetime`,
  `profile: ProfileSpec | None = None`, `history_end: date | None = None`,
  `failed_logins: int = 0`, `locked_until: datetime | None = None`.
- Tên đăng nhập: `^[a-z0-9_.]{3,24}$` sau khi `strip().lower()`; cấm tiền tố `demo_` (dành cho demo).
  Mật khẩu: 8–128 ký tự.
- Băm: `hashlib.scrypt(n=2**14, r=8, p=1, dklen=32)`, salt 16 byte `secrets.token_bytes`; so sánh
  `hmac.compare_digest`. Không thêm thư viện.
- Khóa tạm: sai mật khẩu 10 lần liên tiếp → `locked_until = now + 10 phút`, trả 429
  "Bạn nhập sai nhiều lần, thử lại sau 10 phút nha." Đăng nhập đúng thì reset bộ đếm.
  Sai tên đăng nhập hoặc mật khẩu đều trả cùng một câu 401 "Tên đăng nhập hoặc mật khẩu chưa đúng."
- Token: `secrets.token_urlsafe(32)`; store lưu **sha256(token)** → `AuthSession {token_hash, username,
  created_at, expires_at = +30 ngày}`. Token gửi qua header `Authorization: Bearer <token>`.
  Không cookie, không secret mới trong template.

### 2.2 Store (`store/base.py`, `memory.py`, `dynamo.py`)
Thêm abstract method:
- `create_account(account) -> None` — ValueError nếu username đã có (Dynamo: `ConditionExpression
  attribute_not_exists(pk)`; Memory: kiểm tra dict).
- `get_account(username) -> Account | None`, `save_account(account) -> None` (ghi đè).
- `save_auth_session(s)`, `get_auth_session(token_hash) -> AuthSession | None` (hết hạn → None),
  `delete_auth_session(token_hash)`.

Dynamo: account `pk="account#<username>", sk="profile"` (không TTL); phiên `pk="auth#<token_hash>",
sk="session"`, `ttl = expires_at`. Dữ liệu của `user_id` bắt đầu bằng `acct:` **không gắn `ttl`**
(sửa `_put`/các chỗ ghi `ttl`); khách/demo giữ TTL như cũ.

Lịch sử giao dịch: thay `persona_transactions(persona_of(uid))` trong `Store.get_transactions` bằng
`self.history(uid)`:
- `acct:<u>` → account.profile None → `[]`; có profile → `synth.account_history(profile, history_end)`
  (cache theo `(encode_profile_id(profile), history_end)`), id giao dịch tiền tố `h-`.
- còn lại → như cũ.
Tương tự cho số dư ban đầu (`initial_state`: account → `profile.balance` hoặc 0) và
`clock_range`/`planner/approve.py:226`. Gom vào **một** chỗ (ví dụ `app/identity.py` hoặc method của
Store) thay vì rải `persona_of`. Mọi chỗ đọc persona cho fixture / rescue_scenario (`routes._persona_of`,
`_fixture`, `_scenario_date`, `_load_scenario`, `_plan_for_simulation`) phải trả "không có" cho
`acct:` (không crash, không 500). Lịch sử rỗng không được làm crash (`clock_range` dùng `min()`).

### 2.3 synth: lịch sử neo theo ngày

> **Đã đổi (2/12/2026):** tài khoản thật dùng `_fill_declared` thay `_fill_profile`: chỉ thu nhập,
> tiền nhà, khoản đăng ký (có sẵn + tự thêm), chi mỗi ngày chia theo danh mục (tên chung "Ăn uống",
> "Đi lại"…, `raw_desc` "Ước tính từ câu trả lời", danh mục gắn sẵn), không hóa đơn điện, không
> Hasaki / sửa xe. API ẩn nền này (`synth.is_baseline`): `GET /transactions` không trả, `GET
> /analysis?observed=1` bỏ ra; planner nhận `declared=True` để câu chữ nói "Theo câu trả lời"
> thay vì "N tháng qua". `/start` xong vào thẳng `/plan`. Phần dưới là thiết kế cũ.

`account_history(spec, end: date) -> list[Transaction]`: sinh như `custom_persona` nhưng khoảng thời
gian = 6 tháng trọn trước tháng của `end` + các ngày 1..`end` của tháng `end`. Builder nhận
`start/end/months` thay vì hằng module; hai ngày cố định (Hasaki 12/5, sửa xe 12/9) thành độ lệch tương
đối. **Dữ liệu 3 persona phải sinh lại y hệt từng byte** (`cd backend && uv run python
../scripts/gen_synthetic.py` rồi `git status backend/data` sạch) và `custom_persona(u_...)` giữ nguyên.

### 2.4 Xác thực request — sửa `current_user` / `resolve_user_id`
- Đường dẫn `acct:<u>`: bắt buộc Bearer token hợp lệ của **đúng** `<u>` → user_id `acct:<u>`.
  Thiếu/hết hạn token → 401 "Phiên đăng nhập đã hết, bạn đăng nhập lại nha."; token của người khác → 403.
- Đường dẫn persona (khách/demo): như cũ, không cần token.
- Header `X-Demo-Session` bị bỏ qua với `acct:`.

### 2.5 Endpoint mới (`/api/auth/...`, có thể đặt trong `api/auth_routes.py`)
- `POST /auth/signup {username, password, display_name?}` → 201 `AuthResult {token, account: AccountView}`;
  409 "Tên đăng nhập này đã có người dùng"; 422 sai định dạng (câu tiếng Việt).
- `POST /auth/login {username, password}` → 200 `AuthResult`. `demo_*` + mật khẩu demo → token kiểu demo.
- `POST /auth/logout` (Bearer) → 204, xóa phiên.
- `GET /auth/me` (Bearer) → `AccountView`.
- `PUT /auth/me/profile` (Bearer, chỉ tài khoản thật) body `ProfileSpec` → `AccountView`. Gán profile
  (seed ngẫu nhiên phía server), `history_end = hôm nay VN − 1 ngày`, rồi **đặt lại** dữ liệu của
  `acct:<u>` (reset store + state mới: ví = `profile.balance`, today = hôm nay VN). 409 nếu kế hoạch đã
  duyệt ("Bạn đã có kế hoạch. Muốn làm lại thì vào Bắt đầu lại nha.").
- `AccountView {username, display_name, kind: "real"|"demo", persona: str|None, has_profile: bool,
  user_id: str}` — `user_id` là id frontend dùng cho `/users/{id}` (`acct:<u>` hoặc persona).
  Không bao giờ trả `password_hash`.

### 2.6 Ngày thật cho tài khoản thật
- `today_vn() = datetime.now(VN_TZ).date()` (một hàm dùng chung, test monkeypatch được).
- `UserState` thêm `last_run: date | None = None` (ngày cuối engine đã chạy trọn).
- `load_state` với `acct:`: nếu `state.today < today_vn()` thì **bù ngày** rồi đặt `today = today_vn()`:
  nếu `plan_approved`, chạy `engine.run_day(state, d, [], phase="all", seen=..., sales=..., history=...)`
  cho từng ngày `d` từ `max(state.today, today_vn() − 7)` tới `today_vn() − 1` (tối đa 7 ngày; ngày cũ
  hơn bỏ qua), lưu actions/proposals như `/tick`, `seen` cộng dồn. Không làm hai lần (idempotent theo
  `seen`). Tổng tiền không đổi khi bù ngày (chỉ chuyển giữa ví/Quỹ).
- `POST /clock` với `acct:` → 403 "Tài khoản thật đi theo ngày thật nha." `/tick` giữ (chỉ chạy hôm nay).
- `POST /reset` với `acct:` → xóa dữ liệu phiên, **giữ account + profile**, state mới theo profile
  (ví = profile.balance, today = hôm nay VN). Frontend gọi là "Bắt đầu lại".

### 2.7 Tự ghi giao dịch — `POST /users/{id}/transactions` (mọi loại người dùng)
Body `ManualTransaction {direction: "in"|"out", amount: int > 0 (≤ 1 tỷ), merchant: str 1–60,
note: str ≤ 120 = "", category: Category | None, fund_id: str | None (chỉ "out"), cash: bool = False}`.
Ngày = `state.today`; id `m-<uuid hex 12>`.
- **out, không cash**: `Transaction(channel=CONFIRM, raw_desc=note or merchant, category)` → đi qua
  `_route_and_apply` (thêm tham số `chosen_fund=fund_id`, `process_payment` đã có hook). Trả `RouteResult`.
  `fund_id` không tồn tại / bị khóa AI / là Quỹ dự phòng → 422.
- **out, cash**: chỉ ghi, không trừ tiền (giống tool `log_cash_expense` của chat: gắn Quỹ để thống kê).
- **in**: ví += amount, ghi giao dịch; nếu `plan_approved` thì áp quy tắc khi có tiền về
  (`repay_first`, `on_income_split`) qua cổng quyền như engine (dùng `run_day(state, today, [tx],
  phase=None-like)` — cần thêm phase `"none"` hoặc hàm `apply_income`), lưu actions/proposals.
  Bất biến: tổng (ví + Quỹ) sau = trước + amount.
  Trả `RouteResult` (status "applied", `transaction`, `state`, `message` tiếng Việt như
  "Đã ghi +5.000.000 đ vào ví, Momchi chia vào 3 Quỹ theo quy tắc." hoặc "…chờ bạn duyệt trong Lời dặn.")
  — nếu `RouteResult` không chứa được nhiều action, thêm field `actions: list[ActionLog] = []`.

### 2.8 Test backend bắt buộc (`tests/test_accounts.py`, `tests/test_manual_transactions.py`)
- Đăng ký/đăng nhập/đăng xuất/me; tên trùng (kể cả khác hoa thường) 409; `demo_` cấm đăng ký;
  sai mật khẩu 401 cùng câu; khóa sau 10 lần 429; token hết hạn 401; token người A gọi `/users/acct:B` 403;
  không có `password_hash` trong mọi response; MemoryStore **và** DynamoStore (moto, như test_core_state).
- Demo login: `demo_binh` → AccountView persona `sinhvien`, user_id `sinhvien`.
- PUT profile → lịch sử kết thúc đúng hôm qua; state ví = balance; 409 sau khi duyệt kế hoạch.
- Luồng đầy đủ tài khoản thật: signup → profile → analysis → plan → simulate → approve (bảo toàn tiền)
  → ghi chi (trừ đúng Quỹ, tổng giảm đúng amount) → ghi thu (tổng tăng đúng amount, quy tắc chia chạy)
  → ghi tiền mặt (tổng không đổi) → rescue chạy được.
- Bù ngày: monkeypatch `today_vn` tiến 3 ngày → daily_allowance chạy đúng 3 lần, tổng không đổi; gọi
  lại không chạy thêm; tiến 30 ngày → chỉ bù 7.
- Dynamo: item của `acct:` không có `ttl`; item khách vẫn có.
- `/clock` 403 với tài khoản thật; khách vẫn đổi được.
- Toàn bộ test cũ vẫn xanh.

## 3. Frontend

### 3.1 Trạng thái đăng nhập — `src/lib/auth.ts` (mới, hàm thuần + storage tiêm được như `session.ts`)
localStorage `momchi:auth` = `{token, account: AccountView}`. `getAuth()`, `setAuth()`, `clearAuth()`.
`signOut()`: gọi `api.logout()` (bỏ qua lỗi), xóa `momchi:auth`, `momchi:user`, các khóa
`momchi:activity:<user>:*`, `momchi:onboarding:<user>`, `momchi:plan-draft:<user>` (session), reset
cache persona trong MobileShell và cache userState (`userState.ts`), về `/`.
- `api.ts` `request()`: có token thì gửi `Authorization: Bearer`. Gặp 401 trên đường dẫn `/users/acct:`
  hoặc `/auth/me` → `clearAuth()` + chuyển về `/?expired=1`.
- Thêm `api.signup`, `api.login`, `api.logout`, `api.me`, `api.setProfile(spec)`,
  `api.recordTransaction(userId, body)`.
- `getCurrentUser()` vẫn là id dùng cho `/users/{id}`: tài khoản thật = `account.user_id` (`acct:<u>`).

### 3.2 Màn hình
- `/` **Đăng nhập** (`pages/Login.tsx` viết lại):
  - Ô tên đăng nhập + mật khẩu (có nút hiện/ẩn mật khẩu), nút chính "Đăng nhập".
  - Link "Chưa có tài khoản? Tạo tài khoản" → `/signup`.
  - Khối "Dùng thử không cần đăng ký" với 3 thẻ hồ sơ như hiện tại (giữ `TRY_FIRST`, tint), kèm dòng nhỏ:
    "Hoặc đăng nhập tài khoản demo: demo_an · demo_binh · demo_chi, mật khẩu momchi2026."
  - `?expired=1` → thông báo "Phiên đăng nhập đã hết, bạn đăng nhập lại nha."
  - Đã đăng nhập (token còn) → chuyển thẳng vào app.
  - Bỏ card "Tạo hồ sơ của bạn" ẩn danh và khóa `momchi:custom`.
- `/signup` **Tạo tài khoản** (mới):
  - Ô "Tên gọi" (Momchi gọi bạn là gì), "Tên đăng nhập", "Mật khẩu", "Nhập lại mật khẩu".
  - Kiểm tra ngay dưới ô theo đúng luật backend.
  - Nút chính "Tạo tài khoản" → `/start`.
- `/start` **Kể Momchi nghe về bạn** (mới, cần đăng nhập tài khoản thật):
  - Dùng lại `CreateProfile` với props mới: `submit(spec) => Promise<void>`, nhãn nút "Bắt đầu", bỏ nút "Để sau".
  - Câu chân trang: "Momchi dựng 6 tháng chi tiêu giả lập giống bạn làm điểm xuất phát. Từ hôm nay bạn tự
    ghi khoản chi, khoản thu thật, Momchi học dần."
  - Xong → `/insights`.
- **Guard** (`App.tsx`):
  - Tài khoản thật chưa có profile → `/start`.
  - Id `acct:` mà không có token → `/`.
  - Khách như cũ.
- **Shell** (`MobileShell.tsx`):
  - Hàng tài khoản: tài khoản thật hiện `display_name` + `@username`; có "Đăng xuất" ở cả sidebar và
    sheet trên điện thoại.
  - Khách/demo hiện tên hồ sơ, kèm "Đổi hồ sơ" (về `/`, xóa user) và "Tạo tài khoản" (`/signup`).
  - `DemoBar` (đồng hồ, "Về ngày demo", "Đặt lại demo") **chỉ** cho khách/demo.
  - Tài khoản thật: hiện "Hôm nay: <ngày thật>", `PauseButton`, và "Bắt đầu lại" (xác nhận 2 bước → `api.reset` → `/start`).
  - Disclaimer cho tài khoản thật: "Momchi chưa kết nối ví MoMo thật: số dư và Quỹ ở đây là sổ theo dõi
    bạn tự ghi. Bản mô phỏng — không phải sản phẩm chính thức của MoMo."
- **Ẩn các nút nhảy ngày với tài khoản thật**: `Rescue.tsx` (tình huống mẫu, "Về ngày demo"),
  `DemoBar`. Nút `onReset` khi gặp 409 ở `ApproveStep`/`Simulate` đổi nhãn thành "Bắt đầu lại".
- **Ghi giao dịch** (`components/home/RecordTransaction.tsx`, mới):
  - Nút phụ "Ghi giao dịch" trên Tổng quan, mở form tại chỗ.
  - Trường: Chi / Thu (segmented); Số tiền (cùng kiểu ô tiền của CreateProfile); "Chi cho" / "Nhận từ" (merchant); Ghi chú (tùy chọn).
  - Với Chi: Quỹ ("Momchi tự chọn" mặc định + danh sách Quỹ chi tiêu) và checkbox "Trả bằng tiền mặt".
  - Nút chính trong form "Ghi lại".
  - Kết quả khoản chi dùng lại `PaymentResult` của `TryPayment`; khoản thu hiện `message`. Sau đó `refreshState`.
  - Tài khoản thật: thay `TryPayment` (thanh toán mẫu) bằng khối này. Khách/demo: có cả hai.
- `main.tsx` deep link `?as=` chỉ nhận 3 persona (bỏ `u_`).
- Câu chữ: tiếng Việt thân thiện, không emoji, mỗi màn một nút chính hồng, ô cao 44px, chạy ở 375px,
  dùng token/class có sẵn. Tách hằng `FIELD` của CreateProfile ra dùng chung (vd `src/components/ui/fields.ts`).

### 3.3 Test frontend bắt buộc (vitest, môi trường node, hàm thuần + `renderToStaticMarkup`)
- `lib/auth.ts`: get/set/clear; `signOut` xóa đúng các khóa (storage tiêm vào).
- Hàm kiểm tra form đăng ký/đăng nhập (tên, mật khẩu, nhập lại khớp).
- `api.request` gắn Bearer khi có token, không gắn khi không có; 401 trên `acct:` gọi clearAuth (mock fetch).
- RecordTransaction: hàm dựng body (chi/thu/tiền mặt/Quỹ chọn tay), kiểm tra số tiền.
- Render tĩnh Login (có khối dùng thử + form), Signup.
- Test cũ vẫn xanh.

## 4. Tài liệu
README "Link dùng thử / Tài khoản thử": tài khoản demo + cách tạo tài khoản. CLAUDE.md mục Dữ liệu
demo: ba loại người dùng. `.kiro/steering/structure.md` thêm endpoint `/auth/*`, `/transactions`.
