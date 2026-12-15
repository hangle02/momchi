"""HTTP routes. Mỗi nhóm endpoint mới (analysis, plan, simulate, chat, proposals) thêm vào đây
hoặc tách file riêng trong app/api/ khi lớn lên.

Hợp đồng API (B0): endpoint chưa có logic trả dữ liệu mẫu từ
`backend/data/fixtures/<persona>/<endpoint>.json`, đánh dấu `# STUB`. Stub không lưu trạng thái:
POST/PUT chỉ trả lại kết quả "như thể" đã làm.
"""

import base64
import calendar
import json
import logging
import re
import secrets
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException

from app import auth, family_group, identity, tracking
from app.agent.loop import HISTORY_SENT, run_chat
from app.agent.proposals import (
    ROUTING_CHANGE,
    ApplyError,
    apply_proposal,
    restore_superseded,
    snoozed_keys,
    superseded_block,
    uncharge_confirm,
)
from app.agent.proposals import reject_proposal as reject
from app.agent.tools import (
    AgentContext,
    BudgetedLLM,
    LLMBudget,
    ToolError,
    propose_income_share,
)
from app.analyzer import analyze, label_transactions
from app.analyzer.month_report import month_report, report_month
from app.api import devtrace
from app.benchmarks import cohort_prior
from app.config import get_settings
from app.family_ai import (
    SetupDraft,
    SetupRequest,
    StuckDraft,
    StuckRequest,
    draft_stuck_messages,
    parse_setup,
)
from app.jobs import run_rules_today
from app.llm import trace
from app.llm.client import AI_STATUS, get_llm
from app.models import (
    CASH_ADJUST_MERCHANT,
    MERCHANT_MAX,
    RAW_DESC_MAX,
    ActionLog,
    AiLockSet,
    Analysis,
    AutonomySettings,
    Category,
    ChatMessage,
    ChatRequest,
    ChatSessionCreated,
    ChatSessionInfo,
    ChatSessionSwitch,
    ClockRequest,
    CohortPrior,
    CohortQuery,
    Direction,
    FamilyJoinRequest,
    FamilyPayRequest,
    FamilyPayResult,
    FamilyRemoveRequest,
    FamilySaveRequest,
    FamilyView,
    FundPlanItem,
    FundTransferRequest,
    FundTransferResult,
    FundType,
    GroupContributeRequest,
    GroupWithdrawRequest,
    HoldSettleRequest,
    HoldSettleResult,
    IncomeChange,
    IncomeChoice,
    IncomeChoiceRecord,
    ManualTransaction,
    MonthReport,
    MonthSuggestionApply,
    PaymentChannel,
    Plan,
    PlanApproveRequest,
    PlanEffect,
    PlannedSpend,
    PlanRequest,
    Proposal,
    ProposalDecision,
    ProposalStatus,
    ReceiptSplitPreview,
    ReceiptSplitPreviewRequest,
    ReceiptSplitRequest,
    ReceiptSplitResult,
    RescueConfirmPlanRequest,
    RescueConfirmRequest,
    RescueConfirmResult,
    RescuePlan,
    RescueRequest,
    RouteResult,
    RoutingDecision,
    RoutingOverride,
    SavingLockSet,
    SimulatePaymentRequest,
    SimulateRequest,
    SimulationResult,
    SplitPreview,
    TickRequest,
    TickResult,
    Transaction,
    TransferCheck,
    TransferCheckRequest,
    UnlockAsk,
    UserState,
)
from app.planner import PlanAlreadyApproved, PlanInvalid, approve_plan, generate_plan
from app.planner.approve import check_approvable, history_inputs, initial_split, split_notes
from app.planner.blend import ObservedSpend, observed_spend
from app.planner.merge_saving import merge_saving_into_buffer
from app.planner.validator import structural_errors
from app.profile_goal import apply_profile_goal, goal_from_profile
from app.receipt import MAX_IMAGE_BYTES as RECEIPT_MAX_BYTES
from app.receipt import ReceiptRead, ReceiptRequest, read_receipt
from app.receipt_items import ReceiptItemsRead, ReceiptItemsRequest, read_receipt_items
from app.rules import group_fund as group_rules
from app.rules.autonomy import UndoError, raise_autonomy_proposals, undo, validate_settings
from app.rules.engine import NeedBasis, category_daily_average, run_day
from app.rules.fund_transfer import TransferError, transfer_funds
from app.rules.hold import HoldError, settle_hold
from app.rules.payment import ACTION as PAYMENT_ACTION
from app.rules.payment import process_payment, vnd
from app.rules.receipt_split import AMOUNT_TOLERANCE as SPLIT_TOLERANCE
from app.rules.receipt_split import NOT_CHARGED as SPLIT_NOT_CHARGED
from app.rules.receipt_split import SplitError, suggest_split
from app.rules.receipt_split import apply_split as apply_receipt_split
from app.rules.receipt_split import charge_of as split_charge_of
from app.rules.receipt_split import check_targets as split_check_targets
from app.rules.receipt_split import dominant_category as split_category
from app.rules.receipt_split import group_items as split_group_items
from app.rules.receipt_split import moves_sentence as split_sentence
from app.rules.receipt_split import plan_moves as split_moves
from app.rules.rescue import (
    RescueError,
    next_money,
    pending_income,
    plan_rescue,
    remember_plan,
    write_texts,
)
from app.rules.rescue import confirm_rescue as rescue_confirm
from app.rules.routing import is_generic_keyword, route_payment, suggest_wallet_float
from app.rules.routing_llm import classify_unknown
from app.rules.saving_lock import (
    LockError,
    cancel_unlock,
    clear_lock,
    complete_unlock,
    request_unlock,
    set_ai_lock,
    set_lock,
)
from app.rules.simulator import simulate as run_simulation
from app.rules.simulator import simulation_window, start_total
from app.rules.transfer_guard import check_transfer
from app.state import (
    InvalidSession,
    load_state,
    reset_state,
    resolve_user_id,
    set_clock,
)
from app.store import get_store, personas
from app.store.base import Store
from app.store.synth import ProfileSpec, encode_profile_id, is_baseline

log = logging.getLogger(__name__)
router = APIRouter()

FIXTURE_DIR = Path(__file__).resolve().parents[2] / "data" / "fixtures"


def _persona_of(user_id: str) -> str | None:
    """user_id có thể là "<persona>:<session>" (spec core-state), fixture theo persona. Tài khoản
    thật ("acct:…") không có persona → None (không có fixture / tình huống mẫu)."""
    return identity.persona_id(user_id)


def _fixture(user_id: str, name: str) -> Any:
    persona = _persona_of(user_id)
    if persona is None:
        raise HTTPException(status_code=404,
                            detail=f"Tài khoản thật không có dữ liệu mẫu '{name}'")
    path = FIXTURE_DIR / persona / f"{name}.json"
    if not path.exists():
        if not personas.persona_exists(persona):
            raise HTTPException(status_code=404, detail=f"Không tìm thấy user {user_id}")
        raise HTTPException(
            status_code=501, detail=f"Chưa có dữ liệu mẫu '{name}' cho hồ sơ {persona}"
        )
    return json.loads(path.read_text(encoding="utf-8"))


def current_user(
    user_id: str, x_demo_session: Annotated[str | None, Header()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """Id nội bộ từ path:
    - "acct:<username>" (tài khoản thật): bắt buộc Bearer token của đúng tài khoản đó (401 thiếu /
      hết hạn, 403 token người khác); X-Demo-Session bị bỏ qua.
    - persona (khách / demo): "<persona>:<session>" từ path + header X-Demo-Session (core-state).
    """
    if identity.is_account(user_id):
        username = auth.normalize_username(identity.username_of(user_id))
        store = get_store()
        try:
            session = auth.session_for(store, authorization)
        except auth.AuthError as exc:
            raise HTTPException(status_code=exc.status, detail=exc.message) from exc
        if session.username != username:
            raise HTTPException(status_code=403, detail=auth.MSG_FORBIDDEN)
        if store.get_account(username) is None:
            raise HTTPException(status_code=401, detail=auth.MSG_EXPIRED)
        return identity.account_user_id(username)
    try:
        return resolve_user_id(user_id, x_demo_session)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy user {user_id}") from exc
    except InvalidSession as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


CurrentUser = Annotated[str, Depends(current_user)]


def _state(user_id: str) -> UserState:
    """Trạng thái mẫu (fixture) cho các endpoint còn là STUB, chưa đọc store."""
    state = UserState.model_validate(_fixture(user_id, "state"))
    return state.model_copy(update={"user_id": user_id})


# ---------- Có sẵn ----------


@router.get("/health")
def health() -> dict:
    """`ai`: kết quả lần gọi LLM gần nhất (ok / down kèm lý do / unknown chưa gọi). Không tự gọi
    LLM ở đây để /health không tốn tiền."""
    s = get_settings()
    ai = {"status": "mock"} if s.llm_provider == "mock" else dict(AI_STATUS)
    return {"status": "ok", "llm_provider": s.llm_provider, "store": s.store_backend, "ai": ai}


@router.get("/personas")
def list_personas() -> list[dict]:
    return personas.list_personas()


@router.get("/personas/{persona_id}")
def get_persona(persona_id: str) -> dict:
    """Một hồ sơ: có sẵn (sinhvien…) hoặc tự tạo (u_…)."""
    try:
        return personas.persona_summary(persona_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ") from exc


@router.post("/profiles", status_code=201)
def create_profile(spec: ProfileSpec) -> dict:
    """Tự tạo hồ sơ từ vài câu trả lời: sinh 6 tháng giao dịch giả lập theo đúng hoàn cảnh đó.
    Không lưu gì, mã hồ sơ trả về chứa đủ tham số (dùng như id persona ở mọi endpoint khác).
    Seed ngẫu nhiên nên hai người trả lời giống nhau vẫn có lịch sử khác nhau."""
    spec = spec.model_copy(update={"seed": secrets.randbelow(1_000_000)})
    if spec.custom_subscriptions:
        raise HTTPException(
            status_code=422,
            detail="Hồ sơ dùng thử chưa lưu được khoản tự thêm, bạn tạo tài khoản nha")
    if any(e.label for e in spec.extra_incomes):
        raise HTTPException(
            status_code=422,
            detail="Hồ sơ dùng thử chưa lưu được tên nguồn thu tự đặt, bạn tạo tài khoản nha")
    return personas.persona_summary(encode_profile_id(spec))


@router.post("/benchmarks/suggest")
def suggest_from_cohort(q: CohortQuery) -> CohortPrior:
    """Gợi ý mức chi mỗi ngày + tỉ lệ chi theo nhóm người giống bạn (số liệu KSMS 2024, app/
    benchmarks.py). Không cần đăng nhập, không gọi LLM, không lưu gì."""
    return cohort_prior(q.monthly_income, q.rent, q.fixed_monthly, q.region, q.age_band,
                        q.occupation)


@router.get("/users/{user_id}/transactions")
def get_transactions(uid: CurrentUser, labeled: bool = False) -> list[Transaction]:
    """Lịch sử persona + giao dịch phát sinh trong phiên, chỉ tới "hôm nay" của user.

    `labeled=1` (màn Lịch sử giao dịch): gán sẵn category / is_recurring / is_unexpected bằng từ
    khóa + kết quả LLM đã cache (không gọi LLM mới); giao dịch đã có category giữ nguyên."""
    store = get_store()
    today = load_state(store, uid).today
    txs = [t for t in store.get_transactions(uid) if t.date <= today and not _hidden(uid, t)]
    if labeled:
        txs, _ = label_transactions(txs, today, allow_llm=False)
    return txs


# ---------- Trạng thái & đồng hồ demo (spec core-state) ----------


@router.get("/users/{user_id}/state")
def get_state(uid: CurrentUser) -> UserState:
    return load_state(get_store(), uid)


@router.post("/users/{user_id}/reset")
def reset(uid: CurrentUser) -> UserState:
    """Về trạng thái ban đầu: xóa Quỹ, quy tắc, giao dịch phát sinh, Lời dặn, nhật ký của phiên."""
    return reset_state(get_store(), uid)


@router.post("/users/{user_id}/clock")
def set_today(uid: CurrentUser, body: ClockRequest) -> UserState:
    """Đổi "hôm nay" (chỉ đổi ngày, không chạy quy tắc, không đổi số dư). Demo "Cần tiền gấp":
    sau /clock tới rescue_scenario.date trên phiên chưa đụng tới, POST /rescue tự nạp trạng thái
    mẫu ngay trước sự cố (spec core-state giữ bất biến: /clock không đổi số dư). Tài khoản thật
    đi theo ngày thật: 403."""
    if identity.is_account(uid):
        raise HTTPException(status_code=403, detail="Tài khoản thật đi theo ngày thật nha.")
    try:
        return set_clock(get_store(), uid, body.date)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# ---------- Analyzer ----------


def _hidden(uid: str, tx: Transaction) -> bool:
    """Nền ước tính từ câu trả lời của tài khoản thật: dùng để tính, không hiện cho người dùng."""
    return identity.is_account(uid) and is_baseline(tx)


@router.get("/users/{user_id}/analysis")
def get_analysis(uid: CurrentUser, observed: bool = False) -> Analysis:
    """Phân tích lịch sử (persona + giao dịch phát sinh trong phiên) tới "hôm nay" của user.
    `observed=1` (màn Nhìn lại): tài khoản thật chỉ tính khoản đã tự ghi, bỏ nền ước tính."""
    store = get_store()
    today = load_state(store, uid).today
    txs = store.get_transactions(uid)
    if observed:
        txs = [t for t in txs if not _hidden(uid, t)]
    return analyze(txs, today)


# ---------- Planner ----------


def _declared(store, uid: str) -> bool:
    """Tài khoản thật lập kế hoạch từ nền ước tính (câu trả lời). Lịch sử nhập từ QLTC là dữ liệu
    thật: câu chữ nói "N tháng qua" như hồ sơ có lịch sử."""
    if not identity.is_account(uid):
        return False
    account = store.get_account(identity.username_of(uid))
    return not (account and account.imported_history)


def _observed_spend(store, uid: str, txs: list[Transaction], today) -> ObservedSpend | None:
    """Tài khoản thật: chi hằng ngày của nền ước tính và của dữ liệu tự ghi để planner trộn
    (planner/blend.py). Khách / demo: None (kế hoạch và plan cache không đổi). Gắn nhãn không gọi
    LLM: dùng nhãn analyze vừa gắn (đã cache)."""
    if not identity.is_account(uid):
        return None
    account = store.get_account(identity.username_of(uid))
    if account is None or account.history_end is None or account.imported_history:
        return None  # lịch sử nhập từ QLTC là dữ liệu thật, không có nền ước tính để trộn
    labeled, _ = label_transactions(txs, today, allow_llm=False)
    return observed_spend(labeled, account.history_end, today)


def _income_choice(store: Store, state: UserState, change: IncomeChange | None,
                   given: IncomeChoice | None) -> IncomeChoice | None:
    """Câu trả lời cho lần lương tăng hiện tại: vừa gửi thì lưu vào state (lập lại kế hoạch
    sau đó không hỏi lại), không gửi thì lấy câu đã lưu nếu cùng mốc `since`."""
    if change is None or change.direction != "up":
        return None
    if given is not None:
        record = IncomeChoiceRecord(since=change.since, choice=given)
        if state.income_choice != record:
            store.save_state(state.model_copy(update={"income_choice": record}))
        return given
    saved = state.income_choice
    return saved.choice if saved is not None and saved.since == change.since else None


@router.post("/users/{user_id}/plan")
def create_plan(uid: CurrentUser, body: PlanRequest | None = None) -> Plan:
    """Kế hoạch Quỹ đề xuất từ lịch sử tới "hôm nay" (+ mục tiêu tùy chọn). Không lưu, không
    đổi số dư; LLM → validator → retry/fallback, cache theo persona + dữ liệu."""
    store = get_store()
    state = load_state(store, uid)
    today = state.today
    txs = [t for t in store.get_transactions(uid) if t.date <= today]
    analysis = analyze(txs, today)
    income_choice = _income_choice(store, state, analysis.income_change,
                                   body.income_choice if body else None)
    linked = any(t.direction == Direction.OUT and t.channel == PaymentChannel.LINKED for t in txs)
    # Tính vào giới hạn lượt/ngày của user như /chat, /rescue (planner gọi tới 3 lần). Hết lượt
    # → BudgetedLLM ném lỗi → generate_plan dùng kế hoạch mẫu (cache trúng thì không tốn lượt).
    day_real = datetime.now(VN_TZ).date()
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day_real)
    budget = LLMBudget(left, on_use=lambda n: store.add_llm_calls(uid, day_real, n))
    try:
        llm = BudgetedLLM(get_llm(), budget)
    except Exception:  # noqa: BLE001 — VD thiếu quyền Bedrock: generate_plan tự fallback
        llm = None
    goal = body.goal if body else None
    observed = _observed_spend(store, uid, txs, today)
    profile = from_profile = None
    if not (goal and goal.strip()) and identity.is_account(uid):
        # Tài khoản thật không gõ mục tiêu: dùng câu trả lời câu hỏi thêm (mục tiêu, hay hết
        # tiền trước kỳ thu nhập → hạn mức ngày). Mục tiêu gõ tay luôn thắng. Lưu ý: goal=null
        # ("Về kế hoạch gốc") vẫn ra Quỹ mục tiêu / hạn mức ngày từ câu trả lời; muốn bỏ thì
        # sửa câu trả lời trong hồ sơ. Plan chưa trả câu mục tiêu đã dùng (chưa có field).
        account = store.get_account(identity.username_of(uid))
        profile = account.profile if account else None
        if (from_profile := goal_from_profile(profile)) is not None:
            goal = from_profile
    result = generate_plan(analysis, today, goal,
                           suggest_wallet_float(txs) if linked else None,
                           persona=_persona_of(uid) or uid, llm=llm,
                           declared=_declared(store, uid), observed=observed,
                           real_account=identity.is_account(uid), income_choice=income_choice)
    trace.note(plan_source=result.source, plan_attempts=result.attempts,
               plan_errors=result.errors[-5:])
    plan = result.plan
    if profile is not None and goal == from_profile:
        plan = apply_profile_goal(plan, profile, today)  # tên/số tiền/hạn đúng lựa chọn
    if income_choice is not None:  # đã trả lời câu hỏi lương tăng (vừa gửi hoặc đã lưu)
        plan = plan.model_copy(update={"income_choice_confirmed": True})
    trace.note(plan_funds=tracking.fund_summary(plan.funds),
               plan_rules=tracking.rule_summary(plan.rules))
    return plan


@router.post("/users/{user_id}/plan/approve")
def approve(uid: CurrentUser, body: PlanApproveRequest) -> UserState:
    """User duyệt kế hoạch (đã giữ/sửa thẻ): tạo Quỹ + quy tắc, chia tiền trong ví theo kế hoạch.
    Kế hoạch gửi lên còn Quỹ Sinh lời riêng (tab mở từ trước, bản sửa tay) thì vẫn gộp vào Quỹ Dự
    phòng như `generate_plan` (idempotent)."""
    store = get_store()
    state = load_state(store, uid)
    txs = [t for t in store.get_transactions(uid) if t.date <= state.today]
    nxt, _ = next_money(analyze(txs, state.today), state.today) if txs else (None, None)
    plan = merge_saving_into_buffer(body.plan)
    try:
        new_state, action = approve_plan(state, plan, _now(state.today), body.autonomy,
                                         next_income=nxt, transactions=txs)
    except PlanAlreadyApproved as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PlanInvalid as exc:
        raise HTTPException(status_code=422, detail=exc.errors) from exc
    store.save_state(new_state)
    store.append_action(uid, action)
    trace.note(approved_funds=tracking.fund_summary(plan.funds),
               approved_rules=tracking.rule_summary(plan.rules),
               autonomy=body.autonomy.model_dump(mode="json") if body.autonomy else None)
    return new_state


@router.post("/users/{user_id}/plan/split-preview")
def split_preview(uid: CurrentUser, body: PlanApproveRequest) -> SplitPreview:
    """Xem trước tiền trong ví chia vào các Quỹ nếu duyệt kế hoạch này: cùng hàm `initial_split`
    và cùng đầu vào với lúc duyệt (`approve`), không đổi state.

    Phân loại merchant giống hệt lúc duyệt (cho phép LLM): thường không gọi LLM vì `POST /plan`
    vừa phân loại và cache theo merchant trong process; chỉ merchant chưa có trong cache (VD
    container Lambda mới) mới gọi, và lần duyệt sau trên cùng container dùng lại cache. Trường
    hợp còn lệch: xem trước và duyệt rơi vào hai container khác nhau mà LLM phân loại một merchant
    khác nhau (cache chỉ trong process, chưa lưu theo user)."""
    store = get_store()
    state = load_state(store, uid)
    plan = merge_saving_into_buffer(body.plan)  # như `approve`
    try:
        check_approvable(state, plan)
    except PlanAlreadyApproved as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PlanInvalid as exc:
        raise HTTPException(status_code=422, detail=exc.errors) from exc
    txs = [t for t in store.get_transactions(uid) if t.date <= state.today]
    nxt, _ = next_money(analyze(txs, state.today), state.today) if txs else (None, None)
    split = initial_split(state, plan, nxt, txs)
    wallet = state.wallet_balance
    return SplitPreview(wallet_before=wallet, moves=split.moves,
                        wallet_after=wallet - sum(split.moves.values()),
                        notes=split_notes(plan, split))


# ---------- Rule engine ----------


def _plan_for_simulation(uid: str, state: UserState) -> Plan:
    """Kế hoạch đã duyệt (Quỹ + quy tắc trong state); chưa duyệt thì kế hoạch mẫu của persona."""
    if state.plan_approved and state.funds:
        return Plan(summary="Kế hoạch hiện tại", rules=state.rules, expected_monthly_income=0,
                    funds=[FundPlanItem(fund=f, reason="") for f in state.funds])
    persona = _persona_of(uid)
    if persona is not None and (FIXTURE_DIR / persona / "plan.json").exists():
        return Plan.model_validate(_fixture(uid, "plan"))
    raise HTTPException(status_code=422, detail="Chưa có kế hoạch để mô phỏng, gửi kèm plan nhé")


@router.post("/users/{user_id}/simulate")
def simulate(uid: CurrentUser, body: SimulateRequest | None = None) -> SimulationResult:
    """Chạy lại 30 ngày gần nhất với kế hoạch (body.plan, hoặc kế hoạch hiện tại / mẫu), bảo toàn
    tiền: plan_end_balance == baseline_end_balance (spec rule-engine)."""
    store = get_store()
    state = load_state(store, uid)
    if body and body.plan:
        # Kế hoạch từ client (đã sửa thẻ): kiểm tra cấu trúc trước khi chạy (id "vi"/trùng id,
        # tỉ lệ chia sai, Quỹ không tồn tại…) → 422 kèm danh sách lỗi tiếng Việt.
        errors = structural_errors(body.plan)
        if errors:
            raise HTTPException(status_code=422, detail=errors)
        plan = body.plan
    else:
        plan = _plan_for_simulation(uid, state)
    stored = store.get_transactions(uid)
    # Analyzer / phát lại chỉ thấy giao dịch tới "hôm nay"; tổng tiền đầu kỳ thì trừ ngược MỌI
    # giao dịch đã lưu (đồng hồ demo có thể bị lùi, số dư hiện tại đã gồm giao dịch sau hôm nay).
    txs = [t for t in stored if t.date <= state.today]
    labeled, _ = label_transactions(txs, state.today)
    analysis = analyze(txs, state.today)
    start, end = simulation_window(state.today)
    current = state.wallet_balance + sum(f.balance for f in state.funds)
    upcoming = sorted(i.date for i in analysis.upcoming_income if i.date > end)
    return run_simulation(
        plan, labeled, start, end, start_total(current, stored, start),
        rhythms=analysis.rhythms, next_income=upcoming[0] if upcoming else None, user_id=uid,
        overrides=state.overrides,
    )


@router.post("/users/{user_id}/tick")
def tick(uid: CurrentUser, body: TickRequest | None = None) -> TickResult:
    """Chạy rule engine cho "hôm nay" theo quyền của Momchi: việc đủ quyền thì làm + Nhật ký, còn
    lại thành Lời dặn. Chạy lại cùng ngày không làm hai lần (id theo ngày + quy tắc)."""
    store = get_store()
    state = load_state(store, uid)
    phase = (body or TickRequest()).phase
    return run_rules_today(store, uid, state, phase, _now(state.today))


# ---------- Payment routing ----------


VN_TZ = identity.VN_TZ


def _now(today: date) -> datetime:
    """Giờ hiện tại (giờ Việt Nam) đặt vào ngày "hôm nay" của đồng hồ demo."""
    return datetime.combine(today, datetime.now(VN_TZ).timetz())


def _user_budget(uid: str) -> LLMBudget:
    """Lượt LLM còn lại hôm nay (ngày thật) của user; mỗi lần dùng ghi store ngay."""
    store = get_store()
    day = datetime.now(VN_TZ).date()
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day)
    return LLMBudget(left, on_use=lambda n: store.add_llm_calls(uid, day, n))


def _classify(tx: Transaction, state: UserState, budget: LLMBudget | None) -> dict:
    """LLM phân loại giao dịch lạ. `budget` (từ chat) hoặc lượt trong ngày của user
    (/route, /simulate-payment, /transactions): còn lượt thì mỗi lần gọi trừ 1 lượt và ghi store
    ngay; hết lượt thì bỏ LLM, dùng từ khóa."""
    if budget is None:
        budget = _user_budget(state.user_id)
    if budget.left <= 0:
        return {}
    try:
        client = BudgetedLLM(get_llm(), budget)
    except Exception:  # noqa: BLE001 — VD thiếu quyền Bedrock: dùng từ khóa
        return {}
    return classify_unknown([tx], state.overrides, llm=client)


def _route_and_apply(uid: str, tx: Transaction, budget: LLMBudget | None = None,
                     chosen_fund: str | None = None, hold_id: str | None = None) -> RouteResult:
    """Phân loại (từ khóa → LLM cho giao dịch lạ) → trừ đúng Quỹ theo quyền → lưu.
    `chosen_fund`: Quỹ user tự chọn (kiểm tra hợp lệ ở đây, 422 nếu sai) → không cần phân loại."""
    if tx.direction != Direction.OUT:
        raise HTTPException(status_code=422, detail="Chỉ định tuyến khoản chi")
    if tx.channel == PaymentChannel.CASH:
        raise HTTPException(status_code=422,
                            detail="Tiền mặt không thanh toán qua MoMo, ghi qua Hỏi Momchi nha")
    store = get_store()
    state = load_state(store, uid)
    # Idempotent: kiểm tra trùng id TRƯỚC mọi tác dụng phụ (gọi LLM, ghi state / Lời dặn / Nhật ký).
    if any(t.id == tx.id for t in store.get_transactions(uid)):
        raise HTTPException(status_code=409, detail=f"Giao dịch {tx.id} đã có")
    # simulate-payment truyền fund_id thẳng từ body: kiểm tra trước khi gọi LLM.
    if chosen_fund is not None and not any(f.id == chosen_fund for f in state.funds):
        raise HTTPException(status_code=422, detail=f"Không có Quỹ {chosen_fund}")
    if hold_id is not None and not any(h.id == hold_id and h.status == "active" and h.remaining
                                       for h in state.holds):
        raise HTTPException(status_code=409, detail="Khoản tiền đã gom này không còn để trả nữa.")
    llm = {} if chosen_fund or tx.category else _classify(tx, state, budget)
    result = process_payment(state, tx, _now(state.today), llm.get(tx.id),
                             chosen_fund=chosen_fund, hold_id=hold_id)
    _persist_payment(store, uid, result)
    return result


def _persist_payment(store, uid: str, result: RouteResult) -> None:
    """Ghi kết quả process_payment: giao dịch, state, Lời dặn mới, Nhật ký."""
    if result.transaction is not None:
        try:
            store.append_transaction(uid, result.transaction)
        except ValueError as exc:  # trùng id: không đổi gì
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    store.save_state(result.state)
    known = {p.id for p in store.list_proposals(uid)}
    for p in result.proposals:
        if p.id not in known:  # id theo giao dịch: thử lại giao dịch thất bại không tạo bản trùng
            store.save_proposal(uid, p)
    if result.action is not None:
        store.append_action(uid, result.action)


@router.post("/users/{user_id}/route")
def route(uid: CurrentUser, tx: Transaction) -> RouteResult:
    """Một khoản chi mới: trừ đúng Quỹ theo số dư ví thật và AutonomySettings (payment-routing)."""
    # Merchant / mô tả đi vào prompt LLM: giới hạn như ManualTransaction / SimulatePaymentRequest.
    if len(tx.merchant) > MERCHANT_MAX or len(tx.raw_desc) > RAW_DESC_MAX:
        raise HTTPException(status_code=422, detail=f"Tên cửa hàng tối đa {MERCHANT_MAX} ký tự, "
                                                    f"mô tả tối đa {RAW_DESC_MAX} ký tự.")
    return _route_and_apply(uid, tx)


@router.post("/users/{user_id}/simulate-payment")
def simulate_payment(uid: CurrentUser, body: SimulatePaymentRequest) -> RouteResult:
    """Demo: giả lập một khoản thanh toán hôm nay (VD "Thử đặt GrabFood 85k")."""
    today = load_state(get_store(), uid).today
    tx = Transaction(
        id=f"sim-{uuid.uuid4().hex[:12]}", date=today, amount=body.amount,
        direction=Direction.OUT, merchant=body.merchant.strip(), raw_desc=body.raw_desc.strip(),
        channel=body.channel,
    )
    res = _route_and_apply(uid, tx, chosen_fund=body.fund_id, hold_id=body.hold_id)
    trace.note(pay_status=res.status, pay_category=str(res.decision.category),
               pay_sources=res.decision.sources)
    return res


@router.post("/users/{user_id}/route-preview")
def route_preview(uid: CurrentUser, body: SimulatePaymentRequest) -> RoutingDecision:
    """Màn xác nhận thanh toán: Quỹ Momchi sẽ trừ cho khoản này, để hiện sẵn ở "Nguồn tiền".
    Cùng `route_payment` với lúc trả thật (override → từ khóa), không gọi LLM, không đổi state."""
    state = load_state(get_store(), uid)
    tx = Transaction(
        id="preview", date=state.today, amount=body.amount, direction=Direction.OUT,
        merchant=body.merchant.strip(), raw_desc=body.raw_desc.strip(), channel=body.channel,
    )
    return route_payment(tx, state.funds, state.overrides, state.wallet_balance)


@router.post("/users/{user_id}/transfer-check")
def transfer_check(uid: CurrentUser, body: TransferCheckRequest) -> TransferCheck:
    """Chốt chặn chuyển tiền: chấm dấu hiệu trước khi tiền đi (không đổi state, không gọi LLM)."""
    store = get_store()
    state = load_state(store, uid)
    if body.fund_id is not None and not any(f.id == body.fund_id for f in state.funds):
        raise HTTPException(status_code=422, detail=f"Không có Quỹ {body.fund_id}")
    res = check_transfer(state, store.get_transactions(uid), body.recipient, body.amount,
                         body.fund_id)
    trace.note(transfer_level=res.level, transfer_signals=[s.kind for s in res.signals],
               transfer_trusted=res.trusted)
    return res


# ---------- Chuyển quỹ (người dùng tự chuyển giữa Quỹ / ví) ----------


@router.post("/users/{user_id}/funds/transfer")
def fund_transfer(uid: CurrentUser, body: FundTransferRequest) -> FundTransferResult:
    """Người dùng tự chuyển tiền giữa hai Quỹ hoặc Quỹ ↔ ví ("vi"). Code quyết, không LLM; ghi một
    việc `manual_transfer` vào Nhật ký, hoàn tác được 24 giờ qua `/actions-log/{aid}/undo`."""
    store = get_store()
    state = load_state(store, uid)
    try:
        new_state, action = transfer_funds(state, body.from_fund, body.to_fund, body.amount,
                                           body.note, _now(state.today))
    except TransferError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    store.save_state(new_state)
    store.append_action(uid, action)
    return FundTransferResult(state=new_state, action=action)


def _money(v: int) -> str:
    """5000000 → "5.000.000 đ"."""
    return f"{v:,} đ".replace(",", ".")


def _chosen_fund(state: UserState, fund_id: str | None):
    """Quỹ user tự chọn cho khoản chi: phải có, chưa khóa với Momchi, không phải Quỹ Dự phòng."""
    if fund_id is None:
        return None
    fund = next((f for f in state.funds if f.id == fund_id), None)
    if fund is None:
        raise HTTPException(status_code=422, detail=f"Không có Quỹ {fund_id}")
    if fund.ai_locked:
        raise HTTPException(status_code=422, detail=f"{fund.name} đang khóa với Momchi")
    if fund.locked_on(state.today):
        raise HTTPException(status_code=422, detail=f"{fund.name} đang khóa để dành")
    if fund.type == FundType.BUFFER:
        raise HTTPException(status_code=422,
                            detail="Quỹ Dự phòng chỉ dùng qua \"Cần tiền gấp\"")
    return fund


def _record_cash(uid: str, state: UserState, tx: Transaction, fund_id: str | None) -> RouteResult:
    """Chi tiền mặt: chỉ ghi để thống kê (gắn danh mục + Quỹ theo dõi), không trừ tiền."""
    overrides = state.overrides
    if fund_id is not None:
        forced = f"{tx.merchant} {tx.raw_desc}".lower().strip()
        overrides = [RoutingOverride(match=forced, fund_id=fund_id), *overrides]
    d = route_payment(tx, state.funds, overrides, None)
    fund = next((f for f in state.funds if f.id == d.fund_id), None)
    recorded = tx.model_copy(update={"category": d.category,
                                     "fund_id": fund.id if fund else None})
    try:
        get_store().append_transaction(uid, recorded)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    where = f", tính vào {fund.name}" if fund else ""
    return RouteResult(
        status="applied", decision=d, transaction=recorded, state=state,
        message=(f"Đã ghi {_money(tx.amount)} tiền mặt{where} để theo dõi chi tiêu. Tiền mặt nằm "
                 "ngoài MoMo nên số dư ví và các Quỹ giữ nguyên."))


def _record_cash_in(uid: str, state: UserState, tx: Transaction) -> RouteResult:
    """Tiền mặt nhận vào (rút ATM, được cho): chỉ ghi để theo dõi số dư tiền mặt. Không vào ví,
    không chạy quy tắc chia Quỹ, không tính là thu nhập của kế hoạch (analyzer bỏ qua)."""
    recorded = tx.model_copy(update={"channel": PaymentChannel.CASH, "category": Category.INCOME})
    try:
        get_store().append_transaction(uid, recorded)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    decision = RoutingDecision(tx_id=tx.id, category=Category.INCOME, sources=[], confidence=1.0)
    return RouteResult(
        status="applied", decision=decision, transaction=recorded, state=state,
        message=(f"Đã ghi +{_money(tx.amount)} tiền mặt. Momchi chỉ theo dõi tiền mặt riêng, "
                 "số dư ví và các Quỹ giữ nguyên."))


def _income_message(tx: Transaction, state: UserState, actions: list[ActionLog],
                    proposals: list[Proposal]) -> str:
    """Câu báo sau khi ghi khoản thu, nói đúng việc Momchi đã làm: hoàn khoản ứng (repay_first)
    và/hoặc chia vào các Quỹ (on_income_split); phần chờ duyệt luôn được nhắc."""
    names = {f.id: f.name for f in state.funds}

    def moves(payload: dict) -> list[dict]:
        return payload.get("moves", [payload])

    repaid = list(dict.fromkeys(
        names.get(m["to_fund"], m["to_fund"]) for a in actions if a.rule_type == "repay_first"
        for m in moves(a.payload) if m.get("to_fund")))
    split = {m["to_fund"] for a in actions if a.rule_type != "repay_first"
             for m in moves(a.payload) if m.get("to_fund")}
    done = []
    if repaid:
        done.append(f"trả lại tiền đã mượn cho {', '.join(repaid)}")
    if split:
        done.append(f"chia vào {len(split)} Quỹ theo quy tắc")
    asks = []
    kinds = [p.payload.get("rule_type") for p in proposals]
    if "repay_first" in kinds:
        asks.append("trả lại Quỹ đã mượn")
    if any(k != "repay_first" for k in kinds):
        asks.append("chia vào các Quỹ")
    message = f"Đã ghi +{_money(tx.amount)} vào ví"
    if done:
        message += ", Momchi " + " và ".join(done)
    if asks:
        lead = "; Momchi còn đề xuất " if done else ", Momchi đề xuất "
        message += lead + " và ".join(asks) + ", chờ bạn duyệt ở mục Cần duyệt"
    return message + "."


def _record_income(uid: str, state: UserState, tx: Transaction) -> RouteResult:
    """Khoản thu: ví += amount; kế hoạch đã duyệt thì áp quy tắc khi có tiền về (hoàn khoản ứng,
    chia vào các Quỹ) qua cổng quyền như engine. Tổng (ví + Quỹ) tăng đúng amount."""
    store = get_store()
    proposals = store.list_proposals(uid)
    seen = ({a.id for a in store.list_actions(uid)} | {p.id for p in proposals}
            | snoozed_keys(proposals, state.today, state.autonomy.snooze_days))
    history: list[Transaction] = []
    incomes: list[tuple[date, int]] = []
    basis = None
    if any(r.type == "sweep_surplus" for r in state.rules):
        # Gom tiền dư khi có lương: cần mức cần của từng Quỹ tới lần có tiền sau (như độ phủ).
        history = [t for t in store.get_transactions(uid) if t.date <= state.today]
        rhythms, incomes = history_inputs(history, state.today)
        basis = NeedBasis(rhythms, category_daily_average(history, state.today))
    res = run_day(state, state.today, [tx], now=_now(state.today), seen=seen, phase="none",
                  pending=[p for p in proposals if p.status == ProposalStatus.PENDING],
                  history=history, incomes=incomes, basis=basis)
    try:
        store.append_transaction(uid, tx)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    store.save_state(res.state)
    for a in res.actions:
        store.append_action(uid, a)
    for p in res.proposals:
        store.save_proposal(uid, p)
    message = _income_message(tx, res.state, res.actions, res.proposals)
    decision = RoutingDecision(tx_id=tx.id, category=tx.category or Category.INCOME, sources=[],
                               confidence=1.0)
    return RouteResult(status="pending" if res.proposals and not res.actions else "applied",
                       decision=decision, transaction=tx, actions=res.actions,
                       action=res.actions[0] if res.actions else None,
                       proposals=res.proposals, state=res.state, message=message)


@router.post("/users/{user_id}/transactions")
def record_transaction(uid: CurrentUser, body: ManualTransaction) -> RouteResult:
    """Người dùng tự ghi một khoản chi / thu thật hôm nay (mọi loại người dùng).
    - chi qua MoMo: trừ đúng Quỹ như thanh toán thật (`fund_id` = Quỹ tự chọn, None = Momchi chọn);
    - chi tiền mặt (`cash`): chỉ ghi để thống kê, không trừ tiền;
    - thu: vào ví, rồi chạy quy tắc khi có tiền về (chia Quỹ / hoàn khoản ứng) theo quyền."""
    merchant = body.merchant.strip()
    note = body.note.strip()
    if not merchant:
        raise HTTPException(status_code=422,
                            detail="Bạn ghi giúp Momchi tên nơi chi / người gửi nha")
    if body.adjust:
        if not body.cash:
            raise HTTPException(status_code=422, detail="Chỉ đếm lại được tiền mặt nha")
        merchant, note = CASH_ADJUST_MERCHANT, ""
    store = get_store()
    state = load_state(store, uid)
    tx = Transaction(
        id=f"m-{uuid.uuid4().hex[:12]}", date=state.today, amount=body.amount,
        direction=body.direction, merchant=merchant, raw_desc=note or merchant,
        channel=PaymentChannel.CONFIRM, category=body.category,
    )
    if body.direction == Direction.IN:
        if body.fund_id is not None:
            raise HTTPException(status_code=422,
                                detail="Khoản thu luôn vào ví, Momchi chia Quỹ theo quy tắc nha")
        if body.cash:
            return _record_cash_in(uid, state, tx)
        income = tx.model_copy(update={"channel": PaymentChannel.TRANSFER})
        return _record_income(uid, state, income)
    fund = _chosen_fund(state, body.fund_id)
    if body.cash:
        return _record_cash(uid, state, tx.model_copy(update={"channel": PaymentChannel.CASH}),
                            body.fund_id)
    return _route_and_apply(uid, tx, chosen_fund=fund.id if fund else None)


def _family_llm(uid: str):
    """LLM cho Nhà Mình, tính vào giới hạn lượt AI/ngày của user như /receipt. Lỗi thì None."""
    store = get_store()
    day_real = datetime.now(VN_TZ).date()
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day_real)
    budget = LLMBudget(left, on_use=lambda n: store.add_llm_calls(uid, day_real, n))
    try:
        return BudgetedLLM(get_llm(), budget)
    except Exception:  # noqa: BLE001 — VD thiếu quyền Bedrock: dùng đường lui bằng code
        return None


@router.post("/users/{user_id}/family/parse-setup")
def family_parse_setup(uid: CurrentUser, body: SetupRequest) -> SetupDraft:
    """Nhà Mình: ba mẹ kể một câu → bản nháp thiết lập (ba mẹ xem, sửa rồi mới tạo).
    Không đổi state."""
    return parse_setup(body.text, _family_llm(uid))


@router.post("/users/{user_id}/family/stuck-messages")
def family_stuck_messages(uid: CurrentUser, body: StuckRequest) -> StuckDraft:
    """Nhà Mình: 3 câu nhắn mềm cho "Con hơi kẹt". AI không thấy số dư; câu có chữ số bị loại."""
    return draft_stuck_messages(body, _family_llm(uid))


def _family_http(exc: family_group.FamilyError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.message)


@router.get("/users/{user_id}/family")
def family_get(uid: CurrentUser) -> FamilyView:
    """Nhà Mình user đang ở: của mình (vai owner) hoặc nhà đã tham gia bằng mã (parent / child)."""
    return family_group.get_view(get_store(), uid)


@router.put("/users/{user_id}/family")
def family_put(uid: CurrentUser, body: FamilySaveRequest) -> FamilyView:
    """Ghi FamilyState (kèm version đã đọc; 409 khi bên kia vừa ghi). Backend cấp mã cho con mới."""
    try:
        return family_group.save(get_store(), uid, body.data, body.version)
    except family_group.FamilyError as exc:
        raise _family_http(exc) from exc


@router.post("/users/{user_id}/family/pay")
def family_pay(uid: CurrentUser, body: FamilyPayRequest) -> FamilyPayResult:
    """Ba mẹ chuyển tiền cho con (gửi chút tiền, thưởng việc nhà, góp vào mục tiêu): trừ Quỹ của
    ba mẹ và cộng cho con trong một request.

    Thứ tự để không bao giờ trừ mà không cộng: kiểm bản Nhà Mình (version, sổ tiền, đúng khoản
    nhận mới) → tính khoản trừ Quỹ (hàm thuần, chưa ghi) → ghi Nhà Mình (409 nếu máy khác vừa
    ghi: chưa trừ đồng nào) → ghi khoản trừ Quỹ.
    Khoản nhận của con mang dấu `paid` (id giao dịch)."""
    store = get_store()
    try:
        draft = family_group.pay_prepare(store, uid, body.data, body.version, body.child_id,
                                         body.incoming_id, body.amount)
    except family_group.FamilyError as exc:
        raise _family_http(exc) from exc
    state = load_state(store, uid)
    _chosen_fund(state, body.fund_id)
    tx = Transaction(
        id=f"fam-{uuid.uuid4().hex[:12]}", date=state.today, amount=body.amount,
        direction=Direction.OUT, merchant=f"Nhà Mình · {draft.child_name}"[:MERCHANT_MAX],
        raw_desc=f"Chuyển cho {draft.child_name} qua Nhà Mình"[:RAW_DESC_MAX],
        channel=PaymentChannel.TRANSFER,
    )
    result = process_payment(state, tx, _now(state.today), chosen_fund=body.fund_id)
    if result.status != "applied" or result.transaction is None:
        raise HTTPException(status_code=422, detail=result.message or
                            "Momchi chưa chuyển được khoản này, bạn thử Quỹ khác nha.")
    try:
        view = family_group.pay_commit(store, uid, draft, result.transaction.id)
    except family_group.FamilyError as exc:
        raise _family_http(exc) from exc
    _persist_payment(store, uid, result)
    trace.note(pay_status=result.status, pay_sources=result.decision.sources)
    return FamilyPayResult(family=view, state=result.state)


@router.post("/users/{user_id}/family/join")
def family_join(uid: CurrentUser, body: FamilyJoinRequest) -> FamilyView:
    """"Mình là con": nhập mã ba mẹ gửi. Mã của con → vai con; mã ba mẹ → cùng quản lý."""
    try:
        return family_group.join(get_store(), uid, body.code)
    except family_group.FamilyError as exc:
        raise _family_http(exc) from exc


@router.post("/users/{user_id}/family/remove")
def family_remove(uid: CurrentUser, body: FamilyRemoveRequest) -> FamilyView:
    """Ba mẹ gỡ một tài khoản khỏi nhà; dữ liệu của con giữ nguyên, con đó được cấp mã mới."""
    try:
        return family_group.remove(get_store(), uid, body.member_id)
    except family_group.FamilyError as exc:
        raise _family_http(exc) from exc


@router.post("/users/{user_id}/family/leave")
def family_leave(uid: CurrentUser) -> FamilyView:
    """Rời nhà đã tham gia, quay về Nhà Mình của mình."""
    try:
        return family_group.leave(get_store(), uid)
    except family_group.FamilyError as exc:
        raise _family_http(exc) from exc


@router.post("/users/{user_id}/receipt")
def read_receipt_image(uid: CurrentUser, body: ReceiptRequest) -> ReceiptRead:
    """Đọc ảnh hóa đơn để điền sẵn một khoản chi. Không lưu ảnh, không đổi state; người dùng xem
    lại rồi mới ghi. Tính vào giới hạn lượt AI/ngày của user như /chat."""
    try:
        image = base64.b64decode(body.image_base64, validate=True)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Ảnh không hợp lệ, bạn chụp lại nha") from exc
    if len(image) > RECEIPT_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh lớn quá, bạn chụp lại gần hơn nha")
    store = get_store()
    day_real = datetime.now(VN_TZ).date()
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day_real)
    budget = LLMBudget(left, on_use=lambda n: store.add_llm_calls(uid, day_real, n))
    try:
        llm = BudgetedLLM(get_llm(), budget)
    except Exception:  # noqa: BLE001 — VD thiếu quyền Bedrock: nhập tay
        llm = None
    return read_receipt(image, body.media_type, llm)


def _receipt_tx(uid: str, tx_id: str) -> Transaction:
    tx = next((t for t in get_store().get_transactions(uid) if t.id == tx_id), None)
    if tx is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy giao dịch {tx_id}")
    if tx.direction != Direction.OUT or tx.channel == PaymentChannel.CASH:
        raise HTTPException(status_code=422, detail="Chỉ chia được khoản thanh toán qua MoMo nha.")
    return tx


def _receipt_tx_pending(uid: str, tx_id: str) -> bool:
    """Còn Lời dặn chờ duyệt cho khoản này (chọn Quỹ / chuyển Quỹ → ví): duyệt sau khi chia sẽ đổi
    Quỹ đã trả, nên phải trả lời Lời dặn trước."""
    return any(p.status == ProposalStatus.PENDING and p.payload.get("tx_id") == tx_id
               for p in get_store().list_proposals(uid))


SPLIT_PENDING = "Bạn trả lời Lời dặn chọn Quỹ của khoản này trước rồi mới chia hóa đơn nha."


@router.post("/users/{user_id}/receipt/items")
def read_receipt_items_image(uid: CurrentUser, body: ReceiptItemsRequest) -> ReceiptItemsRead:
    """Đọc TỪNG MÓN trên hóa đơn (siêu thị) để chia vào đúng Quỹ. Không lưu ảnh, không đổi state.
    Giới hạn ảnh và lượt AI/ngày như /receipt."""
    try:
        image = base64.b64decode(body.image_base64, validate=True)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Ảnh không hợp lệ, bạn chụp lại nha") from exc
    if len(image) > RECEIPT_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh lớn quá, bạn chụp lại gần hơn nha")
    store = get_store()
    day_real = datetime.now(VN_TZ).date()
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day_real)
    budget = LLMBudget(left, on_use=lambda n: store.add_llm_calls(uid, day_real, n))
    try:
        llm = BudgetedLLM(get_llm(), budget)
    except Exception:  # noqa: BLE001 — VD thiếu quyền Bedrock: chụp lại / nhập tay
        llm = None
    return read_receipt_items(image, body.media_type, llm, body.expected_total)


@router.post("/users/{user_id}/receipt/split-preview")
def receipt_split_preview(uid: CurrentUser,
                          body: ReceiptSplitPreviewRequest) -> ReceiptSplitPreview:
    """Momchi gợi ý Quỹ cho từng món và các khoản "trả lại" giữa Quỹ. Không đổi state."""
    store = get_store()
    state = load_state(store, uid)
    by_id = {f.id: f for f in state.funds}
    warnings: list[str] = []
    x = None
    charged: int | None = None
    wallet_paid = 0
    if body.tx_id is not None:
        tx = _receipt_tx(uid, body.tx_id)
        charge = split_charge_of(tx, store.list_actions(uid))
        if charge is None or charge[0] not in by_id:
            warnings.append(SPLIT_NOT_CHARGED)
        else:
            x, charged = charge
            wallet_paid = max(0, tx.amount - charged)
            if by_id[x].ai_locked:
                warnings.append(f"{by_id[x].name} đang khóa với Momchi nên chưa chia được.")
        if _receipt_tx_pending(uid, tx.id):
            warnings.append(SPLIT_PENDING)
        if any(r.tx_id == tx.id for r in state.receipt_splits):
            warnings.append("Khoản này đã chia theo hóa đơn rồi.")
        total = sum(i.amount for i in body.items)
        if abs(total - tx.amount) > SPLIT_TOLERANCE:
            warnings.append(f"Hóa đơn {vnd(total)} khác khoản thanh toán {vnd(tx.amount)}.")
    groups = suggest_split(state, body.items, x)
    if any(g.fund_id is None for g in groups):
        warnings.append("Bạn chưa có Quỹ chi tiêu nào cho vài món, duyệt kế hoạch Quỹ trước nha.")
    shares = {g.fund_id: g.amount for g in groups if g.fund_id is not None}
    moves, move_warnings = split_moves(state, x, shares, charged=charged,
                                       wallet_paid=wallet_paid)
    return ReceiptSplitPreview(groups=groups, paid_from=x, moves=moves,
                               warnings=[*warnings, *move_warnings])


@router.post("/users/{user_id}/receipt/split")
def receipt_split(uid: CurrentUser, body: ReceiptSplitRequest) -> ReceiptSplitResult:
    """Chia hóa đơn user đã duyệt (chỉ chạy khi user bấm).
    - `tx_id`: Quỹ khác "trả lại" Quỹ đã trả phần món của mình (giới hạn số dư), một Nhật ký hoàn
      tác được; 404 / 422 (không phải thanh toán MoMo, lệch tổng > 1.000đ, Quỹ Dự phòng / khóa) /
      409 (đã chia / còn Lời dặn chọn Quỹ chờ duyệt). Chỉ chia khoản đã thật sự trừ vào một Quỹ.
    - không `tx_id` (tiền mặt): ghi mỗi Quỹ một khoản tiền mặt, không chuyển tiền. Dựng đủ các
      giao dịch trước rồi mới ghi (id chung một mã yêu cầu); store lỗi giữa chừng thì các dòng đã
      ghi vẫn còn (store không có giao dịch nhiều dòng)."""
    store = get_store()
    state = load_state(store, uid)
    merchant = " ".join((body.merchant or "").split()) or None
    if body.tx_id is not None:
        tx = _receipt_tx(uid, body.tx_id)
        if _receipt_tx_pending(uid, tx.id):
            raise HTTPException(status_code=409, detail=SPLIT_PENDING)
        try:
            new_state, action, moves, warnings = apply_receipt_split(
                state, tx, body.items, merchant, _now(state.today), store.list_actions(uid))
        except SplitError as exc:
            raise HTTPException(status_code=exc.status, detail=exc.message) from exc
        store.save_state(new_state)
        store.append_action(uid, action)
        message = " ".join([split_sentence(state, moves), *warnings])
        return ReceiptSplitResult(moves=moves, warnings=warnings, action=action,
                                  message=message, state=new_state)

    shares = split_group_items(body.items)
    try:
        split_check_targets(state, set(shares))
    except SplitError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    by_id = {f.id: f for f in state.funds}
    label = merchant or "Hóa đơn"
    rid = uuid.uuid4().hex[:10]
    pending: list[tuple[Transaction, str]] = []
    for i, fid in enumerate(shares):
        group = [it for it in body.items if it.fund_id == fid]
        names = ", ".join(it.name for it in group)
        pending.append((Transaction(
            id=f"m-{rid}-{i}", date=state.today, amount=shares[fid],
            direction=Direction.OUT, merchant=label, raw_desc=names[:RAW_DESC_MAX],
            channel=PaymentChannel.CASH, category=split_category(group, by_id.get(fid)),
        ), fid))
    recorded = [_record_cash(uid, state, tx, fid).transaction for tx, fid in pending]
    parts = ", ".join(f"{vnd(t.amount)} vào {by_id[t.fund_id].name}" for t in recorded
                      if t.fund_id in by_id)
    return ReceiptSplitResult(
        transactions=recorded, state=state,
        message=(f"Đã ghi hóa đơn tiền mặt {vnd(sum(shares.values()))}: {parts}. Tiền mặt nằm "
                 "ngoài MoMo nên số dư ví và các Quỹ giữ nguyên."))


@router.post("/users/{user_id}/routing-overrides")
def add_routing_override(uid: CurrentUser, override: RoutingOverride) -> list[RoutingOverride]:
    """User dạy Momchi "lần sau cũng vậy". Thay override cùng `match` (không phân biệt hoa
    thường); Quỹ phải tồn tại, chưa khóa với Momchi và không phải Quỹ Dự phòng."""
    match = override.match.strip()
    if len(match) < 2:
        raise HTTPException(status_code=422, detail="Từ khóa cần ít nhất 2 ký tự")
    store = get_store()
    state = load_state(store, uid)
    fund = next((f for f in state.funds if f.id == override.fund_id), None)
    if fund is None:
        raise HTTPException(status_code=422, detail=f"Không có Quỹ {override.fund_id}")
    if fund.ai_locked:
        raise HTTPException(status_code=422, detail=f"{fund.name} đang khóa với Momchi")
    if fund.type == FundType.BUFFER:
        raise HTTPException(status_code=422,
                            detail="Quỹ Dự phòng chỉ dùng qua \"Cần tiền gấp\"")
    if is_generic_keyword(match):
        raise HTTPException(
            status_code=422,
            detail=(f"Từ khóa \"{match}\" quá chung, sẽ kéo cả các dịch vụ cụ thể khác "
                    "(VD GrabFood, GrabBike). Hãy dùng từ khóa cụ thể hơn."))
    kept = [o for o in state.overrides if o.match.lower() != match.lower()]
    overrides = [*kept, RoutingOverride(match=match, fund_id=fund.id)]
    store.save_state(state.model_copy(update={"overrides": overrides}))
    return overrides


# ---------- Tổng kết tháng ----------


def _month_report(uid: str, month: str | None) -> tuple[UserState, MonthReport]:
    store = get_store()
    state = load_state(store, uid)
    stored = store.get_transactions(uid)
    txs = [t for t in stored if t.date <= state.today]
    labeled, _ = label_transactions(txs, state.today, allow_llm=False)
    analysis = analyze(txs, state.today, allow_llm=False)
    m = report_month(state.today, month)
    effect = _plan_effect(uid, state, m, labeled, analysis, stored)
    return state, month_report(state, labeled, store.list_actions(uid), m, analysis, effect)


def _plan_effect(uid: str, state: UserState, month: str, labeled: list[Transaction],
                 analysis: Analysis, stored: list[Transaction]) -> PlanEffect | None:
    """Chạy lại đúng tháng `month` (tới hôm qua) với kế hoạch hiện tại: để riêng được bao nhiêu,
    hóa đơn có luôn đủ không, Momchi báo trước mấy lần. Chưa có kế hoạch / chưa có ngày → None."""
    if not state.plan_approved or not state.funds:
        return None
    y, mo = int(month[:4]), int(month[5:7])
    start = date(y, mo, 1)
    end = min(date(y, mo, calendar.monthrange(y, mo)[1]), state.today - timedelta(days=1))
    if end < start:
        return None
    current = state.wallet_balance + sum(f.balance for f in state.funds)
    nxt = sorted(i.date for i in analysis.upcoming_income if i.date > end)
    try:
        sim = run_simulation(_plan_for_simulation(uid, state), labeled, start, end,
                             start_total(current, stored, start), rhythms=analysis.rhythms,
                             next_income=nxt[0] if nxt else None, user_id=uid,
                             overrides=state.overrides)
    except Exception:  # noqa: BLE001 — mô phỏng lỗi thì thẻ vẫn hiện phần còn lại
        log.exception("month report: mô phỏng lỗi")
        return None
    bills = {f.id for f in state.funds if f.type == FundType.BILLS}
    short = [e for e in sim.events if e.kind in ("low_balance", "shortfall")]
    return PlanEffect(set_aside=sim.set_aside,
                      bills_ok=not any(e.fund_id in bills for e in short),
                      warnings=len({e.date for e in short if e.kind == "shortfall"}),
                      days=len(sim.days))


@router.get("/users/{user_id}/month-report")
def get_month_report(uid: CurrentUser, month: str | None = None) -> MonthReport:
    """Tổng kết tháng (mặc định tháng trước): ngân sách từng Quỹ so với chi thật, khoản cố định,
    Momchi đã làm gì, để dành được bao nhiêu, đề xuất chỉnh tỉ lệ. Code tính, không gọi AI."""
    if month is not None and not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise HTTPException(status_code=422, detail="Tháng dạng YYYY-MM nha")
    return _month_report(uid, month)[1]


@router.post("/users/{user_id}/month-report/suggestion")
def apply_month_suggestion(uid: CurrentUser, body: MonthSuggestionApply,
                           month: str | None = None) -> Proposal:
    """Biến đề xuất chỉnh tỉ lệ của tổng kết tháng thành Lời dặn update_rule (chưa áp dụng)."""
    state, report = _month_report(uid, month)
    sug = next((x for x in report.suggestions if x.fund_id == body.fund_id), None)
    if sug is None:
        raise HTTPException(status_code=409, detail="Quỹ này không có đề xuất chỉnh tỉ lệ")
    store = get_store()
    ctx = AgentContext(
        state=state, proposals=store.list_proposals(uid), now=_now(state.today), user_text="",
        save_proposal=lambda p: store.save_proposal(uid, p),
        route=_tool_unavailable, simulate=_tool_unavailable, analysis=_tool_unavailable)
    try:
        propose_income_share(ctx, {
            "fund": sug.fund_id, "percent": body.percent, "mode": "set",
            "reason": (f"{sug.name} vượt ngân sách {sug.months_over} tháng liền: trung bình chi "
                       f"{vnd(sug.avg_spent)}/tháng, kế hoạch {vnd(sug.budget)}. Tăng phần "
                       f"{sug.name} nhận khi có tiền về từ {sug.current_pct:g}% lên "
                       f"{body.percent:g}% nhé?"),
            "if_not": (f"Nếu không, {sug.name} có thể tiếp tục hụt giữa tháng và ví phải chịu "
                       "phần thiếu."),
            "user_asked_again": True,
        })
    except ToolError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not ctx.created:
        raise HTTPException(status_code=409, detail="Momchi chưa tạo được việc cần duyệt")
    return ctx.created[-1]


def _tool_unavailable(*_args):
    raise RuntimeError("không dùng trong tổng kết tháng")


# ---------- Khóa để dành (người dùng tự khóa Quỹ) ----------


def _lock_call(uid: str, fn) -> UserState:
    store = get_store()
    state = load_state(store, uid)
    try:
        new = fn(state)
    except LockError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    store.save_state(new)
    return new


@router.put("/users/{user_id}/funds/{fund_id}/saving-lock")
def put_saving_lock(uid: CurrentUser, fund_id: str, body: SavingLockSet) -> UserState:
    """Khóa để dành tới `until` (hoặc kéo dài khóa đang có)."""
    return _lock_call(uid, lambda s: set_lock(s, fund_id, body.until))


@router.put("/users/{user_id}/funds/{fund_id}/ai-lock")
def put_ai_lock(uid: CurrentUser, fund_id: str, body: AiLockSet) -> UserState:
    """Khóa mức 1: Momchi không tự chuyển tiền vào / ra Quỹ (người dùng vẫn dùng được)."""
    return _lock_call(uid, lambda s: set_ai_lock(s, fund_id, body.locked))


@router.delete("/users/{user_id}/funds/{fund_id}/saving-lock")
def delete_saving_lock(uid: CurrentUser, fund_id: str) -> UserState:
    """Bỏ khóa đã hết hạn (còn hạn → 409, phải xin mở)."""
    return _lock_call(uid, lambda s: clear_lock(s, fund_id))


@router.post("/users/{user_id}/funds/{fund_id}/saving-lock/unlock")
def ask_unlock(uid: CurrentUser, fund_id: str, body: UnlockAsk) -> UserState:
    """Xin mở trước hạn: kiểm lý do + tên Quỹ, bắt đầu chờ 24 giờ. Chưa chuyển tiền."""
    return _lock_call(uid, lambda s: request_unlock(
        s, fund_id, amount=body.amount, reason=body.reason, confirm_name=body.confirm_name,
        end_lock=body.end_lock, now=_now(s.today)))


@router.delete("/users/{user_id}/funds/{fund_id}/saving-lock/unlock")
def drop_unlock(uid: CurrentUser, fund_id: str) -> UserState:
    return _lock_call(uid, lambda s: cancel_unlock(s, fund_id))


@router.post("/users/{user_id}/funds/{fund_id}/saving-lock/unlock/complete")
def finish_unlock(uid: CurrentUser, fund_id: str) -> UserState:
    """Hết giờ chờ: rút số đã xin về ví (Quỹ → ví, tổng tiền không đổi)."""
    return _lock_call(uid, lambda s: complete_unlock(s, fund_id, _now(s.today))[0])


# ---------- Cần tiền gấp (spec rescue) ----------


def _rescue_inputs(uid: str, state: UserState, day: date):
    """Analysis + chi trung bình/ngày theo danh mục từ lịch sử tới `day` (persona + phiên).
    Khoản thu dự báo đúng hôm nay chỉ coi là đã về khi có giao dịch IN trong ngày."""
    txs = [t for t in get_store().get_transactions(uid) if t.date <= day]
    labeled, _ = label_transactions(txs, day)
    return pending_income(analyze(txs, day), txs, day), category_daily_average(labeled, day)


def _scenario_date(uid: str) -> date | None:
    persona = _persona_of(uid)
    if persona is None:  # tài khoản thật: không có tình huống mẫu
        return None
    sc = personas.load_persona(persona).get("rescue_scenario")
    return date.fromisoformat(sc["date"]) if sc and sc.get("date") else None


def _is_pristine(state: UserState) -> bool:
    """Phiên chưa đụng tới: chưa duyệt kế hoạch, chưa có Quỹ / quy tắc / phương án ứng cứu."""
    return (not state.plan_approved and not state.funds and not state.rules
            and not state.rescue_plans and not state.advances)


def _load_scenario(uid: str, wipe: bool = True) -> UserState:
    """Nạp trạng thái mẫu ngay trước sự cố (fixtures/<persona>/state-rescue.json) vào phiên,
    "hôm nay" = rescue_scenario.date. `wipe`: xóa dữ liệu phát sinh của phiên trước."""
    if _persona_of(uid) is None:
        raise HTTPException(status_code=422,
                            detail="Tài khoản thật không có tình huống mẫu, bạn nhập số tiền "
                                   "cần gấp nha")
    day = _scenario_date(uid)
    data = _fixture(uid, "state-rescue")
    state = UserState.model_validate(data).model_copy(
        update={"user_id": uid, **({"today": day} if day else {})})
    store = get_store()
    if wipe:
        store.reset(uid)
    store.save_state(state)
    return state


@router.post("/users/{user_id}/rescue")
def rescue(uid: CurrentUser, body: RescueRequest) -> RescuePlan:
    """Phương án ứng cứu 2 lớp trên trạng thái thật của phiên, theo "hôm nay" của đồng hồ demo
    (dùng /clock để lùi về ngày rescue_scenario). Phiên chưa đụng tới ở đúng ngày đó, hoặc cờ
    `scenario`, thì nạp trạng thái mẫu ngay trước sự cố trước. Lưu nháp vào phiên để confirm theo
    id; không chuyển tiền."""
    store = get_store()
    state = load_state(store, uid)
    if body.scenario:
        state = _load_scenario(uid)
    elif state.today == _scenario_date(uid) and _is_pristine(state):
        # Phiên chưa đụng tới, đồng hồ đã ở ngày sự cố (/reset → /clock): nạp trạng thái mẫu.
        state = _load_scenario(uid, wipe=False)
    day = body.on_date or state.today
    if day != state.today:
        raise HTTPException(status_code=422,
                            detail="Chỉ lập phương án cho \"hôm nay\", đổi ngày bằng /clock nhé")
    analysis, daily = _rescue_inputs(uid, state, day)
    if body.payment is not None and any(t.id == body.payment.tx_id
                                        for t in store.get_transactions(uid)):
        raise HTTPException(status_code=409,
                            detail=f"Giao dịch {body.payment.tx_id} đã được ghi rồi nha")
    plan = plan_rescue(state, analysis, body.amount, body.reason, body.is_need, day,
                       plan_id=f"rescue-{uuid.uuid4().hex[:10]}", daily_by_category=daily,
                       payment=body.payment)
    day_real = datetime.now(VN_TZ).date()  # như /chat: đổi đồng hồ demo không reset giới hạn
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day_real)
    plan, calls = write_texts(plan, state, max_calls=left)
    trace.note(rescue_text_llm_calls=calls, rescue_layer=plan.layer, rescue_need=plan.need,
               rescue_is_need=plan.is_need, rescue_shortfall=plan.shortfall,
               rescue_sources=len(plan.sources), rescue_advances=len(plan.advances))
    if calls:
        store.add_llm_calls(uid, day_real, calls)
    store.save_state(remember_plan(state, plan))
    return plan


def _confirm(uid: str, plan_id: str, adjustments: dict[str, int],
             mode: str | None = None) -> RescueConfirmResult:
    store = get_store()
    state = load_state(store, uid)
    analysis, daily = _rescue_inputs(uid, state, state.today) if adjustments else (None, None)
    try:
        res = rescue_confirm(state, plan_id, adjustments, _now(state.today), analysis, daily,
                             mode=mode)
    except RescueError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    if res.transaction is not None:
        try:
            store.append_transaction(uid, res.transaction)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    store.save_state(res.state)
    if res.action is not None:
        store.append_action(uid, res.action)
    for p in res.proposals:
        store.save_proposal(uid, p)
    return RescueConfirmResult(state=res.state, plan=res.plan, action=res.action,
                               proposals=res.proposals, transaction=res.transaction,
                               message=res.message)


@router.post("/users/{user_id}/rescue/confirm")
def confirm_rescue_plan(uid: CurrentUser, body: RescueConfirmPlanRequest) -> RescueConfirmResult:
    """User bấm "Gom & thanh toán" ({plan, adjustments}). Chỉ dùng `plan.id` để tìm bản đã lưu
    (không tin số liệu client). Lớp 1 thực hiện ngay, lớp 2 thành Lời dặn. 404 không có phương
    án · 409 đã xác nhận / khác ngày · 422 nguồn vượt số dư, Quỹ khóa, trái quy tắc "muốn"."""
    return _confirm(uid, body.plan.id, body.adjustments, body.mode)


@router.post("/users/{user_id}/rescue/{plan_id}/confirm")
def confirm_rescue(
    uid: CurrentUser, plan_id: str, body: RescueConfirmRequest | None = None
) -> UserState:
    """Như POST /rescue/confirm, theo id trong đường dẫn; trả UserState (hợp đồng FE có sẵn)."""
    body = body or RescueConfirmRequest()
    return _confirm(uid, plan_id, body.adjustments, body.mode).state


@router.post("/users/{user_id}/holds/{hold_id}/settle")
def settle_hold_route(uid: CurrentUser, hold_id: str, body: HoldSettleRequest) -> HoldSettleResult:
    """Khoản tiền đã gom về ví thực tế hết bao nhiêu (`spent`; None = không dùng nữa): giữ lại
    phần còn phải trả qua app, phần thừa về lại đúng Quỹ đã lấy (rules/hold.py)."""
    store = get_store()
    state = load_state(store, uid)
    try:
        new_state, action, released, kept, message = settle_hold(
            state, hold_id, body.spent, _now(state.today))
    except HoldError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    store.save_state(new_state)
    if action is not None:
        store.append_action(uid, action)
    return HoldSettleResult(state=new_state, action=action, released=released, kept=kept,
                            message=message)


# ---------- Chat & Lời dặn (spec chat-agent) ----------


def _as_tool(fn):
    """Lỗi HTTP của route dùng lại trong tool (VD /simulate 422) → ToolError cho LLM."""
    def call(*args):
        try:
            return fn(*args)
        except HTTPException as exc:
            raise ToolError(str(exc.detail)) from exc
    return call


LEGACY_CHAT = "legacy"  # id API của phiên đầu (tin chưa gắn `session`)
CHAT_TITLE_MAX = 40


def _session_key(session_id: str | None) -> str | None:
    """Id ở API → giá trị lưu trong ChatMessage.session ("legacy"/rỗng = None)."""
    return None if session_id in (None, "", LEGACY_CHAT) else session_id


def _in_session(messages: list[ChatMessage], session_id: str | None) -> list[ChatMessage]:
    key = _session_key(session_id)
    return [m for m in messages if m.session == key]


def _chat_sessions(messages: list[ChatMessage], current: str | None) -> list[ChatSessionInfo]:
    """Các cuộc trò chuyện có tin nhắn, mới nhất trước (theo tin cuối)."""
    order: dict[str | None, list[ChatMessage]] = {}
    last_pos: dict[str | None, int] = {}
    for i, m in enumerate(messages):
        order.setdefault(m.session, []).append(m)
        last_pos[m.session] = i
    out: list[tuple[int, ChatSessionInfo]] = []
    for key, items in order.items():
        first_user = next((t for m in items if m.role == "user" and (t := m.text.strip())), "")
        if len(first_user) > CHAT_TITLE_MAX:
            first_user = first_user[: CHAT_TITLE_MAX - 1].rstrip() + "…"
        out.append((last_pos[key], ChatSessionInfo(
            id=key or LEGACY_CHAT, title=first_user or "Cuộc trò chuyện",
            started_at=items[0].at, last_at=items[-1].at, count=len(items),
            current=key == current)))
    return [info for _, info in sorted(out, key=lambda t: t[0], reverse=True)]


@router.get("/users/{user_id}/chat")
def chat_history(uid: CurrentUser, session: str | None = None) -> list[ChatMessage]:
    """Tin nhắn Hỏi Momchi của một cuộc trò chuyện, cũ trước. Mặc định là cuộc hiện tại;
    `?session=<id>` (hoặc `legacy`) để đọc lại cuộc khác."""
    store = get_store()
    if session is None:
        state = store.get_state(uid)  # chưa có state thì chưa có phiên nào: cuộc đầu
        session = state.chat_session if state else None
    return _in_session(store.list_chat(uid), session)


@router.get("/users/{user_id}/chat/sessions")
def chat_sessions(uid: CurrentUser) -> list[ChatSessionInfo]:
    """Các cuộc trò chuyện (có tin nhắn), mới nhất trước; `current` đánh dấu cuộc đang dùng."""
    store = get_store()
    state = store.get_state(uid)
    return _chat_sessions(store.list_chat(uid), state.chat_session if state else None)


@router.post("/users/{user_id}/chat/sessions")
def chat_new_session(uid: CurrentUser) -> ChatSessionCreated:
    """"Cuộc trò chuyện mới": tạo id phiên, đặt làm hiện tại. Tin gửi sau đó chỉ dùng ngữ cảnh
    của phiên này (các phiên cũ vẫn đọc lại được)."""
    store = get_store()
    state = load_state(store, uid)
    state.chat_session = f"s-{uuid.uuid4().hex[:10]}"
    store.save_state(state)
    return ChatSessionCreated(session=state.chat_session,
                              sessions=_chat_sessions(store.list_chat(uid), state.chat_session))


@router.put("/users/{user_id}/chat/sessions/current")
def chat_switch_session(uid: CurrentUser, body: ChatSessionSwitch) -> ChatSessionCreated:
    """"Tiếp tục trò chuyện này": đặt một cuộc đã có tin nhắn (hoặc `legacy`) làm hiện tại."""
    store = get_store()
    state = load_state(store, uid)
    messages = store.list_chat(uid)
    if _session_key(body.session) != state.chat_session and not _in_session(messages, body.session):
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc trò chuyện này")
    state.chat_session = _session_key(body.session)
    store.save_state(state)
    return ChatSessionCreated(session=body.session if state.chat_session else LEGACY_CHAT,
                              sessions=_chat_sessions(messages, state.chat_session))


@router.post("/users/{user_id}/chat")
def chat(uid: CurrentUser, body: ChatRequest) -> ChatMessage:
    """Một tin nhắn → câu trả lời của Momchi + Lời dặn mới (chưa áp dụng gì, trừ ghi khoản tiền
    mặt user tự khai). Tối đa 5 lần gọi LLM / tin, LLM_DAILY_LIMIT_PER_USER lần / ngày."""
    store = get_store()
    state = load_state(store, uid)
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Bạn nhắn gì đó cho Momchi nhé")
    session = state.chat_session
    history = _in_session(store.list_chat(uid), session)  # chỉ ngữ cảnh của cuộc hiện tại
    now = _now(state.today)
    recent = " ".join(m.text for m in history[-HISTORY_SENT:] if m.role == "user")

    def upto_today() -> list[Transaction]:
        return [t for t in store.get_transactions(uid) if t.date <= state.today]

    ctx = AgentContext(
        state=state, proposals=store.list_proposals(uid), now=now, user_text=f"{recent} {text}",
        current_text=text,
        save_proposal=lambda p: store.save_proposal(uid, p),
        route=_as_tool(lambda tx: _route_and_apply(uid, tx, ctx.llm_budget)),
        simulate=_as_tool(lambda: simulate(uid)),
        analysis=_as_tool(lambda: get_analysis(uid)),
        # Tiền mặt: chỉ ghi giao dịch (không chuyển tiền, không đổi state).
        record=lambda tx: store.append_transaction(uid, tx),
        classify=lambda tx: _classify(tx, ctx.state, ctx.llm_budget).get(tx.id),
        real_clock=identity.is_account(uid),
        quick_analysis=lambda: analyze(upto_today(), state.today, allow_llm=False),
        transactions=upto_today,
        add_planned=lambda item: _append_planned(uid, item),
    )
    day = datetime.now(VN_TZ).date()  # ngày thật: đổi đồng hồ demo không reset giới hạn
    left = get_settings().llm_daily_limit_per_user - store.llm_calls(uid, day)
    try:
        llm = get_llm()
    except Exception:  # noqa: BLE001 — VD thiếu quyền Bedrock: trả lời bằng code
        llm = None
    # Ghi lượt ngay sau mỗi lần gọi LLM: request lỗi / timeout giữa chừng vẫn bị tính.
    res = run_chat(ctx, text, history, llm, left,
                   on_llm_calls=lambda n: store.add_llm_calls(uid, day, n))
    trace.note(chat_llm_calls=res.llm_calls,
               chat_proposals=[p.kind for p in res.message.proposals],
               chat_reply=res.message.text)
    reply = res.message.model_copy(update={"session": session})
    store.append_chat(uid, ChatMessage(role="user", text=text, at=now, session=session))
    store.append_chat(uid, reply)
    return reply


def _append_planned(uid: str, item: PlannedSpend) -> None:
    """Đọc state mới nhất rồi mới thêm: chat chạy lâu, không đè thay đổi của request khác."""
    store = get_store()
    state = load_state(store, uid)
    store.save_state(state.model_copy(update={"planned": [*state.planned, item]}))


@router.delete("/users/{user_id}/planned/{planned_id}")
def cancel_planned(uid: CurrentUser, planned_id: str) -> UserState:
    """Xóa một khoản dự định khỏi Lịch tiền (chỉ là lời nhắc, không có tiền nào di chuyển)."""
    store = get_store()
    state = load_state(store, uid)
    if not any(p.id == planned_id and p.status == "planned" for p in state.planned):
        raise HTTPException(status_code=404, detail="Không thấy khoản dự định này")
    planned = [p.model_copy(update={"status": "cancelled"}) if p.id == planned_id else p
               for p in state.planned]
    state = state.model_copy(update={"planned": planned})
    store.save_state(state)
    return state


# ---------- Quỹ nhóm tạm (Cần tiền gấp → nhờ gia đình góp) ----------


def _group_call(uid: str, fn) -> UserState:
    store = get_store()
    state = load_state(store, uid)
    try:
        new_state, tx = fn(state)
    except group_rules.GroupFundError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    if tx is not None:
        store.append_transaction(uid, tx)
    store.save_state(new_state)
    return new_state


@router.post("/users/{user_id}/group-funds/{group_id}/contribute")
def group_contribute(uid: CurrentUser, group_id: str, body: GroupContributeRequest) -> UserState:
    """Ghi một lần người thân góp vào Quỹ nhóm (không đổi ví / Quỹ của người dùng)."""
    return _group_call(uid, lambda st: (
        group_rules.contribute(st, group_id, body.amount, body.who, st.today), None))


@router.post("/users/{user_id}/group-funds/{group_id}/withdraw")
def group_withdraw(uid: CurrentUser, group_id: str, body: GroupWithdrawRequest) -> UserState:
    """Rút tiền Quỹ nhóm về ví: Quỹ nhóm giảm đúng bằng số ví tăng, ghi giao dịch tiền vào."""
    tx_id = f"grp-{uuid.uuid4().hex[:10]}"
    return _group_call(uid, lambda st: group_rules.withdraw(st, group_id, body.amount, st.today,
                                                            tx_id))


@router.post("/users/{user_id}/group-funds/{group_id}/close")
def group_close(uid: CurrentUser, group_id: str) -> UserState:
    """Đóng Quỹ nhóm (phải rút hết tiền về ví trước)."""
    return _group_call(uid, lambda st: (group_rules.close(st, group_id), None))


@router.get("/users/{user_id}/dev/trace")
def dev_trace(uid: CurrentUser) -> list[dict]:
    """AI Lab: các request gần nhất có header X-Momchi-Trace (chỉ local, store memory)."""
    if not devtrace.enabled():
        raise HTTPException(status_code=404, detail="Chỉ có khi chạy local")
    return devtrace.traces(uid)


@router.delete("/users/{user_id}/dev/trace")
def dev_trace_clear(uid: CurrentUser) -> dict:
    if not devtrace.enabled():
        raise HTTPException(status_code=404, detail="Chỉ có khi chạy local")
    devtrace.clear(uid)
    return {"ok": True}


@router.get("/users/{user_id}/proposals")
def list_proposals(uid: CurrentUser, status: ProposalStatus | None = None) -> list[Proposal]:
    """Lời dặn của phiên, mới nhất trước; `?status=pending` để lọc."""
    items = get_store().list_proposals(uid)
    return [p for p in reversed(items) if status is None or p.status == status]


def _find_proposal(uid: str, pid: str) -> Proposal:
    p = next((p for p in get_store().list_proposals(uid) if p.id == pid), None)
    if p is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy việc cần duyệt {pid}")
    return p


def _approve_income(uid: str, state: UserState, p: Proposal) -> Proposal:
    """Duyệt Lời dặn `record_income` (chat soạn khi người dùng kể vừa nhận tiền): ghi khoản thu
    y như form "Thu" của POST /transactions (ví += amount rồi quy tắc khi có tiền về theo quyền;
    tiền mặt chỉ ghi để theo dõi). Câu báo kết quả lưu vào `payload.result`."""
    if p.status != ProposalStatus.PENDING:
        raise HTTPException(status_code=409, detail="Việc này đã được xử lý rồi nha.")
    try:
        amount = int(p.payload.get("amount", 0))
    except (TypeError, ValueError):
        amount = 0
    if amount <= 0:
        raise HTTPException(status_code=409, detail="Việc này thiếu số tiền nên chưa ghi được.")
    source = str(p.payload.get("source") or "Tiền về")
    cash = bool(p.payload.get("cash"))
    tx = Transaction(
        id=f"m-{uuid.uuid4().hex[:12]}", date=state.today, amount=amount,
        direction=Direction.IN, merchant=source, raw_desc=source,
        channel=PaymentChannel.CASH if cash else PaymentChannel.TRANSFER,
    )
    res = _record_cash_in(uid, state, tx) if cash else _record_income(uid, state, tx)
    approved = p.model_copy(update={
        "status": ProposalStatus.APPROVED, "decided_on": state.today,
        "payload": {**p.payload, "tx_id": tx.id, "result": res.message},
    })
    get_store().save_proposal(uid, approved)
    return approved


@router.post("/users/{user_id}/proposals/{pid}/approve")
def approve_proposal(uid: CurrentUser, pid: str,
                     body: ProposalDecision | None = None) -> Proposal:
    """User duyệt: lúc này mới áp dụng (chuyển nội bộ / đổi Quỹ / quy tắc / mức tự động), bảo toàn
    tiền. 409 nếu không còn chờ duyệt hoặc không áp dụng được; 422 nếu thiếu lựa chọn."""
    store = get_store()
    state = load_state(store, uid)
    p = _find_proposal(uid, pid)
    if p.kind == "record_income":
        return _approve_income(uid, state, p)
    tx_id = p.payload.get("tx_id")
    tx = (next((t for t in store.list_appended_transactions(uid) if t.id == tx_id), None)
          if tx_id else None)
    paid = (next((a for a in reversed(store.list_actions(uid))
                  if a.action == PAYMENT_ACTION and not a.undone
                  and a.payload.get("tx_id") == tx_id), None) if tx_id else None)
    try:
        res = apply_proposal(state, p, _now(state.today), body, tx=tx, payment_action=paid)
    except ApplyError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    if res.new_tx is not None:  # thanh toán gốc (lần trước thất bại) vừa hoàn tất
        try:
            store.append_transaction(uid, res.new_tx)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    store.save_state(res.state)
    for a in res.actions:
        store.append_action(uid, a)
    if res.tx is not None:
        store.replace_transaction(uid, res.tx)
    known = {q.id for q in store.list_proposals(uid)}
    for q in res.proposals:
        if q.id not in known:
            store.save_proposal(uid, q)
    store.save_proposal(uid, res.proposal)
    check_raise_autonomy(uid)
    return res.proposal


@router.post("/users/{user_id}/proposals/{pid}/reject")
def reject_proposal(uid: CurrentUser, pid: str) -> Proposal:
    """Bỏ qua: ghi ngày bỏ qua (đồng hồ demo); không hỏi lại trong `snooze_days` từ ngày này."""
    store = get_store()
    state = load_state(store, uid)
    try:
        p = reject(_find_proposal(uid, pid), state.today)
    except ApplyError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    store.save_proposal(uid, p)
    return p


# ---------- Quyền của Momchi ----------


def check_raise_autonomy(uid: str) -> list[Proposal]:
    """Tạo (và lưu) Lời dặn `raise_autonomy` nếu user đã duyệt cùng một loại việc đủ
    RAISE_AFTER lần. Chỉ hỏi, không nâng mức. Luồng duyệt Lời dặn (spec chat-agent) gọi hàm này
    sau mỗi lần duyệt; GET /autonomy cũng gọi để màn Quyền luôn thấy đề xuất mới nhất."""
    store = get_store()
    state = load_state(store, uid)
    new = raise_autonomy_proposals(state.autonomy, store.list_proposals(uid), state.today)
    for p in new:
        store.save_proposal(uid, p)
    return new


@router.get("/users/{user_id}/autonomy")
def get_autonomy(uid: CurrentUser) -> AutonomySettings:
    """Quyền của Momchi trong phiên (mặc định: hỏi trước; trừ đúng Quỹ + ví đệm tự làm)."""
    check_raise_autonomy(uid)
    return load_state(get_store(), uid).autonomy


@router.put("/users/{user_id}/autonomy")
def put_autonomy(uid: CurrentUser, settings: AutonomySettings) -> AutonomySettings:
    """User đặt mức tự động / Tạm dừng / hạn mức. 422 nếu đặt mức cho việc trong NEVER_AUTO
    hoặc loại việc không tồn tại."""
    errors = validate_settings(settings)
    if errors:
        raise HTTPException(status_code=422, detail=errors)
    store = get_store()
    state = load_state(store, uid)
    store.save_state(state.model_copy(update={"autonomy": settings}))
    return settings


@router.get("/users/{user_id}/actions-log")
def list_actions(uid: CurrentUser) -> list[ActionLog]:
    """Nhật ký vun vén của phiên, mới nhất trước."""
    return list(reversed(get_store().list_actions(uid)))


@router.post("/users/{user_id}/actions-log/{aid}/undo")
def undo_action(uid: CurrentUser, aid: str) -> ActionLog:
    """Hoàn tác một việc (chỉ khi "bây giờ" theo đồng hồ demo ≤ undo_until): đảo ngược chuyển
    tiền nội bộ, đánh dấu undone. 409 nếu đã hết hạn / đã hoàn tác / tiền đã được dùng."""
    store = get_store()
    state = load_state(store, uid)
    actions = store.list_actions(uid)
    action = next((a for a in actions if a.id == aid), None)
    if action is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy việc {aid}")
    blocked = superseded_block(action, actions)
    if blocked:
        raise HTTPException(status_code=409, detail=blocked)
    try:
        res = undo(state, action, _now(state.today))
    except UndoError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    if res.tx_id:
        tx = next((t for t in store.list_appended_transactions(uid) if t.id == res.tx_id), None)
        if tx is not None:  # khoản chi giờ do ví chịu: bỏ nhãn Quỹ
            store.replace_transaction(uid, tx.model_copy(update={"fund_id": None}))
        # Lời dặn hỏi Quỹ của giao dịch này không còn "Momchi tạm trừ vào…" nữa.
        confirm = next((p for p in store.list_proposals(uid)
                        if p.id == f"p-{res.tx_id}-confirm"
                        and p.status == ProposalStatus.PENDING), None)
        if confirm is not None:
            store.save_proposal(uid, uncharge_confirm(confirm))
    elif action.action == ROUTING_CHANGE and action.payload.get("tx_id"):
        tx = next((t for t in store.list_appended_transactions(uid)
                   if t.id == action.payload["tx_id"]), None)
        if tx is not None:  # hoàn tác "Đổi Quỹ": Quỹ cũ chịu lại khoản chi
            store.replace_transaction(uid, tx.model_copy(
                update={"fund_id": action.payload.get("prev_fund")}))
        orig = restore_superseded(action, actions)
        if orig is not None:  # lần trừ gốc hoàn tác lại được như trước
            store.append_action(uid, orig)
    store.save_state(res.state)
    store.append_action(uid, res.action)
    return res.action
