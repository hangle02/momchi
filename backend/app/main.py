"""Entry point FastAPI.

Local: `uv run uvicorn app.main:app --reload`. Lambda handler: `app.main.handler`.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from app.api import auth_routes, routes
from app.api.devtrace import TraceMiddleware
from app.config import get_settings

app = FastAPI(title="Momchi API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(TraceMiddleware)  # AI Lab, chỉ bật local (store memory)

app.include_router(routes.router, prefix="/api")
app.include_router(auth_routes.router, prefix="/api")

handler = Mangum(app, lifespan="off")
