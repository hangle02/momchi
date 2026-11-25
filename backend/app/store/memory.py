"""Store in-memory cho dev local và test. Cùng interface với store/dynamo.py (xem store/base.py).

Lưu bản sao (model_copy deep) để code gọi store không vô tình sửa dữ liệu đã lưu.
"""

from __future__ import annotations

from datetime import date

from app.models import ActionLog, ChatMessage, Proposal, Transaction, UserState
from app.store.base import Store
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

    def reset(self, user_id: str) -> None:
        # Không xóa `usage`: đặt lại demo không được reset giới hạn lượt gọi LLM.
        for bucket in (self.states, self.transactions, self.proposals, self.actions, self.chats):
            bucket.pop(user_id, None)
