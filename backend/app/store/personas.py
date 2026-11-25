"""Dữ liệu persona demo (chỉ đọc, đóng gói cùng code): backend/data/personas/<id>.json.

Lịch sử giao dịch persona không ghi vào store; store chỉ lưu phần phát sinh của từng phiên.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.models import Transaction

PERSONA_DIR = Path(__file__).resolve().parents[2] / "data" / "personas"


@lru_cache
def load_persona(persona_id: str) -> dict:
    """Raise KeyError nếu không có persona."""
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


@lru_cache
def _history(persona_id: str) -> tuple[Transaction, ...]:
    return tuple(Transaction(**t) for t in load_persona(persona_id)["transactions"])


def persona_transactions(persona_id: str) -> list[Transaction]:
    """Lịch sử 6 tháng của persona (bản sao, sửa thoải mái không ảnh hưởng cache)."""
    return [t.model_copy() for t in _history(persona_id)]


def starting_balance(persona_id: str) -> int:
    return int(load_persona(persona_id)["starting_balance"])


def list_personas() -> list[dict]:
    out = []
    for path in sorted(PERSONA_DIR.glob("*.json")):
        data = load_persona(path.stem)
        out.append({
            "id": data["id"], "name": data["name"], "bio": data["bio"],
            "starting_balance": data["starting_balance"],
            "rescue_scenario": data.get("rescue_scenario"),
        })
    return out
