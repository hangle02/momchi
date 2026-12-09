"""Payment routing — trừ đúng Quỹ khi user thanh toán.

Vấn đề: tiền đã chia hết vào các Quỹ thì ví gần như 0đ, mà Grab/Shopee (ví liên kết) lại tự trừ
từ ví. Giải pháp theo kênh (xem `PaymentChannel`, `WalletFloat`):

- CONFIRM (quét QR, hóa đơn) → `pay_from_fund`: trả thẳng từ Quỹ (capability Quỹ có sẵn).
- LINKED (Grab, Shopee… tự trừ ví):
  - ví đệm đủ → `refill_after`: ví đệm trả trước, Momchi nạp lại đúng số đó **từ đúng Quỹ** về ví.
  - ví đệm thiếu → `topup_before`: nạp phần thiếu từ đúng Quỹ ngay trước khi trừ
    (**tính năng đề xuất MoMo bổ sung**; MVP mô phỏng), phần còn lại nạp sau.
- Quỹ + ví đều không đủ → `shortfall` > 0 → thanh toán sẽ thất bại → gợi ý "Cần tiền gấp".

Thứ tự chọn Quỹ: override của user → từ khóa (deterministic) → LLM phân loại lô giao dịch lạ
(`routing_llm.py`, truyền vào qua `classification`). Độ tin cậy thấp → `needs_confirmation`, hỏi
user 1 chạm, lưu thành `RoutingOverride`.

Không bao giờ lấy phần thiếu từ Quỹ Nhà & Hóa đơn / Mục tiêu / Dự phòng một cách tự động —
phần thiếu do ví chịu (muốn ứng từ Quỹ khác → luồng "Cần tiền gấp"). Theo danh mục chỉ trừ vào
Quỹ chi tiêu / Nhà & Hóa đơn (khoản của chính Quỹ đó, VD Netflix); Quỹ Dự phòng không bao giờ bị
trừ khi thanh toán (kể cả qua override); Quỹ `ai_locked` bị bỏ qua.

`suggest_wallet_float`: mức ví đệm đề xuất từ lịch sử (design.md §7F).
"""

from __future__ import annotations

import math
from collections import defaultdict

from app.models import (
    WALLET_ID,
    Category,
    Direction,
    Fund,
    FundType,
    PaymentChannel,
    RoutingDecision,
    RoutingOverride,
    Transaction,
)

CONFIRM_THRESHOLD = 0.7
# Độ tin cậy gán cho kết quả LLM (giao dịch lạ): đủ để tự trừ, vẫn có nút "Đổi Quỹ" trong Nhật ký.
LLM_CONFIDENCE = 0.75
# Theo danh mục chỉ trừ vào các loại Quỹ này. Mục tiêu / Sinh lời / Dự phòng không bao giờ bị trừ
# tự động theo danh mục.
CATEGORY_FUND_TYPES = frozenset({FundType.SPENDING, FundType.BILLS})
# Ví đệm: phân vị số ngày có chi qua ví liên kết, làm tròn lên bội số này.
FLOAT_PERCENTILE = 0.75
FLOAT_STEP = 50_000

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
    ("nha khoa", Category.HEALTH, 0.9),
    ("phí gym", Category.HEALTH, 0.85),
    ("fitness", Category.HEALTH, 0.85),
    ("bảo hiểm", Category.HEALTH, 0.85),
    ("gửi tiền về nhà", Category.TRANSFER, 0.85),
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
    ("cà phê", Category.FOOD, 0.85),  # khoản tiền mặt tự khai: "cf 29k tm" → "cà phê"
    ("cafe", Category.FOOD, 0.85),
    ("trà sữa", Category.FOOD, 0.85),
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


def is_generic_keyword(text: str) -> bool:
    """Từ khóa chung: chính là một từ khóa trong `KEYWORDS` và là tiền tố của từ khóa cụ thể khác
    (VD "grab" ⊂ "grabfood", "shopee" ⊂ "shopeefood"). Dùng làm override sẽ nuốt cả các dịch vụ cụ
    thể nên không được lưu."""
    t = text.strip().lower()
    keys = {k for k, _, _ in KEYWORDS}
    return t in keys and any(k != t and k.startswith(t) for k in keys)


def match_key(tx: Transaction) -> str:
    """Chuỗi nên lưu làm `RoutingOverride.match` khi user chọn "lần sau cũng vậy".

    Ưu tiên từ khóa cụ thể đã khớp (VD "grabmart"). Bỏ qua từ khóa chung như "grab": lưu nó sẽ kéo
    mọi GrabFood / GrabBike về một Quỹ. Không có từ khóa cụ thể thì dùng tên merchant, và nếu
    merchant cũng chung chung thì dùng cả merchant + mô tả (đã chuẩn hoá, lowercase).
    """
    text = f"{tx.merchant} {tx.raw_desc}".lower()
    keyword = next((k for k, _, _ in KEYWORDS if k in text and not is_generic_keyword(k)), None)
    if keyword:
        return keyword
    merchant = tx.merchant.strip().lower()
    if merchant and not is_generic_keyword(merchant):
        return merchant
    return " ".join(text.split())


def find_override(tx: Transaction, overrides: list[RoutingOverride]) -> RoutingOverride | None:
    """Override cụ thể nhất (chuỗi `match` dài nhất) trong số những cái khớp; bằng nhau thì cái
    đứng trước."""
    text = f"{tx.merchant} {tx.raw_desc}".lower()
    hits = [o for o in overrides if o.match.strip() and o.match.strip().lower() in text]
    return max(hits, key=lambda o: len(o.match.strip()), default=None)


def _match_override(tx: Transaction, overrides: list[RoutingOverride]) -> str | None:
    o = find_override(tx, overrides)
    return o.fund_id if o else None


def _vnd(v: int) -> str:
    return f"{v:,}đ".replace(",", ".")


def route_payment(
    tx: Transaction,
    funds: list[Fund],
    overrides: list[RoutingOverride] | None = None,
    wallet_balance: int | None = None,
    classification: tuple[Category, float] | None = None,
) -> RoutingDecision:
    """`wallet_balance`: số dư ví lúc thanh toán; None = coi như ví đệm đủ.
    `classification`: (danh mục, độ tin cậy) đã tính sẵn (VD từ LLM); None = dùng `classify`."""
    if tx.direction != Direction.OUT:
        raise ValueError("Chỉ định tuyến khoản chi")

    by_id = {f.id: f for f in funds}
    category, confidence = classification or classify(tx)

    override_id = _match_override(tx, overrides or [])
    override_fund = by_id.get(override_id) if override_id else None
    if (override_fund and not override_fund.ai_locked and not override_fund.locked_on(tx.date)
            and override_fund.type != FundType.BUFFER):
        fund: Fund | None = override_fund
        confidence = 1.0
    else:
        fund = next((f for f in funds if category in f.categories and not f.ai_locked
                     and not f.locked_on(tx.date)
                     and f.type in CATEGORY_FUND_TYPES), None)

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
                notes.append(f"Tiền sẵn trong ví trả trước, Momchi nạp lại {_vnd(fund_part)} từ "
                             f"{fund.name}.")
        else:
            timing = "topup_before"
            if fund and topup_before > 0:
                notes.append(f"Tiền sẵn trong ví không đủ, Momchi nạp ngay {_vnd(topup_before)} từ "
                             f"{fund.name} trước khi trừ tiền.")

    if fund is None:
        notes.append("Chưa có Quỹ cho khoản này nên ví chi trả.")
    elif wallet_part > 0:
        notes.append(f"{fund.name} chỉ còn {_vnd(fund_part)}, "
                     f"{_vnd(wallet_part)} còn lại do ví chịu.")
    if shortfall > 0:
        notes.append(f"Không đủ tiền: còn thiếu {_vnd(shortfall)}. Mở \"Cần tiền gấp\" nhé?")

    return RoutingDecision(
        tx_id=tx.id, category=category, sources=sources, fund_id=fund.id if fund else None,
        confidence=confidence,
        needs_confirmation=confidence < CONFIRM_THRESHOLD, note=" ".join(notes),
        timing=timing, topup_before=topup_before, refill_after=refill_after, shortfall=shortfall,
    )


def suggest_wallet_float(transactions: list[Transaction]) -> int:
    """Mức ví đệm đề xuất (VND): tổng chi qua kênh LINKED mỗi ngày, lấy mức đủ cho ~75% số ngày
    có chi qua ví liên kết (phân vị nearest-rank), làm tròn lên bội 50k. Tối thiểu 50k (kể cả khi
    chưa từng chi qua ví liên kết) vì `WalletFloat.target` phải > 0.

    Chỉ tính ngày có chi: ngày không đặt Grab/Shopee thì ví đệm không bị trừ, đưa vào chỉ kéo mức
    đệm xuống thấp hơn nhu cầu thật.
    """
    by_day: dict = defaultdict(int)
    for t in transactions:
        if t.direction == Direction.OUT and t.channel == PaymentChannel.LINKED:
            by_day[t.date] += t.amount
    if not by_day:
        return FLOAT_STEP
    daily = sorted(by_day.values())
    rank = max(1, math.ceil(FLOAT_PERCENTILE * len(daily)))
    level = daily[rank - 1]
    return max(FLOAT_STEP, math.ceil(level / FLOAT_STEP) * FLOAT_STEP)


__all__ = [
    "CATEGORY_FUND_TYPES", "CONFIRM_THRESHOLD", "LLM_CONFIDENCE", "classify", "find_override",
    "is_generic_keyword", "match_key", "route_payment", "suggest_wallet_float",
]
