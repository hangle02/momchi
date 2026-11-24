"""Payment routing — trừ đúng Quỹ khi user thanh toán.

Vấn đề: tiền đã chia hết vào các Quỹ thì ví gần như 0đ, mà Grab/Shopee (ví liên kết) lại tự trừ
từ ví. Giải pháp theo kênh (xem `PaymentChannel`, `WalletFloat`):

- CONFIRM (quét QR, hóa đơn) → `pay_from_fund`: trả thẳng từ Quỹ (capability Quỹ có sẵn).
- LINKED (Grab, Shopee… tự trừ ví):
  - ví đệm đủ → `refill_after`: ví đệm trả trước, Momchi nạp lại đúng số đó **từ đúng Quỹ** về ví.
  - ví đệm thiếu → `topup_before`: nạp phần thiếu từ đúng Quỹ ngay trước khi trừ
    (**tính năng đề xuất MoMo bổ sung**; MVP mô phỏng), phần còn lại nạp sau.
- Quỹ + ví đều không đủ → `shortfall` > 0 → thanh toán sẽ thất bại → gợi ý "Cần tiền gấp".

Thứ tự chọn Quỹ: override của user → từ khóa (deterministic) → (TODO) LLM phân loại lô giao dịch
lạ. Độ tin cậy thấp → `needs_confirmation`, hỏi user 1 chạm, lưu thành `RoutingOverride`.

Không bao giờ lấy phần thiếu từ Quỹ Nhà & Hóa đơn / Mục tiêu / Dự phòng một cách tự động —
phần thiếu do ví chịu (muốn ứng từ Quỹ khác → luồng "Cần tiền gấp").
"""

from __future__ import annotations

from app.models import (
    WALLET_ID,
    Category,
    Direction,
    Fund,
    PaymentChannel,
    RoutingDecision,
    RoutingOverride,
    Transaction,
)

CONFIRM_THRESHOLD = 0.7

# (từ khóa trong merchant + raw_desc, đã lowercase) → (category, độ tin cậy). Thứ tự quan trọng:
# từ khóa cụ thể (grabfood) phải đứng trước từ khóa chung (grab).
KEYWORDS: list[tuple[str, Category, float]] = [
    ("grabfood", Category.FOOD, 0.95),
    ("shopeefood", Category.FOOD, 0.95),
    ("grabmart", Category.FOOD, 0.5),  # tạp hóa: có thể là ăn uống hoặc mua sắm → hỏi
    ("grabbike", Category.TRANSPORT, 0.95),
    ("grabcar", Category.TRANSPORT, 0.95),
    ("bebike", Category.TRANSPORT, 0.95),
    ("becar", Category.TRANSPORT, 0.95),
    ("xanh sm", Category.TRANSPORT, 0.95),
    ("chuyến xe", Category.TRANSPORT, 0.85),
    ("netflix", Category.SUBSCRIPTION, 0.95),
    ("icloud", Category.SUBSCRIPTION, 0.95),
    ("spotify", Category.SUBSCRIPTION, 0.95),
    ("youtube premium", Category.SUBSCRIPTION, 0.95),
    ("adobe", Category.SUBSCRIPTION, 0.9),
    ("figma", Category.SUBSCRIPTION, 0.9),
    ("tiền điện", Category.HOUSING, 0.95),
    ("tiền nhà", Category.HOUSING, 0.9),
    ("tiền trọ", Category.HOUSING, 0.9),
    ("internet", Category.BILLS, 0.9),
    ("sửa", Category.REPAIR, 0.75),
    ("hasaki", Category.PERSONAL_CARE, 0.9),
    ("watsons", Category.PERSONAL_CARE, 0.9),
    ("guardian", Category.PERSONAL_CARE, 0.85),
    ("winmart", Category.FOOD, 0.85),
    ("co.opmart", Category.FOOD, 0.85),
    ("lotte mart", Category.FOOD, 0.8),
    ("highlands", Category.FOOD, 0.9),
    ("phúc long", Category.FOOD, 0.9),
    ("katinat", Category.FOOD, 0.9),
    ("circle k", Category.FOOD, 0.8),
    ("bách hóa", Category.FOOD, 0.8),
    ("cơm", Category.FOOD, 0.85),
    ("phở", Category.FOOD, 0.85),
    ("bánh mì", Category.FOOD, 0.85),
    ("lẩu", Category.FOOD, 0.85),
    ("cgv", Category.ENTERTAINMENT, 0.9),
    ("galaxy", Category.ENTERTAINMENT, 0.9),
    ("karaoke", Category.ENTERTAINMENT, 0.9),
    ("steam", Category.ENTERTAINMENT, 0.85),
    ("shopee", Category.SHOPPING, 0.85),
    ("lazada", Category.SHOPPING, 0.85),
    ("tiki", Category.SHOPPING, 0.85),
    ("uniqlo", Category.SHOPPING, 0.9),
    ("grab", Category.TRANSPORT, 0.4),  # chỉ thấy "Grab" mà không rõ dịch vụ → hỏi
]

def classify(tx: Transaction) -> tuple[Category, float]:
    if tx.category is not None:
        return tx.category, 1.0
    text = f"{tx.merchant} {tx.raw_desc}".lower()
    for keyword, category, confidence in KEYWORDS:
        if keyword in text:
            return category, confidence
    return Category.OTHER, 0.0


def _match_override(tx: Transaction, overrides: list[RoutingOverride]) -> str | None:
    text = f"{tx.merchant} {tx.raw_desc}".lower()
    for o in overrides:
        if o.match.lower() in text:
            return o.fund_id
    return None


def _vnd(v: int) -> str:
    return f"{v:,}đ".replace(",", ".")


def route_payment(
    tx: Transaction,
    funds: list[Fund],
    overrides: list[RoutingOverride] | None = None,
    wallet_balance: int | None = None,
) -> RoutingDecision:
    """`wallet_balance`: số dư ví lúc thanh toán; None = coi như ví đệm đủ."""
    if tx.direction != Direction.OUT:
        raise ValueError("Chỉ định tuyến khoản chi")

    by_id = {f.id: f for f in funds}
    category, confidence = classify(tx)

    override_id = _match_override(tx, overrides or [])
    if override_id and override_id in by_id and not by_id[override_id].ai_locked:
        fund: Fund | None = by_id[override_id]
        confidence = 1.0
    else:
        fund = next((f for f in funds if category in f.categories and not f.ai_locked), None)

    amount = tx.amount
    wallet = amount if wallet_balance is None else wallet_balance
    fund_part = min(fund.balance, amount) if fund else 0
    wallet_part = amount - fund_part  # phần ví phải tự chịu (Quỹ thiếu hoặc chưa có Quỹ)

    sources: list[tuple[str, int]] = []
    if fund and fund_part > 0:
        sources.append((fund.id, fund_part))
    if wallet_part > 0:
        sources.append((WALLET_ID, wallet_part))

    notes: list[str] = []
    topup_before = refill_after = 0
    if tx.channel == PaymentChannel.CONFIRM:
        timing = "pay_from_fund"
        shortfall = max(0, wallet_part - wallet)
        if fund and fund_part > 0:
            notes.append(f"Thanh toán thẳng từ {fund.name}.")
    else:
        need_now = max(0, amount - wallet)  # ví đệm thiếu bao nhiêu lúc bị trừ
        topup_before = min(need_now, fund_part)
        refill_after = fund_part - topup_before
        shortfall = need_now - topup_before
        if need_now == 0:
            timing = "refill_after"
            if fund and fund_part > 0:
                notes.append(f"Ví đệm trả trước, Momchi nạp lại {_vnd(fund_part)} từ {fund.name}.")
        else:
            timing = "topup_before"
            if fund and topup_before > 0:
                notes.append(f"Ví đệm không đủ, Momchi nạp ngay {_vnd(topup_before)} từ "
                             f"{fund.name} trước khi trừ tiền.")

    if fund is None:
        notes.append("Chưa có Quỹ cho khoản này nên ví chi trả.")
    elif wallet_part > 0:
        notes.append(f"{fund.name} chỉ còn {_vnd(fund_part)}, "
                     f"{_vnd(wallet_part)} còn lại do ví chịu.")
    if shortfall > 0:
        notes.append(f"Không đủ tiền: còn thiếu {_vnd(shortfall)}. Mở \"Cần tiền gấp\" nhé?")

    return RoutingDecision(
        tx_id=tx.id, category=category, sources=sources, confidence=confidence,
        needs_confirmation=confidence < CONFIRM_THRESHOLD, note=" ".join(notes),
        timing=timing, topup_before=topup_before, refill_after=refill_after, shortfall=shortfall,
    )


__all__ = ["CONFIRM_THRESHOLD", "classify", "route_payment"]
