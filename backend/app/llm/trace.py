"""Ghi lại các lượt gọi LLM trong một request (cho trang AI Lab khi dev, và evals).

Chỉ bật khi có trace đang mở (`start()` trong middleware dev): `get_llm()` khi đó bọc client bằng
`TracedLLM`. Không có trace → không bọc, không tốn gì.
"""

from __future__ import annotations

import json
import time
from contextvars import ContextVar
from typing import Any

from app.llm.client import LLMClient, LLMResponse

# $/1M token: (input, output, cache read, cache write). Khớp chuỗi con trong model id.
PRICES: dict[str, tuple[float, float, float, float]] = {
    # Gemini 4 Hydrogen, gói trả phí Standard (trang giá AI Studio, 12/2026): cache chỉ có loại
    # ngầm định, không tính phí ghi. Gói miễn phí: 0$ nhưng Google được dùng prompt.
    "gemini-4-hydrogen": (1.50, 7.50, 0.075, 0.0),
    "claude-haiku-4-5": (1.00, 5.00, 0.10, 1.25),
    "nova-lite": (0.06, 0.24, 0.015, 0.06),
    "nova-micro": (0.035, 0.14, 0.00875, 0.035),
    "nova-pro": (0.80, 3.20, 0.20, 0.80),
    # Nova 2 Lite: nguồn bên thứ ba (endpoint global, 11/2026); endpoint US ~10% cao hơn.
    "nova-2-lite": (0.30, 2.50, 0.075, 0.30),
    # Model tự host (llama.cpp, LLM_PROVIDER=local): miễn phí. Không model Bedrock/Gemini nào
    # có "local" trong id nên khớp chuỗi con không nhầm.
    "momchi-local": (0.0, 0.0, 0.0, 0.0),
    "local": (0.0, 0.0, 0.0, 0.0),
}  # giá tham khảo: đối chiếu trang giá Bedrock trước khi đưa số vào slide

_current: ContextVar[dict[str, Any] | None] = ContextVar("llm_trace", default=None)


def prices_for(model_id: str) -> tuple[float, float, float, float]:
    return next((v for k, v in PRICES.items() if k in model_id), PRICES["claude-haiku-4-5"])


def call_cost(rec: dict[str, Any], model_id: str) -> float:
    p_in, p_out, p_cr, p_cw = prices_for(model_id)
    return (rec.get("in_tokens", 0) * p_in + rec.get("out_tokens", 0) * p_out
            + rec.get("cache_read", 0) * p_cr + rec.get("cache_write", 0) * p_cw) / 1e6


def call_label(tools: list[dict] | None, tool_choice: str | None) -> str:
    """Loại lượt gọi: tool bị ép (planner, rescue, phân loại) / "chat" (agent) / tool đầu."""
    names = [t["toolSpec"]["name"] for t in (tools or []) if "toolSpec" in t]
    return tool_choice or ("chat" if "get_state" in names else (names[0] if names else "text"))


def start() -> tuple[dict[str, Any], Any]:
    trace: dict[str, Any] = {"calls": [], "notes": {}}
    return trace, _current.set(trace)


def stop(token: Any) -> None:
    _current.reset(token)


def active() -> bool:
    return _current.get() is not None


def current() -> dict[str, Any] | None:
    """Trace đang mở của request (AI Lab hoặc tracking), None nếu không có."""
    return _current.get()


def note(**kwargs: Any) -> None:
    """Ghi kết quả ở tầng route (VD nguồn kế hoạch: llm / cache / fallback). Không có trace → bỏ."""
    trace = _current.get()
    if trace is not None:
        trace["notes"].update(kwargs)


class TracedLLM:
    def __init__(self, inner: LLMClient) -> None:
        self.inner = inner

    def converse(self, system, messages, tools=None, max_tokens=None,
                 tool_choice=None) -> LLMResponse:
        trace = _current.get()
        rec: dict[str, Any] = {"label": call_label(tools, tool_choice)}
        if trace is not None:
            trace["calls"].append(rec)
        t0 = time.monotonic()
        try:
            resp = self.inner.converse(system, messages, tools=tools, max_tokens=max_tokens,
                                       tool_choice=tool_choice)
        except Exception as exc:
            rec.update(ms=round((time.monotonic() - t0) * 1000), error=f"{type(exc).__name__}: "
                       f"{exc}"[:300])
            raise
        rec.update(
            ms=round((time.monotonic() - t0) * 1000), stop_reason=resp.stop_reason,
            in_tokens=resp.input_tokens, out_tokens=resp.output_tokens,
            cache_read=resp.cache_read_tokens, cache_write=resp.cache_write_tokens,
            text=resp.text[:2000],
            tool_calls=[{"name": tc.get("name"),
                         "input": json.loads(json.dumps(tc.get("input"), default=str))}
                        for tc in resp.tool_calls],
        )
        return resp


__all__ = ["PRICES", "TracedLLM", "active", "call_cost", "call_label", "current", "note",
           "prices_for",
           "start", "stop"]
