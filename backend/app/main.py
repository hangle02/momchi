"""Entry point FastAPI.

Local: `uv run uvicorn app.main:app --reload`. Lambda handler: `app.main.handler`.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from app.api import auth_routes, routes, tracking_routes
from app.api.devtrace import TraceMiddleware
from app.config import get_settings
from app.llm.client import GUEST_CALLER
from app.tracking import TrackingMiddleware

app = FastAPI(title="Momchi API", version="0.1.0")


class CallerMiddleware:
    """Đánh dấu request không phải của tài khoản thật (`GUEST_CALLER`) để GuardedLLM tính vào
    trần lượt LLM của khách. Đường dẫn `/api/users/acct:…` chỉ tới được route khi có Bearer token
    đúng tài khoản (routes.current_user), nên không giả làm tài khoản thật được."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        token = GUEST_CALLER.set(not scope["path"].startswith("/api/users/acct:"))
        try:
            await self.app(scope, receive, send)
        finally:
            GUEST_CALLER.reset(token)


app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Tracking nằm trong AI Lab: request có trace của AI Lab thì dùng chung trace đó.
app.add_middleware(TrackingMiddleware)  # chỉ bật khi đặt TRACKING_DIR
app.add_middleware(TraceMiddleware)  # AI Lab, chỉ bật local (store memory)
app.add_middleware(CallerMiddleware)

app.include_router(routes.router, prefix="/api")
app.include_router(auth_routes.router, prefix="/api")
app.include_router(tracking_routes.router, prefix="/api")

handler = Mangum(app, lifespan="off")
