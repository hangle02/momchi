"""Store lưu ra file cho dev local: như MemoryStore nhưng ghi toàn bộ dữ liệu xuống một file JSON
sau mỗi lần thay đổi và nạp lại khi khởi động. Backend tắt / `--reload` vẫn giữ tài khoản, phiên
đăng nhập, kế hoạch, giao dịch. Không dùng khi deploy (DynamoDB) hay khi test (memory).

Ghi nguyên tử (file tạm rồi os.replace) để file không bao giờ dở dang. File hỏng thì bỏ qua và bắt
đầu trống, kèm cảnh báo trong log.
"""

from __future__ import annotations

import logging
import os
import threading
from datetime import date
from pathlib import Path

from pydantic import BaseModel, ValidationError

from app.models import (
    Account,
    ActionLog,
    AuthSession,
    ChatMessage,
    FamilyRecord,
    Proposal,
    Transaction,
    UserState,
)
from app.store.memory import MemoryStore

log = logging.getLogger(__name__)


class _Snapshot(BaseModel):
    states: dict[str, UserState] = {}
    transactions: dict[str, list[Transaction]] = {}
    proposals: dict[str, dict[str, Proposal]] = {}
    actions: dict[str, dict[str, ActionLog]] = {}
    chats: dict[str, list[ChatMessage]] = {}
    usage: dict[str, dict[date, int]] = {}
    accounts: dict[str, Account] = {}
    auth_sessions: dict[str, AuthSession] = {}
    families: dict[str, FamilyRecord] = {}
    family_links: dict[str, str] = {}


_FIELDS = tuple(_Snapshot.model_fields)

# Mọi hàm ghi của MemoryStore: chạy xong thì lưu file.
_MUTATING = (
    "save_state", "_put_transaction", "_replace_transaction", "save_proposal", "append_action",
    "append_chat", "add_llm_calls", "create_account", "save_account", "set_account_profile",
    "add_failed_login", "clear_failed_logins", "save_auth_session", "delete_auth_session", "reset",
    "put_family", "set_family_link",
)


class FileStore(MemoryStore):
    def __init__(self, path: str | Path) -> None:
        super().__init__()
        self.path = Path(path)
        self._file_lock = threading.Lock()
        self._load()

    def _load(self) -> None:
        if not self.path.exists():
            return
        try:
            snap = _Snapshot.model_validate_json(self.path.read_bytes())
        except (OSError, ValidationError, ValueError) as exc:
            log.warning("Không đọc được %s, bắt đầu với store trống: %s", self.path, exc)
            return
        for name in _FIELDS:
            setattr(self, name, getattr(snap, name))

    def flush(self) -> None:
        with self._file_lock:
            snap = _Snapshot(**{name: getattr(self, name) for name in _FIELDS})
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(snap.model_dump_json(), "utf-8")
            os.replace(tmp, self.path)


def _saving(name: str):
    base = getattr(MemoryStore, name)

    def method(self: FileStore, *args, **kwargs):
        result = base(self, *args, **kwargs)
        self.flush()
        return result

    method.__name__ = name
    method.__doc__ = base.__doc__
    return method


for _name in _MUTATING:
    setattr(FileStore, _name, _saving(_name))

__all__ = ["FileStore"]
