"""Tools của chat agent (spec chat-agent R2).

- Chỉ đọc: `get_state`, `get_analysis`, `simulate` → JSON tóm tắt do code tính.
- Chỉ tạo Lời dặn (pending, có reason + if_not), không đổi Quỹ: `propose_fund`,
  `propose_rule_change`, `start_rescue`.
- `log_cash_expense`: user tự khai một khoản đã chi bằng tiền mặt → chỉ GHI giao dịch (kênh
  `cash`, gắn danh mục + Quỹ để theo dõi ngân sách) qua `ctx.record`. Tiền mặt nằm ngoài MoMo nên
  không chuyển tiền trong app, không bao giờ thất bại, không qua process_payment / Cần tiền gấp.
- `propose_fund`: đã có Quỹ cùng id / tên → không tạo trùng; trả Quỹ hiện có, kèm Lời dặn
  update_fund / update_rule nếu user nói mục tiêu mới. Chỉ thêm hậu tố "-2" khi user nói rõ muốn
  Quỹ riêng (`separate=true`).

Số liệu do code tính: mức góp Quỹ Mục tiêu; số tiền của `log_cash_expense` / `start_rescue` phải
có trong TIN NHẮN HIỆN TẠI (`current_text`, mỗi số dùng một lần mỗi lượt), `propose_fund` được
dùng cả lịch sử gần đây (`user_text`).
Lỗi → `ToolError` (loop gửi lại LLM dạng toolResult status=error để LLM tự sửa).
"""

from __future__ import annotations

import math
import re
import unicodedata
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from pydantic import ValidationError

from app.agent.context import vnd as short_vnd
from app.agent.proposals import RULE, is_snoozed, new_errors
from app.analyzer.patterns import next_sales
from app.llm.client import LLMLimitReached  # re-export: chỗ cũ import từ đây
from app.models import (
    WALLET_ID,
    Analysis,
    Category,
    Direction,
    Fund,
    FundType,
    GoalContribution,
    PaymentChannel,
    PlannedSpend,
    Proposal,
    ProposalStatus,
    RescueRequest,
    RouteResult,
    SimulationResult,
    Transaction,
    UserState,
)
from app.rules.payment import vnd
from app.rules.rescue import buffer_surplus
from app.rules.routing import route_payment

CONTRIB_STEP = 10_000
CASH_MERCHANT = "Tiền mặt"
PROPOSABLE_FUND_TYPES = {FundType.GOAL, FundType.SPENDING, FundType.SAVING}
DEFAULT_EMOJI = {FundType.GOAL: "🎯", FundType.SPENDING: "💰", FundType.SAVING: "🌱"}


class ToolError(Exception):
    def __init__(self, errors: list[str] | str):
        self.errors = [errors] if isinstance(errors, str) else errors
        super().__init__("; ".join(self.errors))


@dataclass
class LLMBudget:
    """Lượt LLM còn lại trong ngày của một tin nhắn chat. `on_use(n)` ghi ngay vào store sau mỗi
    lần gọi (không đợi run_chat xong), dùng chung cho vòng chat và phân loại giao dịch lạ."""

    left: int
    on_use: Callable[[int], None] | None = None
    used: int = 0

    def use(self, n: int = 1) -> None:
        if n <= 0:
            return
        self.used += n
        self.left -= n
        if self.on_use is not None:
            self.on_use(n)


class BudgetedLLM:
    """Bọc LLM client: mỗi lần converse trừ 1 lượt; hết lượt → LLMLimitReached (bên gọi coi như
    LLM lỗi và dùng từ khóa)."""

    def __init__(self, llm: Any, budget: LLMBudget):
        self.llm = llm
        self.budget = budget

    def converse(self, *args, **kwargs):
        if self.budget.left <= 0:
            raise LLMLimitReached("Hết lượt LLM trong ngày")
        self.budget.use(1)
        return self.llm.converse(*args, **kwargs)


@dataclass
class AgentContext:
    """Dữ liệu + tác dụng phụ cho tool. Routes tiêm các hàm cần store / logic khác vào."""

    state: UserState
    proposals: list[Proposal]  # Lời dặn đã có (theo thứ tự tạo)
    now: datetime
    user_text: str  # tin hiện tại + vài tin gần đây của user (cho propose_fund)
    save_proposal: Callable[[Proposal], None]
    route: Callable[[Transaction], RouteResult]  # thanh toán qua MoMo (không dùng cho tiền mặt)
    simulate: Callable[[], SimulationResult]
    analysis: Callable[[], Analysis]
    created: list[Proposal] = field(default_factory=list)  # Lời dặn mới trong lượt chat
    new_id: Callable[[str], str] = lambda prefix: f"{prefix}-{uuid.uuid4().hex[:10]}"
    current_text: str | None = None  # chỉ tin nhắn hiện tại; None = dùng user_text
    # Tin trước của user khi Momchi vừa hỏi lại ("đã chi rồi hay sắp đi?"): tin hiện tại không có
    # số tiền thì được dùng số tiền ở tin đó (một lần). None = không có câu hỏi đang chờ.
    followup_text: str | None = None
    llm_budget: LLMBudget | None = None  # run_chat đặt; route dùng để phân loại bằng LLM
    used_amounts: list[int] = field(default_factory=list)  # số tiền đã dùng trong lượt này
    # Ghi giao dịch tiền mặt vào store (routes tiêm vào); None = chỉ trả kết quả (test).
    record: Callable[[Transaction], None] | None = None
    # Phân loại giao dịch lạ bằng LLM (routes tiêm vào, tôn trọng giới hạn lượt); None = từ khóa.
    classify: Callable[[Transaction], tuple[Category, float] | None] | None = None
    # Tài khoản thật đi theo ngày thật; khách/demo dùng đồng hồ demo (chỉ đổi câu chữ cho LLM).
    real_clock: bool = False
    # Phân tích không gọi LLM (từ khóa + cache) cho khối số liệu; None = dùng `analysis`.
    quick_analysis: Callable[[], Analysis] | None = None
    # Giao dịch tới hôm nay (lịch sử + phiên) cho khối số liệu: bỏ khoản cố định đã trả kỳ này.
    transactions: Callable[[], list[Transaction]] | None = None
    # Ghi khoản dự định vào state (routes tiêm vào: đọc state mới nhất rồi lưu); None = chỉ thêm
    # vào ctx.state (test).
    add_planned: Callable[[PlannedSpend], None] | None = None

    def amount_available(self, amount: int) -> bool:
        """`amount` có trong tin nhắn hiện tại (hoặc tin trước, nếu đây là câu trả lời cho câu
        Momchi vừa hỏi và không có số tiền nào) và chưa dùng hết số lần xuất hiện."""
        said = parse_vnd_all(self.user_text if self.current_text is None else self.current_text)
        if not said and self.followup_text:
            said = parse_vnd_all(self.followup_text)
        return said.count(amount) > self.used_amounts.count(amount)

    def take_amount(self, amount: int) -> None:
        self.used_amounts.append(amount)

    @property
    def today(self) -> date:
        return self.state.today

    def add_proposal(self, p: Proposal) -> Proposal:
        """Lưu Lời dặn mới; trùng `payload.key` đang chờ duyệt → không tạo thêm, đưa lại thẻ cũ
        vào câu trả lời để user duyệt luôn."""
        key = p.payload.get("key")
        for old in [*self.proposals, *self.created]:
            if key and old.payload.get("key") == key and old.status == ProposalStatus.PENDING:
                if all(c.id != old.id for c in self.created):
                    self.created.append(old)
                return old
        p = p.model_copy(update={"created_on": self.today})
        self.save_proposal(p)
        self.created.append(p)
        return p

    def check_snooze(self, key: str, args: dict) -> None:
        until = is_snoozed(self.proposals, key, self.today, self.state.autonomy.snooze_days)
        if until and not args.get("user_asked_again"):
            raise ToolError(
                f"Bạn đã bỏ qua đề xuất tương tự gần đây; Momchi không đề xuất lại trước "
                f"{until.isoformat()} trừ khi người dùng vừa nhờ lại rõ ràng "
                "(khi đó gọi lại với user_asked_again=true).")


# ---------- tiện ích ----------

# Nhóm 3: kiểu nói tắt "1tr7" = 1,7tr, "2tr750" = 2,75tr, "1k5" = 1.500đ (chữ số sau đơn vị).
_AMOUNT_RE = re.compile(
    r"(\d+(?:[.,]\d+)*)\s*(k|nghìn|nghin|ngàn|ngan|tr|triệu|trieu|củ|cu|đ|d|vnd|vnđ)?"
    r"(\d{1,3})?(?![\w])",
    re.IGNORECASE)
# Ngày ("2026-12-03", "3/12", "3/12/2026") không phải tiền: bỏ trước khi tìm số tiền.
_DATE_RE = re.compile(r"\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b")


# "1tr2" = 1,2 triệu, "2tr50" = 2,5 triệu, "1 củ 5" = 1,5 triệu (cách nói hằng ngày).
_TR_TAIL_RE = re.compile(r"(\d+)\s*(?:tr|triệu|trieu|củ|cu)\s*(\d{1,3})(?![\d\w])", re.IGNORECASE)


def parse_vnd_all(text: str) -> list[int]:
    """Mọi số tiền trong câu tiếng Việt: "55k", "3 triệu", "1,5tr", "200 nghìn", "55.000đ",
    "1tr2", "1 củ 5", "1k5"."""
    text = _TR_TAIL_RE.sub(
        lambda m: f"{int(m.group(1)) * 1_000_000 + int(m.group(2).ljust(3, '0')) * 1_000}đ",
        text)
    out = []
    for m in _AMOUNT_RE.finditer(_DATE_RE.sub(" ", text)):
        num, unit, tail = m.group(1), (m.group(2) or "").lower(), m.group(3)
        if tail and unit in ("tr", "triệu", "trieu", "củ", "cu", "k") and num.isdigit():
            mult = 1_000 if unit == "k" else 1_000_000
            out.append(int(round((int(num) + int(tail) / 10 ** len(tail)) * mult)))
            continue
        if tail:  # "55đ12": không phải cách viết tiền
            continue
        if unit in ("tr", "triệu", "trieu", "củ", "cu"):
            mult = 1_000_000
        elif unit in ("k", "nghìn", "nghin", "ngàn", "ngan"):
            mult = 1_000
        else:
            mult = 1
        parts = re.split(r"[.,]", num)
        if mult > 1 and len(parts) == 2 and len(parts[1]) <= 2:  # "1,5tr" / "2.25tr": thập phân
            value = float(f"{parts[0]}.{parts[1]}")
        else:  # "55.000đ", "1.200.000": dấu phân cách hàng nghìn
            value = float("".join(parts))
        amount = int(round(value * mult))
        if mult == 1 and amount < 1_000:  # "2 người", "ngày 5": không phải tiền
            continue
        out.append(amount)
    return out


def parse_vnd(text: str) -> int | None:
    amounts = parse_vnd_all(text)
    return amounts[0] if amounts else None


def slug(name: str) -> str:
    """"Quỹ Đà Lạt" → "da-lat" (id Quỹ hợp lệ của validator)."""
    s = re.sub(r"^\s*quỹ\s+", "", name.strip(), flags=re.IGNORECASE).replace("đ", "d")
    s = s.replace("Đ", "D")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40].strip("-")
    return s or "muc-tieu"


MIN_GOAL_DAYS = 7  # dưới 1 tuần thì để dành theo tuần không có nghĩa
_TET = {2026: date(2026, 2, 17), 2027: date(2027, 2, 6), 2028: date(2028, 1, 26)}


def deadline_from_text(text: str, today: date) -> date | None:
    """Mốc thời gian nói trong câu → ngày: "mai", "ngày kia/mốt", "cuối tuần", "tuần sau",
    "tháng sau", "Tết". Không thấy → None."""
    t = f" {text.lower()} "
    if re.search(r"\b(ngày mai|mai|tomorrow)\b", t) and "mai mốt" not in t:
        return today + timedelta(days=1)
    if re.search(r"\b(ngày kia|ngày mốt|mốt)\b", t):
        return today + timedelta(days=2)
    if re.search(r"\b(hôm nay|tối nay|chiều nay|trưa nay)\b", t):
        return today
    if "cuối tuần" in t:
        return today + timedelta(days=(5 - today.weekday()) % 7 or 7)  # thứ 7 gần nhất
    if "tuần sau" in t:
        return today + timedelta(days=7)
    if "tháng sau" in t:
        return (today.replace(day=1) + timedelta(days=32)).replace(day=1)
    if re.search(r"\btết\b", t):
        for y in sorted(_TET):
            if _TET[y] > today:
                return _TET[y]
    return None


def weekly_contribution(target: int, have: int, today: date, deadline: date) -> tuple[int, int]:
    """(mức góp mỗi tuần làm tròn lên 10k, số tuần) để tới `deadline` đủ `target`."""
    weeks = max(1, math.ceil((deadline - today).days / 7))
    need = max(0, target - have)
    return math.ceil(need / weeks / CONTRIB_STEP) * CONTRIB_STEP, weeks


def _short_date(d: date) -> str:
    return f"{d.day}/{d.month}"


def _fund_json(f: Fund) -> dict:
    out = {"id": f.id, "name": f.name, "emoji": f.emoji, "type": f.type.value,
           "balance": f.balance, "categories": [c.value for c in f.categories]}
    if f.target is not None:
        out["target"] = f.target
    if f.deadline is not None:
        out["deadline"] = f.deadline.isoformat()
    if f.ai_locked:
        out["ai_locked"] = True
    return out


def _require_text(args: dict, key: str) -> str:
    value = str(args.get(key) or "").strip()
    if not value:
        raise ToolError(f"Thiếu '{key}' (1 câu tiếng Việt).")
    return value


# ---------- tool chỉ đọc ----------


def _pct(v: float) -> str:
    return f"{v * 100:.1f}".rstrip("0").rstrip(".").replace(".", ",") + "%"


def rule_summary(i: int, r: Any) -> str:
    """Một dòng cho một quy tắc: index, loại, số chính (tiền / % / ngày). Đủ trường: get_state
    với rule_index."""
    t = r.type
    if t == "on_income_split":
        parts = [f"{k} {_pct(v)}" for k, v in r.allocations.items()]
        fill = "".join(f"; bù {k} tới {short_vnd(v)}" for k, v in r.fill_to.items())
        tail = f"; tới {r.expires_on.isoformat()}" if r.expires_on else ""
        body = f"chia {', '.join(parts)}{fill}; từ {short_vnd(r.min_income)}{tail}"
    elif t == "daily_allowance":
        tail = f" tới {r.expires_on.isoformat()}" if r.expires_on else ""
        body = f"{short_vnd(r.amount)}/ngày từ {r.from_fund}{tail}"
    elif t == "sweep_leftover":
        body = f"phần dư → {r.to_fund} ({r.period}), giữ ví {short_vnd(r.keep_in_wallet)}"
    elif t == "sweep_surplus":
        body = (f"có tiền về từ {short_vnd(r.min_income)}: gom phần vượt mức cần của Quỹ chi "
                f"tiêu → {r.to_fund}")
    elif t == "bill_reserve":
        body = f"{r.name} {short_vnd(r.amount)} ngày {r.day_of_month} ({r.fund_id})"
    elif t == "goal_contribution":
        body = f"góp {short_vnd(r.amount)} {r.period} → {r.fund_id}"
    elif t == "restock_reserve":
        body = (f"{r.name} {short_vnd(r.expected_amount)} ngày {r.next_date.isoformat()}, "
                f"{r.interval_days} ngày/lần ({r.fund_id})")
    elif t == "wallet_float":
        body = f"ví giữ {short_vnd(r.target)}, nạp từ {r.top_up_from}"
    else:  # repay_first
        body = "hoàn khoản ứng trước khi chia"
    return f"{i} {t}: {body}"


def _rule_funds(r: Any) -> set[str]:
    """Id các Quỹ một quy tắc dùng tới."""
    ids = {getattr(r, k, None) for k in ("fund_id", "from_fund", "to_fund", "top_up_from")}
    ids |= set(getattr(r, "allocations", {})) | set(getattr(r, "fill_to", {}))
    return {i for i in ids if i}


def _fund_brief(f: Fund) -> dict:
    """Quỹ cho get_state (không emoji, không danh mục trống)."""
    out = _fund_json(f)
    out.pop("emoji", None)
    if not out["categories"]:
        out.pop("categories")
    return out


def get_state(ctx: AgentContext, args: dict) -> dict:
    """Mặc định: ví, các Quỹ, mỗi quy tắc một dòng. `rule_index` → đủ trường một quy tắc (để sửa
    bằng propose_rule_change); `fund` (tên / id) → một Quỹ + đủ trường các quy tắc dùng Quỹ đó."""
    s = ctx.state
    if args.get("rule_index") is not None:
        try:
            idx = int(args["rule_index"])
        except (TypeError, ValueError) as exc:
            raise ToolError("rule_index là số nguyên.") from exc
        if not 0 <= idx < len(s.rules):
            raise ToolError(f"rule_index phải trong 0..{len(s.rules) - 1}.")
        return {"rule_index": idx, "rule": s.rules[idx].model_dump(mode="json")}
    if args.get("fund"):
        f = _find_fund(ctx, str(args["fund"]))
        used = [{"index": i, **r.model_dump(mode="json")} for i, r in enumerate(s.rules)
                if f.id in _rule_funds(r)]
        out = {"fund": _fund_brief(f) | {"interest_on": f.interest_on}, "rules": used}
        if f.saving_lock is not None:
            out["saving_lock_until"] = f.saving_lock.until.isoformat()
        return out
    out: dict[str, Any] = {
        "today": s.today.isoformat(), "plan_approved": s.plan_approved,
        "wallet_balance": s.wallet_balance, "funds": [_fund_brief(f) for f in s.funds],
        "rules": [rule_summary(i, r) for i, r in enumerate(s.rules)],
    }
    if s.advances:
        out["advances"] = [{"from_fund": a.from_fund, "amount": a.amount, "repaid": a.repaid,
                            "repay_by": a.repay_by.isoformat()} for a in s.advances]
    out["autonomy"] = {"paused": s.autonomy.paused, "max_auto_amount": s.autonomy.max_auto_amount}
    pending = [{"kind": p.kind, "reason": p.reason[:120]}
               for p in ctx.proposals if p.status == ProposalStatus.PENDING][-5:]
    if pending:
        out["pending_proposals"] = pending
    out["detail"] = "Đủ trường: gọi lại với rule_index hoặc fund."
    return out


ANALYSIS_SECTIONS = {
    "income": "thu theo tháng, tiền sắp về",
    "recurring": "khoản cố định hằng tháng (ngày, số tiền)",
    "categories": "chi theo danh mục 3 tháng",
    "rhythms": "nhịp chi từng danh mục",
    "restock": "chu kỳ mua đồ dùng",
    "unexpected": "chi bất thường",
    "receivables": "khoản bạn bè còn nợ",
    "insights": "nhận xét do code rút ra",
}


def _months_note(ctx: AgentContext, months: list[str]) -> str:
    this_month = ctx.today.strftime("%Y-%m")
    latest = months[-1] if months else None
    if latest == this_month:
        return (f"Tháng {this_month} mới có dữ liệu từ đầu tháng tới hôm nay "
                f"({ctx.today.isoformat()}), chưa trọn tháng.")
    return (f"Tháng {this_month} chưa có giao dịch nào; dữ liệu mới nhất là tháng {latest}. "
            f"Người dùng hỏi 'tháng này' thì nói rõ đang dùng số của tháng {latest}.")


def _analysis_section(a: Analysis, name: str, months: list[str]) -> Any:
    if name == "income":
        return {"income_by_month": {m: a.income_by_month[m] for m in sorted(a.income_by_month)},
                "upcoming_income": [i.model_dump(mode="json") for i in a.upcoming_income]}
    if name == "recurring":
        return [r.model_dump(mode="json") for r in a.recurring]
    if name == "categories":
        return {m: {c.value: v for c, v in a.spending_by_category[m].items()} for m in months}
    if name == "rhythms":
        return [r.model_dump(mode="json") for r in a.rhythms]
    if name == "restock":
        return [c.model_dump(mode="json") for c in a.restock_cycles]
    if name == "unexpected":
        return {"count": len(a.unexpected), "total": sum(t.amount for t in a.unexpected),
                "items": [{"date": t.date.isoformat(), "merchant": t.merchant,
                           "amount": t.amount} for t in a.unexpected[-6:]]}
    if name == "receivables":
        return [r.model_dump(mode="json") for r in a.receivables]
    return [i.model_dump(mode="json") for i in a.insights]


def get_analysis(ctx: AgentContext, args: dict) -> dict:
    """Không có `section`: số chính (thu, chi theo tháng, danh mục chi nhiều nhất, tổng khoản cố
    định, chi bất thường, khoản được nợ) + danh sách mục. Có `section`: đủ mục đó."""
    a = ctx.analysis()
    months = sorted(a.spending_by_category)[-3:]
    out: dict[str, Any] = {"months_note": _months_note(ctx, months)}
    section = args.get("section")
    if section:
        if section not in ANALYSIS_SECTIONS:
            raise ToolError(f"section phải là một trong: {', '.join(ANALYSIS_SECTIONS)}.")
        return out | {section: _analysis_section(a, section, months)}
    latest = months[-1] if months else None
    top = sorted(a.spending_by_category[latest].items(), key=lambda kv: -kv[1])[:5] \
        if latest else []
    nxt = a.upcoming_income[0] if a.upcoming_income else None
    out |= {
        "income_type": a.income_type,
        "income_by_month": {m: a.income_by_month[m] for m in sorted(a.income_by_month)[-3:]},
        "next_income": ({"date": nxt.date.isoformat(), "amount": nxt.amount,
                         "source": nxt.source} if nxt else None),
        "spent_by_month": {m: sum(a.spending_by_category[m].values()) for m in months},
        "top_categories": {"month": latest, **{c.value: v for c, v in top}},
        "recurring": {"count": len(a.recurring),
                      "monthly_total": sum(r.amount for r in a.recurring)},
        "unexpected": {"count": len(a.unexpected), "total": sum(t.amount for t in a.unexpected)},
        "receivables": {"count": len(a.receivables),
                        "total": sum(r.amount for r in a.receivables)},
        "more": "Chi tiết: gọi lại với section = " + " | ".join(ANALYSIS_SECTIONS),
    }
    return out


def simulate(ctx: AgentContext, args: dict) -> dict:
    sim = ctx.simulate()
    low = [e for e in sim.events if e.kind == "low_balance"]
    return {
        "window": [sim.days[0].isoformat(), sim.days[-1].isoformat()] if sim.days else [],
        "set_aside": sim.set_aside,
        "plan_end_balance": sim.plan_end_balance,
        "baseline_end_balance": sim.baseline_end_balance,
        "low_balance_count": len(low),
        "low_balance_funds": sorted({e.fund_id for e in low}),
        "shortfall_days": sorted({e.date.isoformat() for e in sim.events if e.kind == "shortfall"}),
        "coverage": sim.coverage,
        "note": "Quy tắc chỉ chuyển tiền giữa các Quỹ nên tổng cuối kỳ bằng cách chi cũ; "
                "không nói 'dư thêm', hãy nói số đã để riêng (set_aside).",
    }


# ---------- tool tạo Lời dặn ----------


def propose_fund(ctx: AgentContext, args: dict) -> dict:
    name = _require_text(args, "name")
    if not name.lower().startswith("quỹ"):
        name = f"Quỹ {name}"
    try:
        ftype = FundType(args.get("type", "goal"))
    except ValueError as exc:
        raise ToolError("type phải là goal | spending | saving.") from exc
    if ftype not in PROPOSABLE_FUND_TYPES:
        raise ToolError("Qua chat chỉ đề xuất Quỹ goal / spending / saving.")
    reason, if_not = _require_text(args, "reason"), _require_text(args, "if_not")
    target = args.get("target")
    if target is not None:
        target = int(target)
        if target <= 0:
            raise ToolError("target phải > 0.")
        said = parse_vnd_all(ctx.user_text)
        if target not in said and target != sum(said):
            raise ToolError(f"target {target} không có trong lời người dùng; dùng đúng số người "
                            "dùng nói (VD '3 triệu' = 3000000) hoặc hỏi lại.")
    deadline = None
    deadline_given = bool(args.get("deadline"))
    if args.get("deadline"):
        try:
            deadline = date.fromisoformat(str(args["deadline"]))
        except ValueError as exc:
            raise ToolError("deadline dạng YYYY-MM-DD.") from exc
        if deadline <= ctx.today:
            raise ToolError(f"deadline phải sau hôm nay ({ctx.today.isoformat()}).")
    if ftype == FundType.GOAL and target is None:
        raise ToolError("Quỹ Mục tiêu cần target (số tiền người dùng nói). Chưa rõ thì hỏi lại.")
    if ftype == FundType.GOAL:
        # Mốc người dùng nói ("mai", "tháng sau"…) do code đọc thắng ngày model tự chọn (Nova hay
        # bỏ trống hoặc đặt lệch, VD "tháng sau" → 1/1 năm sau).
        said_when = deadline_from_text(ctx.current_text or ctx.user_text, ctx.today)
        if said_when is not None:
            deadline, deadline_given = said_when, True
        elif deadline is None:
            deadline = (ctx.today.replace(day=1) + timedelta(days=32)).replace(day=1)
    if ftype == FundType.GOAL and (deadline - ctx.today).days < MIN_GOAL_DAYS:
        raise ToolError(
            f"Hạn {deadline.isoformat()} chỉ còn {(deadline - ctx.today).days} ngày: góp theo tuần "
            "không kịp, KHÔNG tạo Quỹ Mục tiêu. Hãy trả lời người dùng có đủ tiền không bằng dòng "
            "'Còn tiêu được tới …' trong khối số liệu (so số tiền họ nói với con số TỔNG).")
    categories = []
    if ftype == FundType.SPENDING:
        try:
            categories = [Category(c) for c in args.get("categories") or []]
        except ValueError as exc:
            raise ToolError(f"categories sai: {exc}") from exc

    fid = slug(name)
    existing = next((f for f in ctx.state.funds
                     if f.id == fid or f.name.strip().lower() == name.strip().lower()), None)
    if existing is not None and not args.get("separate"):
        return _existing_fund(ctx, existing, args, target,
                              deadline if deadline_given else None, reason, if_not)
    ids = {f.id for f in ctx.state.funds}
    base, n = fid, 2
    while fid in ids or fid == WALLET_ID:
        fid, n = f"{base}-{n}", n + 1
    key = f"create_fund:{base}"
    ctx.check_snooze(key, args)
    fund = Fund(id=fid, name=name, emoji=args.get("emoji") or DEFAULT_EMOJI[ftype], type=ftype,
                target=target, deadline=deadline if ftype == FundType.GOAL else None,
                categories=categories, interest_on=True)  # mọi Quỹ bật Sinh lời
    rules = []
    plan_text = ""
    if ftype == FundType.GOAL and target and deadline:
        weekly, weeks = weekly_contribution(target, 0, ctx.today, deadline)
        rules = [GoalContribution(fund_id=fid, amount=weekly, period="weekly")]
        plan_text = (f"Mỗi tuần góp {vnd(weekly)} thì {weeks} tuần tới {_short_date(deadline)} "
                     f"là đủ {vnd(target)}. ")
    errors = new_errors(ctx.state, [*ctx.state.funds, fund], [*ctx.state.rules, *rules])
    if errors:
        raise ToolError(errors)
    p = ctx.add_proposal(Proposal(
        id=ctx.new_id("p-chat"), kind="create_fund",
        payload={"key": key, "fund": fund.model_dump(mode="json"),
                 "rules": [r.model_dump(mode="json") for r in rules]},
        reason=f"{plan_text}{reason}".strip(), if_not=if_not,
    ))
    out: dict[str, Any] = {"proposal_id": p.id, "fund": _fund_json(fund), "status": "pending",
                           "note": "Đã tạo Lời dặn chờ bạn duyệt; chưa có Quỹ nào được tạo."}
    if rules:
        out["weekly_contribution"] = rules[0].amount
        out["weeks"] = weeks
    return out


def _existing_fund(ctx: AgentContext, fund: Fund, args: dict, target: int | None,
                   deadline: date | None, reason: str, if_not: str) -> dict:
    """Đã có Quỹ cùng id / tên: không tạo trùng. User nói mục tiêu / hạn mới → Lời dặn
    update_fund (+ update_rule / add_rule mức góp tuần cho Quỹ Mục tiêu)."""
    changes: dict[str, Any] = {}
    if target is not None and target != fund.target:
        changes["target"] = target
    if deadline is not None and fund.type == FundType.GOAL and deadline != fund.deadline:
        changes["deadline"] = deadline.isoformat()
    out: dict[str, Any] = {"existing": True, "fund": _fund_json(fund)}
    if not changes:
        return {**out, "status": "exists",
                "note": (f"Đã có {fund.name} rồi nên Momchi không tạo Quỹ trùng. Muốn đổi mục "
                         "tiêu / hạn thì gọi lại với target / deadline mới; người dùng nói rõ "
                         "muốn một Quỹ riêng thì gọi lại với separate=true.")}
    key = f"update_fund:{fund.id}"
    ctx.check_snooze(key, args)
    new_target = changes.get("target", fund.target)
    new_deadline = deadline or fund.deadline
    rule_payload: dict[str, Any] | None = None
    plan_text = ""
    weekly = weeks = None
    if fund.type == FundType.GOAL and new_target and new_deadline and new_deadline > ctx.today:
        weekly, weeks = weekly_contribution(new_target, fund.balance, ctx.today, new_deadline)
        plan_text = (f"Mỗi tuần góp {vnd(weekly)} thì {weeks} tuần tới {_short_date(new_deadline)}"
                     f" là đủ {vnd(new_target)}. ") if weekly else ""
        rules = list(ctx.state.rules)
        idx = next((i for i, r in enumerate(rules)
                    if isinstance(r, GoalContribution) and r.fund_id == fund.id), None)
        new_rule = GoalContribution(fund_id=fund.id, amount=weekly, period="weekly") if weekly \
            else None
        if new_rule is not None and idx is None:
            rule_payload = {"kind": "add_rule", "rule": new_rule.model_dump(mode="json")}
            rules.append(new_rule)
        elif new_rule is not None and rules[idx] != new_rule:
            rule_payload = {"kind": "update_rule", "index": idx,
                            "old_rule": rules[idx].model_dump(mode="json"),
                            "rule": new_rule.model_dump(mode="json")}
            rules[idx] = new_rule
        errors = new_errors(ctx.state, ctx.state.funds, rules)
        if errors:
            raise ToolError(errors)
    names = ", ".join({"target": f"mục tiêu {vnd(new_target or 0)}",
                       "deadline": f"hạn {_short_date(new_deadline)}" if new_deadline else ""}[k]
                      for k in changes)
    p = ctx.add_proposal(Proposal(
        id=ctx.new_id("p-chat"), kind="update_fund",
        payload={"key": key, "fund_id": fund.id, "changes": changes},
        reason=f"Bạn đã có {fund.name}, Momchi cập nhật {names}. {plan_text}{reason}".strip(),
        if_not=if_not,
    ))
    ids = [p.id]
    if rule_payload is not None:
        kind = rule_payload.pop("kind")
        q = ctx.add_proposal(Proposal(
            id=ctx.new_id("p-chat"), kind=kind,
            payload={"key": f"{kind}:goal_contribution:{fund.id}", **rule_payload},
            reason=f"{plan_text}Góp đều cho {fund.name} theo mục tiêu mới.".strip(),
            if_not=f"Nếu không, mức góp cũ có thể chưa đủ {vnd(new_target or 0)} đúng hạn.",
        ))
        ids.append(q.id)
    out |= {"status": "pending", "proposal_id": p.id, "proposal_ids": ids,
            "changes": changes,
            "note": (f"Đã có {fund.name} nên Momchi không tạo Quỹ trùng; đã tạo Lời dặn cập nhật "
                     "chờ bạn duyệt.")}
    if weekly:
        out["weekly_contribution"] = weekly
        out["weeks"] = weeks
    return out


def propose_rule_change(ctx: AgentContext, args: dict) -> dict:
    change = args.get("change")
    if change not in ("add", "update", "remove"):
        raise ToolError("change phải là add | update | remove.")
    reason, if_not = _require_text(args, "reason"), _require_text(args, "if_not")
    rules = list(ctx.state.rules)
    payload: dict[str, Any] = {}
    if change in ("update", "remove"):
        idx = args.get("rule_index")
        if not isinstance(idx, int) or not 0 <= idx < len(rules):
            raise ToolError(f"rule_index phải trong 0..{len(rules) - 1} (xem get_state.rules).")
        payload |= {"index": idx, "old_rule": rules[idx].model_dump(mode="json")}
    if change in ("add", "update"):
        try:
            rule = RULE.validate_python(args.get("rule"))
        except ValidationError as exc:
            raise ToolError([f"rule sai schema: {'.'.join(map(str, e['loc']))}: {e['msg']}"
                             for e in exc.errors()[:5]]) from exc
        payload["rule"] = rule.model_dump(mode="json")
        if change == "add":
            rules.append(rule)
        else:
            rules[args["rule_index"]] = rule
    else:
        del rules[args["rule_index"]]
    errors = new_errors(ctx.state, ctx.state.funds, rules)
    if errors:
        raise ToolError(errors)
    rtype = (payload.get("rule") or payload.get("old_rule"))["type"]
    key = f"{change}_rule:{rtype}:{payload.get('index', len(ctx.state.rules))}"
    ctx.check_snooze(key, args)
    p = ctx.add_proposal(Proposal(
        id=ctx.new_id("p-chat"), kind=f"{change}_rule", payload={"key": key, **payload},
        reason=reason, if_not=if_not,
    ))
    return {"proposal_id": p.id, "status": "pending",
            "note": "Đã tạo Lời dặn chờ bạn duyệt; quy tắc chưa đổi."}


def _find_fund(ctx: AgentContext, ref: str) -> Fund:
    """Quỹ theo id hoặc tên ("du-phong", "Quỹ Dự phòng", "dự phòng"); không thấy → ToolError."""
    key = slug(ref)
    for f in ctx.state.funds:
        if ref == f.id or key in (f.id, slug(f.name)):
            return f
    names = ", ".join(f"{f.name} ({f.id})" for f in ctx.state.funds)
    raise ToolError(f"Không có Quỹ '{ref}'. Các Quỹ hiện có: {names}.")


_WALLET_WORDS = {"vi", "vi-momo", "momo", "wallet", WALLET_ID}
_ALL_RE = re.compile(r"\b(hết|tất cả|toàn bộ|het|tat ca|toan bo|all)\b", re.IGNORECASE)


def _find_place(ctx: AgentContext, ref: str) -> tuple[str, str]:
    """(id, tên) của một Quỹ hoặc ví MoMo ("ví", "ví MoMo")."""
    if slug(ref) in _WALLET_WORDS or ref == WALLET_ID:
        return WALLET_ID, "ví MoMo"
    f = _find_fund(ctx, ref)
    return f.id, f.name


_AUTO_SRC_WORDS = {"", "tu-chon", "auto", "bat-ky", "dau-cung-duoc", "momchi-chon"}


_WALLET_TEXT_RE = re.compile(r"\b(ví|vi momo|wallet)\b", re.IGNORECASE)


def _mentions_wallet(text: str | None) -> bool:
    """Người dùng có nói tới ví không ("vì" không tính: chỉ nhận "ví" có dấu hoặc "vi momo")."""
    return bool(_WALLET_TEXT_RE.search(text or ""))


def _auto_source(ctx: AgentContext, dst: str, args: dict) -> tuple[str, str]:
    """Người dùng bảo "tăng Quỹ X thêm 300k" mà không nói lấy từ đâu: tiền rảnh trong ví trước,
    rồi tới Quỹ Dự phòng (Quỹ đệm, sinh ra để đỡ chỗ hụt). Không tự lấy từ Quỹ chi tiêu / mục
    tiêu khác: người dùng chưa nói thì đừng đụng."""
    try:
        amount = int(args.get("amount"))
    except (TypeError, ValueError):
        amount = 0
    if dst != WALLET_ID and amount > 0 and ctx.state.free_wallet >= amount:
        return WALLET_ID, "ví MoMo"
    today = ctx.state.today
    buffer = next((f for f in ctx.state.funds
                   if f.type == FundType.BUFFER and f.id != dst and not f.ai_locked
                   and not f.locked_on(today) and f.balance > 0), None)
    if buffer is not None and (amount <= 0 or buffer.balance >= amount):
        return buffer.id, buffer.name
    raise ToolError("Không đủ tiền rảnh trong ví hay Quỹ Dự phòng để chuyển số này. Hỏi người "
                    "dùng muốn lấy từ Quỹ nào (from_fund).")


def propose_transfer(ctx: AgentContext, args: dict) -> dict:
    """Lời dặn chuyển tiền giữa hai Quỹ (hoặc Quỹ ↔ ví) theo lời người dùng; duyệt mới chuyển.

    Áp dụng qua đường `transfer` sẵn có (proposals._transfer: kiểm Quỹ khóa, số dư, bảo toàn
    tiền, Nhật ký có hoàn tác). "Chuyển hết" → `all`: lúc duyệt lấy đúng số dư hiện có của Quỹ
    nguồn (số dư có thể đã đổi từ lúc soạn)."""
    dst, dst_name = _find_place(ctx, _require_text(args, "to_fund"))
    raw_src = args.get("from_fund")
    auto = not isinstance(raw_src, str) or not raw_src.strip() or slug(raw_src) in _AUTO_SRC_WORDS
    if not auto and slug(raw_src) in _WALLET_WORDS and not _mentions_wallet(ctx.current_text):
        auto = True  # model nhỏ hay tự điền "ví" dù người dùng không nói nguồn
    if auto:
        src, src_name = _auto_source(ctx, dst, args)
    else:
        src, src_name = _find_place(ctx, raw_src)
    if src == dst:
        raise ToolError("Quỹ nguồn và Quỹ đích trùng nhau.")
    funds = {f.id: f for f in ctx.state.funds}
    for fid in (src, dst):
        if fid != WALLET_ID and funds[fid].ai_locked:
            raise ToolError(f"{funds[fid].name} đang khóa với Momchi: người dùng tự chuyển trong "
                            "app MoMo, Momchi không soạn Lời dặn cho Quỹ này.")
    if src != WALLET_ID and funds[src].locked_on(ctx.state.today):
        raise ToolError(f"{funds[src].name} đang khóa để dành (người dùng tự khóa): không lấy "
                        "tiền ra được. Nói người dùng muốn dùng thì mở khóa ở trang Quỹ, phải chờ "
                        "24 giờ.")
    # Quỹ Dự phòng (đã gộp Quỹ Sinh lời): người dùng tự bảo chuyển thì soạn được tới hết số dư,
    # phần lấy vào mức dự phòng kèm cảnh báo (người dùng duyệt mới chuyển). "Chuyển hết" từ Dự
    # phòng thì chốt số lúc soạn, không lấy hết số dư lúc duyệt.
    is_buffer = src != WALLET_ID and funds[src].type == FundType.BUFFER
    surplus = buffer_surplus(funds[src]) if is_buffer else 0
    have = ctx.state.free_wallet if src == WALLET_ID else funds[src].balance
    move_all = bool(args.get("all")) or (args.get("amount") is None
                                        and bool(_ALL_RE.search(ctx.current_text or "")))
    if move_all:  # "rút hết" Dự phòng: lấy phần vượt mức nếu có, chưa có thì cả số dư
        amount = surplus if is_buffer and surplus > 0 else have
    else:
        try:
            amount = int(args.get("amount"))
        except (TypeError, ValueError) as exc:
            raise ToolError("Cần amount (VND, đúng số người dùng nói) hoặc all=true khi họ nói "
                            "'chuyển hết'.") from exc
        if not ctx.amount_available(amount):
            raise ToolError(f"amount {amount} không có trong tin nhắn; dùng đúng số người dùng "
                            "nói hoặc hỏi lại.")
    if amount <= 0:
        raise ToolError(f"{src_name} đang không có tiền để chuyển.")
    if amount > have:
        raise ToolError(f"{src_name} chỉ có {vnd(have)}, không đủ {vnd(amount)}. Hỏi người dùng "
                        "chuyển bớt hoặc chuyển hết.")
    warning = None
    if src != WALLET_ID and funds[src].type == FundType.BILLS:
        warning = (f"{src_name} đang giữ tiền cho tiền nhà / hóa đơn; chuyển đi thì có thể thiếu "
                   "khi tới hạn. Nói rõ điều này với người dùng.")
    below_target = is_buffer and amount > surplus
    reason = _require_text(args, "reason")
    if below_target:
        left = funds[src].balance - amount
        note = (f"Quỹ Dự phòng sẽ còn {vnd(left)}, dưới mức dự phòng {vnd(funds[src].target)}"
                if funds[src].target else f"Quỹ Dự phòng sẽ còn {vnd(left)}")
        warning = (f"{note}: lỡ có việc gấp sẽ ít tiền đỡ hơn. Nói rõ điều này với người dùng và "
                   "gợi ý bù lại khi có tiền về.")
        reason = f"{reason.rstrip('. ')}. {note}."
    if_not = _require_text(args, "if_not")
    key = f"user_transfer:{src}:{dst}:{'all' if move_all else amount}"
    payload = {"key": key, "from_fund": src, "to_fund": dst, "amount": amount,
               "rule_type": "user_request", "date": ctx.today.isoformat()}
    if move_all and not is_buffer:  # Dự phòng: số cố định, lúc duyệt không lấy hết số dư
        payload["all"] = True
    if below_target:  # người dùng tự bảo lấy vào mức dự phòng: lúc duyệt chỉ cần đủ số dư
        payload["below_target"] = True
    ctx.check_snooze(key, args)
    if not move_all:  # chỉ "tiêu" con số khi soạn được: lần gọi lỗi trước không giữ mất số
        ctx.take_amount(amount)
    p = ctx.add_proposal(Proposal(id=ctx.new_id("p-chat"), kind="transfer", payload=payload,
                                  reason=reason, if_not=if_not))
    out = {"proposal_id": p.id, "status": "pending", "amount": amount, "from": src_name,
           "to": dst_name, "note": "Đã tạo Lời dặn chờ bạn duyệt; tiền chưa chuyển."}
    if warning:
        out["warning"] = warning
    return out


SHARE_MAX_PCT = 90


def propose_income_share(ctx: AgentContext, args: dict) -> dict:
    """Đổi tỉ lệ một Quỹ nhận khi có tiền về (sửa quy tắc on_income_split đang chạy, các Quỹ
    khác giảm/tăng theo tỉ lệ cũ để tổng không đổi) → Lời dặn update_rule chờ duyệt.

    Model nhỏ không dựng nổi schema quy tắc (đoán tên Quỹ thay id, sai tên trường), nên tool này
    nhận ngôn ngữ người dùng: Quỹ + phần trăm + "set" (đặt thành) / "add" (thêm)."""
    fund = _find_fund(ctx, _require_text(args, "fund"))
    if fund.ai_locked:
        raise ToolError(f"{fund.name} đang khóa với Momchi, không đổi tỉ lệ được.")
    if fund.type == FundType.BILLS:
        # Quỹ hóa đơn được bù tới mức dự đoán (fill_to), thêm % sẽ làm Quỹ dồn thừa mỗi tháng.
        raise ToolError(f"{fund.name} không nhận % tiền về: mỗi lần có tiền, Momchi chỉ bù cho đủ "
                        "tiền nhà + hóa đơn dự đoán của một tháng. Nói với người dùng điều đó; "
                        "nếu tiền nhà/hóa đơn đổi, Momchi sẽ tính lại mức bù khi lập lại kế hoạch.")
    try:
        pct = float(args.get("percent"))
    except (TypeError, ValueError) as exc:
        raise ToolError("percent phải là số phần trăm, VD 10.") from exc
    mode = args.get("mode", "set")
    if mode not in ("set", "add"):
        raise ToolError("mode phải là set (đặt thành) hoặc add (thêm).")
    idx = next((i for i, r in enumerate(ctx.state.rules)
                if r.type == "on_income_split" and r.expires_on is None), None)
    if idx is None:
        raise ToolError("Chưa có quy tắc chia tiền khi có tiền về. Người dùng cần duyệt kế "
                        "hoạch Quỹ trước.")
    rule = ctx.state.rules[idx]
    alloc = dict(rule.allocations)
    total = sum(alloc.values())
    old = alloc.get(fund.id, 0.0)
    new = (old + pct / 100) if mode == "add" else pct / 100
    if not 0 < new * 100 <= SHARE_MAX_PCT or new > total + 1e-9:
        top = min(SHARE_MAX_PCT, total * 100)
        raise ToolError(f"Tỉ lệ mới của {fund.name} phải trong 1–{top:g}% "
                        f"(hiện {old * 100:g}%).")
    others = {k: v for k, v in alloc.items() if k != fund.id}
    rest_old, rest_new = sum(others.values()), total - new
    if others and rest_old <= 0:
        raise ToolError("Không chia lại được vì các Quỹ khác đang nhận 0%.")
    scaled = {k: round(v * rest_new / rest_old, 4) for k, v in others.items()} if others else {}
    scaled[fund.id] = round(new, 4)
    drift = round(sum(scaled.values()) - total, 4)  # làm tròn: dồn phần lệch vào Quỹ lớn nhất
    if drift and others:
        biggest = max(others, key=lambda k: scaled[k])
        scaled[biggest] = round(scaled[biggest] - drift, 4)
    order = list(alloc) + ([fund.id] if fund.id not in alloc else [])
    new_rule = rule.model_copy(update={"allocations": {k: scaled[k] for k in order}})
    res = propose_rule_change(ctx, {
        "change": "update", "rule_index": idx, "rule": new_rule.model_dump(mode="json"),
        "reason": _require_text(args, "reason"), "if_not": _require_text(args, "if_not"),
        "user_asked_again": args.get("user_asked_again", False),
    })
    names = {f.id: f.name for f in ctx.state.funds}
    res["shares_percent"] = {names.get(k, k): round(v * 100, 1) for k, v in scaled.items()}
    res["before_percent"] = {names.get(k, k): round(v * 100, 1) for k, v in alloc.items()}
    return res


def start_rescue(ctx: AgentContext, args: dict) -> dict:
    try:
        req = RescueRequest(amount=int(args.get("amount", 0)), reason=_require_text(args, "reason"),
                            is_need=bool(args.get("is_need", True)), on_date=ctx.today)
    except ValidationError as exc:
        raise ToolError("amount phải > 0.") from exc
    if not ctx.amount_available(req.amount):
        raise ToolError(f"amount {req.amount} không có trong tin nhắn hiện tại của người dùng "
                        "(hoặc đã dùng rồi); hỏi lại số tiền.")
    kind = "cần" if req.is_need else "muốn"
    note = ("" if req.is_need else
            " Vì đây là khoản \"muốn\", Momchi chỉ dùng phần Quỹ Dự phòng vượt mức dự phòng, "
            "không ứng Quỹ Nhà.")
    p = ctx.add_proposal(Proposal(
        id=ctx.new_id("p-chat"), kind="rescue",
        payload={"key": f"rescue:{req.amount}:{req.reason}",
                 "request": req.model_dump(mode="json")},
        reason=(f"Bạn cần {vnd(req.amount)} cho {req.reason} (khoản \"{kind}\"). Momchi mở "
                f"\"Cần tiền gấp\" để xem có thể ứng tạm từ Quỹ nào nhé?{note}"),
        if_not="Nếu không, các Quỹ giữ nguyên và bạn tự xoay khoản này.",
    ))
    ctx.take_amount(req.amount)
    return {"proposal_id": p.id, "status": "pending",
            "note": "Màn Cần tiền gấp sẽ tính phương án ứng (code tính). Đừng tự hứa số tiền ứng."}


def log_cash_expense(ctx: AgentContext, args: dict) -> dict:
    desc = _require_text(args, "description")
    try:
        amount = int(args.get("amount", 0))
    except (TypeError, ValueError) as exc:
        raise ToolError("amount là số nguyên VND.") from exc
    if amount <= 0:
        raise ToolError("amount phải > 0.")
    if not ctx.amount_available(amount):
        raise ToolError(f"amount {amount} không có trong tin nhắn hiện tại của người dùng (hoặc "
                        "đã ghi rồi trong lượt này); chỉ ghi khoản người dùng vừa nói "
                        "(VD '55k' = 55000), không lấy số từ tin cũ.")
    category = None
    if args.get("category"):
        try:
            category = Category(args["category"])
        except ValueError as exc:
            raise ToolError(f"category sai, chọn một trong {[c.value for c in Category]}.") from exc
    tx = Transaction(
        id=ctx.new_id("cash"), date=ctx.today, amount=amount, direction=Direction.OUT,
        merchant=CASH_MERCHANT, raw_desc=desc, channel=PaymentChannel.CASH, category=category,
    )
    classification = ctx.classify(tx) if category is None and ctx.classify is not None else None
    # Chỉ để biết danh mục + Quỹ theo dõi; không có tiền nào di chuyển trong app.
    d = route_payment(tx, ctx.state.funds, ctx.state.overrides, None, classification)
    fund = next((f for f in ctx.state.funds if f.id == d.fund_id), None)
    recorded = tx.model_copy(update={"category": d.category,
                                     "fund_id": fund.id if fund else None})
    if ctx.record is not None:
        try:
            ctx.record(recorded)
        except ValueError as exc:
            raise ToolError(str(exc)) from exc
    ctx.take_amount(amount)
    where = f" vào {fund.name} {fund.emoji}" if fund else ""
    return {"status": "recorded", "channel": PaymentChannel.CASH.value,
            "message": (f"Momchi ghi {desc} {vnd(amount)} tiền mặt{where} để theo dõi chi tiêu. "
                        "Tiền mặt nằm ngoài MoMo nên số dư các Quỹ và ví giữ nguyên."),
            "fund": _fund_json(fund) if fund else None,
            "wallet_balance": ctx.state.wallet_balance, "category": d.category.value,
            "note": "Chỉ ghi nhận, không chuyển tiền. Đừng nói đã trừ Quỹ."}


INCOME_SOURCE_DEFAULT = "Tiền về"


def log_income(ctx: AgentContext, args: dict) -> dict:
    """Người dùng kể vừa nhận một khoản tiền (lương, mẹ gửi, khách trả…) → Lời dặn `record_income`
    soạn ngay, chờ duyệt. Chưa có tiền nào đổi: lúc duyệt routes ghi khoản thu như form "Thu"
    (ví += amount, rồi quy tắc khi có tiền về theo quyền); tiền mặt thì chỉ ghi để theo dõi."""
    try:
        amount = int(args.get("amount", 0))
    except (TypeError, ValueError) as exc:
        raise ToolError("amount là số nguyên VND.") from exc
    if amount <= 0:
        raise ToolError("amount phải > 0.")
    if not ctx.amount_available(amount):
        raise ToolError(f"amount {amount} không có trong tin nhắn hiện tại của người dùng (hoặc "
                        "đã dùng rồi); dùng đúng số người dùng nói hoặc hỏi lại.")
    source = str(args.get("source") or "").strip()[:40] or INCOME_SOURCE_DEFAULT
    cash = bool(args.get("cash"))
    key = f"income:{ctx.today.isoformat()}:{amount}:{source.lower()}:{'cash' if cash else 'momo'}"
    if cash:
        reason = (f"Bạn vừa nhận {vnd(amount)} tiền mặt ({source}). Duyệt thì Momchi ghi lại để "
                  "theo dõi tiền mặt; số dư ví và các Quỹ giữ nguyên.")
        if_not = "Nếu không, khoản tiền mặt này không được ghi."
    else:
        reason = (f"Bạn vừa nhận {vnd(amount)} ({source}) vào ví MoMo. Duyệt thì Momchi ghi khoản "
                  "này vào ví rồi chia vào các Quỹ theo quy tắc khi có tiền về.")
        if_not = "Nếu không, khoản này chưa được ghi và các Quỹ giữ nguyên."
    p = ctx.add_proposal(Proposal(
        id=ctx.new_id("p-chat"), kind="record_income",
        payload={"key": key, "amount": amount, "source": source, "cash": cash,
                 "date": ctx.today.isoformat()},
        reason=reason, if_not=if_not,
    ))
    ctx.take_amount(amount)
    where = "tiền mặt" if cash else "vào ví"
    return {"proposal_id": p.id, "status": "pending", "amount": amount, "source": source,
            "cash": cash,
            "message": (f"Momchi soạn sẵn việc ghi {vnd(amount)} {source.lower()} {where} rồi nè. "
                        "Bạn bấm Duyệt là Momchi ghi"
                        + ("." if cash else " và chia vào các Quỹ theo quy tắc nhé.")),
            "note": "Đã soạn Lời dặn chờ duyệt; tiền chưa vào ví. Đừng nói đã ghi hay đã chia."}


def search_help(ctx: AgentContext, args: dict) -> dict:
    """Tra wiki trợ giúp (backend/data/help). Không tốn LLM. `page` → cả một trang."""
    from app.agent.help import page, page_names, search

    if args.get("page"):
        sections = page(str(args["page"]))
        if sections is None:
            raise ToolError(f"Không có trang '{args['page']}'. Có: {', '.join(page_names())}.")
        return {"page": str(args["page"]), "sections": sections}
    query = _require_text(args, "query")
    hits = search(query)
    if not hits:
        return {"results": [], "note": "Wiki chưa có mục nào khớp câu hỏi này."}
    return {"results": hits}


MAX_PLANNED = 30  # khoản dự định đang chờ tối đa mỗi người
PLANNED_MAX_DAYS = 366


def add_planned(ctx: AgentContext, args: dict) -> dict:
    """Ghi khoản DỰ ĐỊNH chi vào Lịch tiền (nhắc, không giữ / trừ tiền): "mai mình đi mua dầu gội
    300k, note lại giúp". Không cần duyệt vì không có tiền nào di chuyển."""
    title = _require_text(args, "title")[:60]
    try:
        day = date.fromisoformat(str(args.get("date") or ""))
    except ValueError as exc:
        raise ToolError("date dạng YYYY-MM-DD (VD ngày mai).") from exc
    if day < ctx.today:
        raise ToolError(f"date phải từ hôm nay ({ctx.today.isoformat()}) trở đi.")
    if (day - ctx.today).days > PLANNED_MAX_DAYS:
        raise ToolError("date tối đa 1 năm tới.")
    amount = args.get("amount")
    if amount is not None:
        try:
            amount = int(amount)
        except (TypeError, ValueError) as exc:
            raise ToolError("amount là số nguyên VND, hoặc bỏ trống.") from exc
        if amount <= 0:
            amount = None
        elif amount not in parse_vnd_all(ctx.user_text):
            raise ToolError("amount không có trong các tin gần đây của người dùng: bỏ amount "
                            "nếu họ chưa nói số tiền.")
    category = None
    if args.get("category"):
        try:
            category = Category(args["category"])
        except ValueError as exc:
            raise ToolError(f"category sai, chọn một trong {[c.value for c in Category]}.") from exc
    active = [p for p in ctx.state.planned if p.status == "planned" and p.date >= ctx.today]
    key = title.casefold()
    dup = next((p for p in active if p.date == day and p.title.casefold() == key), None)
    if dup:
        return {"status": "exists", "date": day.isoformat(), "title": dup.title,
                "message": f"Lịch ngày {day.day}/{day.month} đã có {dup.title} rồi."}
    if len(active) >= MAX_PLANNED:
        raise ToolError(f"Đã có {MAX_PLANNED} khoản dự định; nhờ người dùng xóa bớt trên "
                        "Lịch tiền.")
    item = PlannedSpend(id=ctx.new_id("plan"), date=day, title=title, amount=amount,
                        category=category, created=ctx.today)
    ctx.state.planned.append(item)
    if ctx.add_planned is not None:
        ctx.add_planned(item)
    when = "hôm nay" if day == ctx.today else (
        "ngày mai" if (day - ctx.today).days == 1 else f"ngày {day.day}/{day.month}")
    money = f" {vnd(amount)}" if amount else ""
    out: dict[str, Any] = {
        "status": "added", "date": day.isoformat(), "title": title, "amount": amount,
        "message": (f"Momchi ghi vào Lịch tiền {when}: {title}{money}. Đây chỉ là lời nhắc, "
                    "tiền vẫn ở nguyên trong Quỹ và ví."),
    }
    sale = next_sales(ctx.today, limit=1, within_days=max(7, (day - ctx.today).days + 7))
    if sale:
        out["sale_hint"] = f"Gần nhất có {sale[0]} (lịch sale tham khảo)."
    return out


TOOLS: dict[str, Callable[[AgentContext, dict], dict]] = {
    "get_state": get_state,
    "get_analysis": get_analysis,
    "simulate": simulate,
    "start_rescue": start_rescue,
    "propose_fund": propose_fund,
    "propose_rule_change": propose_rule_change,
    "log_cash_expense": log_cash_expense,
    "log_income": log_income,
    "search_help": search_help,
    "propose_income_share": propose_income_share,
    "propose_transfer": propose_transfer,
    "add_planned": add_planned,
}
# Tool chỉ đọc: chạy xong không có nghĩa là "đã làm" gì cho người dùng.
READ_ONLY_TOOLS = frozenset({"get_state", "get_analysis", "simulate", "search_help"})


def run_tool(ctx: AgentContext, name: str, args: Any) -> tuple[dict, bool]:
    """(kết quả JSON, ok). Lỗi của tool / input sai → ok=False kèm danh sách lỗi cho LLM."""
    fn = TOOLS.get(name)
    if fn is None:
        return {"errors": [f"Không có tool '{name}'."]}, False
    if not isinstance(args, dict):
        return {"errors": ["input phải là object JSON."]}, False
    try:
        return fn(ctx, args), True
    except ToolError as exc:
        return {"errors": exc.errors}, False
    except (ValueError, TypeError) as exc:
        return {"errors": [str(exc)]}, False


__all__ = ["INCOME_SOURCE_DEFAULT", "READ_ONLY_TOOLS", "TOOLS", "AgentContext", "BudgetedLLM",
           "LLMBudget", "LLMLimitReached", "ToolError", "parse_vnd", "parse_vnd_all", "run_tool",
           "slug", "weekly_contribution"]
