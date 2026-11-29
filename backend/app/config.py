"""Cấu hình đọc từ biến môi trường (xem backend/.env.example)."""

from datetime import date
from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # "mock" khi dev/test (không tốn tiền), "bedrock" khi chạy thật.
    llm_provider: Literal["mock", "bedrock"] = "mock"
    # Đổi model chỉ bằng env var. Mặc định Nova Lite: qua eval thật 27/11 (docs/eval/), rẻ nhất.
    # Claude Haiku 4.5 ("global.anthropic.claude-haiku-4-5-20251001-v1:0") cần account được đăng
    # ký AWS Marketplace; sandbox của đội chưa có quyền đó.
    bedrock_model_id: str = "apac.amazon.nova-lite-v1:0"
    bedrock_region: str = "ap-southeast-1"
    llm_max_tokens: int = 2048

    # "memory" khi test, "file" khi chạy local (giữ dữ liệu qua lần tắt / --reload),
    # "dynamodb" khi deploy.
    store_backend: Literal["memory", "file", "dynamodb"] = "memory"
    store_file: str = ".local/store.json"  # chỉ với store_backend="file", tính từ thư mục backend
    dynamodb_table: str = "momchi"
    # DynamoDB TTL: dữ liệu một phiên demo tự xóa sau N ngày kể từ lần ghi cuối.
    session_ttl_days: int = 30

    # "Hôm nay" của demo (dữ liệu persona chỉ có đến 31/10/2026). Thứ 2, ngay sau buổi đi chợ
    # chủ nhật của An; Watsons của An dự kiến hết 7/11 nên đã tới lúc nhắc. Mỗi user đổi được
    # bằng POST /api/users/{id}/clock (spec core-state).
    demo_today: date = date(2026, 11, 2)

    # Giới hạn số lần gọi LLM mỗi user mỗi ngày để giữ ngân sách 20$.
    llm_daily_limit_per_user: int = 30
    # Tổng số lần gọi LLM mỗi ngày của MỌI user/phiên (chặn cứng, AWS Budgets chỉ gửi email).
    # Haiku 4.5 ≈ 0,01$/lượt (ước tính, đo lại bằng evals) → 300 lượt ≈ 3$/ngày.
    llm_global_daily_limit: int = 300
    # Bedrock prompt caching: cachePoint sau system prompt + tool schema (model không nhận thì
    # BedrockLLM tự tắt và gọi lại).
    llm_prompt_cache: bool = True

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
