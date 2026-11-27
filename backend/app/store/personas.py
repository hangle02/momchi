"""Dữ liệu persona demo (chỉ đọc): 3 hồ sơ có sẵn ở backend/data/personas/<id>.json, và hồ sơ
tự tạo (mã "u_...", sinh tại chỗ từ tham số trong mã, xem app/store/synth.py).

Lịch sử giao dịch persona không ghi vào store; store chỉ lưu phần phát sinh của từng phiên.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.models import Transaction
from app.store.synth import custom_persona, is_custom_id

PERSONA_DIR = Path(__file__).resolve().parents[2] / "data" / "personas"


@lru_cache(maxsize=256)
def load_persona(persona_id: str) -> dict:
    """Raise KeyError nếu không có persona."""
    if is_custom_id(persona_id):
        return custom_persona(persona_id)
    if not persona_id.isidentifier():  # chặn path traversal ("../x") ngay từ đầu
        raise KeyError(persona_id)
    path = PERSONA_DIR / f"{persona_id}.json"
    if not path.exists():
        raise KeyError(persona_id)
    return json.loads(path.read_text(encoding="utf-8"))


def persona_exists(persona_id: str) -> bool:
    try:
        load_persona(persona_id)
    except KeyError:
        return False
    return True


@lru_cache(maxsize=256)
def _history(persona_id: str) -> tuple[Transaction, ...]:
    return tuple(Transaction(**t) for t in load_persona(persona_id)["transactions"])


def persona_transactions(persona_id: str) -> list[Transaction]:
    """Lịch sử 6 tháng của persona (bản sao, sửa thoải mái không ảnh hưởng cache)."""
    return [t.model_copy() for t in _history(persona_id)]


def starting_balance(persona_id: str) -> int:
    return int(load_persona(persona_id)["starting_balance"])


def persona_summary(persona_id: str) -> dict:
    """Thông tin hiển thị của một hồ sơ (có sẵn hoặc tự tạo). KeyError nếu không có."""
    data = load_persona(persona_id)
    return {
        "id": data["id"], "name": data["name"], "bio": data["bio"],
        "starting_balance": data["starting_balance"],
        "rescue_scenario": data.get("rescue_scenario"),
        "custom": is_custom_id(data["id"]),
    }


def list_personas() -> list[dict]:
    """3 hồ sơ có sẵn (hồ sơ tự tạo không liệt kê, lấy riêng bằng persona_summary)."""
    return [persona_summary(path.stem) for path in sorted(PERSONA_DIR.glob("*.json"))]
