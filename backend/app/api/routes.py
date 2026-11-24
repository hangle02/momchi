"""HTTP routes. Mỗi nhóm endpoint mới (analysis, plan, simulate, chat, proposals) thêm vào đây
hoặc tách file riêng trong app/api/ khi lớn lên."""

from fastapi import APIRouter, HTTPException

from app.config import get_settings
from app.models import Transaction
from app.store.memory import get_store

router = APIRouter()


@router.get("/health")
def health() -> dict:
    s = get_settings()
    return {"status": "ok", "llm_provider": s.llm_provider, "store": s.store_backend}


@router.get("/personas")
def list_personas() -> list[dict]:
    return get_store().list_personas()


@router.get("/users/{user_id}/transactions")
def get_transactions(user_id: str) -> list[Transaction]:
    try:
        return get_store().get_transactions(user_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy user {user_id}") from exc


# TODO(spec: analyzer)    GET  /users/{id}/analysis
# TODO(spec: planner)     POST /users/{id}/plan
# TODO(spec: rule-engine) POST /users/{id}/simulate
# TODO(spec: chat-agent)  POST /users/{id}/chat
# TODO(spec: chat-agent)  GET/POST /users/{id}/proposals[/{pid}/approve|reject]
