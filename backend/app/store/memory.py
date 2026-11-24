"""Store in-memory cho dev local. Bản DynamoDB (store/dynamo.py) phải giữ cùng interface."""

from __future__ import annotations

import json
from pathlib import Path

from app.models import Fund, Proposal, Transaction

PERSONA_DIR = Path(__file__).resolve().parents[2] / "data" / "personas"


class MemoryStore:
    def __init__(self) -> None:
        self.transactions: dict[str, list[Transaction]] = {}
        self.funds: dict[str, list[Fund]] = {}
        self.proposals: dict[str, list[Proposal]] = {}

    # --- personas ---
    @staticmethod
    def list_personas() -> list[dict]:
        out = []
        for path in sorted(PERSONA_DIR.glob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            out.append({
                "id": data["id"], "name": data["name"], "bio": data["bio"],
                "rescue_scenario": data.get("rescue_scenario"),
            })
        return out

    def load_persona(self, persona_id: str) -> list[Transaction]:
        path = PERSONA_DIR / f"{persona_id}.json"
        if not path.exists():
            raise KeyError(persona_id)
        data = json.loads(path.read_text(encoding="utf-8"))
        txs = [Transaction(**t) for t in data["transactions"]]
        self.transactions[persona_id] = txs
        return txs

    def get_transactions(self, user_id: str) -> list[Transaction]:
        if user_id not in self.transactions:
            return self.load_persona(user_id)
        return self.transactions[user_id]


_store: MemoryStore | None = None


def get_store() -> MemoryStore:
    global _store
    if _store is None:
        _store = MemoryStore()
    return _store
