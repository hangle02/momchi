"""Thu dữ liệu trải nghiệm khi cho người dùng thử (spec: docs/tracking-plan.md).

Mỗi sự kiện là một dòng JSON trong `TRACKING_DIR/YYYY-MM-DD.jsonl` (ngày giờ Việt Nam), chỉ ghi
nối thêm, tách khỏi store. `TRACKING_DIR` trống (mặc định, test, Lambda) thì không ghi gì.

Hai nguồn:
- `TrackingMiddleware`: mỗi request `/api/*` thành một sự kiện `api` (route, status, ms, body gửi
  lên trừ mật khẩu / ảnh, các lượt gọi LLM của request, và `trace.note(...)` route đã ghi: nguồn
  kế hoạch, Quỹ trừ, câu trả lời chat…). Dùng lại bộ ghi của AI Lab (`llm/trace.py`).
- `POST /api/events` (frontend): xem màn nào, bấm nút nào, khảo sát cuối, góp ý (`CLIENT_EVENTS`).

Ghi sự kiện lỗi không bao giờ làm hỏng request chính: bắt hết, chỉ log cảnh báo.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import re
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import unquote

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app import identity
from app.config import get_settings
from app.identity import VN_TZ
from app.llm import trace
from app.models import FundPlanItem, Rule
from app.state import resolve_user_id

log = logging.getLogger(__name__)

# Sự kiện frontend được nhận (tên khác bị bỏ, không báo lỗi để client cũ không vỡ).
CLIENT_EVENTS = frozenset({
    "screen_view", "screen_time", "persona_chosen", "why_opened", "survey_shown",
    "survey_answered", "survey_dismissed", "feedback_sent", "client_error", "ui_click",
})
MAX_CLIENT_BATCH = 50
MAX_PROPS_CHARS = 4000  # mỗi sự kiện frontend (góp ý dài nhất ~2000 ký tự)
MAX_BODY_CHARS = 3000  # body request ghi kèm sự kiện `api`; dài hơn thì chỉ ghi độ dài
DEMO_PERSONAS = frozenset({"sinhvien", "vanphong", "freelancer"})

# Không ghi body: mật khẩu (auth), ảnh hóa đơn (receipt).
_NO_BODY = re.compile(r"^/api/(auth/|users/[^/]+/receipt$)")
# Không ghi request: health check, chính /events, AI Lab.
_SKIP = re.compile(r"^/api/(health$|events$|users/[^/]+/dev/)")
_USER_PATH = re.compile(r"^/api/users/([^/]+)(/.*)?$")
_ANON_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
_LOCK = threading.Lock()


def enabled() -> bool:
    return bool(get_settings().tracking_dir)


def _now() -> datetime:
    return datetime.now(VN_TZ)


def write(events: list[dict[str, Any]]) -> None:
    """Ghi nối thêm vào file của ngày hôm nay. Lỗi thì log, không ném."""
    if not events or not enabled():
        return
    try:
        folder = Path(get_settings().tracking_dir)
        folder.mkdir(parents=True, exist_ok=True)
        lines = "".join(json.dumps(e, ensure_ascii=False, default=str) + "\n" for e in events)
        with _LOCK, open(folder / f"{_now().date().isoformat()}.jsonl", "a",
                         encoding="utf-8") as f:
            f.write(lines)
    except Exception:  # noqa: BLE001 — tracking không được làm hỏng app
        log.warning("tracking: không ghi được sự kiện", exc_info=True)


def uid_hash(uid: str) -> str:
    """Đếm người dùng duy nhất mà không ghi tên đăng nhập."""
    salt = get_settings().tracking_salt.encode()
    return hmac.new(salt, uid.encode(), hashlib.sha256).hexdigest()[:16]


def who(uid: str | None) -> dict[str, Any]:
    if not uid:
        return {"user_kind": None, "persona": None, "uid_hash": None}
    if identity.is_account(uid):
        return {"user_kind": "account", "persona": "account", "uid_hash": uid_hash(uid)}
    persona = identity.persona_id(uid)
    return {"user_kind": "guest",
            "persona": persona if persona in DEMO_PERSONAS else "custom",
            "uid_hash": uid_hash(uid)}


def resolve_uid(path_id: str | None, session: str | None) -> str | None:
    """user_id nội bộ từ id trên đường dẫn (giống route), None nếu không hợp lệ."""
    if not path_id:
        return None
    path_id = unquote(path_id)
    if identity.is_account(path_id):
        return path_id
    try:
        return resolve_user_id(path_id, session)
    except Exception:  # noqa: BLE001 — id sai: route tự trả lỗi
        return None


def anon_id(value: str | None) -> str | None:
    return value if value and _ANON_ID.match(value) else None


def fund_summary(funds: list[FundPlanItem]) -> list[dict[str, Any]]:
    """Quỹ trong kế hoạch, đủ để so kế hoạch đề xuất với kế hoạch đã duyệt (H1)."""
    return [{"id": f.fund.id, "type": str(f.fund.type), "name": f.fund.name,
             "target": f.fund.target, "categories": [str(c) for c in f.fund.categories]}
            for f in funds]


def rule_summary(rules: list[Rule]) -> list[dict[str, Any]]:
    """Quy tắc trong kế hoạch: cùng `fund_summary`, để H1 đếm cả thẻ Quỹ bị sửa quy tắc."""
    return [r.model_dump(mode="json") for r in rules]


def _body(raw: bytes) -> Any:
    if not raw:
        return None
    if len(raw) > MAX_BODY_CHARS * 4:
        return {"_omitted_chars": len(raw)}
    try:
        data = json.loads(raw)
    except ValueError:
        return {"_not_json": len(raw)}
    if len(json.dumps(data, ensure_ascii=False)) > MAX_BODY_CHARS:
        return {"_omitted_chars": len(raw)}
    return data


def _llm_calls(calls: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"label": c.get("label"), "ms": c.get("ms"), "ok": "error" not in c,
             "error": (c.get("error") or "")[:160] or None,
             "in_tokens": c.get("in_tokens"), "out_tokens": c.get("out_tokens")}
            for c in calls]


def _route_template(request: Request) -> str:
    route = request.scope.get("route")
    path = getattr(route, "path", None)
    return f"/api{path}" if path and not path.startswith("/api") else (path or request.url.path)


class TrackingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if not enabled() or not path.startswith("/api/") or _SKIP.match(path):
            return await call_next(request)
        body = None
        if request.method in ("POST", "PUT", "PATCH") and not _NO_BODY.match(path):
            try:
                body = _body(await request.body())
            except Exception:  # noqa: BLE001
                body = None
        # AI Lab có thể đã mở trace cho request này (middleware ngoài): dùng chung.
        data = trace.current()
        token = None
        if data is None:
            data, token = trace.start()
        t0 = time.monotonic()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            return response
        finally:
            if token is not None:
                trace.stop(token)
            try:
                session = request.headers.get("x-demo-session")
                m = _USER_PATH.match(path)
                uid = resolve_uid(m.group(1) if m else None, session)
                write([{
                    "ts": _now().isoformat(timespec="milliseconds"), "event": "api",
                    "anon_id": anon_id(request.headers.get("x-anon-id")), "session": session,
                    **who(uid),
                    "route": _route_template(request), "method": request.method,
                    "status": status, "ms": round((time.monotonic() - t0) * 1000),
                    "body": body, "notes": data.get("notes") or None,
                    "llm": _llm_calls(data.get("calls", [])) or None,
                }])
            except Exception:  # noqa: BLE001
                log.warning("tracking: lỗi khi ghi request", exc_info=True)


def client_events(payload: dict[str, Any], session: str | None) -> int:
    """Nhận một lô sự kiện frontend, trả số sự kiện đã ghi."""
    aid = anon_id(payload.get("anon_id"))
    uid = resolve_uid(payload.get("user"), session or payload.get("session"))
    base = {"anon_id": aid, "session": session or payload.get("session"), **who(uid)}
    out = []
    for e in (payload.get("events") or [])[:MAX_CLIENT_BATCH]:
        if not isinstance(e, dict) or e.get("event") not in CLIENT_EVENTS:
            continue
        props = e.get("props") if isinstance(e.get("props"), dict) else {}
        if len(json.dumps(props, ensure_ascii=False, default=str)) > MAX_PROPS_CHARS:
            props = {"_omitted": True}
        out.append({"ts": _now().isoformat(timespec="milliseconds"),
                    "client_ts": str(e.get("ts"))[:40] if e.get("ts") else None,
                    "event": e["event"], **base, "props": props})
    write(out)
    return len(out)


__all__ = ["CLIENT_EVENTS", "TrackingMiddleware", "client_events", "enabled", "fund_summary",
           "uid_hash", "who", "write"]
