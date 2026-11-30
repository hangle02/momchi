"""Chọn store theo STORE_BACKEND: "memory" (local, test) | "dynamodb" (deploy)."""

from __future__ import annotations

from functools import lru_cache

from app.config import get_settings
from app.store.base import Store


@lru_cache
def get_store() -> Store:
    settings = get_settings()
    if settings.store_backend == "dynamodb":
        from app.store.dynamo import DynamoStore  # boto3 chỉ cần khi deploy

        return DynamoStore(settings.dynamodb_table, ttl_days=settings.session_ttl_days)
    if settings.store_backend == "file":
        from app.store.file import FileStore

        return FileStore(settings.store_file)
    from app.store.memory import MemoryStore

    return MemoryStore()
