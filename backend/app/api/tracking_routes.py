"""POST /api/events: frontend gửi lô sự kiện trải nghiệm (docs/tracking-plan.md).

Không cần đăng nhập (khách cũng gửi được), luôn trả 204 kể cả khi tracking tắt hay sự kiện bị bỏ,
để lỗi tracking không bao giờ hiện ra cho người dùng.
"""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, Header, Request, Response

from app import tracking

router = APIRouter()

MAX_BYTES = 64_000


@router.post("/events", status_code=204)
async def events(
    request: Request,
    x_demo_session: Annotated[str | None, Header()] = None,
) -> Response:
    raw = await request.body()  # sendBeacon gửi text/plain: đọc tay thay vì để FastAPI kiểm
    if raw and len(raw) <= MAX_BYTES:
        try:
            payload = json.loads(raw)
        except ValueError:
            payload = None
        if isinstance(payload, dict):
            tracking.client_events(payload, x_demo_session)
    return Response(status_code=204)
