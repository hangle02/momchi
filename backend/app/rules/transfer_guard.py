"""Chốt chặn chuyển tiền: "Kiểm trước tin sau" đúng lúc tiền sắp rời đi (README §6).

Người bị lừa thường không biết mình đang bị lừa, nên Momchi không chờ họ kể: ngay trước một khoản
chuyển tiền, code chấm vài dấu hiệu từ lịch sử và kế hoạch của CHÍNH người dùng:
- `reported`: người nhận đã bị nhiều người dùng báo cáo (bản demo: danh sách REPORTED, thay cho dữ
  liệu báo cáo của MoMo). Riêng dấu hiệu này đủ để nhắc;
- `new_recipient`: chưa từng chuyển / trả cho người này;
- `unusual_amount`: lớn hơn mọi lần chuyển cho người không thường xuyên (≤ ONE_OFF_MAX_COUNT lần);
  chưa có lần nào như vậy thì so với DEFAULT_UNUSUAL;
- `protected_fund`: tiền lấy từ Quỹ Nhà & Hóa đơn / Mục tiêu / Dự phòng;
- `plan_short`: chuyển xong thì Quỹ không còn đủ cho các hóa đơn đã hẹn (quy tắc bill_reserve).

Từ MIN_SIGNALS dấu hiệu trở lên (hoặc `reported`) → `caution`: thẻ nhắc + 3 câu tự hỏi. Momchi
KHÔNG chặn: người dùng vẫn chuyển được ("Mình đã kiểm tra, chuyển") hoặc để mai. Thuần,
deterministic, không gọi LLM, không đổi state: tiền chỉ đi khi người dùng xác nhận qua luồng
thanh toán (`process_payment`).

`trusted` (đã từng chuyển cho người này, chưa bị báo cáo): chuyển thiếu tiền thì Momchi gom từ Quỹ
khác rồi chuyển luôn; không `trusted` thì vẫn gom được nhưng giao diện cảnh báo trước.
"""

from __future__ import annotations

from collections import Counter
from datetime import date

from app.models import (
    BillReserve,
    Direction,
    FundType,
    PaymentChannel,
    Transaction,
    TransferCheck,
    TransferSignal,
    UserState,
)
from app.rules.rescue import money

ONE_OFF_MAX_COUNT = 2  # người nhận xuất hiện ≤ 2 lần trong lịch sử chuyển tiền = không thường xuyên
DEFAULT_UNUSUAL = 1_000_000  # chưa từng chuyển cho người lạ: từ trên 1tr là khoản lớn
MIN_SIGNALS = 2
# Bản demo: người nhận đã bị nhiều người báo cáo (tên đã chuẩn hóa: chữ thường, một dấu cách).
REPORTED = frozenset({"trần minh phát"})
PROTECTED = frozenset({FundType.BILLS, FundType.GOAL, FundType.BUFFER})

CHECKLIST = [
    "Bạn đã gọi lại đúng số đã lưu của người nhận chưa?",
    "Có ai giục bạn chuyển gấp, hoặc dặn đừng kể với ai không?",
    "Có ai tự xưng công an, ngân hàng hay MoMo bảo bạn chuyển không?",
]
CAUTION_MESSAGE = ("Khoan đã, Momchi thấy vài điều nên kiểm tra trước khi chuyển. Bạn vẫn là "
                   "người quyết nha.")
OK_MESSAGE = ("Momchi không thấy gì bất thường. Bạn xem lại đúng tên người nhận rồi chuyển nha.")


def _left(v: int) -> str:
    return f"chỉ còn {money(v)}" if v > 0 else "hết sạch tiền"


def _norm(name: str) -> str:
    return " ".join(name.lower().split())


def _next_due(today: date, day: int) -> date:
    """Ngày đến hạn kế tiếp (từ hôm nay) của hóa đơn hằng tháng vào `day`."""
    y, m = today.year, today.month
    for _ in range(2):
        last = (date(y + (m == 12), m % 12 + 1, 1) - date(y, m, 1)).days
        due = date(y, m, min(day, last))
        if due >= today:
            return due
        y, m = y + (m == 12), m % 12 + 1
    return due


def check_transfer(state: UserState, history: list[Transaction], recipient: str, amount: int,
                   fund_id: str | None = None) -> TransferCheck:
    """Chấm dấu hiệu cho khoản chuyển `amount` tới `recipient`, lấy từ `fund_id` (None = ví)."""
    name = _norm(recipient)
    outs = [t for t in history if t.direction == Direction.OUT and t.date <= state.today]
    signals: list[TransferSignal] = []

    reported = name in REPORTED
    if reported:
        signals.append(TransferSignal(
            kind="reported",
            text=f"{recipient.strip()} đã bị nhiều người dùng báo cáo có dấu hiệu lừa đảo."))

    known = any(_norm(t.merchant) == name for t in outs)
    if not known:
        signals.append(TransferSignal(
            kind="new_recipient", text=f"Bạn chưa từng chuyển tiền cho {recipient.strip()}."))

    transfers = [t for t in outs if t.channel == PaymentChannel.TRANSFER]
    counts = Counter(_norm(t.merchant) for t in transfers)
    one_off = [t.amount for t in transfers if counts[_norm(t.merchant)] <= ONE_OFF_MAX_COUNT]
    if amount > (max(one_off) if one_off else DEFAULT_UNUSUAL):
        why = ("lớn hơn mọi lần bạn chuyển cho người không thường xuyên" if one_off else
               "là khoản lớn: trước giờ bạn chỉ chuyển khoản lớn cho người nhận quen thuộc")
        signals.append(TransferSignal(kind="unusual_amount", text=f"{money(amount)} {why}."))

    fund = next((f for f in state.funds if f.id == fund_id), None) if fund_id else None
    if fund is not None and fund.type in PROTECTED:
        signals.append(TransferSignal(
            kind="protected_fund",
            text=f"Tiền lấy từ {fund.name}, khoản bạn đã để riêng cho việc quan trọng."))
    if fund is not None:
        bills = [r for r in state.rules if isinstance(r, BillReserve) and r.fund_id == fund.id]
        left = fund.balance - min(amount, fund.balance)
        due = sum(r.amount for r in bills)
        if bills and left < due:
            first = min(bills, key=lambda r: _next_due(state.today, r.day_of_month))
            when = _next_due(state.today, first.day_of_month)
            signals.append(TransferSignal(
                kind="plan_short",
                text=(f"Chuyển xong, {fund.name} {_left(left)}, trong khi hóa đơn sắp tới cần "
                      f"{money(due)} (gần nhất: {first.name} {when.day}/{when.month}).")))

    caution = reported or len(signals) >= MIN_SIGNALS
    return TransferCheck(level="caution" if caution else "ok", signals=signals,
                         checklist=list(CHECKLIST) if caution else [],
                         message=CAUTION_MESSAGE if caution else OK_MESSAGE,
                         trusted=known and not reported)


__all__ = ["CHECKLIST", "DEFAULT_UNUSUAL", "MIN_SIGNALS", "ONE_OFF_MAX_COUNT", "REPORTED",
           "check_transfer"]
