"""Trộn ước tính ban đầu với dữ liệu thật của tài khoản thật (thuần, deterministic).

Tài khoản thật bắt đầu bằng nền ước tính 6 tháng dựng từ câu trả lời (giao dịch "h-…",
store/synth.py). Khi người dùng tự ghi giao dịch, chi theo ngày của 4 danh mục chi hằng ngày được
trộn dần về số thật:

    w = n / (n + PRIOR_DAYS)      n = số ngày có ghi chép (ngày đã qua có ≥ 1 khoản chi thật)
    chi = (1 − w) × ước_tính + w × thật       (đồng/tháng)

Ngày không ghi gì không tính là ngày không tiêu (quên ghi tiền mặt không kéo số xuống).

Khoản bất thường: analyzer đánh dấu theo ngưỡng tương đối (≥ 3 × trung vị của danh mục), mà trung
vị đó đến từ nền ước tính. Người tiêu thật nhiều hơn câu trả lời sẽ có mọi khoản ghi tay thành "bất
thường", đúng lúc cần trộn nhất. Nên ở phía dữ liệu thật chỉ bỏ khoản bất thường theo ngưỡng tuyệt
đối (UNEXPECTED_MIN_AMOUNT); khoản bị đánh dấu chỉ vì ngưỡng tương đối được tính là chi hằng ngày
(`reclaimed`), và build_context bỏ chúng khỏi phần chi bất thường để không tính hai lần. Thu nhập,
tiền nhà, hóa đơn, khoản định kỳ và khoản bất thường không trộn: chúng theo tháng, chia theo ngày
sẽ sai; analyzer vẫn tính như cũ. Spec: docs/proposal/04-cohort-prior-and-blending.md (bước 2).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

from app.analyzer.analyze import UNEXPECTED_MIN_AMOUNT
from app.models import Category, Direction, Transaction

PRIOR_DAYS = 30  # K: độ tin của ước tính ban đầu, tính bằng số ngày có ghi chép
MIN_OBSERVED_DAYS = 7  # ít hơn: chưa đủ để tin, giữ nguyên ước tính
DAYS_PER_MONTH = 30
BLEND_CATEGORIES = (Category.FOOD, Category.TRANSPORT, Category.SHOPPING,
                    Category.ENTERTAINMENT)
BASELINE_ID_PREFIX = "h-"  # = synth.ACCOUNT_TX_PREFIX + "-" (không import: tránh vòng)


@dataclass(frozen=True)
class ObservedSpend:
    """Chi theo tháng (đồng) của 4 danh mục chi hằng ngày, tính riêng từ nền ước tính và từ dữ
    liệu thật. `days`: số ngày có ghi chép của dữ liệu thật."""

    days: int
    prior_monthly: dict[Category, int] = field(default_factory=dict)
    observed_monthly: dict[Category, int] = field(default_factory=dict)
    # Id giao dịch thật analyzer coi là bất thường (chỉ do ngưỡng tương đối) nhưng được tính là chi
    # hằng ngày ở đây: build_context bỏ chúng khỏi chi bất thường khi trộn.
    reclaimed: frozenset[str] = frozenset()

    @property
    def weight(self) -> float:
        """Phần của dữ liệu thật trong số đã trộn (0 khi chưa đủ MIN_OBSERVED_DAYS ngày)."""
        if self.days < MIN_OBSERVED_DAYS:
            return 0.0
        return self.days / (self.days + PRIOR_DAYS)

    def key(self) -> dict:
        """Dạng JSON ổn định cho cache_key của planner."""
        return {"days": self.days,
                "prior": {str(c): v for c, v in sorted(self.prior_monthly.items())},
                "observed": {str(c): v for c, v in sorted(self.observed_monthly.items())},
                "reclaimed": sorted(self.reclaimed)}


def _daily(t: Transaction) -> bool:
    """Chi ra, không định kỳ, thuộc 4 danh mục chi hằng ngày."""
    return (t.direction == Direction.OUT and not t.is_recurring
            and t.category in BLEND_CATEGORIES)


def _counts_prior(t: Transaction) -> bool:
    return _daily(t) and not t.is_unexpected


def _counts_real(t: Transaction) -> bool:
    """Phía dữ liệu thật: chỉ bỏ khoản bất thường theo ngưỡng tuyệt đối (xem docstring module)."""
    return _daily(t) and not (t.is_unexpected and t.amount >= UNEXPECTED_MIN_AMOUNT)


def observed_spend(labeled: list[Transaction], history_end: date, today: date) -> ObservedSpend:
    """`labeled`: giao dịch đã gắn nhãn (analyze.label_transactions: đã bỏ khoản chỉ theo dõi tiền
    mặt, có category / is_recurring / is_unexpected). Nền ước tính là giao dịch "h-…" tới
    `history_end`; dữ liệu thật là giao dịch khác, của các ngày sau `history_end` và trước
    `today` (hôm nay chưa hết ngày nên chưa tính)."""
    baseline = [t for t in labeled
                if t.id.startswith(BASELINE_ID_PREFIX) and t.date <= history_end]
    real = [t for t in labeled
            if not t.id.startswith(BASELINE_ID_PREFIX) and history_end < t.date < today]

    prior_total: dict[Category, int] = {}
    for t in baseline:
        if _counts_prior(t):
            prior_total[t.category] = prior_total.get(t.category, 0) + t.amount
    prior_days = ((history_end - min(t.date for t in baseline)).days + 1) if baseline else 0
    prior_monthly = ({c: round(v * DAYS_PER_MONTH / prior_days) for c, v in prior_total.items()}
                     if prior_days else {})

    # Ngày có ghi chép: có ít nhất một khoản chi thật (bất kỳ danh mục nào).
    days = len({t.date for t in real if t.direction == Direction.OUT})
    real_total: dict[Category, int] = {}
    for t in real:
        if _counts_real(t):
            real_total[t.category] = real_total.get(t.category, 0) + t.amount
    observed_monthly = ({c: round(v * DAYS_PER_MONTH / days) for c, v in real_total.items()}
                        if days else {})
    reclaimed = frozenset(t.id for t in real if t.is_unexpected and _counts_real(t))
    return ObservedSpend(days=days, prior_monthly=prior_monthly,
                         observed_monthly=observed_monthly, reclaimed=reclaimed)


def blend_spend(spend_avg: dict[Category, int], obs: ObservedSpend | None) -> dict[Category, int]:
    """`spend_avg` (chi TB/tháng theo danh mục của build_context) với 4 danh mục chi hằng ngày thay
    bằng số đã trộn. Chưa đủ ngày ghi chép (hoặc không có `obs`) → trả nguyên `spend_avg`. Danh
    mục khác giữ nguyên. Danh mục trộn ra 0 bị bỏ (như spend_avg chỉ giữ số > 0)."""
    if obs is None or obs.weight == 0:
        return dict(spend_avg)
    w = obs.weight
    out = dict(spend_avg)
    for c in BLEND_CATEGORIES:
        v = round((1 - w) * obs.prior_monthly.get(c, 0) + w * obs.observed_monthly.get(c, 0))
        if v > 0:
            out[c] = v
        else:
            out.pop(c, None)
    return out
