"""Lịch chạy hằng ngày: Momchi tự chạy quy tắc cho mọi tài khoản thật, không cần người dùng mở app.

AWS: EventBridge gọi `handler` lúc 21:00 giờ Việt Nam (infra/template.yaml, `DailyFunction`).
Local: `cd backend && STORE_BACKEND=file uv run python -m app.jobs`.

Mỗi tài khoản thật đã duyệt kế hoạch:
1. `load_state` → `catch_up`: chạy bù trọn từng ngày đã lỡ (tối đa 7 ngày), "hôm nay" = ngày thật.
2. `run_rules_today(phase="all")`: chạy trọn quy tắc của hôm nay (sáng + tối) như POST /tick.

An toàn khi chạy lại: id việc / Lời dặn theo ngày + quy tắc nằm trong `seen`, nên chạy 2 lần trong
ngày (hoặc người dùng vừa mở app) không làm trùng. Bảo toàn tiền: engine chỉ chuyển giữa ví và Quỹ.
Không gọi AI (chi phí ~0). Một tài khoản lỗi không chặn các tài khoản khác.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime

from app import identity
from app.agent.proposals import snoozed_keys
from app.analyzer.patterns import load_sale_calendar
from app.models import ProposalStatus, TickResult, UserState
from app.rules.engine import tick as run_tick
from app.state import expire_bill_proposals, load_state, upcoming_incomes
from app.store import Store, get_store

log = logging.getLogger(__name__)


def run_rules_today(store: Store, uid: str, state: UserState, phase: str,
                    now: datetime) -> TickResult:
    """Chạy quy tắc cho `state.today` theo quyền của Momchi, lưu việc đã làm / Lời dặn.
    Dùng chung cho POST /tick và lịch chạy hằng ngày."""
    actions = store.list_actions(uid)
    proposals = store.list_proposals(uid)
    # Lời dặn đã hết hạn không chặn việc nhắc lại; Lời dặn vừa bị bỏ qua thì không hỏi lại trong
    # hạn snooze.
    seen = ({a.id for a in actions}
            | {p.id for p in proposals if p.status != ProposalStatus.EXPIRED}
            | snoozed_keys(proposals, state.today, state.autonomy.snooze_days))
    history = [t for t in store.get_transactions(uid) if t.date <= state.today]
    pending = [p for p in proposals if p.status == ProposalStatus.PENDING]
    incomes = upcoming_incomes(history, state.today) if phase in ("evening", "all") else []
    res = run_tick(state, now, seen=seen, sales=load_sale_calendar(), phase=phase,
                   history=history, pending=pending, incomes=incomes)
    store.save_state(res.state)
    for a in res.actions:
        store.append_action(uid, a)
    for p in res.proposals:
        store.save_proposal(uid, p)
    expire_bill_proposals(store, uid, res.bill_active, state.today)
    return TickResult(state=res.state, actions=res.actions, proposals=res.proposals,
                      events=res.events)


@dataclass
class DailyReport:
    accounts: int = 0  # tài khoản thật tìm thấy
    ran: int = 0  # đã duyệt kế hoạch và chạy xong
    actions: int = 0  # việc Momchi đã làm (cả ngày bù)
    proposals: int = 0  # Lời dặn mới
    errors: list[str] = field(default_factory=list)  # "username: lỗi"


def run_daily(store: Store | None = None, now: datetime | None = None) -> DailyReport:
    """Chạy một lượt cho mọi tài khoản thật. `now` (giờ VN) để test; mặc định giờ thật."""
    store = store or get_store()
    report = DailyReport()
    for username in store.list_account_usernames():
        report.accounts += 1
        uid = identity.account_user_id(username)
        try:
            before_a = len(store.list_actions(uid))
            before_p = len(store.list_proposals(uid))
            state = load_state(store, uid)  # chạy bù ngày đã lỡ, today = ngày thật
            if not state.plan_approved:
                continue
            at = now or datetime.now(identity.VN_TZ)
            run_rules_today(store, uid, state, "all",
                            datetime.combine(state.today, at.timetz()))
            report.ran += 1
            report.actions += len(store.list_actions(uid)) - before_a
            report.proposals += len(store.list_proposals(uid)) - before_p
        except Exception as exc:  # noqa: BLE001 — một tài khoản lỗi không chặn tài khoản khác
            log.exception("daily run lỗi với %s", username)
            report.errors.append(f"{username}: {exc}")
    log.info("daily run: %s", report)
    return report


def handler(event: dict, context: object) -> dict:
    """Lambda (EventBridge Schedule)."""
    r = run_daily()
    return {"accounts": r.accounts, "ran": r.ran, "actions": r.actions,
            "proposals": r.proposals, "errors": r.errors}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(handler({}, None))
