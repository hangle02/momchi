"""Interface store dùng chung cho memory.py (local, test) và dynamo.py (deploy).

Mọi `user_id` là id nội bộ `<persona>:<session>` hoặc `acct:<username>` (xem app/identity.py).
Store không tự tạo trạng thái ban đầu: `get_state` trả None khi user chưa có gì, app/state.py lo
phần khởi tạo. Giao dịch của user = lịch sử (`history`: file JSON persona, hoặc lịch sử giả lập
của tài khoản thật sinh từ câu trả lời) + giao dịch phát sinh trong phiên.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date, datetime, timedelta

from pydantic import BaseModel

from app import identity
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
from app.store.personas import persona_transactions
from app.store.personas import starting_balance as persona_starting_balance
from app.store.synth import account_history


class LLMUsage(BaseModel):
    """Số lần gọi LLM của một user trong một ngày (giới hạn LLM_DAILY_LIMIT_PER_USER)."""

    day: date
    calls: int = 0


class FamilyConflict(Exception):
    """Ghi Nhà Mình với version cũ: bên kia vừa ghi trước."""


def persona_of(user_id: str) -> str:
    """Persona của khách / demo. Tài khoản thật không có persona: dùng identity.persona_id."""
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

    # --- lịch sử & điểm xuất phát (một chỗ cho mọi loại user) ---
    def history(self, user_id: str) -> list[Transaction]:
        """Lịch sử chỉ đọc của user (bản sao).

        - tài khoản thật: có lịch sử nhập từ QLTC (`imported_history`) → lịch sử đó; chưa trả lời
          câu hỏi → []; có → lịch sử giả lập 6 tháng kết thúc ở `history_end` (id "h-…");
        - khách / demo: lịch sử persona. KeyError nếu sai persona.
        """
        if identity.is_account(user_id):
            account = self.get_account(identity.username_of(user_id))
            if account is not None and account.imported_history:
                return [t.model_copy() for t in account.imported_history]
            if account is None or account.profile is None:
                return []
            end = account.history_end or identity.today_vn() - timedelta(days=1)
            return account_history(account.profile, end)
        return persona_transactions(persona_of(user_id))

    def starting_balance(self, user_id: str) -> int:
        """Tiền ở ví lúc bắt đầu: tài khoản thật = `profile.balance` (chưa có hồ sơ: 0)."""
        if identity.is_account(user_id):
            account = self.get_account(identity.username_of(user_id))
            return account.profile.balance if account and account.profile else 0
        return persona_starting_balance(persona_of(user_id))

    def get_transactions(self, user_id: str) -> list[Transaction]:
        """Lịch sử + giao dịch phát sinh, sắp theo ngày (ổn định).

        KeyError nếu sai persona.
        """
        history = self.history(user_id)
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

    # --- tài khoản & phiên đăng nhập (spec accounts) ---
    @abstractmethod
    def create_account(self, account: Account) -> None:
        """ValueError nếu username đã có."""

    @abstractmethod
    def get_account(self, username: str) -> Account | None: ...

    @abstractmethod
    def list_account_usernames(self) -> list[str]:
        """Mọi tên đăng nhập tài khoản thật (cho lịch chạy hằng ngày, app/jobs.py)."""

    @abstractmethod
    def save_account(self, account: Account) -> None:
        """Ghi đè tài khoản."""

    @abstractmethod
    def set_account_profile(self, username: str, profile: ProfileSpec | None,
                            history_end: date | None) -> None:
        """Chỉ ghi `profile` + `history_end` (không đụng bộ đếm đăng nhập)."""

    @abstractmethod
    def add_failed_login(self, username: str, max_failed: int, lock_until: datetime) -> bool:
        """Cộng 1 lần sai mật khẩu một cách **nguyên tử** (nhiều request song song không mất lượt).
        Tới `max_failed` thì đặt `locked_until = lock_until`, bộ đếm về 0 và trả True (khóa).
        Chỉ đụng `failed_logins` / `locked_until`; tài khoản không có → False."""

    @abstractmethod
    def clear_failed_logins(self, username: str) -> None:
        """Đăng nhập đúng: bộ đếm về 0, bỏ khóa. Chỉ đụng hai trường này."""

    @abstractmethod
    def save_auth_session(self, session: AuthSession) -> None: ...

    @abstractmethod
    def get_auth_session(self, token_hash: str) -> AuthSession | None:
        """None nếu không có hoặc đã hết hạn."""

    @abstractmethod
    def delete_auth_session(self, token_hash: str) -> None: ...

    # --- Nhà Mình (app/family_group.py) ---
    @abstractmethod
    def get_family(self, owner: str) -> FamilyRecord | None: ...

    @abstractmethod
    def put_family(self, record: FamilyRecord, expected_version: int) -> None:
        """Ghi đè Nhà Mình của `record.owner` nếu bản đang lưu có version = `expected_version`
        (chưa có = 0). Khác thì FamilyConflict. So sánh và ghi phải nguyên tử."""

    @abstractmethod
    def get_family_link(self, key: str) -> str | None:
        """Chỉ mục trỏ về chủ nhà: "code#<mã mời>" hoặc "member#<user_id>"."""

    @abstractmethod
    def set_family_link(self, key: str, owner: str | None) -> None:
        """Đặt (owner) hoặc xóa (None) một chỉ mục."""

    # --- phiên demo ---
    @abstractmethod
    def reset(self, user_id: str) -> None:
        """Xóa mọi dữ liệu của user (trạng thái, giao dịch phát sinh, Lời dặn, nhật ký, chat).
        Giữ số lần gọi LLM trong ngày để đặt lại demo không vượt được giới hạn chi phí."""
