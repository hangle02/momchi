"""generate_plan: LLM đề xuất → parse Pydantic → validator → retry (≤ 2, kèm lỗi) → fallback.

Cache theo (persona, hash Analysis + mục tiêu + hôm nay + ví đệm) trong process để demo không tốn
tiền gọi lại LLM. LLM lỗi mạng → fallback ngay, không cache (lần sau thử lại).
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from collections import OrderedDict
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Literal

from pydantic import ValidationError

from app.llm.client import LLMClient, LLMResponse, get_llm
from app.models import Analysis, Plan
from app.planner.context import PlanContext, build_context, clean_goal
from app.planner.fallback import fallback_plan
from app.planner.interest import apply_interest_policy
from app.planner.prompt import SYSTEM_PROMPT, TOOL_NAME, plan_tool, retry_message, user_message
from app.planner.validator import validate_plan

log = logging.getLogger(__name__)

MAX_RETRIES = 2
MAX_TOKENS = 4096
CACHE_SIZE = 64
MAX_ERRORS_SENT = 15
TOTAL_BUDGET_S = 20.0  # Lambda timeout 29s: tổng thời gian generate_plan ≲ 20s
MIN_RETRY_REMAINING_S = 8.0  # còn ít hơn mức này thì không retry, trả bản nháp
OUT_OF_TIME = "Hết thời gian chờ LLM, dùng kế hoạch mẫu."


def _now() -> float:
    return time.monotonic()


@dataclass
class PlanResult:
    plan: Plan
    source: Literal["llm", "fallback", "cache"]
    attempts: int  # số lần gọi LLM
    errors: list[str]  # lỗi của lần thử cuối (rỗng nếu LLM thành công)


_CACHE: OrderedDict[str, tuple[Plan, str]] = OrderedDict()

# Kế hoạch LLM thật đã qua validator cho persona demo (do `evals.run --write-plan-cache` ghi), đóng
# gói cùng Lambda: phiên mới ngày demo mặc định không tốn lượt LLM kể cả sau cold start.
PLAN_CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "plan_cache"


def clear_cache() -> None:
    _CACHE.clear()


def cache_key(persona: str, analysis: Analysis, today: date, goal: str | None,
              wallet_float: int | None) -> str:
    blob = json.dumps({
        "persona": persona, "analysis": analysis.model_dump(mode="json"),
        "today": today.isoformat(), "goal": clean_goal(goal), "wallet_float": wallet_float,
    }, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode()).hexdigest()


def load_saved_plan(persona: str, ctx: PlanContext, today: date, goal: str | None,
                    wallet_float: int | None) -> Plan | None:
    """Kế hoạch đã lưu của persona, chỉ khi cùng ngày demo, cùng ví đệm, không có mục tiêu và
    vẫn qua validator với số liệu hiện tại (validator là điều kiện an toàn, không so hash)."""
    if not persona or clean_goal(goal) is not None:
        return None
    path = PLAN_CACHE_DIR / f"{persona}.json"
    if not path.exists():
        return None
    try:
        saved = json.loads(path.read_text("utf-8"))
        if saved.get("today") != today.isoformat() or saved.get("wallet_float") != wallet_float:
            return None
        plan = _normalize(Plan.model_validate(saved["plan"]), ctx)
    except (OSError, ValueError, KeyError, ValidationError) as exc:
        log.warning("plan_cache/%s.json hỏng, bỏ qua: %s", persona, exc)
        return None
    if errors := validate_plan(plan, ctx):
        log.warning("plan_cache/%s.json không còn hợp lệ, bỏ qua: %s", persona, errors[:3])
        return None
    return plan


def save_plan(persona: str, plan: Plan, today: date, wallet_float: int | None,
              model: str) -> Path:
    PLAN_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = PLAN_CACHE_DIR / f"{persona}.json"
    path.write_text(json.dumps({
        "persona": persona, "today": today.isoformat(), "wallet_float": wallet_float,
        "model": model, "plan": plan.model_dump(mode="json"),
    }, ensure_ascii=False, indent=1) + "\n", "utf-8")
    return path


def _normalize(plan: Plan, ctx: PlanContext) -> Plan:
    """Số do code quyết định: thu nhập/tháng và số dư Quỹ (= 0 khi mới lập kế hoạch)."""
    funds = [i.model_copy(update={"fund": i.fund.model_copy(update={"balance": 0})})
             for i in plan.funds]
    return plan.model_copy(update={"funds": funds, "expected_monthly_income": ctx.income})


def _extract(resp: LLMResponse) -> tuple[Any | None, dict | None]:
    """(dữ liệu kế hoạch thô, toolUse block). Không có tool call thì thử đọc JSON trong text."""
    for tc in resp.tool_calls:
        if tc.get("name") == TOOL_NAME:
            return tc.get("input"), tc
    match = re.search(r"\{.*\}", resp.text or "", re.S)
    if match:
        try:
            return json.loads(match.group(0)), None
        except json.JSONDecodeError:
            pass
    return None, None


def _parse(raw: Any, ctx: PlanContext) -> tuple[Plan | None, list[str]]:
    if raw is None:
        return None, [f"Không thấy kế hoạch: hãy gọi tool {TOOL_NAME}."]
    try:
        plan = _normalize(Plan.model_validate(raw), ctx)
    except ValidationError as exc:
        errs = [f"{'.'.join(str(x) for x in e['loc'])}: {e['msg']}" for e in exc.errors()]
        return None, ["Sai schema: " + e for e in errs]
    return plan, validate_plan(plan, ctx)


def _call_llm(
    llm: LLMClient, ctx: PlanContext, draft: Plan, started: float,
) -> tuple[Plan | None, int, list[str]]:
    messages: list[dict] = [{"role": "user", "content": [{"text": user_message(ctx, draft)}]}]
    errors: list[str] = []
    for attempt in range(1, MAX_RETRIES + 2):
        if attempt > 1 and TOTAL_BUDGET_S - (_now() - started) < MIN_RETRY_REMAINING_S:
            log.warning("planner hết thời gian sau %s lần gọi, bỏ retry", attempt - 1)
            return None, attempt - 1, [OUT_OF_TIME]
        resp = llm.converse(SYSTEM_PROMPT, list(messages), tools=[plan_tool()],
                            max_tokens=MAX_TOKENS, tool_choice=TOOL_NAME)
        log.info("planner attempt=%s tokens in=%s out=%s", attempt, resp.input_tokens,
                 resp.output_tokens)
        raw, tool_use = _extract(resp)
        plan, errors = _parse(raw, ctx)
        if plan is not None and not errors:
            return plan, attempt, []
        log.warning("planner attempt=%s không hợp lệ: %s", attempt, errors[:5])
        feedback = retry_message(errors[:MAX_ERRORS_SENT])
        if tool_use is not None:
            messages.append({"role": "assistant", "content": [{"toolUse": tool_use}]})
            messages.append({"role": "user", "content": [{"toolResult": {
                "toolUseId": tool_use.get("toolUseId", ""), "status": "error",
                "content": [{"text": feedback}],
            }}]})
        else:
            messages.append({"role": "assistant",
                             "content": [{"text": (resp.text or "").strip() or "(trống)"}]})
            messages.append({"role": "user", "content": [{"text": feedback}]})
    return None, MAX_RETRIES + 1, errors


def generate_plan(
    analysis: Analysis, today: date, goal: str | None = None, wallet_float: int | None = None,
    persona: str = "", llm: LLMClient | None = None,
) -> PlanResult:
    key = cache_key(persona, analysis, today, goal, wallet_float)
    if key in _CACHE:
        _CACHE.move_to_end(key)
        plan, _ = _CACHE[key]
        return PlanResult(plan.model_copy(deep=True), "cache", 0, [])

    started = _now()
    ctx = build_context(analysis, today, goal, wallet_float)
    if (saved := load_saved_plan(persona, ctx, today, goal, wallet_float)) is not None:
        saved = apply_interest_policy(saved)  # plan_cache lưu trước khi có Sinh lời; idempotent
        _CACHE[key] = (saved.model_copy(deep=True), "cache")
        return PlanResult(saved, "cache", 0, [])
    draft = apply_interest_policy(fallback_plan(ctx))
    try:
        plan, attempts, errors = _call_llm(llm or get_llm(), ctx, draft, started)
    except Exception as exc:  # lỗi mạng/throttle: dùng bản mẫu, không cache để lần sau thử lại
        log.warning("planner gọi LLM lỗi, dùng fallback: %s", exc)
        return PlanResult(draft, "fallback", 1, [str(exc)])

    if plan is None and errors == [OUT_OF_TIME]:  # chậm do mạng: không cache, lần sau thử lại
        return PlanResult(draft, "fallback", attempts, errors)
    result = (PlanResult(apply_interest_policy(plan), "llm", attempts, []) if plan is not None
              else PlanResult(draft, "fallback", attempts, errors))
    _CACHE[key] = (result.plan.model_copy(deep=True), result.source)
    while len(_CACHE) > CACHE_SIZE:
        _CACHE.popitem(last=False)
    return result
