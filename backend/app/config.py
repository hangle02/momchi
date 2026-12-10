"""Cấu hình đọc từ biến môi trường (xem backend/.env.example)."""

from datetime import date
from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # "mock" khi dev/test (không tốn tiền); "gemini" (Google AI Studio) hoặc "bedrock" khi chạy
    # thật.
    llm_provider: Literal["mock", "bedrock", "gemini", "local"] = "mock"

    # Model tự host (llama.cpp llama-server, API kiểu OpenAI), vd Jetson qua NetBird:
    # LOCAL_LLM_BASE_URL=http://100.84.111.56:8081/v1. Chỉ dùng cho dev / vài người thử: Lambda
    # không gọi tới được. Khóa (--api-key của llama-server) chỉ để trong backend/.env.
    local_llm_base_url: str = ""
    local_llm_api_key: str = ""
    # Tên --alias của llama-server, không có dấu chấm (dùng làm tên thư mục cassette / báo cáo).
    local_llm_model: str = "momchi-local"
    # Máy nhà chậm hơn API: chờ lâu hơn READ_TIMEOUT_S (15s) của Bedrock/Gemini.
    local_llm_timeout_s: float = 60
    # Local lỗi / quá giờ thì gọi provider này thay ("gemini" | "bedrock" | "" = không có).
    local_llm_fallback: str = ""
    # Trần thời gian (giây) cho một lượt chat / một lần lập kế hoạch. None = dùng hằng trong code
    # (20s, hợp với Lambda 29s). Đặt cao hơn khi chạy model local chậm.
    llm_time_budget_s: float | None = None

    # Gemini (Google AI Studio). Khóa chỉ để trong backend/.env (GEMINI_API_KEY), không commit.
    gemini_api_key: str = ""
    # gemini-4-hydrogen: model mặc định cho việc thường của Google (11/2026). Rẻ hơn:
    # "gemini-3.5-flash-lite". Đổi chỉ bằng env var GEMINI_MODEL.
    gemini_model: str = "gemini-4-hydrogen"
    # Mức suy nghĩ: low | medium | high (mặc định của model) | xhigh. "low" cho nhanh (Lambda 29s).
    # Để trống thì không gửi thinkingConfig.
    gemini_thinking_level: str = "low"
    # Gemini 4 tính token suy nghĩ vào giới hạn đầu ra: sàn này tránh bị cắt mất câu trả lời.
    gemini_min_output_tokens: int = 8192
    # Đổi model chỉ bằng env var. Mặc định Nova Pro: eval chat 34 câu 29/11 đạt 34/34 như Lite nhưng
    # xử lý câu khó tốt hơn (docs/eval/2026-11-29-nova-pro-v1-chat.md), ~0,02$/phiên demo.
    # Rẻ hơn ~16 lần: Nova Lite ("apac.amazon.nova-lite-v1:0").
    # Claude Haiku 4.5 ("global.anthropic.claude-haiku-4-5-20251001-v1:0") cần account được đăng
    # ký AWS Marketplace; sandbox của đội chưa có quyền đó.
    bedrock_model_id: str = "apac.amazon.nova-pro-v1:0"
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
    # Phần của khách / tài khoản demo trong trần tổng (phiên khách do trình duyệt tự đặt nên giới
    # hạn theo user lách được): 200/300, luôn chừa ≥ 100 lượt/ngày cho tài khoản thật.
    llm_guest_daily_limit: int = 200
    # Bedrock prompt caching: cachePoint sau system prompt + tool schema (model không nhận thì
    # BedrockLLM tự tắt và gọi lại).
    llm_prompt_cache: bool = True

    cors_origins: list[str] = ["http://localhost:5173"]

    # Thu dữ liệu trải nghiệm (docs/tracking-plan.md): thư mục ghi sự kiện JSONL theo ngày. Trống =
    # tắt (mặc định, test). Docker đặt /data/events. Salt để băm user_id trong sự kiện.
    tracking_dir: str = ""
    tracking_salt: str = "momchi-tracking"


@lru_cache
def get_settings() -> Settings:
    return Settings()
