"""Khoản phải thu: người dùng trả hộ cả nhóm, bạn bè mới trả lại một phần.

Khoản trả hộ = khoản chi có mô tả "trả hộ", "nhóm", "mình trả trước". Tiền trả lại = khoản thu
trong 7 ngày sau, từ người gửi không phải nguồn thu thường xuyên, số tiền ≈ bội số phần mỗi người.
Các khoản thu này được analyzer gán `chuyen_tien` (không tính là thu nhập).
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import timedelta

from app.analyzer.text import norm
from app.models import Direction, Receivable, Transaction

GROUP_KEYWORDS = ("tra ho", "nhom", "minh tra truoc")
REPAY_WINDOW_DAYS = 7
SHARE_TOLERANCE = 0.05
_PEOPLE_RE = re.compile(r"(\d+)\s*nguoi")
_NAME_RE = re.compile(r"(?:trả hộ|tra ho)\s+([^\s,().]+)", re.IGNORECASE)


@dataclass
class GroupPayment:
    tx: Transaction
    people: int
    named: str | None
    repayments: list[Transaction] = field(default_factory=list)

    @property
    def share(self) -> int:
        return self.tx.amount // self.people

    @property
    def owed(self) -> int:
        """Phần của các bạn khác (người dùng tự chịu một phần)."""
        return self.tx.amount - self.share

    @property
    def remaining(self) -> int:
        return max(0, self.owed - sum(t.amount for t in self.repayments))


def is_group_payment(tx: Transaction) -> bool:
    return tx.direction == Direction.OUT and any(k in norm(tx.raw_desc) for k in GROUP_KEYWORDS)


def find_group_payments(txs: list[Transaction]) -> list[GroupPayment]:
    """Tìm khoản trả hộ và ghép tiền bạn bè trả lại (mỗi khoản thu chỉ ghép 1 lần)."""
    senders = Counter(t.merchant for t in txs if t.direction == Direction.IN)
    used: set[str] = set()
    groups: list[GroupPayment] = []
    for tx in sorted(txs, key=lambda t: t.date):
        if not is_group_payment(tx):
            continue
        m = _PEOPLE_RE.search(norm(tx.raw_desc))
        name = _NAME_RE.search(tx.raw_desc)
        g = GroupPayment(tx=tx, people=max(2, int(m.group(1))) if m else 2,
                         named=name.group(1) if name else None)
        window_end = tx.date + timedelta(days=REPAY_WINDOW_DAYS)
        for t in sorted(txs, key=lambda t: t.date):
            if (t.direction != Direction.IN or t.id in used or senders[t.merchant] > 2
                    or not tx.date <= t.date <= window_end or g.remaining <= 0):
                continue
            k = round(t.amount / g.share)
            if 1 <= k and abs(t.amount - k * g.share) <= SHARE_TOLERANCE * g.share \
                    and t.amount <= g.remaining * (1 + SHARE_TOLERANCE):
                g.repayments.append(t)
                used.add(t.id)
        groups.append(g)
    return groups


def repayment_ids(groups: list[GroupPayment]) -> set[str]:
    return {t.id for g in groups for t in g.repayments}


def receivables(groups: list[GroupPayment]) -> list[Receivable]:
    out = []
    for g in groups:
        if g.remaining <= 0:
            continue
        if g.named and g.people == 2:
            who = g.named
        else:
            who = f"{max(1, round(g.remaining / g.share))} bạn trong nhóm"
        out.append(Receivable(who=who, amount=g.remaining, since=g.tx.date,
                              note=f"{g.tx.merchant}: {g.tx.raw_desc}"))
    return out
