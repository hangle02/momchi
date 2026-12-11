"""Lịch sử tài khoản thật dựng từ Quản lý chi tiêu (QLTC) của MoMo: tổng chi theo danh mục con mỗi
tháng (+ các khoản thu) → từng giao dịch, deterministic.

Ảnh QLTC chỉ cho tổng theo danh mục, không cho từng khoản: mỗi tổng được chia thành vài khoản theo
nhịp hợp lý của danh mục (đi chợ vài lần mỗi tuần, tiền nhà một lần đầu tháng...), và **tổng từng
danh mục mỗi tháng khớp đúng từng đồng** với số trên ảnh. Danh mục được gắn sẵn (analyzer không phải
đoán theo tên). Giao dịch có id "q-…" và hiện ở màn Giao dịch như dữ liệu thật (không phải nền ước
tính "h-…"). Dùng qua `Account.imported_history` (store/base.history) và scripts/import_qltc.py.
"""

from __future__ import annotations

import calendar
import random
from dataclasses import dataclass
from datetime import date

from app.models import Category, Direction, PaymentChannel, Transaction

ID_PREFIX = "q"
SOURCE_DESC = "Nhập từ Quản lý chi tiêu MoMo"


@dataclass(frozen=True)
class Kind:
    """Cách một danh mục QLTC thành giao dịch: danh mục Momchi, tên người nhận, kênh, số khoản
    (theo cỡ khoản điển hình, chặn [lo, hi]) và có phải khoản cố định hằng tháng không."""

    category: Category
    merchants: tuple[str, ...]
    channel: PaymentChannel = PaymentChannel.CONFIRM
    typical: int = 100_000  # cỡ một khoản điển hình → số khoản = tổng / typical
    lo: int = 1
    hi: int = 3
    day: int | None = None  # khoản cố định: ngày trong tháng
    recurring: bool = False


KINDS: dict[str, Kind] = {
    "Nhà cửa": Kind(Category.HOUSING, ("Tiền nhà (gồm điện, nước, wifi)",),
                    PaymentChannel.TRANSFER, day=5, recurring=True, lo=1, hi=1),
    "Chợ, siêu thị": Kind(Category.FOOD, ("Đi chợ", "Siêu thị"), typical=110_000, lo=4, hi=14),
    "Ăn uống": Kind(Category.FOOD, ("Ăn ngoài", "Cà phê", "Trà sữa"), typical=55_000, lo=2,
                    hi=20),
    "Mua sắm": Kind(Category.SHOPPING, ("Mua sắm online", "Mua sắm"), PaymentChannel.LINKED,
                    typical=300_000, lo=1, hi=5),
    "Giải trí": Kind(Category.ENTERTAINMENT, ("Xem phim", "Giải trí"), typical=100_000),
    "Học tập": Kind(Category.EDUCATION, ("Học phí, tài liệu",), typical=200_000, lo=1, hi=2),
    "Di chuyển": Kind(Category.TRANSPORT, ("Xe công nghệ", "Gửi xe", "Đổ xăng"),
                      PaymentChannel.LINKED, typical=45_000, lo=1, hi=16),
    "Hóa đơn": Kind(Category.BILLS, ("Nạp tiền điện thoại",), typical=100_000, lo=1, hi=2),
    "Làm đẹp": Kind(Category.PERSONAL_CARE, ("Làm đẹp", "Mỹ phẩm"), typical=250_000, hi=4),
    "Sức khỏe": Kind(Category.HEALTH, ("Nhà thuốc", "Khám bệnh"), typical=150_000, hi=4),
    "Người thân": Kind(Category.TRANSFER, ("Chuyển cho người thân",), PaymentChannel.TRANSFER,
                       typical=1_000_000, lo=1, hi=2),
    "Chưa phân loại": Kind(Category.OTHER, ("Chưa phân loại",), typical=200_000),
}
INCOME_DAYS = {"Lương": 5}  # khoản thu khác (mẹ gửi) về ngày 1


def split_exact(rng: random.Random, total: int, n: int) -> list[int]:
    """`n` khoản dương, làm tròn nghìn (trừ khoản cuối mang phần lẻ), tổng đúng bằng `total`."""
    n = max(1, min(n, total // 1_000))
    if n == 1:
        return [total]
    weights = [rng.uniform(0.6, 1.4) for _ in range(n)]
    s = sum(weights)
    parts = [max(1_000, int(total * w / s) // 1_000 * 1_000) for w in weights[:-1]]
    while sum(parts) >= total:  # tổng nhỏ: bớt dần để khoản cuối vẫn dương
        i = parts.index(max(parts))
        parts[i] -= 1_000
    return [*parts, total - sum(parts)]


def _days(rng: random.Random, n: int, last: int) -> list[int]:
    """`n` ngày rải đều trong tháng (có xê dịch), tăng dần."""
    step = last / n
    return sorted(min(last, max(1, int(step * i + rng.uniform(0, step)) + 1)) for i in range(n))


def month_transactions(year: int, month: int, spend: dict[str, int], income: dict[str, int],
                       counts: dict[str, int] | None = None) -> list[Transaction]:
    """Giao dịch của một tháng. `counts`: số khoản biết trước theo danh mục (VD "Chưa phân loại"
    có 3 khoản trên ảnh). KeyError nếu danh mục chưa có trong KINDS."""
    last = calendar.monthrange(year, month)[1]
    out: list[Transaction] = []

    def add(d: int, amount: int, direction: Direction, merchant: str, cat: Category,
            channel: PaymentChannel, recurring: bool = False) -> None:
        out.append(Transaction(
            id=f"{ID_PREFIX}-{year}{month:02d}-{len(out):03d}", date=date(year, month, d),
            amount=amount, direction=direction, merchant=merchant, raw_desc=SOURCE_DESC,
            channel=channel, category=cat, is_recurring=recurring))

    for name, amount in income.items():
        add(INCOME_DAYS.get(name, 1), amount, Direction.IN, name, Category.INCOME,
            PaymentChannel.TRANSFER, recurring=True)
    for name, total in spend.items():
        k = KINDS[name]
        rng = random.Random(f"{year}-{month}-{name}")
        if k.day is not None:
            add(min(k.day, last), total, Direction.OUT, k.merchants[0], k.category, k.channel,
                recurring=k.recurring)
            continue
        n = (counts or {}).get(name) or min(k.hi, max(k.lo, round(total / k.typical)))
        for d, part in zip(_days(rng, n, last), split_exact(rng, total, n), strict=True):
            add(d, part, Direction.OUT, rng.choice(k.merchants), k.category, k.channel)
    return sorted(out, key=lambda t: (t.date, t.id))


def history_from_qltc(data: dict) -> list[Transaction]:
    """Toàn bộ lịch sử từ file dữ liệu (data/imports/*.json): `year`, `months` {tháng: {spend,
    income}}, tùy chọn `unclassified_counts` {tháng: số khoản "Chưa phân loại"}."""
    year = data["year"]
    unclassified = data.get("unclassified_counts", {})
    txs: list[Transaction] = []
    for m, v in sorted(data["months"].items(), key=lambda kv: int(kv[0])):
        counts = {"Chưa phân loại": unclassified[m]} if m in unclassified else None
        txs += month_transactions(year, int(m), v["spend"], v.get("income", {}), counts)
    return txs
