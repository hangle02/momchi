"""Cấu hình đọc từ biến môi trường (xem backend/.env.example)."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # "mock" khi dev/test (không tốn tiền), "bedrock" khi chạy thật.
    llm_provider: Literal["mock", "bedrock"] = "mock"
    # Đổi model chỉ bằng env var. Claude trên Bedrock cần inference profile ID (vd "global.*"
    # hoặc "apac.*"); fallback sang Amazon Nova nếu credit AWS không áp dụng cho Claude.
    bedrock_model_id: str = "global.anthropic.claude-haiku-4-5-20251001-v1:0"
    bedrock_region: str = "ap-southeast-1"
    llm_max_tokens: int = 2048

    # "memory" khi dev local, "dynamodb" khi deploy.
    store_backend: Literal["memory", "dynamodb"] = "memory"
    dynamodb_table: str = "quy-autopilot"

    # Giới hạn số lần gọi LLM mỗi user mỗi ngày để giữ ngân sách 20$.
    llm_daily_limit_per_user: int = 30

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
