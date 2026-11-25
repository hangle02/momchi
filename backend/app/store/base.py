"""Interface store dùng chung cho memory.py (local, test) và dynamo.py (deploy).

Mọi `user_id` là id nội bộ `<persona>:<session>` (xem app/state.py). Store không tự tạo
trạng thái ban đầu: `get_state` trả None khi user chưa có gì, app/state.py lo phần khởi tạo.
Giao dịch của user = lịch sử persona (file JSON, chỉ đọc) + giao dịch phát sinh trong phiên.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date

from pydantic import BaseModel

from app.models import ActionLog, ChatMessage, Proposal, Transaction, UserState
from app.store.personas import persona_transactions


class LLMUsage(BaseModel):
    """Số lần gọi LLM của một user trong một ngày (giới hạn LLM_DAILY_LIMIT_PER_USER)."""

    day: date
    calls: int = 0


def persona_of(user_id: str) -> str:
    return user_id.split(":", 1)[0]


class Store(ABC):
    # --- trạng thái ---
    @abstractmethod
    def get_state(self, user_id: str) -> UserState | None: ...

    @abstractmethod
    def save_state(self, state: UserState) -> None:
        """Ghi đè trạng thái của `state.user_id`."""

    # --- giao dịch ---
    @abstractmethod
    def list_appended_transactions(self, user_id: str) -> list[Transaction]:
        """Giao dịch phát sinh trong phiên, theo thứ tự ghi."""

    @abstractmethod
    def _put_transaction(self, user_id: str, tx: Transaction) -> None: ...

    def get_transactions(self, user_id: str) -> list[Transaction]:
        """Lịch sử persona + giao dịch phát sinh, sắp theo ngày (ổn định).

        KeyError nếu sai persona.
        """
        history = persona_transactions(persona_of(user_id))
        return sorted([*history, *self.list_appended_transactions(user_id)], key=lambda t: t.date)

    def append_transaction(self, user_id: str, tx: Transaction) -> Transaction:
        """Ghi thêm một giao dịch. ValueError nếu trùng id (kể cả id trong lịch sử persona)."""
        if any(t.id == tx.id for t in self.get_transactions(user_id)):
            raise ValueError(f"Giao dịch {tx.id} đã có")
        self._put_transaction(user_id, tx)
        return tx

    def replace_transaction(self, user_id: str, tx: Transaction) -> None:
        """Ghi đè một giao dịch phát sinh trong phiên (VD bỏ nhãn Quỹ khi hoàn tác).
        KeyError nếu không có (giao dịch lịch sử persona chỉ đọc)."""
        if not any(t.id == tx.id for t in self.list_appended_transactions(user_id)):
            raise KeyError(tx.id)
        self._replace_transaction(user_id, tx)

    @abstractmethod
    def _replace_transaction(self, user_id: str, tx: Transaction) -> None: ...

    # --- Lời dặn ---
    @abstractmethod
    def list_proposals(self, user_id: str) -> list[Proposal]:
        """Theo thứ tự tạo lần đầu."""

    @abstractmethod
    def save_proposal(self, user_id: str, proposal: Proposal) -> None:
        """Thêm mới hoặc ghi đè theo `proposal.id` (VD đổi status khi duyệt)."""

    # --- Nhật ký vun vén ---
    @abstractmethod
    def list_actions(self, user_id: str) -> list[ActionLog]:
        """Theo thứ tự `at` (cũ trước)."""

    @abstractmethod
    def append_action(self, user_id: str, action: ActionLog) -> None:
        """Ghi một việc Momchi đã làm. Trùng `id` thì ghi đè (dùng khi đánh dấu hoàn tác)."""

    # --- Hỏi Momchi ---
    @abstractmethod
    def list_chat(self, user_id: str) -> list[ChatMessage]:
        """Lịch sử chat theo thứ tự ghi."""

    @abstractmethod
    def append_chat(self, user_id: str, message: ChatMessage) -> None: ...

    @abstractmethod
    def llm_calls(self, user_id: str, day: date) -> int:
        """Số lần gọi LLM của user trong ngày `day` (0 nếu chưa có)."""

    @abstractmethod
    def add_llm_calls(self, user_id: str, day: date, n: int) -> None: ...

    # --- phiên demo ---
    @abstractmethod
    def reset(self, user_id: str) -> None:
        """Xóa mọi dữ liệu của user (trạng thái, giao dịch phát sinh, Lời dặn, nhật ký, chat).
        Giữ số lần gọi LLM trong ngày để đặt lại demo không vượt được giới hạn chi phí."""
