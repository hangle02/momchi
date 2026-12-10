"""Kiểm tra kế hoạch Quỹ (thuần, deterministic). Trả danh sách lỗi tiếng Việt, rỗng = hợp lệ.

- `structural_errors(plan)`: an toàn tiền + tham chiếu đúng. Dùng cả khi user duyệt kế hoạch đã sửa
  (user được xóa/sửa thẻ nên không bắt các ràng buộc "nội dung").
- `validate_plan(plan, ctx)`: thêm các ràng buộc của planner (ai-guidelines.md §Planner) so với số
  liệu code tính. Lỗi gửi lại cho LLM khi retry, nên ghi rõ con số đúng.
"""

from __future__ import annotations

import re
from datetime import date

from app.models import (
    WALLET_ID,
    BillReserve,
    DailyAllowance,
    FundType,
    GoalContribution,
    OnIncomeSplit,
    Plan,
    RestockReserve,
    SweepLeftover,
    SweepSurplus,
    WalletFloat,
)
from app.planner.context import NON_BILL_CATEGORIES, PlanContext
from app.planner.fallback import approx_vnd

MIN_FUNDS, MAX_FUNDS = 3, 6
FUND_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
EPS = 1e-9
CATEGORY_FUND_TYPES = {FundType.SPENDING, FundType.BILLS}  # chỉ các Quỹ này được trừ theo danh mục
SWEEP_TARGET_TYPES = {FundType.SAVING, FundType.BUFFER, FundType.GOAL}


def _rules(plan: Plan, cls) -> list:
    return [r for r in plan.rules if isinstance(r, cls)]


BUFFER_MIN_SHARE = 0.05  # Dự phòng góp ít nhất 5% phần chia khi thu nhập eo hẹp


def fill_total(plan: Plan, split: OnIncomeSplit | None) -> int:
    """Tổng phần bù trước (fill_to) cho các Quỹ trong kế hoạch: phần thu nhập/tháng không chia
    theo % (`split_income` bù các mức này trước rồi mới chia % phần còn lại)."""
    if split is None:
        return 0
    ids = {i.fund.id for i in plan.funds}
    return sum(v for fid, v in split.fill_to.items() if fid in ids)


def main_split(plan: Plan) -> OnIncomeSplit | None:
    """Quy tắc chia tiền chính: on_income_split không hết hạn đầu tiên (không có thì cái đầu)."""
    splits = _rules(plan, OnIncomeSplit)
    return next((s for s in splits if s.expires_on is None), splits[0] if splits else None)


def structural_errors(plan: Plan, max_funds: int = MAX_FUNDS,
                      today: date | None = None) -> list[str]:
    """`today`: để tính quy tắc tạm (`daily_allowance.expires_on`) theo thời gian hiệu lực."""
    errors: list[str] = []
    funds = {}
    for item in plan.funds:
        f = item.fund
        if f.id in funds:
            errors.append(f"Trùng id Quỹ '{f.id}'.")
        if f.id == WALLET_ID or not FUND_ID_RE.match(f.id):
            errors.append(f"Id Quỹ '{f.id}' không hợp lệ (chữ thường, số, '-'; không dùng 'vi').")
        funds[f.id] = f
        if f.balance < 0 or (f.target is not None and f.target < 0):
            errors.append(f"{f.name}: số dư/mục tiêu không được âm.")
        if f.categories and f.type not in CATEGORY_FUND_TYPES:
            errors.append(f"{f.name} (loại {f.type}) không được có danh mục chi; chỉ Quỹ "
                          "spending/bills mới bị trừ theo danh mục.")
    if not 1 <= len(plan.funds) <= max_funds:
        errors.append(f"Kế hoạch phải có 1–{max_funds} Quỹ (đang có {len(plan.funds)}).")
    if plan.expected_monthly_income < 0:
        errors.append("expected_monthly_income không được âm.")

    buffers = [f for f in funds.values() if f.type == FundType.BUFFER]
    if len(buffers) != 1:
        errors.append(f"Phải có đúng 1 Quỹ Dự phòng (type buffer), đang có {len(buffers)}.")

    owner: dict = {}
    for f in funds.values():
        for c in f.categories:
            if c in owner and owner[c] != f.id:
                errors.append(f"Danh mục '{c}' nằm ở cả Quỹ '{owner[c]}' và '{f.id}'; mỗi danh "
                              "mục chỉ thuộc 1 Quỹ.")
            owner.setdefault(c, f.id)

    def need(fid: str, what: str, types: set[FundType] | None = None) -> None:
        f = funds.get(fid)
        if f is None:
            errors.append(f"{what}: Quỹ '{fid}' không tồn tại.")
        elif types and f.type not in types:
            names = "/".join(sorted(t.value for t in types))
            errors.append(f"{what}: Quỹ '{fid}' phải là loại {names} (đang là {f.type}).")

    for s in _rules(plan, OnIncomeSplit):
        total = sum(s.allocations.values())
        if total > 1 + EPS:
            errors.append(f"on_income_split: tổng allocations = {total:.2f} > 1.")
        if s.min_income < 0:
            errors.append("on_income_split: min_income không được âm.")
        for fid, v in s.allocations.items():
            need(fid, "on_income_split.allocations")
            if v < 0:
                errors.append(f"on_income_split: tỉ lệ của '{fid}' không được âm.")
        for fid, v in s.fill_to.items():
            need(fid, "on_income_split.fill_to", {FundType.SPENDING, FundType.BILLS})
            if v < 0:
                errors.append(f"on_income_split: mức sàn của '{fid}' không được âm.")
    for r in _rules(plan, BillReserve):
        need(r.fund_id, f"bill_reserve '{r.name}'", {FundType.BILLS})
    for r in _rules(plan, GoalContribution):
        need(r.fund_id, "goal_contribution", {FundType.GOAL})
    for r in _rules(plan, RestockReserve):
        need(r.fund_id, f"restock_reserve '{r.name}'", {FundType.SPENDING})
    for r in _rules(plan, DailyAllowance):
        need(r.from_fund, "daily_allowance.from_fund", {FundType.SPENDING})
    for r in _rules(plan, SweepLeftover):
        need(r.to_fund, "sweep_leftover.to_fund", SWEEP_TARGET_TYPES)
        if r.keep_in_wallet < 0:
            errors.append("sweep_leftover: keep_in_wallet không được âm.")
    surplus = _rules(plan, SweepSurplus)
    if len(surplus) > 1:
        errors.append("Chỉ được có 1 quy tắc sweep_surplus.")
    for r in surplus:
        need(r.to_fund, "sweep_surplus.to_fund", SWEEP_TARGET_TYPES)
        if r.min_income < 0:
            errors.append("sweep_surplus: min_income không được âm.")

    floats = _rules(plan, WalletFloat)
    if len(floats) > 1:
        errors.append("Chỉ được có 1 quy tắc wallet_float.")
    for w in floats:
        need(w.top_up_from, "wallet_float.top_up_from", {FundType.SPENDING})
        for s in _rules(plan, SweepLeftover):
            if s.keep_in_wallet != w.target:
                errors.append(f"sweep_leftover.keep_in_wallet ({s.keep_in_wallet}) phải bằng "
                              f"wallet_float.target ({w.target}).")

    split = main_split(plan)
    split_base = max(0, plan.expected_monthly_income - fill_total(plan, split))
    for d in _rules(plan, DailyAllowance):
        share = split.allocations.get(d.from_fund, 0) if split else 0
        fill_of = split.fill_to.get(d.from_fund, 0) if split else 0
        if d.expires_on is not None and today is not None:
            # Quy tắc tạm (VD tằn tiện tới ngày có tiền): chỉ chạy tới expires_on nên so với số dư
            # Quỹ hiện có + phần thu chia cho Quỹ trong đúng số ngày đó, không phải cả tháng.
            if d.expires_on < today:
                continue
            days = min(30, (d.expires_on - today).days + 1)
            fund = funds.get(d.from_fund)
            have = fund.balance if fund is not None else 0
            limit = have + (fill_of + split_base * share) * days / 30
            if d.amount * days > limit + EPS:
                errors.append(f"daily_allowance tạm {d.amount} × {days} ngày (tới "
                              f"{d.expires_on.isoformat()}) = {d.amount * days} vượt số dư "
                              f"Quỹ '{d.from_fund}' cộng phần thu chia cho Quỹ trong {days} ngày "
                              f"({round(limit)}).")
            continue
        limit = fill_of + split_base * share
        if d.amount * 30 > limit + EPS:
            errors.append(f"daily_allowance {d.amount} × 30 = {d.amount * 30} vượt phần thu chia "
                          f"cho Quỹ '{d.from_fund}' ({round(limit)}/tháng).")
    return errors


def validate_plan(plan: Plan, ctx: PlanContext) -> list[str]:
    errors = structural_errors(plan)
    if len(plan.funds) < MIN_FUNDS:
        errors.append(f"Kế hoạch phải có {MIN_FUNDS}–{MAX_FUNDS} Quỹ (đang có {len(plan.funds)}).")
    funds = {i.fund.id: i.fund for i in plan.funds}
    owner = {c: f.id for f in reversed(list(funds.values())) for c in f.categories}

    if not plan.summary.strip():
        errors.append("summary không được rỗng.")
    for item in plan.funds:
        if not item.reason.strip():
            errors.append(f"{item.fund.name}: thiếu reason (vì sao?).")

    for c in ctx.main_categories:
        n = sum(c in f.categories for f in funds.values())
        if n != 1:
            errors.append(f"Danh mục chi chính '{c}' phải thuộc đúng 1 Quỹ (đang ở {n} Quỹ).")

    split = main_split(plan)
    if split is None:
        errors.append("Thiếu quy tắc on_income_split.")
    alloc = split.allocations if split else {}
    fill = split.fill_to if split else {}
    income = ctx.income
    # Các Quỹ được bù trước tới mức (Quỹ hóa đơn, chi thiết yếu khi thu nhập không đều); % chỉ
    # chia phần còn lại.
    base = max(0, income - fill_total(plan, split))

    # Dự phòng: mức góp dựa trên chi bất thường trung bình.
    for f in funds.values():
        if f.type == FundType.BUFFER:
            monthly = alloc.get(f.id, 0) * base
            least = max(1, ctx.unexpected_monthly)
            if base <= 0:
                continue  # thu nhập chỉ đủ các mức bù: chưa thể góp Dự phòng, không đòi tỉ lệ
            if least > base / 2:
                least = base * BUFFER_MIN_SHARE  # thu nhập eo hẹp: chỉ đòi mức góp tối thiểu
            if monthly + EPS < least:
                errors.append(f"Quỹ Dự phòng '{f.id}' phải nhận ≥ {least}/tháng (chi bất thường "
                              f"TB/tháng), tức allocation ≥ {least / max(1, base):.3f}.")

    # Khoản định kỳ: thuộc một Quỹ; Quỹ bills nhận đủ.
    required: dict[str, int] = {}
    for r in ctx.recurring:
        fid = owner.get(r.category)
        if fid is None:
            hint = "Quỹ bills" if r.category not in NON_BILL_CATEGORIES else "một Quỹ"
            errors.append(f"Khoản định kỳ {r.merchant} {r.amount} (danh mục '{r.category}') chưa "
                          f"thuộc Quỹ nào; thêm '{r.category}' vào categories của {hint}.")
        elif funds[fid].type == FundType.BILLS:
            required[fid] = required.get(fid, 0) + r.amount
    for fid, amount in required.items():
        have = fill.get(fid, 0) + alloc.get(fid, 0) * base
        if have + EPS < amount:
            errors.append(f"Quỹ '{fid}' cần ≥ {amount}/tháng cho khoản định kỳ nhưng chỉ nhận "
                          f"{round(have)} (fill_to['{fid}'] ≥ {amount}).")

    # Ví đệm + quét phần dư.
    floats = _rules(plan, WalletFloat)
    if len(floats) != 1:
        errors.append(f"Phải có đúng 1 wallet_float với target = {ctx.wallet_float}.")
    elif floats[0].target != ctx.wallet_float:
        errors.append(f"wallet_float.target phải = {ctx.wallet_float} "
                      f"({approx_vnd(ctx.wallet_float)}, do code tính từ lịch sử).")
    if len(_rules(plan, SweepLeftover)) != 1:
        errors.append(f"Phải có đúng 1 sweep_leftover với keep_in_wallet = {ctx.wallet_float}.")

    # Chu kỳ mua: Quỹ chứa danh mục + restock_reserve đúng số của analyzer.
    restocks = _rules(plan, RestockReserve)
    for c in ctx.cycles:
        fid = owner.get(c.category)
        if fid is None:
            errors.append(f"Có chu kỳ mua ở {c.merchant}: cần Quỹ Đồ dùng cá nhân chứa danh mục "
                          f"'{c.category}'.")
            continue
        ok = any(r.fund_id == fid and r.expected_amount == c.typical_amount
                 and r.next_date == c.next_date and r.interval_days == c.interval_days
                 for r in restocks)
        if not ok:
            errors.append(f"Thiếu restock_reserve cho {c.merchant}: fund_id '{fid}', "
                          f"expected_amount {c.typical_amount}, next_date "
                          f"{c.next_date.isoformat()}, interval_days {c.interval_days}.")

    if _rules(plan, DailyAllowance) and not ctx.wants_daily:
        errors.append("Không thêm daily_allowance: người dùng chưa nói thích hạn mức ngày; "
                      "Momchi tính theo nhịp chi thật.")
    return errors
