"""Sổ tiền Nhà Mình: kiểm FamilyState trước khi lưu (gọi từ `family_group.save`).

Logic tiền Nhà Mình chạy ở frontend (frontend/src/lib/family.ts); backend không tính lại mà chỉ
kiểm để một request sửa tay không tự cộng tiền được:

1. Số tiền là số nguyên, không âm, không quá MAX_AMOUNT.
2. Sổ của từng con khớp: tổng các ngăn = tổng tiền nhận − tổng khoản chi − tổng hóa đơn đã trả.
   Chia lì xì, bỏ tiền vào mục tiêu, mua món đồ chỉ chuyển giữa các ngăn nên không đổi sổ.
   Dữ liệu cũ đã lệch từ trước (VD lỗi lì xì năm hai) được giữ nguyên độ lệch, không được lệch thêm.
3. Lịch sử chỉ được thêm: khoản nhận, khoản chi, hóa đơn đã có không được sửa hay xóa.
4. Vai con chỉ làm được việc của con: không tự thêm tiền nhận (trừ lì xì người thân quét QR thử,
   chưa có tiền thật đi vào), không tự duyệt yêu cầu / việc nhà / mục tiêu, không tự cộng sao,
   không đổi thiết lập ba mẹ đặt, không đổi ngày của nhà.
5. Thưởng việc nhà bằng tiền trong một tuần không vượt trần tuần ba mẹ đặt.

6. Dấu `paid` trên khoản nhận (khoản này đã trừ Quỹ của ba mẹ) chỉ do POST …/family/pay gắn,
   trong cùng request trừ Quỹ (family_group.pay_prepare / pay_commit).

Khoản "Ba mẹ" không có dấu `paid` vẫn lưu được: tiền tháng / tiền tuần tự nạp, khoản đầu khi tạo
con, và ba mẹ chưa có Quỹ (bản thử) chưa trừ Quỹ thật.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

MAX_AMOUNT = 1_000_000_000  # 1 tỷ: trần cho một số dư / một khoản trong Nhà Mình
PARENT_FROM = "Ba mẹ"

MSG_AMOUNT = "Số tiền trong Nhà Mình chưa đúng."
MSG_LEDGER = "Số dư của con không khớp với tiền nhận và tiền đã tiêu."
MSG_HISTORY = "Lịch sử tiền của con không sửa hay xóa được."
MSG_CHILD_MONEY = "Con không tự thêm tiền vào ví được, ba mẹ gửi cho con nha."
MSG_CHILD_DECIDE = "Phần này ba mẹ quyết, con chờ ba mẹ xem nha."
MSG_CHILD_SETTINGS = "Thiết lập do ba mẹ đặt, con không đổi được."
MSG_REWARD_CAP = "Thưởng tuần này đã chạm trần ba mẹ đặt."
MSG_PAID = "Khoản này chưa thật sự được trừ từ Quỹ của ba mẹ."

# Mục tiêu: con chỉ được đi các bước này (đồng ý / bàn thêm là của ba mẹ).
CHILD_GOAL_MOVES = {("active", "bought"), ("active", "dropped"), ("proposed", "dropped")}
# Thiết lập ba mẹ đặt: con không sửa.
PARENT_FIELDS = ("kid", "chores", "allowance", "study", "scenario", "age", "wallet")


class LedgerError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


# ---------- đọc an toàn ----------


def _list(c: dict[str, Any], key: str) -> list[dict[str, Any]]:
    v = c.get(key)
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


def incoming(c: dict[str, Any]) -> list[dict[str, Any]]:
    return _list(c, "incoming")


def _children(data: dict[str, Any] | None) -> dict[str, dict[str, Any]]:
    kids = (data or {}).get("children")
    if not isinstance(kids, list):
        return {}
    return {str(c.get("id")): c for c in kids if isinstance(c, dict) and c.get("id")}


def _amount(v: Any, *, positive: bool = False) -> int:
    # bool là int trong Python: chặn riêng.
    if isinstance(v, bool) or not isinstance(v, int | float) or v != int(v):
        raise LedgerError(MSG_AMOUNT)
    n = int(v)
    if n < (1 if positive else 0) or n > MAX_AMOUNT:
        raise LedgerError(MSG_AMOUNT)
    return n


def _by_id(items: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {str(x.get("id")): x for x in items if x.get("id") is not None}


# ---------- các phép kiểm ----------


def _check_amounts(c: dict[str, Any]) -> None:
    for p in _list(c, "pockets"):
        _amount(p.get("balance"))
    for m in _list(c, "incoming"):
        _amount(m.get("amount"), positive=True)
    for t in _list(c, "txns"):
        total = _amount(t.get("amount"), positive=True)
        parts = t.get("from")
        if isinstance(parts, list) and parts:
            got = sum(_amount(f.get("amount")) for f in parts if isinstance(f, dict))
            if got != total:
                raise LedgerError(MSG_LEDGER)
    for r in _list(c, "receipts"):
        _amount(r.get("amount"))
    for g in _list(c, "goals"):
        _amount(g.get("price"))
        if g.get("paid") is not None:
            _amount(g.get("paid"))
    for ch in _list(c, "chores"):
        reward = ch.get("reward")
        if isinstance(reward, dict) and reward.get("kind") == "money":
            _amount(reward.get("amount"), positive=True)
    if c.get("stars") is not None:
        _amount(c.get("stars"))


def ledger_gap(c: dict[str, Any]) -> int:
    """Số dư các ngăn trừ đi số dư theo sổ. 0 là khớp; dương là có tiền không rõ từ đâu."""
    pockets = sum(_amount(p.get("balance")) for p in _list(c, "pockets"))
    money_in = sum(_amount(m.get("amount")) for m in _list(c, "incoming"))
    spent = sum(_amount(t.get("amount")) for t in _list(c, "txns"))
    bills = sum(_amount(r.get("amount")) for r in _list(c, "receipts"))
    return pockets - (money_in - spent - bills)


def _check_ledger(old: dict[str, Any] | None, new: dict[str, Any]) -> None:
    gap = ledger_gap(new)
    if gap == 0:
        return
    # Dữ liệu cũ lệch sẵn: giữ đúng độ lệch đó thì vẫn lưu được (không khóa nhà vì lỗi cũ).
    if old is not None and gap == ledger_gap(old):
        return
    raise LedgerError(MSG_LEDGER)


def _check_append_only(old: dict[str, Any], new: dict[str, Any]) -> None:
    for key in ("incoming", "txns", "receipts"):
        after = _by_id(_list(new, key))
        for oid, item in _by_id(_list(old, key)).items():
            if after.get(oid) != item:
                raise LedgerError(MSG_HISTORY)


def _check_paid_marks(old: dict[str, Any] | None, new: dict[str, Any]) -> None:
    """Dấu `paid` (id giao dịch trừ Quỹ ba mẹ) chỉ do POST …/family/pay gắn: lần lưu thường không
    được thêm khoản nhận mới mang dấu này."""
    seen = set(_by_id(_list(old or {}, "incoming")))
    for m in _list(new, "incoming"):
        if str(m.get("id")) not in seen and "paid" in m:
            raise LedgerError(MSG_PAID)


def _week_start(iso: str) -> str | None:
    try:
        d = date.fromisoformat(iso)
    except (TypeError, ValueError):
        return None
    return (d - timedelta(days=d.weekday())).isoformat()


def _check_reward_cap(old: dict[str, Any] | None, new: dict[str, Any]) -> None:
    """Chỉ kiểm tuần có khoản thưởng mới (ba mẹ hạ trần giữa tuần thì thưởng cũ vẫn giữ)."""
    kid = new.get("kid")
    if not isinstance(kid, dict) or kid.get("weeklyCap") is None:
        return
    cap = _amount(kid.get("weeklyCap"))
    seen = set(_by_id(_list(old or {}, "incoming")))
    rewards = [m for m in _list(new, "incoming") if m.get("kind") == "reward"]
    weeks = {_week_start(str(m.get("date"))) for m in rewards if str(m.get("id")) not in seen}
    for week in weeks - {None}:
        paid = sum(_amount(m.get("amount")) for m in rewards
                   if _week_start(str(m.get("date"))) == week)
        if paid > cap:
            raise LedgerError(MSG_REWARD_CAP)


def _check_child_role(old: dict[str, Any], new: dict[str, Any]) -> None:
    # Tiền nhận mới: chỉ lì xì người thân (nút "Thử: … quét QR"),
    # không phải từ ba mẹ, không phải thưởng.
    seen = set(_by_id(_list(old, "incoming")))
    for m in _list(new, "incoming"):
        if str(m.get("id")) in seen:
            continue
        if m.get("to") != "lixi" or m.get("from") == PARENT_FROM or m.get("kind"):
            raise LedgerError(MSG_CHILD_MONEY)

    for key in PARENT_FIELDS:
        if new.get(key) != old.get(key):
            raise LedgerError(MSG_CHILD_SETTINGS)
    if _amount(new.get("stars") or 0) > _amount(old.get("stars") or 0):
        raise LedgerError(MSG_CHILD_DECIDE)

    before = _by_id(_list(old, "asks"))
    for a in _list(new, "asks"):
        prev = before.get(str(a.get("id")))
        prev_status = prev.get("status") if prev else "pending"
        if a.get("status") != prev_status:
            raise LedgerError(MSG_CHILD_DECIDE)

    before = _by_id(_list(old, "choreRuns"))
    for r in _list(new, "choreRuns"):
        prev = before.get(str(r.get("id")))
        if r.get("status") == "approved" and (prev is None or prev.get("status") != "approved"):
            raise LedgerError(MSG_CHILD_DECIDE)

    before = _by_id(_list(old, "goals"))
    for g in _list(new, "goals"):
        prev = before.get(str(g.get("id")))
        status = g.get("status")
        if prev is None:
            if status != "proposed":
                raise LedgerError(MSG_CHILD_DECIDE)
        elif status != prev.get("status") and (prev.get("status"), status) not in CHILD_GOAL_MOVES:
            raise LedgerError(MSG_CHILD_DECIDE)


# ---------- điểm vào ----------


def check(old: dict[str, Any] | None, new: dict[str, Any], *, child_id: str | None = None) -> None:
    """Ném LedgerError nếu `new` không lưu được. `child_id`: người ghi là tài khoản con (con nào);
    None là ba/mẹ (chủ nhà hoặc ba/mẹ cùng quản lý). Phạm vi con (không đụng anh chị em) do
    family_group._check_child_scope kiểm trước."""
    before = _children(old)
    for cid, c in _children(new).items():
        prev = before.get(cid)
        _check_amounts(c)
        _check_ledger(prev, c)
        if prev is not None:
            _check_append_only(prev, c)
        _check_paid_marks(prev, c)
        _check_reward_cap(prev, c)
        if child_id is not None and cid == child_id and prev is not None:
            _check_child_role(prev, c)
    if child_id is not None and old and new.get("today") != old.get("today"):
        raise LedgerError(MSG_CHILD_SETTINGS)
