"""Một chỗ duy nhất trả lời "user_id này là ai" (spec accounts §1–2.2).

Ba loại user_id nội bộ:
- khách / tài khoản demo: "<persona>" hoặc "<persona>:<session>" (đồng hồ demo, TTL 30 ngày);
- tài khoản thật: "acct:<username>" (ngày thật giờ VN, lưu lâu dài).

Lịch sử giao dịch / số dư ban đầu đọc qua `Store.history` / `Store.starting_balance` (store biết
tài khoản); fixture, tình huống "Cần tiền gấp" mẫu… chỉ có với persona → `persona_id()` trả None
cho tài khoản thật.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

VN_TZ = timezone(timedelta(hours=7))
ACCOUNT_PREFIX = "acct:"
DEMO_PREFIX = "demo_"
# Tài khoản demo → persona (không lưu trong store, mật khẩu chung DEMO_PASSWORD).
DEMO_ACCOUNTS = {"demo_an": "vanphong", "demo_binh": "sinhvien", "demo_chi": "freelancer"}
DEMO_NAMES = {"demo_an": "An", "demo_binh": "Bình", "demo_chi": "Chi"}
DEMO_PASSWORD = "momchi2026"  # mật khẩu demo công khai (README)
CATCH_UP_DAYS = 7  # tài khoản thật: mở app sau nhiều ngày thì bù tối đa 7 ngày gần nhất


def today_vn() -> date:
    """Ngày thật theo giờ Việt Nam ("hôm nay" của tài khoản thật). Test monkeypatch hàm này."""
    return datetime.now(VN_TZ).date()


def is_account(user_id: str) -> bool:
    return user_id.startswith(ACCOUNT_PREFIX)


def account_user_id(username: str) -> str:
    return f"{ACCOUNT_PREFIX}{username}"


def username_of(user_id: str) -> str:
    """"acct:an" → "an". ValueError nếu không phải tài khoản thật."""
    if not is_account(user_id):
        raise ValueError(user_id)
    return user_id[len(ACCOUNT_PREFIX):]


def persona_id(user_id: str) -> str | None:
    """Persona của khách / demo ("sinhvien:abc" → "sinhvien"); None với tài khoản thật."""
    if is_account(user_id):
        return None
    return user_id.split(":", 1)[0]
