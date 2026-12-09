"""AI Lab (chỉ khi chạy local, store memory): ghi lượt gọi LLM của mỗi request có header
`X-Momchi-Trace: 1`, đọc lại qua GET /api/users/{id}/dev/trace.

Không bật trên Lambda (store dynamodb): trace chứa prompt/tool input, chỉ để dev xem.
"""

from __future__ import annotations

import re
import time
from collections import deque
from datetime import datetime
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.config import get_settings
from app.llm import trace
from app.llm.trace import call_cost
from app.state import resolve_user_id

MAX_PER_USER = 30
_PATH = re.compile(r"^/api/users/([^/]+)/(.+)$")
_TRACES: dict[str, deque[dict[str, Any]]] = {}


def enabled() -> bool:
    return get_settings().store_backend == "memory"


def traces(uid: str) -> list[dict[str, Any]]:
    return list(_TRACES.get(uid, ()))


def clear(uid: str) -> None:
    _TRACES.pop(uid, None)


class TraceMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        m = _PATH.match(request.url.path)
        if (not enabled() or request.headers.get("x-momchi-trace") != "1" or m is None
                or m.group(2).startswith("dev/")):
            return await call_next(request)
        try:
            uid = resolve_user_id(m.group(1), request.headers.get("x-demo-session"))
        except Exception:  # noqa: BLE001 — id sai: để route trả lỗi như thường
            return await call_next(request)
        data, token = trace.start()
        t0 = time.monotonic()
        try:
            response = await call_next(request)
        finally:
            trace.stop(token)
        s = get_settings()
        models = {"bedrock": s.bedrock_model_id, "gemini": s.gemini_model,
                  "local": s.local_llm_model}
        model = models.get(s.llm_provider, "mock")
        free = model == "mock" or s.llm_provider == "local"  # mock và model tự host: miễn phí
        for c in data["calls"]:
            c["usd"] = 0.0 if free else round(call_cost(c, model), 5)
        _TRACES.setdefault(uid, deque(maxlen=MAX_PER_USER)).append({
            "at": datetime.now().isoformat(timespec="seconds"),
            "method": request.method, "endpoint": m.group(2), "status": response.status_code,
            "ms": round((time.monotonic() - t0) * 1000), "provider": s.llm_provider,
            "model": model, "calls": data["calls"], "notes": data["notes"],
            "usd": round(sum(c.get("usd", 0) for c in data["calls"]), 5),
        })
        return response


__all__ = ["TraceMiddleware", "clear", "enabled", "traces"]
