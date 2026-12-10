# Backend Momchi (FastAPI) cho server tự host. Build từ gốc repo: xem docker-compose.yml.
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

WORKDIR /app

# Cài thư viện trước (cache layer), không cài nhóm dev; uvicorn nằm trong nhóm dev nên cài riêng,
# đúng phiên bản trong uv.lock.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project \
 && uv pip install --python /opt/venv/bin/python "uvicorn[standard]==0.54.0"

COPY app ./app
COPY data ./data

# Dữ liệu người dùng (STORE_BACKEND=file) nằm trên volume /data.
RUN useradd --system --uid 10001 momchi && mkdir -p /data && chown momchi /data
USER momchi

ENV STORE_BACKEND=file \
    STORE_FILE=/data/store.json

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"

# Một worker: FileStore giữ dữ liệu trong RAM của một tiến trình.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", \
     "--proxy-headers", "--forwarded-allow-ips", "*"]
