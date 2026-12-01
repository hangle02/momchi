"""Trạng thái người dùng demo và đồng hồ demo (spec core-state).

- Mỗi hồ sơ demo (persona) có nhiều "phiên": user_id nội bộ = "<persona>:<session>", session
  lấy từ header X-Demo-Session (FE sinh UUID, lưu localStorage). Nhờ vậy nhiều giám khảo dùng
  cùng hồ sơ không đè dữ liệu của nhau. Không có header thì dùng phiên mặc định "<persona>".
- Trạng thái ban đầu: chưa có Quỹ, toàn bộ `starting_balance` nằm ở ví, "hôm nay" = DEMO_TODAY,
  chưa duyệt kế hoạch. plan/approve (spec planner) mới chia tiền vào các Quỹ.
- Đổi "hôm nay" chỉ đổi ngày, không chạy quy tắc và không đổi số dư (không tạo/mất tiền).
- Tài khoản thật ("acct:<username>", spec accounts §2.6): "hôm nay" là ngày thật giờ VN, không
  đổi được. Mở app sau vài ngày thì `load_state` bù ngày (chạy engine cho tối đa 7 ngày bị lỡ),
  chỉ chuyển tiền giữa ví và các Quỹ, chạy lại không làm hai lần.
"""

from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta

from app import identity
from app.config import get_settings
from app.models import Proposal, ProposalStatus, Transaction, UserState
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


def initial_state(user_id: str, today: date | None = None,
                  store: Store | None = None) -> UserState:
    """Chưa có Quỹ, toàn bộ tiền ban đầu ở ví. Tài khoản thật: ví = profile.balance (cần
    `store`), "hôm nay" = ngày thật; khách / demo: starting_balance của persona, DEMO_TODAY."""
    if identity.is_account(user_id):
        balance = store.starting_balance(user_id) if store is not None else 0
        default_today = identity.today_vn()
    else:
        balance = (store.starting_balance(user_id) if store is not None
                   else starting_balance(persona_of(user_id)))
        default_today = get_settings().demo_today
    return UserState(
        user_id=user_id,
        today=today or default_today,
        funds=[],
        wallet_balance=balance,
        rules=[],
        plan_approved=False,
    )


def load_state(store: Store, user_id: str) -> UserState:
    """Trạng thái hiện tại; lần đầu thì tạo trạng thái ban đầu và lưu lại. Tài khoản thật: bù các
    ngày đã qua tới hôm nay (catch_up)."""
    state = store.get_state(user_id)
    if state is None:
        state = initial_state(user_id, store=store)
        store.save_state(state)
        return state
    if identity.is_account(user_id):
        state = catch_up(store, state)
    return state


def upcoming_incomes(transactions: list[Transaction], day: date) -> list[tuple[date, int]]:
    """Khoản thu chắc chắn sắp về (ngày, số tiền) theo analyzer, cho engine tính hóa đơn."""
    from app.planner.approve import history_inputs  # tránh vòng import lúc khởi động

    try:
        return history_inputs(transactions, day)[1]
    except Exception:  # noqa: BLE001 — thiếu dự báo chỉ làm engine thận trọng hơn (báo thiếu)
        return []


def pending_proposals(store: Store, user_id: str) -> list[Proposal]:
    return [p for p in store.list_proposals(user_id) if p.status == ProposalStatus.PENDING]


def expire_bill_proposals(store: Store, user_id: str, active: set[str] | None,
                          today: date) -> set[str]:
    """Lời dặn hóa đơn (p-bill-…) đang chờ mà lượt kiểm tra tối nay không còn thấy cần (đủ tiền,
    lương về trước hạn sẽ bù, hóa đơn đã trả, đã qua hạn) → hết hạn, không treo chờ duyệt mãi.
    `active` None = lượt này chưa kiểm tra hóa đơn (VD chỉ chạy buổi sáng): không đổi gì.
    Trả các id vừa hết hạn (để lượt sau có thể nhắc lại nếu lại thiếu)."""
    if active is None:
        return set()
    out = set()
    for p in pending_proposals(store, user_id):
        if p.id.startswith("p-bill-") and p.id not in active:
            store.save_proposal(user_id, p.model_copy(update={
                "status": ProposalStatus.EXPIRED, "decided_on": today}))
            out.add(p.id)
    return out


def catch_up(store: Store, state: UserState) -> UserState:
    """Tài khoản thật: "hôm nay" theo ngày thật. Nếu `state.today` < hôm nay và kế hoạch đã duyệt,
    chạy engine trọn ngày (sáng + tối, không phát lại giao dịch) cho từng ngày từ
    max(state.today, hôm nay − 7) tới hôm qua, lưu việc đã làm / Lời dặn như POST /tick.

    Idempotent: id việc / Lời dặn theo ngày + quy tắc nằm trong `seen` (store), `last_run` bỏ qua
    ngày đã chạy trọn. Bảo toàn tiền: engine chỉ chuyển giữa ví và các Quỹ."""
    from app.agent.proposals import snoozed_keys
    from app.analyzer.patterns import load_sale_calendar  # tránh vòng import lúc khởi động
    from app.rules.engine import run_day
    from app.rules.payment import UNDO_WINDOW

    today = identity.today_vn()
    if state.today >= today:
        return state
    uid = state.user_id
    last_run = state.last_run
    if state.plan_approved:
        start = max(state.today, today - timedelta(days=identity.CATCH_UP_DAYS))
        if last_run is not None and last_run >= start:
            start = last_run + timedelta(days=1)
        proposals = store.list_proposals(uid)
        seen = ({a.id for a in store.list_actions(uid)}
                | {p.id for p in proposals if p.status != ProposalStatus.EXPIRED})
        txs = store.get_transactions(uid)
        sales = load_sale_calendar()
        # Việc bù cho ngày cũ vẫn hoàn tác được 24 giờ tính từ lúc thật sự chạy (lúc mở app),
        # không phải từ 21:00 của ngày đã lỡ (khi đó hạn đã qua).
        undo_until = datetime.combine(today, datetime.now(identity.VN_TZ).timetz()) + UNDO_WINDOW
        day = start
        while day < today:
            history = [t for t in txs if t.date <= day]
            res = run_day(state, day, [], now=datetime.combine(day, time(21, 0), identity.VN_TZ),
                          seen=seen | snoozed_keys(proposals, day, state.autonomy.snooze_days),
                          sales=sales, phase="all", history=history,
                          pending=pending_proposals(store, uid),
                          incomes=upcoming_incomes(history, day))
            for a in res.actions:
                if a.undo_until is not None:
                    a = a.model_copy(update={"undo_until": undo_until})
                store.append_action(uid, a)
            for p in res.proposals:
                store.save_proposal(uid, p)
            seen |= {a.id for a in res.actions} | {p.id for p in res.proposals}
            seen -= expire_bill_proposals(store, uid, res.bill_active, day)
            state = res.state
            last_run = day
            day += timedelta(days=1)
    state = state.model_copy(update={"today": today, "last_run": last_run})
    store.save_state(state)
    return state


def reset_state(store: Store, user_id: str) -> UserState:
    """Xóa dữ liệu phiên, state mới. Tài khoản thật: giữ tài khoản + câu trả lời (ví =
    profile.balance, hôm nay = ngày thật)."""
    store.reset(user_id)
    state = initial_state(user_id, store=store)
    store.save_state(state)
    return state


def clock_range(user_id: str, store: Store | None = None) -> tuple[date, date]:
    """Khoảng ngày hợp lệ cho đồng hồ demo: từ ngày đầu lịch sử persona đến DEMO_TODAY + 1 năm.
    Lịch sử rỗng: bắt đầu từ DEMO_TODAY."""
    demo_today = get_settings().demo_today
    if store is not None:
        history = store.history(user_id)
    else:
        pid = identity.persona_id(user_id)
        history = persona_transactions(pid) if pid else []
    first = min((t.date for t in history), default=demo_today)
    return first, demo_today + timedelta(days=MAX_DAYS_AHEAD)


def set_clock(store: Store, user_id: str, today: date) -> UserState:
    """Đổi "hôm nay" của user. ValueError nếu ngoài clock_range."""
    lo, hi = clock_range(user_id, store)
    if not lo <= today <= hi:
        raise ValueError(f"Ngày phải trong khoảng {lo.isoformat()} … {hi.isoformat()}")
    state = load_state(store, user_id).model_copy(update={"today": today})
    store.save_state(state)
    return state
