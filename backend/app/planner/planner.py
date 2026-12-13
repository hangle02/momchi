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

from app.config import get_settings
from app.llm.client import LLMClient, LLMResponse, get_llm
from app.models import Analysis, Category, FundType, IncomeChoice, OnIncomeSplit, Plan
from app.planner.blend import ObservedSpend
from app.planner.context import PlanContext, build_context, clean_goal
from app.planner.fallback import FILL_DAYS, bills_forecast, bills_reason, fallback_plan
from app.planner.income_change import apply_income_change, effective_choice
from app.planner.interest import apply_interest_policy
from app.planner.merge_saving import merge_saving_into_buffer
from app.planner.prompt import SYSTEM_PROMPT, TOOL_NAME, plan_tool, retry_message, user_message
from app.planner.sweep_period import apply_sweep_period
from app.planner.validator import validate_plan

log = logging.getLogger(__name__)

MAX_RETRIES = 2
MAX_TOKENS = 4096
CACHE_SIZE = 64
MAX_ERRORS_SENT = 15
TOTAL_BUDGET_S = 20.0  # Lambda timeout 29s: tổng thời gian generate_plan ≲ 20s
MIN_RETRY_REMAINING_S = 8.0  # còn ít hơn mức này thì không retry, trả bản nháp
OUT_OF_TIME = "Hết thời gian chờ LLM, dùng kế hoạch mẫu."


def post_policies(plan: Plan) -> Plan:
    """Chính sách do code quyết, áp sau validator cho mọi nguồn kế hoạch (LLM, bản mẫu,
    plan_cache): bật Sinh lời cho tiền đang chờ, gộp Quỹ Sinh lời vào Quỹ Dự phòng, rồi đặt cất
    tiền thừa vào cuối tháng. Idempotent."""
    return apply_sweep_period(merge_saving_into_buffer(apply_interest_policy(plan)))


def _now() -> float:
    return time.monotonic()


def _budget_s() -> float:
    """Tổng thời gian chờ LLM: `llm_time_budget_s` nếu đặt (VD model chạy máy nhà chậm hơn), không
    thì TOTAL_BUDGET_S."""
    budget = get_settings().llm_time_budget_s
    return TOTAL_BUDGET_S if budget is None else budget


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
              wallet_float: int | None, observed: ObservedSpend | None = None) -> str:
    data = {
        "persona": persona, "analysis": analysis.model_dump(mode="json"),
        "today": today.isoformat(), "goal": clean_goal(goal), "wallet_float": wallet_float,
    }
    if observed is not None:  # chỉ tài khoản thật: khóa của khách/demo giữ nguyên như cũ
        data["observed"] = observed.key()
    blob = json.dumps(data, sort_keys=True, ensure_ascii=False)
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
    """Số do code quyết định: thu nhập/tháng, số dư Quỹ (= 0 khi mới lập kế hoạch) và mức bù
    Quỹ hóa đơn (tiền nhà + hóa đơn dự đoán, xem `_fill_bills`)."""
    funds = [i.model_copy(update={"fund": i.fund.model_copy(update={"balance": 0})})
             for i in plan.funds]
    plan = plan.model_copy(update={"funds": funds, "expected_monthly_income": ctx.income})
    return _fill_bills(plan, ctx)


def _fill_bills(plan: Plan, ctx: PlanContext) -> Plan:
    """Quỹ hóa đơn không nhận % thu nhập: mỗi khoản về bù nó tới đúng tiền nhà + hóa đơn dự
    đoán của một tháng (`fill_to`), nên không dồn thừa. Kế hoạch còn chia % cho Quỹ hóa đơn (VD
    LLM viết kiểu cũ) thì bỏ % đó và nâng tỉ lệ các Quỹ khác theo thu nhập / phần còn lại, để mỗi
    Quỹ vẫn nhận gần đúng số tiền LLM định (tổng tỉ lệ không vượt mức cũ, tối đa 1)."""
    idx = next((i for i, r in enumerate(plan.rules)
                if isinstance(r, OnIncomeSplit) and r.expires_on is None), None)
    if idx is None:
        return plan
    split: OnIncomeSplit = plan.rules[idx]
    need = {i.fund.id: bills_forecast(ctx, list(i.fund.categories)) for i in plan.funds
            if i.fund.type == FundType.BILLS}
    need = {fid: v for fid, v in need.items() if v > 0}
    if not need:
        return plan
    old_alloc = dict(split.allocations)
    old_total = sum(old_alloc.values())
    rescale = any(old_alloc.get(fid, 0) > 0 or fid not in split.fill_to for fid in need)
    fill = dict(split.fill_to)
    for fid, v in need.items():
        if fid in fill:
            fill[fid] = v
        elif ctx.income_type == "regular":
            fill = {fid: v, **fill}  # thu nhập đều: Quỹ hóa đơn bù trước tiên
        else:
            fill[fid] = v
    if ctx.income_type != "regular":
        fill = _variable_order(plan, ctx, fill, set(need))
    alloc = {fid: r for fid, r in old_alloc.items() if fid not in need}
    rest = sum(alloc.values())
    base = ctx.income - sum(need.values())
    # Tổng tỉ lệ cũ > 1 là kế hoạch sai: không nâng tỉ lệ, để validator báo lại cho LLM sửa.
    if rescale and rest > 0 and base > 0 and old_total <= 1 + 1e-9:
        # Kế hoạch cũ chia hết (≈100%) thì vẫn chia hết; không thì nâng theo thu nhập / phần còn
        # lại (mỗi Quỹ giữ số tiền LLM định). Tỉ lệ giữa các Quỹ giữ nguyên.
        target = old_total if old_total >= 0.99 else min(old_total, rest * ctx.income / base)
        alloc = {fid: int(r * target / rest * 10_000) / 10_000 for fid, r in alloc.items()}
        drift = round(round(target, 4) - sum(alloc.values()), 4)  # phần lẻ do làm tròn xuống
        if drift > 0:
            top = max(alloc, key=lambda k: alloc[k])
            alloc[top] = round(alloc[top] + drift, 4)
    rules = list(plan.rules)
    rules[idx] = split.model_copy(update={"allocations": alloc, "fill_to": fill})
    funds = []
    for i in plan.funds:
        if i.fund.id in need:  # mục tiêu của Quỹ = đúng mức bù
            update: dict = {"fund": i.fund.model_copy(update={"target": need[i.fund.id]})}
            if rescale:  # lý do cũ ("nhận 54% mỗi khoản tiền về") không còn đúng: viết lại
                update["reason"] = bills_reason(ctx, list(i.fund.categories))
            i = i.model_copy(update=update)
        funds.append(i)
    return plan.model_copy(update={"rules": rules, "funds": funds})


ESSENTIAL_CATS = {Category.FOOD, Category.TRANSPORT}


def _variable_order(plan: Plan, ctx: PlanContext, fill: dict[str, int],
                    bills: set[str]) -> dict[str, int]:
    """Thu nhập không đều: thứ tự bù như bản nháp — chi thiết yếu ~FILL_DAYS ngày → hóa đơn →
    đồ dùng. Quỹ thiết yếu nhận ra theo danh mục (Quỹ chi tiêu có ăn uống / di chuyển), không theo
    id, để kế hoạch LLM đặt id khác vẫn không để Quỹ Nhà nuốt hết các khoản về nhỏ. Mức bù LLM đã
    đặt thì giữ."""
    spending = [i.fund for i in plan.funds if i.fund.type == FundType.SPENDING]
    first: dict[str, int] = {}
    for f in spending:
        if ESSENTIAL_CATS & set(f.categories):
            floor = sum(ctx.spend_avg.get(c, 0) for c in f.categories) * FILL_DAYS / 30
            first[f.id] = fill.get(f.id) or -(-round(floor) // 1000) * 1000
    cycle_cats = {c.category for c in ctx.cycles}
    last: dict[str, int] = {}
    for f in spending:
        mine = [c for c in ctx.cycles if c.category in f.categories]
        if f.id not in first and cycle_cats & set(f.categories) and mine:
            last[f.id] = fill.get(f.id) or -(-sum(c.typical_amount for c in mine) // 1000) * 1000
    mid = {fid: v for fid, v in fill.items() if fid not in first and fid not in last}
    out = {fid: v for fid, v in first.items() if v > 0}
    out |= {fid: mid[fid] for fid in mid if fid in bills} | {fid: v for fid, v in mid.items()
                                                             if fid not in bills}
    return out | {fid: v for fid, v in last.items() if v > 0}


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
    if isinstance(raw, dict):  # schema gọn không hỏi thu nhập/tháng; `_normalize` đặt lại số này
        raw = {**raw, "expected_monthly_income": ctx.income}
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
    budget = _budget_s()
    for attempt in range(1, MAX_RETRIES + 2):
        if attempt > 1 and budget - (_now() - started) < MIN_RETRY_REMAINING_S:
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
    persona: str = "", llm: LLMClient | None = None, declared: bool = False,
    observed: ObservedSpend | None = None, real_account: bool = False,
    income_choice: IncomeChoice | None = None,
) -> PlanResult:
    """`declared`: tài khoản thật, số liệu ước tính từ câu trả lời (câu chữ không nói "N tháng
    qua"). `observed`: chi hằng ngày của tài khoản thật để trộn với nền ước tính (blend.py).
    `income_choice`: trả lời câu hỏi lương tăng (planner/income_change.py)."""
    choice = effective_choice(analysis.income_change, income_choice)
    result = _generate_plan(analysis, today, goal, wallet_float, persona, llm, declared,
                            observed, real_account)
    plan = apply_income_change(result.plan, analysis.income_change, choice)
    return PlanResult(plan, result.source, result.attempts, result.errors)


def _generate_plan(
    analysis: Analysis, today: date, goal: str | None, wallet_float: int | None,
    persona: str, llm: LLMClient | None, declared: bool, observed: ObservedSpend | None,
    real_account: bool,
) -> PlanResult:
    key = cache_key(persona, analysis, today, goal, wallet_float, observed)
    if key in _CACHE:
        _CACHE.move_to_end(key)
        plan, _ = _CACHE[key]
        return PlanResult(plan.model_copy(deep=True), "cache", 0, [])

    started = _now()
    ctx = build_context(analysis, today, goal, wallet_float, declared, observed, real_account)
    if (saved := load_saved_plan(persona, ctx, today, goal, wallet_float)) is not None:
        saved = post_policies(saved)  # plan_cache lưu trước các chính sách này; idempotent
        _CACHE[key] = (saved.model_copy(deep=True), "cache")
        return PlanResult(saved, "cache", 0, [])
    draft = post_policies(fallback_plan(ctx))
    try:
        plan, attempts, errors = _call_llm(llm or get_llm(), ctx, draft, started)
    except Exception as exc:  # lỗi mạng/throttle: dùng bản mẫu, không cache để lần sau thử lại
        log.warning("planner gọi LLM lỗi, dùng fallback: %s", exc)
        return PlanResult(draft, "fallback", 1, [str(exc)])

    if plan is None and errors == [OUT_OF_TIME]:  # chậm do mạng: không cache, lần sau thử lại
        return PlanResult(draft, "fallback", attempts, errors)
    if plan is not None:
        plan = post_policies(plan)
        # gộp Quỹ Sinh lời có thể làm kế hoạch LLM dưới MIN_FUNDS: kiểm lại, sai thì dùng bản mẫu
        if errors := validate_plan(plan, ctx):
            log.warning("planner: kế hoạch LLM sau chính sách không hợp lệ: %s", errors[:5])
            plan = None
    result = (PlanResult(plan, "llm", attempts, []) if plan is not None
              else PlanResult(draft, "fallback", attempts, errors))
    _CACHE[key] = (result.plan.model_copy(deep=True), result.source)
    while len(_CACHE) > CACHE_SIZE:
        _CACHE.popitem(last=False)
    return result
