"""Bộ sinh giao dịch synthetic dùng chung.

- `scripts/gen_synthetic.py` dùng Builder để sinh 3 persona có sẵn (ghi ra file JSON).
- `custom_persona()` sinh hồ sơ tự tạo từ vài câu trả lời của người dùng (ProfileSpec), tại chỗ,
  không lưu: mã hồ sơ (`u_...`) chứa đủ tham số + seed nên cùng mã luôn ra cùng lịch sử. Nhờ vậy
  không cần bảng lưu hồ sơ, Lambda khởi động lại vẫn dùng được.

Dữ liệu hoàn toàn giả lập, không phải dữ liệu MoMo thật.
"""

from __future__ import annotations

import random
import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import lru_cache

from app.models import SUBSCRIPTION_KEYS, IncomeKind, ProfileSpec, Transaction

__all__ = ["ProfileSpec", "IncomeKind"]

MONTHS = [(2026, 5), (2026, 6), (2026, 7), (2026, 8), (2026, 9), (2026, 10)]
START, END = date(2026, 5, 1), date(2026, 10, 31)

# (merchant, raw_desc, channel)
FOOD = [
    ("Grab", "GrabFood - đơn đồ ăn", "linked"),
    ("ShopeeFood", "Đơn ShopeeFood", "linked"),
    ("Highlands Coffee", "Thanh toán QR Highlands Coffee", "confirm"),
    ("Phúc Long", "Thanh toán QR Phúc Long", "confirm"),
    ("Circle K", "Thanh toán QR Circle K", "confirm"),
    ("Cơm tấm Cô Ba", "Chuyển khoản QR quán cơm", "confirm"),
    ("Bánh mì Huỳnh Hoa", "Thanh toán QR bánh mì", "confirm"),
    ("Phở Hòa", "Thanh toán QR Phở Hòa", "confirm"),
    ("Katinat", "Thanh toán QR Katinat", "confirm"),
]
TRANSPORT = [
    ("Grab", "GrabBike - chuyến xe", "linked"),
    ("Grab", "GrabCar - chuyến xe", "linked"),
    ("Be", "beBike - chuyến xe", "linked"),
    ("Xanh SM", "Xanh SM Bike - chuyến xe", "linked"),
]
SHOPPING = [
    ("Shopee", "Đơn hàng Shopee", "linked"),
    ("Lazada", "Đơn hàng Lazada", "linked"),
    ("Tiki", "Đơn hàng Tiki", "linked"),
    ("Grab", "GrabMart - đơn tạp hóa", "linked"),  # mơ hồ: Ăn uống hay Mua sắm? → hỏi user
    ("Uniqlo", "Thanh toán QR Uniqlo", "confirm"),
]
FUN = [
    ("CGV Cinemas", "Vé xem phim CGV", "confirm"),
    ("Galaxy Cinema", "Vé xem phim Galaxy", "confirm"),
    ("Steam", "Steam Wallet", "linked"),
    ("Karaoke Nice", "Thanh toán QR karaoke", "confirm"),
]
SHOPPING_AVG = 370_000  # trung bình rnd_amount(89k..650k)
FUN_AVG = 220_000  # trung bình rnd_amount(90k..350k)
TRANSPORT_AVG = 46_500  # trung bình rnd_amount(18k..75k)


def days_in_month(y: int, m: int) -> int:
    nxt = date(y + (m == 12), m % 12 + 1, 1)
    return (nxt - timedelta(days=1)).day


def rnd_amount(rng: random.Random, lo: int, hi: int, step: int = 1000) -> int:
    return rng.randrange(lo // step, hi // step + 1) * step


@dataclass
class Builder:
    pid: str
    rng: random.Random
    # Khoảng thời gian của lịch sử (mặc định 6 tháng 5–10/2026 của 3 persona). Giao dịch sau `end`
    # bị bỏ (tháng cuối có thể chỉ có vài ngày, xem account_history).
    start: date = START
    end: date = END
    months: list[tuple[int, int]] = field(default_factory=lambda: list(MONTHS))
    txs: list[dict] = field(default_factory=list)
    labels: dict[str, dict] = field(default_factory=dict)
    patterns: dict[str, list] = field(
        default_factory=lambda: {"rhythms": [], "restock_cycles": []})

    def add(self, d: date, amount: int, direction: str, merchant: str, desc: str,
            category: str, channel: str = "confirm", recurring: bool = False,
            unexpected: bool = False) -> None:
        if d > self.end:
            return
        tx_id = f"{self.pid}-{len(self.txs) + 1:04d}"
        self.txs.append({
            "id": tx_id, "date": d.isoformat(), "amount": amount, "direction": direction,
            "merchant": merchant, "raw_desc": desc, "channel": channel,
            "category": None, "is_recurring": False, "is_unexpected": False, "fund_id": None,
        })
        self.labels[tx_id] = {"category": category, "is_recurring": recurring,
                              "is_unexpected": unexpected}

    def pick(self, d: date, options: list[tuple[str, str, str]], lo: int, hi: int,
             category: str) -> None:
        merchant, desc, channel = self.rng.choice(options)
        self.add(d, rnd_amount(self.rng, lo, hi), "out", merchant, desc, category, channel)

    def daily_spending(self, y: int, m: int, food_per_day: tuple[int, int],
                       food_range: tuple[int, int], transport_p: float,
                       shopping_p: float, fun_p: float) -> None:
        rng = self.rng
        for day in range(1, days_in_month(y, m) + 1):
            d = date(y, m, day)
            for _ in range(rng.randint(*food_per_day)):
                self.pick(d, FOOD, *food_range, "an_uong")
            if rng.random() < transport_p:
                self.pick(d, TRANSPORT, 18_000, 75_000, "di_chuyen")
            if rng.random() < shopping_p:
                self.pick(d, SHOPPING, 89_000, 650_000, "mua_sam")
            if d.weekday() >= 5 and rng.random() < fun_p:
                self.pick(d, FUN, 90_000, 350_000, "giai_tri")

    def weekly_grocery(self, weekday: int, lo: int, hi: int,
                       stores: list[tuple[str, str, str]]) -> None:
        """Đi chợ/siêu thị 1 lần mỗi tuần (khoản lớn), các ngày khác chi ít."""
        rng = self.rng
        d = self.start + timedelta(days=(weekday - self.start.weekday()) % 7)
        amounts = []
        while d <= self.end:
            merchant, desc, channel = rng.choice(stores)
            amount = rnd_amount(rng, lo, hi)
            amounts.append(amount)
            self.add(d, amount, "out", merchant, desc, "an_uong", channel)
            d += timedelta(days=7)
        self.patterns["rhythms"].append({
            "category": "an_uong", "cadence": "weekly_lump", "lump_weekday": weekday,
            "typical_lump": sorted(amounts)[len(amounts) // 2],
        })

    def restock_cycle(self, merchant: str, desc: str, channel: str, first: date,
                      interval: tuple[int, int], amount: tuple[int, int]) -> None:
        """Mua đồ dùng cá nhân theo chu kỳ (hết thì mua lại cả loạt)."""
        rng = self.rng
        d, dates, amounts = first, [], []
        while d <= self.end:
            a = rnd_amount(rng, *amount)
            self.add(d, a, "out", merchant, desc, "cham_soc_ca_nhan", channel)
            dates.append(d)
            amounts.append(a)
            d += timedelta(days=rng.randint(*interval))
        mean_interval = round(sum(interval) / 2)
        self.patterns["restock_cycles"].append({
            "merchant": merchant, "interval_days": mean_interval,
            "typical_amount": sorted(amounts)[len(amounts) // 2],
            "dates": [x.isoformat() for x in dates],
            "next_date": (dates[-1] + timedelta(days=mean_interval)).isoformat(),
        })

    def dump(self, name: str, bio: str, starting_balance: int, receivables: list[dict],
             rescue_scenario: dict | None) -> dict:
        self.txs.sort(key=lambda t: (t["date"], t["id"]))
        return {"id": self.pid, "name": name, "bio": bio,
                "starting_balance": starting_balance, "transactions": self.txs,
                "labels": self.labels, "receivables": receivables,
                "rescue_scenario": rescue_scenario, "patterns": self.patterns}


# ---------- Hồ sơ tự tạo ----------

# Khoản đăng ký hay gặp: key → (merchant, raw_desc, số tiền, ngày trong tháng, category, channel)
SUBSCRIPTIONS: dict[str, tuple[str, str, int, int, str, str]] = {
    "netflix": ("Netflix", "Netflix gói cơ bản", 108_000, 15, "dang_ky", "linked"),
    "spotify": ("Spotify", "Spotify Premium", 59_000, 22, "dang_ky", "linked"),
    "youtube": ("YouTube Premium", "YouTube Premium", 79_000, 18, "dang_ky", "linked"),
    "icloud": ("Apple iCloud", "iCloud 50GB", 19_000, 20, "dang_ky", "linked"),
    "gym": ("California Fitness", "Phí gym", 500_000, 1, "suc_khoe", "linked"),
    "internet": ("FPT Telecom", "Internet", 220_000, 14, "hoa_don", "confirm"),
}
SUB_KEYS = list(SUBSCRIPTION_KEYS)  # thứ tự cố định: bit i của mask = SUB_KEYS[i]
assert SUB_KEYS == list(SUBSCRIPTIONS), "models.SUBSCRIPTION_KEYS phải khớp SUBSCRIPTIONS"
COOKS_BIT = 1 << len(SUB_KEYS)  # bit tiếp theo: tự nấu ăn (đi chợ mỗi chủ nhật)

_KIND_CODE = {"fixed": "f", "variable": "v", "lump": "l"}
_CODE_KIND = {v: k for k, v in _KIND_CODE.items()}
CUSTOM_PREFIX = "u_"
_ID_RE = re.compile(r"^u_([fvl])(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)$")


def encode_profile_id(spec: ProfileSpec) -> str:
    """Mã hồ sơ khách (u_...). Không chứa được khoản tự thêm: ValueError nếu có."""
    if spec.custom_subscriptions:
        raise ValueError("Hồ sơ dùng thử không lưu được khoản trả hằng tháng tự thêm")
    mask = sum(1 << i for i, k in enumerate(SUB_KEYS) if k in spec.subscriptions)
    mask |= COOKS_BIT if spec.cooks else 0
    return (f"{CUSTOM_PREFIX}{_KIND_CODE[spec.income_kind]}{spec.monthly_income // 1000}"
            f"_{spec.income_day}_{spec.rent // 1000}_{spec.rent_day}_{mask}"
            f"_{spec.daily_spend // 1000}_{spec.balance // 1000}_{spec.seed}")


def decode_profile_id(pid: str) -> ProfileSpec:
    """KeyError nếu mã sai định dạng / ngoài giới hạn / không ở dạng chuẩn (VD có số 0 đầu)."""
    m = _ID_RE.match(pid)
    if not m:
        raise KeyError(pid)
    code, inc, day, rent, rday, mask, daily, bal, seed = m.groups()
    mask_i = int(mask)
    if mask_i >= COOKS_BIT << 1:
        raise KeyError(pid)
    try:
        spec = ProfileSpec(
            income_kind=_CODE_KIND[code], monthly_income=int(inc) * 1000, income_day=int(day),
            rent=int(rent) * 1000, rent_day=int(rday), daily_spend=int(daily) * 1000,
            subscriptions=[k for i, k in enumerate(SUB_KEYS) if mask_i & (1 << i)],
            cooks=bool(mask_i & COOKS_BIT), balance=int(bal) * 1000, seed=int(seed))
    except ValueError as exc:
        raise KeyError(pid) from exc
    if encode_profile_id(spec) != pid:
        raise KeyError(pid)
    return spec


def is_custom_id(pid: str) -> bool:
    return pid.startswith(CUSTOM_PREFIX)


def _tr(amount: int) -> str:
    """15_000_000 → "15tr", 4_500_000 → "4,5tr", 120_000 → "120k"."""
    if amount >= 1_000_000:
        s = f"{amount / 1_000_000:.1f}".rstrip("0").rstrip(".")
        return s.replace(".", ",") + "tr"
    return f"{amount // 1000}k"


def _bio(s: ProfileSpec) -> str:
    income = {
        "fixed": f"Lương cố định {_tr(s.monthly_income)} ngày {s.income_day}",
        "variable": f"Thu nhập biến động khoảng {_tr(s.monthly_income)}/tháng",
        "lump": f"Thu nhập dồn cục khoảng {_tr(s.monthly_income)}/tháng, không cố định ngày",
    }[s.income_kind]
    parts = [income]
    parts.append(f"tiền nhà {_tr(s.rent)} ngày {s.rent_day}" if s.rent else "không trả tiền nhà")
    parts.append(f"chi khoảng {_tr(s.daily_spend)}/ngày")
    if s.cooks:
        parts.append("tự nấu ăn")
    return ", ".join(parts) + "."


def _split(rng: random.Random, total: int, n: int, step: int = 50_000) -> list[int]:
    """Chia `total` thành n phần ngẫu nhiên (mỗi phần ≥ step), làm tròn theo step."""
    weights = [rng.uniform(0.5, 1.5) for _ in range(n)]
    parts = [max(step, round(total * w / sum(weights) / step) * step) for w in weights]
    return parts


def custom_persona(pid: str) -> dict:
    """Dữ liệu persona (cùng dạng file JSON) cho hồ sơ tự tạo. KeyError nếu mã sai."""
    s = decode_profile_id(pid)
    b = Builder(pid, random.Random(f"{pid}"))
    _fill_profile(b, s)
    return b.dump("Hồ sơ của bạn", _bio(s), s.balance, [], None)


def history_window(end: date) -> tuple[date, list[tuple[int, int]]]:
    """6 tháng trọn trước tháng của `end` + tháng của `end` (tới ngày `end`).
    Trả (ngày đầu, danh sách (năm, tháng) theo thứ tự)."""
    months: list[tuple[int, int]] = []
    y, m = end.year, end.month
    for _ in range(7):
        months.append((y, m))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    months.reverse()
    return date(*months[0], 1), months


ACCOUNT_TX_PREFIX = "h"  # id giao dịch lịch sử của tài khoản thật: "h-0001"…


def _seed_key(s: ProfileSpec) -> str:
    """Seed của bộ sinh: giữ đúng mã u_ cũ khi không có khoản tự thêm (lịch sử tài khoản cũ không
    đổi), thêm phần khoản tự thêm vào cuối khi có."""
    base = s.model_copy(update={"custom_subscriptions": []})
    key = encode_profile_id(base)
    if s.custom_subscriptions:
        key += "|" + "|".join(c.model_dump_json() for c in s.custom_subscriptions)
    return key


BASELINE_DESC = "Ước tính từ câu trả lời"


def _fill_declared(b: Builder, s: ProfileSpec) -> None:
    """Nền ước tính của tài khoản thật: CHỈ những gì người dùng khai (thu nhập, tiền nhà, khoản
    đăng ký, mức chi mỗi ngày, có tự nấu), không thêm cửa hàng, khoản bất ngờ hay chu kỳ mua sắm
    của hồ sơ demo. Danh mục gắn sẵn trên giao dịch để analyzer không phải đoán theo tên.

    Mức chi mỗi ngày chia: ăn uống 60% (tự nấu: 25% ăn ngoài + đi chợ chủ nhật 35%), đi lại 15%
    mỗi ngày, mua sắm 15% và giải trí 10% dồn vào thứ Bảy."""
    rng = b.rng

    def add(d: date, amount: int, direction: str, merchant: str, category: str,
            channel: str = "confirm", recurring: bool = False) -> None:
        if amount <= 0 or d > b.end:
            return
        b.add(d, amount, direction, merchant, BASELINE_DESC, category, channel, recurring)
        b.txs[-1]["category"] = category

    def share(pct: int, days: int = 1) -> int:
        return s.daily_spend * pct * days // 100 // 1000 * 1000

    for y, m in b.months:
        last = days_in_month(y, m)
        if (y, m) == (b.end.year, b.end.month):
            last = min(last, b.end.day)
        if s.income_kind == "fixed":
            add(date(y, m, s.income_day), s.monthly_income, "in", "Lương", "thu_nhap",
                "transfer", recurring=True)
        elif s.income_kind == "variable":
            base = s.monthly_income * 6 // 10 // 1000 * 1000
            add(date(y, m, s.income_day), base, "in", "Thu nhập chính", "thu_nhap", "transfer",
                recurring=True)
            extra = round(s.monthly_income * rng.uniform(0.2, 0.6))
            for amount in _split(rng, extra, rng.randint(3, 5)):
                add(date(y, m, rng.randint(1, last)), amount, "in", "Thu nhập thêm", "thu_nhap",
                    "transfer")
        else:
            total = round(s.monthly_income * rng.uniform(0.6, 1.4))
            for amount in _split(rng, total, rng.randint(2, 3), step=500_000):
                add(date(y, m, rng.randint(1, last)), amount, "in", "Thu nhập", "thu_nhap",
                    "transfer")
        if s.rent:
            add(date(y, m, s.rent_day), s.rent, "out", "Tiền nhà", "nha_o", "transfer",
                recurring=True)
        for key in s.subscriptions:
            merchant, _desc, amount, day, cat, channel = SUBSCRIPTIONS[key]
            add(date(y, m, day), amount, "out", merchant, cat, channel, recurring=True)
        for c in s.custom_subscriptions:
            channel = "linked" if c.category == "dang_ky" else "confirm"
            add(date(y, m, c.day), c.amount, "out", c.name, c.category, channel, recurring=True)

        for day in range(1, days_in_month(y, m) + 1):
            d = date(y, m, day)
            add(d, share(25 if s.cooks else 60), "out", "Ăn uống", "an_uong")
            add(d, share(15), "out", "Đi lại", "di_chuyen")
            if d.weekday() == 5:
                add(d, share(15, 7), "out", "Mua sắm", "mua_sam")
                add(d, share(10, 7), "out", "Giải trí", "giai_tri")
            if s.cooks and d.weekday() == 6:
                add(d, share(35, 7), "out", "Đi chợ", "an_uong")


def is_baseline(tx: Transaction) -> bool:
    """Giao dịch thuộc nền ước tính của tài khoản thật (không hiện cho người dùng)."""
    return tx.id.startswith(f"{ACCOUNT_TX_PREFIX}-")


@lru_cache(maxsize=256)
def _account_history(spec_json: str, end: date) -> tuple[Transaction, ...]:
    s = ProfileSpec.model_validate_json(spec_json)
    start, months = history_window(end)
    b = Builder(ACCOUNT_TX_PREFIX, random.Random(_seed_key(s)), start=start, end=end,
                months=months)
    _fill_declared(b, s)
    b.txs.sort(key=lambda t: (t["date"], t["id"]))
    return tuple(Transaction(**t) for t in b.txs)


def account_history(spec: ProfileSpec, end: date) -> list[Transaction]:
    """Nền ước tính của tài khoản thật, kết thúc đúng ngày `end` (thường là hôm qua), dựng CHỈ từ
    câu trả lời (`_fill_declared`) trên 6 tháng trọn trước tháng của `end` + các ngày 1..`end`.
    Dùng cho analyzer / planner / mô phỏng / ứng cứu; API không trả ra cho người dùng
    (`is_baseline`). Bản sao, cache theo (câu trả lời, end)."""
    return [t.model_copy() for t in _account_history(spec.model_dump_json(), end)]


def _fill_profile(b: Builder, s: ProfileSpec) -> None:
    """Sinh giao dịch theo câu trả lời trên khoảng thời gian của Builder (b.months, b.start…).
    Hai mốc cố định của 3 persona (Hasaki 12/5, sửa xe 12/9) tính tương đối: ngày 12 của tháng
    đầu và tháng thứ 5."""
    rng = b.rng
    for y, m in b.months:
        last = days_in_month(y, m)
        if (y, m) == (b.end.year, b.end.month):
            last = min(last, b.end.day)  # tháng cuối chỉ tới ngày `end`
        if s.income_kind == "fixed":
            b.add(date(y, m, s.income_day), s.monthly_income, "in", "Cty TNHH Của Bạn",
                  "Lương tháng", "thu_nhap", "transfer", recurring=True)
        elif s.income_kind == "variable":
            base = s.monthly_income * 6 // 10 // 1000 * 1000
            b.add(date(y, m, s.income_day), base, "in", "Gia đình", "Gia đình chuyển tiền",
                  "thu_nhap", "transfer", recurring=True)
            extra = round(s.monthly_income * rng.uniform(0.2, 0.6))
            for amount in _split(rng, extra, rng.randint(3, 7)):
                b.add(date(y, m, rng.randint(1, last)), amount, "in", "Khách làm thêm",
                      "Tiền làm thêm", "thu_nhap", "transfer")
        else:
            total = round(s.monthly_income * rng.uniform(0.6, 1.4))
            for amount in _split(rng, total, rng.randint(2, 3), step=500_000):
                b.add(date(y, m, rng.randint(1, last)), amount, "in",
                      rng.choice(["Agency Mặt Trời", "Studio Cầu Vồng", "Cty Biển Xanh"]),
                      "Thanh toán dự án", "thu_nhap", "transfer")
        if s.rent:
            b.add(date(y, m, s.rent_day), s.rent, "out", "Chủ nhà", "Tiền nhà", "nha_o",
                  "transfer", recurring=True)
        b.add(date(y, m, 10), rnd_amount(rng, 250_000, 600_000), "out", "EVN HCMC",
              "Thanh toán hóa đơn tiền điện", "nha_o", "confirm", recurring=True)
        for key in s.subscriptions:
            merchant, desc, amount, day, cat, channel = SUBSCRIPTIONS[key]
            b.add(date(y, m, day), amount, "out", merchant, desc, cat, channel, recurring=True)
        for c in s.custom_subscriptions:
            channel = "linked" if c.category == "dang_ky" else "confirm"
            b.add(date(y, m, c.day), c.amount, "out", c.name, c.name, c.category, channel,
                  recurring=True)
            # Người dùng đã nói đây là khoản gì: gắn sẵn loại, không để analyzer đoán theo tên
            # (VD "Học tiếng Anh" không khớp từ khóa nào → bị xếp "khác").
            b.txs[-1]["category"] = c.category

        # Chi hằng ngày ≈ daily_spend: ~60% ăn uống (bớt nếu tự nấu), còn lại đi lại/mua sắm/chơi
        food_share = 0.25 if s.cooks else 0.6
        item = max(8_000, round(s.daily_spend * food_share / 1.5))
        b.daily_spending(
            y, m, (1, 2), (max(5_000, item * 6 // 10), item * 14 // 10),
            transport_p=min(0.5, 0.15 * s.daily_spend / TRANSPORT_AVG),
            shopping_p=min(0.25, 0.15 * s.daily_spend / SHOPPING_AVG),
            fun_p=min(0.8, 0.1 * s.daily_spend * 3.5 / FUN_AVG),
        )

    if s.cooks:
        # đi chợ mỗi chủ nhật ≈ 35% chi tiêu cả tuần (cộng 25% ăn ngoài ở trên ≈ 60% ăn uống)
        lo = max(50_000, s.daily_spend * 16 // 10 // 1000 * 1000)
        b.weekly_grocery(6, lo, max(lo + 1000, s.daily_spend * 33 // 10 // 1000 * 1000), [
            ("WinMart", "Thanh toán QR WinMart", "confirm"),
            ("Bách Hóa Xanh", "Thanh toán QR Bách Hóa Xanh", "confirm"),
        ])
    b.restock_cycle("Hasaki", "Hasaki - dầu gội, sữa rửa mặt", "confirm",
                    b.start + timedelta(days=11), (36, 44), (250_000, 450_000))
    # Một khoản chi bất ngờ trong lịch sử → analyzer đề xuất Quỹ Dự phòng
    b.add(date(*b.months[4], 12), max(500_000, s.monthly_income // 12 // 1000 * 1000), "out",
          "Tiệm sửa xe Hùng", "Sửa xe máy", "sua_chua", "confirm", unexpected=True)
