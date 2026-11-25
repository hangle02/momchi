"""Trạng thái người dùng demo và đồng hồ demo (spec core-state).

- Mỗi hồ sơ demo (persona) có nhiều "phiên": user_id nội bộ = "<persona>:<session>", session
  lấy từ header X-Demo-Session (FE sinh UUID, lưu localStorage). Nhờ vậy nhiều giám khảo dùng
  cùng hồ sơ không đè dữ liệu của nhau. Không có header thì dùng phiên mặc định "<persona>".
- Trạng thái ban đầu: chưa có Quỹ, toàn bộ `starting_balance` nằm ở ví, "hôm nay" = DEMO_TODAY,
  chưa duyệt kế hoạch. plan/approve (spec planner) mới chia tiền vào các Quỹ.
- Đổi "hôm nay" chỉ đổi ngày, không chạy quy tắc và không đổi số dư (không tạo/mất tiền).
"""

from __future__ import annotations

import re
from datetime import date, timedelta

from app.config import get_settings
from app.models import UserState
from app.store.base import Store, persona_of
from app.store.personas import persona_exists, persona_transactions, starting_balance

SESSION_RE = re.compile(r"^[A-Za-z0-9-]{1,64}$")
MAX_DAYS_AHEAD = 366  # đồng hồ demo không được đi quá 1 năm sau DEMO_TODAY


class InvalidSession(ValueError):
    pass


def resolve_user_id(path_id: str, session: str | None) -> str:
    """Ghép id nội bộ từ path + header.

    - path "sinhvien" + header "abc" → "sinhvien:abc"
    - path "sinhvien:abc" (đã có phiên) → giữ nguyên; header (nếu có) phải trùng
    - path "sinhvien", không header → "sinhvien" (phiên mặc định, dùng cho curl/test)
    KeyError nếu persona không tồn tại; InvalidSession nếu phiên sai định dạng.
    """
    persona, _, path_session = path_id.partition(":")
    if not persona_exists(persona):
        raise KeyError(persona)
    session = session.strip() if session else None
    if path_session and session and path_session != session:
        raise InvalidSession("Phiên trong đường dẫn khác header X-Demo-Session")
    session = path_session or session
    if session is None:
        return persona
    if not SESSION_RE.match(session):
        raise InvalidSession("X-Demo-Session chỉ gồm chữ, số, dấu '-' (tối đa 64 ký tự)")
    return f"{persona}:{session}"


def initial_state(user_id: str, today: date | None = None) -> UserState:
    persona = persona_of(user_id)
    return UserState(
        user_id=user_id,
        today=today or get_settings().demo_today,
        funds=[],
        wallet_balance=starting_balance(persona),
        rules=[],
        plan_approved=False,
    )


def load_state(store: Store, user_id: str) -> UserState:
    """Trạng thái hiện tại; lần đầu thì tạo trạng thái ban đầu và lưu lại."""
    state = store.get_state(user_id)
    if state is None:
        state = initial_state(user_id)
        store.save_state(state)
    return state


def reset_state(store: Store, user_id: str) -> UserState:
    store.reset(user_id)
    state = initial_state(user_id)
    store.save_state(state)
    return state


def clock_range(user_id: str) -> tuple[date, date]:
    """Khoảng ngày hợp lệ cho đồng hồ demo: từ ngày đầu lịch sử persona đến DEMO_TODAY + 1 năm."""
    history = persona_transactions(persona_of(user_id))
    first = min(t.date for t in history)
    return first, get_settings().demo_today + timedelta(days=MAX_DAYS_AHEAD)


def set_clock(store: Store, user_id: str, today: date) -> UserState:
    """Đổi "hôm nay" của user. ValueError nếu ngoài clock_range."""
    lo, hi = clock_range(user_id)
    if not lo <= today <= hi:
        raise ValueError(f"Ngày phải trong khoảng {lo.isoformat()} … {hi.isoformat()}")
    state = load_state(store, user_id).model_copy(update={"today": today})
    store.save_state(state)
    return state
