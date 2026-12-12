"""Store in-memory cho dev local và test. Cùng interface với store/dynamo.py (xem store/base.py).

Lưu bản sao (model_copy deep) để code gọi store không vô tình sửa dữ liệu đã lưu.
"""

from __future__ import annotations

import threading
from datetime import UTC, date, datetime

from app.models import (
    Account,
    ActionLog,
    AuthSession,
    ChatMessage,
    FamilyRecord,
    ProfileSpec,
    Proposal,
    Transaction,
    UserState,
)
from app.store.base import FamilyConflict, Store
from app.store.personas import PERSONA_DIR

__all__ = ["PERSONA_DIR", "MemoryStore"]


class MemoryStore(Store):
    def __init__(self) -> None:
        self.states: dict[str, UserState] = {}
        self.transactions: dict[str, list[Transaction]] = {}
        self.proposals: dict[str, dict[str, Proposal]] = {}  # dict giữ thứ tự chèn
        self.actions: dict[str, dict[str, ActionLog]] = {}
        self.chats: dict[str, list[ChatMessage]] = {}
        self.usage: dict[str, dict[date, int]] = {}
        self.accounts: dict[str, Account] = {}
        self.auth_sessions: dict[str, AuthSession] = {}
        self.families: dict[str, FamilyRecord] = {}
        self.family_links: dict[str, str] = {}
        self._family_lock = threading.Lock()
        # FastAPI chạy route sync trong threadpool: khóa cho các thao tác đọc-sửa-ghi tài khoản.
        self._account_lock = threading.Lock()

    def get_state(self, user_id: str) -> UserState | None:
        state = self.states.get(user_id)
        return state.model_copy(deep=True) if state else None

    def save_state(self, state: UserState) -> None:
        self.states[state.user_id] = state.model_copy(deep=True)

    def list_appended_transactions(self, user_id: str) -> list[Transaction]:
        return [t.model_copy() for t in self.transactions.get(user_id, [])]

    def _put_transaction(self, user_id: str, tx: Transaction) -> None:
        self.transactions.setdefault(user_id, []).append(tx.model_copy())

    def _replace_transaction(self, user_id: str, tx: Transaction) -> None:
        items = self.transactions.get(user_id, [])
        self.transactions[user_id] = [tx.model_copy() if t.id == tx.id else t for t in items]

    def list_proposals(self, user_id: str) -> list[Proposal]:
        return [p.model_copy(deep=True) for p in self.proposals.get(user_id, {}).values()]

    def save_proposal(self, user_id: str, proposal: Proposal) -> None:
        self.proposals.setdefault(user_id, {})[proposal.id] = proposal.model_copy(deep=True)

    def list_actions(self, user_id: str) -> list[ActionLog]:
        items = self.actions.get(user_id, {}).values()
        return sorted((a.model_copy() for a in items), key=lambda a: a.at)

    def append_action(self, user_id: str, action: ActionLog) -> None:
        self.actions.setdefault(user_id, {})[action.id] = action.model_copy()

    def list_chat(self, user_id: str) -> list[ChatMessage]:
        return [m.model_copy(deep=True) for m in self.chats.get(user_id, [])]

    def append_chat(self, user_id: str, message: ChatMessage) -> None:
        self.chats.setdefault(user_id, []).append(message.model_copy(deep=True))

    def llm_calls(self, user_id: str, day: date) -> int:
        return self.usage.get(user_id, {}).get(day, 0)

    def add_llm_calls(self, user_id: str, day: date, n: int) -> None:
        days = self.usage.setdefault(user_id, {})
        days[day] = days.get(day, 0) + n

    def create_account(self, account: Account) -> None:
        with self._account_lock:
            if account.username in self.accounts:
                raise ValueError(f"Tài khoản {account.username} đã có")
            self.accounts[account.username] = account.model_copy(deep=True)

    def list_account_usernames(self) -> list[str]:
        with self._account_lock:
            return sorted(self.accounts)

    def get_account(self, username: str) -> Account | None:
        with self._account_lock:
            account = self.accounts.get(username)
            return account.model_copy(deep=True) if account else None

    def save_account(self, account: Account) -> None:
        with self._account_lock:
            self.accounts[account.username] = account.model_copy(deep=True)

    def set_account_profile(self, username: str, profile: ProfileSpec | None,
                            history_end: date | None) -> None:
        with self._account_lock:
            account = self.accounts.get(username)
            if account is not None:
                account.profile = profile.model_copy(deep=True) if profile else None
                account.history_end = history_end

    def add_failed_login(self, username: str, max_failed: int, lock_until: datetime) -> bool:
        with self._account_lock:
            account = self.accounts.get(username)
            if account is None:
                return False
            account.failed_logins += 1
            if account.failed_logins < max_failed:
                return False
            account.failed_logins = 0
            account.locked_until = lock_until
            return True

    def clear_failed_logins(self, username: str) -> None:
        with self._account_lock:
            account = self.accounts.get(username)
            if account is not None:
                account.failed_logins = 0
                account.locked_until = None

    def save_auth_session(self, session: AuthSession) -> None:
        self.auth_sessions[session.token_hash] = session.model_copy()

    def get_auth_session(self, token_hash: str) -> AuthSession | None:
        session = self.auth_sessions.get(token_hash)
        if session is None or session.expires_at <= datetime.now(UTC):
            return None
        return session.model_copy()

    def delete_auth_session(self, token_hash: str) -> None:
        self.auth_sessions.pop(token_hash, None)

    def get_family(self, owner: str) -> FamilyRecord | None:
        record = self.families.get(owner)
        return record.model_copy(deep=True) if record else None

    def put_family(self, record: FamilyRecord, expected_version: int) -> None:
        with self._family_lock:
            current = self.families.get(record.owner)
            if (current.version if current else 0) != expected_version:
                raise FamilyConflict(record.owner)
            self.families[record.owner] = record.model_copy(deep=True)

    def get_family_link(self, key: str) -> str | None:
        return self.family_links.get(key)

    def set_family_link(self, key: str, owner: str | None) -> None:
        if owner is None:
            self.family_links.pop(key, None)
        else:
            self.family_links[key] = owner

    def reset(self, user_id: str) -> None:
        # Không xóa `usage`: đặt lại demo không được reset giới hạn lượt gọi LLM.
        for bucket in (self.states, self.transactions, self.proposals, self.actions, self.chats):
            bucket.pop(user_id, None)
