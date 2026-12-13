"""Gộp Quỹ Sinh lời (type saving) vào Quỹ Dự phòng (type buffer) cho mọi kế hoạch.

Người dùng không phân biệt được hai Quỹ: Dự phòng vốn đã bật Sinh lời (`interest.py`), còn Quỹ
Sinh lời chỉ nhận tiền thừa trong ví + vài % thu nhập. Code (không phải LLM) gộp lại sau validator
và `apply_interest_policy`, cho kế hoạch LLM, bản mẫu lẫn plan_cache (không phải ghi lại cache):

- bỏ các Quỹ saving; phần % thu nhập và mức bù (`fill_to`) của chúng cộng vào Dự phòng;
- mọi quy tắc trỏ tới Quỹ bị bỏ (sweep, ví đệm, góp mục tiêu…) trỏ sang Dự phòng; quy tắc trùng
  sau khi đổi thì giữ một;
- Dự phòng giữ `interest_on=True`; "Vì sao?" của nó thay câu "chỉ dùng khi bấm Cần tiền gấp" và
  câu Sinh lời của `interest.py` bằng một câu gộp (chỉ một lần), nói đúng điều code làm: phần vượt
  mức dự phòng là nguồn ứng cứu đầu tiên, dùng được cả cho khoản "muốn" (`rules/rescue.py`). Phần %
  của Quỹ Sinh lời cộng vào thì số "góp N%" trong câu được sửa theo.

Không có Quỹ Dự phòng thì trả nguyên kế hoạch (bản sao). Thuần, idempotent, không di chuyển tiền
(kế hoạch chưa duyệt, số dư Quỹ = 0). State đã duyệt có Quỹ Sinh lời thì vẫn chạy như cũ.
"""

from __future__ import annotations

import re

from app.models import FundType, OnIncomeSplit, Plan, SweepLeftover
from app.planner.interest import REASON_NOTE

# Các trường id Quỹ trong quy tắc (models.py): BillReserve / GoalContribution / RestockReserve
# .fund_id, DailyAllowance.from_fund, SweepLeftover.to_fund, WalletFloat.top_up_from.
# OnIncomeSplit xử lý riêng (allocations, fill_to); RepayFirst không trỏ Quỹ nào.
FUND_ID_FIELDS = ("fund_id", "from_fund", "to_fund", "top_up_from")

MERGE_MARK = "Momchi lấy phần vượt mức dự phòng trước"
_USE_NOTE = (f"Khi bạn bấm \"Cần tiền gấp\", {MERGE_MARK}, dùng được cả cho việc muốn; phần "
             "trong mức chỉ dùng cho việc cần.")
SWEEP_NOTE = f"Tiền thừa trong ví cuối tháng cũng vào đây và vẫn sinh lời. {_USE_NOTE}"
PLAIN_NOTE = f"Tiền trong Quỹ vẫn sinh lời. {_USE_NOTE}"
# Câu cũ (bản mẫu / plan_cache) nói Quỹ chỉ dùng cho việc cần: câu gộp đã nói lại cho đúng.
_ONLY_NEED_RE = re.compile(r"\s*Quỹ này chỉ dùng khi bạn bấm \"Cần tiền gấp\"[^.]*\.")
_PCT_RE = re.compile(r"\d+(?:[.,]\d+)?\s*%")


def _merge_map(values: dict, removed: set[str], buffer_id: str, add) -> dict:
    """Đổi key của Quỹ bị bỏ thành Dự phòng, cộng dồn; giữ thứ tự (Dự phòng ở vị trí xuất hiện
    đầu tiên của nó hoặc của Quỹ bị gộp)."""
    out: dict = {}
    for fid, v in values.items():
        key = buffer_id if fid in removed else fid
        out[key] = add(out[key], v) if key in out else v
    return out


def _add_share(a: float, b: float) -> float:
    return round(a + b, 10)  # tổng tỉ lệ không đổi, bỏ phần lẻ dấu phẩy động


def _rename(text: str, names: list[str], buffer_name: str) -> str:
    """Thay tên Quỹ bị gộp bằng tên Quỹ Dự phòng; "Quỹ Dự phòng và Quỹ Dự phòng" → một lần."""
    for name in names:
        if name and name != buffer_name:
            text = text.replace(name, buffer_name)
    dup = re.escape(buffer_name)
    return re.sub(rf"{dup}(?:,| và| hoặc| hay| \+| /)\s*{dup}", buffer_name, text)


def _pct(share: float) -> str:
    return f"{round(share * 100)}%"


def _buffer_reason(reason: str, names: list[str], buffer_name: str, swept: bool,
                   new_share: str | None) -> str:
    """"Vì sao?" của Dự phòng sau khi gộp (idempotent: đã có `MERGE_MARK` thì chỉ đổi tên)."""
    if names:
        reason = _rename(reason, names, buffer_name)
    if MERGE_MARK in reason:
        return reason
    if new_share is not None:  # Quỹ Sinh lời có phần %: số "góp N%" trong câu phải khớp quy tắc
        found = _PCT_RE.findall(reason)
        if len(found) == 1:
            reason = reason.replace(found[0], new_share)
        else:
            reason = f"{reason.rstrip()} Quỹ nhận khoảng {new_share} mỗi khoản tiền về."
    reason = _ONLY_NEED_RE.sub("", reason).replace(REASON_NOTE, "")
    reason = re.sub(r"\s{2,}", " ", reason).strip()
    return f"{reason} {SWEEP_NOTE if swept else PLAIN_NOTE}".strip()


def merge_saving_into_buffer(plan: Plan) -> Plan:
    """Bản sao `plan` với Quỹ saving gộp vào Quỹ Dự phòng (xem docstring module)."""
    plan = plan.model_copy(deep=True)
    buffer = next((i.fund for i in plan.funds if i.fund.type == FundType.BUFFER), None)
    if buffer is None:
        return plan
    savings = [i.fund for i in plan.funds if i.fund.type == FundType.SAVING]
    removed = {f.id for f in savings}
    names = [f.name for f in savings]

    rules: list = []
    seen: list[dict] = []
    new_shares: set[str] = set()  # phần % mới của Dự phòng ở các quy tắc chia có gộp phần Sinh lời
    for r in plan.rules:
        if isinstance(r, OnIncomeSplit):
            if any(r.allocations.get(fid, 0) > 0 for fid in removed):
                new_shares.add(_pct(sum(v for fid, v in r.allocations.items()
                                        if fid in removed or fid == buffer.id)))
            r = r.model_copy(update={
                "allocations": _merge_map(r.allocations, removed, buffer.id, _add_share),
                "fill_to": _merge_map(r.fill_to, removed, buffer.id, lambda a, b: a + b),
            })
        else:
            update = {k: buffer.id for k in FUND_ID_FIELDS
                      if getattr(r, k, None) in removed}
            if update:
                r = r.model_copy(update=update)
        dump = r.model_dump(mode="json")
        if dump in seen:  # hai quy tắc giống hệt sau khi đổi Quỹ: giữ một
            continue
        seen.append(dump)
        rules.append(r)

    swept = any(isinstance(r, SweepLeftover) and r.to_fund == buffer.id for r in rules)
    items = []
    for item in plan.funds:
        if item.fund.id in removed:
            continue
        if item.fund.id == buffer.id:
            share = next(iter(new_shares)) if len(new_shares) == 1 else None
            reason = _buffer_reason(item.reason, names, buffer.name, swept, share)
            item = item.model_copy(update={
                "fund": item.fund.model_copy(update={"interest_on": True}), "reason": reason})
        elif names:
            item = item.model_copy(update={"reason": _rename(item.reason, names, buffer.name)})
        items.append(item)
    summary = _rename(plan.summary, names, buffer.name) if names else plan.summary
    return plan.model_copy(update={"funds": items, "rules": rules, "summary": summary})


__all__ = ["MERGE_MARK", "PLAIN_NOTE", "SWEEP_NOTE", "merge_saving_into_buffer"]
