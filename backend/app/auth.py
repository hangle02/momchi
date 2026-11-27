"""Tài khoản & phiên đăng nhập (spec accounts §2.1).

- Mật khẩu băm bằng `hashlib.scrypt` (n=2**14, r=8, p=1, 32 byte), salt 16 byte ngẫu nhiên, lưu dạng
  `scrypt$<n>$<r>$<p>$<salt_b64>$<hash_b64>`; so sánh hằng thời gian (`hmac.compare_digest`).
- Token đăng nhập `secrets.token_urlsafe(32)` chỉ trả cho client một lần; store lưu sha256(token),
  hạn 30 ngày. Gửi qua header `Authorization: Bearer <token>`.
- Sai mật khẩu 10 lần liên tiếp → khóa 10 phút (429). Sai tên hay sai mật khẩu cùng một câu 401.
- 3 tài khoản demo (`demo_an`, `demo_binh`, `demo_chi`) là hằng trong code, không lưu store.

Các hàm ở đây raise `AuthError(status, message)`; route đổi thành HTTPException.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
from datetime import UTC, datetime, timedelta

from app import identity
from app.models import Account, AccountView, AuthResult, AuthSession
from app.store.base import Store

SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_LEN = 2**14, 8, 1, 32
USERNAME_RE = re.compile(r"^[a-z0-9_.]{3,24}$")
PASSWORD_MIN, PASSWORD_MAX = 8, 128
DISPLAY_NAME_MAX = 40
MAX_FAILED_LOGINS = 10
LOCK_FOR = timedelta(minutes=10)
SESSION_TTL = timedelta(days=30)

MSG_BAD_LOGIN = "Tên đăng nhập hoặc mật khẩu chưa đúng."
MSG_LOCKED = "Bạn nhập sai nhiều lần, thử lại sau 10 phút nha."
MSG_EXPIRED = "Phiên đăng nhập đã hết, bạn đăng nhập lại nha."
MSG_TAKEN = "Tên đăng nhập này đã có người dùng"
MSG_FORBIDDEN = "Bạn không có quyền xem dữ liệu của tài khoản này."


class AuthError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def now_utc() -> datetime:
    return datetime.now(UTC)


# ---------- mật khẩu ----------


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int, dklen: int) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=dklen,
                          maxmem=128 * r * (n + p + 2) + 1024 * 1024)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = _scrypt(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_LEN)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, n, r, p, salt_b64, hash_b64 = stored.split("$")
        if algo != "scrypt":
            return False
        expected = base64.b64decode(hash_b64)
        got = _scrypt(password, base64.b64decode(salt_b64), int(n), int(r), int(p),
                      len(expected))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got, expected)


# Băm giả cho tên đăng nhập không tồn tại: thời gian trả lời giống sai mật khẩu.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


# ---------- kiểm tra đầu vào ----------


def normalize_username(username: str) -> str:
    return username.strip().lower()


def check_username(username: str) -> str:
    """Tên đã chuẩn hóa. AuthError 422 (câu tiếng Việt) nếu sai luật."""
    name = normalize_username(username)
    if not USERNAME_RE.match(name):
        raise AuthError(422, "Tên đăng nhập dài 3–24 ký tự, chỉ gồm chữ thường không dấu, số, "
                             "dấu chấm hoặc gạch dưới.")
    if name.startswith(identity.DEMO_PREFIX):
        raise AuthError(422, "Tên bắt đầu bằng \"demo_\" dành cho tài khoản demo, bạn chọn tên "
                             "khác nha.")
    return name


def _utf8(password: str) -> bytes | None:
    """Bytes UTF-8 của mật khẩu; None nếu không mã hóa được (VD ký tự surrogate lẻ từ JSON)."""
    try:
        return password.encode("utf-8")
    except UnicodeEncodeError:
        return None


def check_password(password: str) -> None:
    if not PASSWORD_MIN <= len(password) <= PASSWORD_MAX:
        raise AuthError(422, f"Mật khẩu cần từ {PASSWORD_MIN} đến {PASSWORD_MAX} ký tự.")
    if _utf8(password) is None:
        raise AuthError(422, "Mật khẩu có ký tự không hợp lệ, bạn nhập lại giúp Momchi nha.")


def check_display_name(display_name: str | None, username: str) -> str:
    name = (display_name or "").strip() or username
    if len(name) > DISPLAY_NAME_MAX:
        raise AuthError(422, f"Tên gọi tối đa {DISPLAY_NAME_MAX} ký tự.")
    return name


# ---------- xem tài khoản ----------


def account_view(account: Account) -> AccountView:
    return AccountView(username=account.username, display_name=account.display_name,
                       kind="real", persona=None, has_profile=account.profile is not None,
                       user_id=identity.account_user_id(account.username))


def demo_view(username: str) -> AccountView:
    persona = identity.DEMO_ACCOUNTS[username]
    return AccountView(username=username, display_name=identity.DEMO_NAMES[username],
                       kind="demo", persona=persona, has_profile=True, user_id=persona)


def is_demo(username: str) -> bool:
    return username in identity.DEMO_ACCOUNTS


# ---------- phiên đăng nhập ----------


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _new_session(store: Store, username: str) -> str:
    token = secrets.token_urlsafe(32)
    now = now_utc()
    store.save_auth_session(AuthSession(token_hash=token_hash(token), username=username,
                                        created_at=now, expires_at=now + SESSION_TTL))
    return token


def bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    scheme, _, token = authorization.strip().partition(" ")
    token = token.strip()
    return token if scheme.lower() == "bearer" and token else None


def session_for(store: Store, authorization: str | None) -> AuthSession:
    """Phiên còn hạn của header Authorization. AuthError 401 nếu thiếu / sai / hết hạn."""
    token = bearer_token(authorization)
    session = store.get_auth_session(token_hash(token)) if token else None
    if session is None or session.expires_at <= now_utc():
        raise AuthError(401, MSG_EXPIRED)
    return session


def view_for(store: Store, session: AuthSession) -> AccountView:
    if is_demo(session.username):
        return demo_view(session.username)
    account = store.get_account(session.username)
    if account is None:  # tài khoản đã bị xóa
        raise AuthError(401, MSG_EXPIRED)
    return account_view(account)


# ---------- đăng ký / đăng nhập ----------


def signup(store: Store, username: str, password: str,
           display_name: str | None = None) -> AuthResult:
    name = check_username(username)
    check_password(password)
    shown = check_display_name(display_name, name)
    account = Account(username=name, display_name=shown, password_hash=hash_password(password),
                      created_at=now_utc())
    try:
        store.create_account(account)
    except ValueError as exc:
        raise AuthError(409, MSG_TAKEN) from exc
    return AuthResult(token=_new_session(store, name), account=account_view(account))


def login(store: Store, username: str, password: str) -> AuthResult:
    name = normalize_username(username)
    if is_demo(name):
        raw = _utf8(password)
        ok = raw is not None and hmac.compare_digest(raw, identity.DEMO_PASSWORD.encode("utf-8"))
        if not ok:
            raise AuthError(401, MSG_BAD_LOGIN)
        return AuthResult(token=_new_session(store, name), account=demo_view(name))
    account = store.get_account(name) if USERNAME_RE.match(name) else None
    if account is None:
        verify_password(password, _DUMMY_HASH)
        raise AuthError(401, MSG_BAD_LOGIN)
    now = now_utc()
    if account.locked_until is not None and account.locked_until > now:
        raise AuthError(429, MSG_LOCKED)
    if not verify_password(password, account.password_hash):
        # Cộng nguyên tử ở store, chỉ đụng bộ đếm: request song song không mất lượt và không ghi
        # đè hồ sơ vừa lưu bằng bản đọc cũ.
        if store.add_failed_login(name, MAX_FAILED_LOGINS, now + LOCK_FOR):
            raise AuthError(429, MSG_LOCKED)
        raise AuthError(401, MSG_BAD_LOGIN)
    if account.failed_logins or account.locked_until:
        store.clear_failed_logins(name)
        account = account.model_copy(update={"failed_logins": 0, "locked_until": None})
    return AuthResult(token=_new_session(store, name), account=account_view(account))


def logout(store: Store, authorization: str | None) -> None:
    session = session_for(store, authorization)
    store.delete_auth_session(session.token_hash)
