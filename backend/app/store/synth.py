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

from app.benchmarks import cohort_weights, normalize_100
from app.models import SUBSCRIPTION_KEYS, ExtraIncome, IncomeKind, ProfileSpec, Transaction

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
# Nguồn thu thêm (tùy chọn, chỉ có khi hồ sơ có): "_x" + mỗi khoản "<mã loại><nghìn>d<ngày>",
# nối bằng "-". VD "_xg2000d1-l1500d15". Mã cũ (không có phần này) giải mã y như trước.
_EXTRA_CODE = {"gia_dinh": "g", "lam_them": "l", "cho_thue": "t", "khac": "k"}
_CODE_EXTRA = {v: k for k, v in _EXTRA_CODE.items()}
_EXTRA_ITEM = r"[gltk]\d+d\d+"
_EXTRA_ITEM_RE = re.compile(r"^([gltk])(\d+)d(\d+)$")
# Khoảng thu nhập (tùy chọn): "_r<ít nhất nghìn>-<nhiều nhất nghìn>", sau phần nguồn thu thêm.
_ID_RE = re.compile(r"^u_([fvl])(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)"
                    rf"(?:_x({_EXTRA_ITEM}(?:-{_EXTRA_ITEM})*))?(?:_r(\d+)-(\d+))?$")


def encode_profile_id(spec: ProfileSpec) -> str:
    """Mã hồ sơ khách (u_...). Không chứa được khoản tự thêm: ValueError nếu có."""
    if spec.custom_subscriptions:
        raise ValueError("Hồ sơ dùng thử không lưu được khoản trả hằng tháng tự thêm")
    if any(e.label for e in spec.extra_incomes):
        raise ValueError("Hồ sơ dùng thử không lưu được tên nguồn thu tự đặt")
    mask = sum(1 << i for i, k in enumerate(SUB_KEYS) if k in spec.subscriptions)
    mask |= COOKS_BIT if spec.cooks else 0
    pid = (f"{CUSTOM_PREFIX}{_KIND_CODE[spec.income_kind]}{spec.monthly_income // 1000}"
           f"_{spec.income_day}_{spec.rent // 1000}_{spec.rent_day}_{mask}"
           f"_{spec.daily_spend // 1000}_{spec.balance // 1000}_{spec.seed}")
    if spec.extra_incomes:
        pid += "_x" + "-".join(f"{_EXTRA_CODE[e.kind]}{e.amount // 1000}d{e.day}"
                               for e in spec.extra_incomes)
    if spec.income_range:
        pid += f"_r{spec.income_range[0] // 1000}-{spec.income_range[1] // 1000}"
    return pid


def decode_profile_id(pid: str) -> ProfileSpec:
    """KeyError nếu mã sai định dạng / ngoài giới hạn / không ở dạng chuẩn (VD có số 0 đầu)."""
    m = _ID_RE.match(pid)
    if not m:
        raise KeyError(pid)
    code, inc, day, rent, rday, mask, daily, bal, seed, extras, rlo, rhi = m.groups()
    mask_i = int(mask)
    if mask_i >= COOKS_BIT << 1:
        raise KeyError(pid)
    try:
        items = [_EXTRA_ITEM_RE.match(x).groups() for x in extras.split("-")] if extras else []
        extra_incomes = [ExtraIncome(kind=_CODE_EXTRA[k], amount=int(a) * 1000, day=int(d))
                         for k, a, d in items]
        spec = ProfileSpec(
            income_kind=_CODE_KIND[code], monthly_income=int(inc) * 1000, income_day=int(day),
            rent=int(rent) * 1000, rent_day=int(rday), daily_spend=int(daily) * 1000,
            subscriptions=[k for i, k in enumerate(SUB_KEYS) if mask_i & (1 << i)],
            cooks=bool(mask_i & COOKS_BIT), balance=int(bal) * 1000, seed=int(seed),
            extra_incomes=extra_incomes,
            income_min=int(rlo) * 1000 if rlo else None,
            income_max=int(rhi) * 1000 if rhi else None)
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
    if s.income_range:
        lo, hi = s.income_range
        income = income.replace(f"khoảng {_tr(s.monthly_income)}/tháng",
                                f"từ {_tr(lo)} đến {_tr(hi)}/tháng")
    for e in s.extra_incomes:
        income += f" + {e.display_name} {_tr(e.amount)} ngày {e.day}"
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
    # Seed theo mã KHÔNG có phần nguồn thu thêm ("_x…"): thêm nguồn thu không xáo lại phần còn
    # lại của lịch sử (nguồn thu thêm không dùng rng). Mã cũ không có "_x" nên seed y như trước.
    b = Builder(pid, random.Random(pid.split("_x", 1)[0]))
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
    đổi), thêm phần khoản tự thêm vào cuối khi có. Nguồn thu thêm không vào seed: chúng không
    dùng số ngẫu nhiên, thêm/bớt một nguồn chỉ thêm/bớt đúng các khoản thu đó."""
    base = s.model_copy(update={"custom_subscriptions": [], "extra_incomes": []})
    key = encode_profile_id(base)
    if s.custom_subscriptions:
        key += "|" + "|".join(c.model_dump_json() for c in s.custom_subscriptions)
    return key


BASELINE_DESC = "Ước tính từ câu trả lời"


# Tỉ lệ chi mỗi ngày theo danh mục (%), trước khi tính câu hỏi "tiền đi nhiều nhất vào đâu".
SPEND_BASE_WEIGHTS: dict[str, int] = {"an_uong": 60, "di_chuyen": 15, "mua_sam": 15,
                                      "giai_tri": 10}
SPEND_FOCUS_BOOST = 1.8
FUEL_EVERY_DAYS = 4  # xe riêng: đổ xăng mỗi 4 ngày
# Khoản bất ngờ người dùng kể: loại → (merchant, category)
SURPRISES: dict[str, tuple[str, str]] = {
    "xe": ("Sửa xe", "sua_chua"),
    "suc_khoe": ("Khám bệnh", "suc_khoe"),
    "thiet_bi": ("Sửa điện thoại, laptop", "sua_chua"),
    "khac": ("Khoản bất ngờ", "khac"),
}
SURPRISE_DAY = 12
SURPRISE_MONTHS_BACK = 3  # tháng của khoản bất ngờ: 3 tháng trước tháng của ngày cuối lịch sử


def spend_weights(focus: list[str] | tuple[str, ...],
                  base: dict[str, int] | None = None) -> dict[str, int]:
    """Tỉ lệ % chi mỗi ngày theo danh mục: danh mục người dùng chọn ×1.8, chuẩn hóa về đúng 100
    (chia phần dư lớn nhất). Không chọn gì → tỉ lệ gốc. `base`: tỉ lệ gốc khác SPEND_BASE_WEIGHTS
    (VD tỉ lệ theo nhóm thu nhập, benchmarks.cohort_weights)."""
    base = SPEND_BASE_WEIGHTS if base is None else base
    raw = {k: w * (SPEND_FOCUS_BOOST if k in focus else 1) for k, w in base.items()}
    return normalize_100(raw)


def base_weights(s: ProfileSpec) -> dict[str, int]:
    """Tỉ lệ gốc của nền ước tính: theo nhóm thu nhập (số liệu KSMS 2024) khi người dùng trả lời
    ít nhất một câu nhóm, không thì tỉ lệ cố định cũ (tài khoản đang có giữ nguyên nền ước tính)."""
    if not s.has_cohort:
        return SPEND_BASE_WEIGHTS
    return cohort_weights(s.monthly_income + sum(e.amount for e in s.extra_incomes))


# Người gửi (merchant) của nguồn thu thêm theo loại. "khac": nhãn người dùng gõ, nếu có.
EXTRA_INCOME_MERCHANTS: dict[str, str] = {"gia_dinh": "Gia đình", "lam_them": "Làm thêm",
                                          "cho_thue": "Tiền cho thuê", "khac": "Khoản thu khác"}
# Tên thay thế tự nhiên khi tên chính đã có người gửi khác dùng (VD hồ sơ khách "variable" đã
# có "Gia đình" là nguồn chính), để lịch sử khách không hiện "Gia đình 2".
_EXTRA_MERCHANT_ALTS: dict[str, tuple[str, ...]] = {
    "gia_dinh": ("Bố mẹ", "Người nhà"), "lam_them": ("Việc làm thêm", "Dự án phụ"),
    "cho_thue": ("Người thuê nhà", "Thuê phòng"), "khac": ("Khoản thu thêm", "Thu khác")}


def _extra_income_merchants(extras: list[ExtraIncome], taken: set[str]) -> list[str]:
    """Người gửi của từng nguồn thu thêm, không trùng nhau và không trùng người gửi của nguồn
    chính (`taken`): analyzer nhận khoản định kỳ theo người gửi, hai nguồn cùng tên trong một
    tháng sẽ không còn là "mỗi tháng một lần"."""
    used = set(taken)
    out = []
    for e in extras:
        if e.kind == "khac" and e.label:
            names: tuple[str, ...] = (e.label,)
        else:
            names = (EXTRA_INCOME_MERCHANTS[e.kind], *_EXTRA_MERCHANT_ALTS[e.kind])
        name = next((x for x in names if x not in used), None)
        n = 2
        while name is None or name in used:  # hết tên tự nhiên (VD hai nhãn tự đặt trùng)
            name, n = f"{names[0]} {n}", n + 1
        used.add(name)
        out.append(name)
    return out


def _fill_declared(b: Builder, s: ProfileSpec) -> None:
    """Nền ước tính của tài khoản thật: CHỈ những gì người dùng khai (thu nhập, tiền nhà, khoản
    đăng ký, mức chi mỗi ngày, có tự nấu, câu hỏi thêm), không thêm cửa hàng, chu kỳ mua sắm
    của hồ sơ demo. Danh mục gắn sẵn trên giao dịch để analyzer không phải đoán theo tên.

    Mức chi mỗi ngày chia theo `spend_weights(s.spend_focus, base_weights(s))` (gốc: ăn uống 60,
    đi lại 15, mua sắm 15, giải trí 10; có câu nhóm thì theo nhóm thu nhập KSMS 2024): ăn uống
    và đi lại mỗi ngày (tự nấu: ăn ngoài 25/60 phần ăn uống mỗi ngày + đi chợ chủ nhật 35/60 ×7;
    xe riêng: đổ xăng mỗi 4 ngày), mua sắm và giải trí dồn vào thứ Bảy. Khoản bất ngờ người dùng
    kể (nếu có) nằm ở ngày 12 của tháng cách tháng cuối 3 tháng.
    """
    rng = b.rng
    w = spend_weights(s.spend_focus, base_weights(s))
    eat_out = round(w["an_uong"] * 25 / 60) if s.cooks else w["an_uong"]
    market = w["an_uong"] - eat_out
    transport_merchant, transport_channel = {
        "ride": ("Grab", "linked"), "own": ("Đổ xăng", "confirm"),
        "public": ("Xe buýt", "confirm"),
    }.get(s.commute or "", ("Đi lại", "confirm"))

    def add(d: date, amount: int, direction: str, merchant: str, category: str,
            channel: str = "confirm", recurring: bool = False) -> None:
        if amount <= 0 or d > b.end:
            return
        b.add(d, amount, direction, merchant, BASELINE_DESC, category, channel, recurring)
        b.txs[-1]["category"] = category

    def share(pct: int, days: int = 1) -> int:
        return s.daily_spend * pct * days // 100 // 1000 * 1000

    extra_merchants = _extra_income_merchants(s.extra_incomes, {
        "fixed": {"Lương"}, "variable": {"Thu nhập chính", "Thu nhập thêm"},
        "lump": {"Thu nhập"}}[s.income_kind])

    for y, m in b.months:
        last = days_in_month(y, m)
        if (y, m) == (b.end.year, b.end.month):
            last = min(last, b.end.day)
        if s.income_kind == "fixed":
            add(date(y, m, s.income_day), s.monthly_income, "in", "Lương", "thu_nhap",
                "transfer", recurring=True)
        elif s.income_kind == "variable":
            # "Thất thường": một khoản chính về đúng ngày người dùng chọn, số tiền lên xuống
            # quanh mức khai (±20%). Không tự thêm nguồn phụ: nguồn khác người dùng tự khai qua
            # "Thêm nguồn thu khác" (extra_incomes).
            amount = round(_month_income(s, rng, 0.8, 1.2) / 1000) * 1000
            add(date(y, m, s.income_day), amount, "in", "Thu nhập chính", "thu_nhap", "transfer",
                recurring=True)
        else:
            total = _month_income(s, rng, 0.6, 1.4)
            for amount in _split(rng, total, rng.randint(2, 3), step=500_000):
                add(date(y, m, rng.randint(1, last)), amount, "in", "Thu nhập", "thu_nhap",
                    "transfer")
        for e, merchant in zip(s.extra_incomes, extra_merchants, strict=True):
            add(date(y, m, min(e.day, days_in_month(y, m))), e.amount, "in", merchant,
                "thu_nhap", "transfer", recurring=True)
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
            add(d, share(eat_out), "out", "Ăn uống", "an_uong")
            if s.commute == "own":
                if d.toordinal() % FUEL_EVERY_DAYS == 0:
                    add(d, share(w["di_chuyen"], FUEL_EVERY_DAYS), "out", transport_merchant,
                        "di_chuyen", transport_channel)
            else:
                add(d, share(w["di_chuyen"]), "out", transport_merchant, "di_chuyen",
                    transport_channel)
            if d.weekday() == 5:
                add(d, share(w["mua_sam"], 7), "out", "Mua sắm", "mua_sam")
                add(d, share(w["giai_tri"], 7), "out", "Giải trí", "giai_tri")
            if market and d.weekday() == 6:
                add(d, share(market, 7), "out", "Đi chợ", "an_uong")

    if s.surprise_kind and s.surprise_amount:
        y, m = b.months[-1 - SURPRISE_MONTHS_BACK]
        merchant, cat = SURPRISES[s.surprise_kind]
        add(date(y, m, SURPRISE_DAY), s.surprise_amount, "out", merchant, cat)
        # Người dùng đã kể đây là khoản bất ngờ: analyzer giữ nhãn này cho giao dịch nền ("h-…")
        # dù số tiền dưới ngưỡng tự phát hiện (analyze.label_transactions).
        b.txs[-1]["is_unexpected"] = True
        b.labels[b.txs[-1]["id"]]["is_unexpected"] = True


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


def _month_income(s: ProfileSpec, rng: random.Random, lo: float, hi: float) -> int:
    """Tổng thu nguồn chính một tháng (thất thường / dồn cục): trong khoảng người dùng khai nếu
    có, không thì monthly_income × [lo, hi]. Mỗi nhánh gọi rng đúng một lần, nên hồ sơ cũ (không
    có khoảng) sinh ra y như trước."""
    r = s.income_range
    if r:
        return round(rng.uniform(r[0], r[1]) / 1000) * 1000
    return round(s.monthly_income * rng.uniform(lo, hi))


def _fill_profile(b: Builder, s: ProfileSpec) -> None:
    """Sinh giao dịch theo câu trả lời trên khoảng thời gian của Builder (b.months, b.start…).
    Hai mốc cố định của 3 persona (Hasaki 12/5, sửa xe 12/9) tính tương đối: ngày 12 của tháng
    đầu và tháng thứ 5."""
    rng = b.rng
    extra_merchants = _extra_income_merchants(s.extra_incomes, {
        "fixed": {"Cty TNHH Của Bạn"}, "variable": {"Gia đình", "Khách làm thêm"},
        "lump": {"Agency Mặt Trời", "Studio Cầu Vồng", "Cty Biển Xanh"}}[s.income_kind])
    for y, m in b.months:
        last = days_in_month(y, m)
        if (y, m) == (b.end.year, b.end.month):
            last = min(last, b.end.day)  # tháng cuối chỉ tới ngày `end`
        if s.income_kind == "fixed":
            b.add(date(y, m, s.income_day), s.monthly_income, "in", "Cty TNHH Của Bạn",
                  "Lương tháng", "thu_nhap", "transfer", recurring=True)
        elif s.income_kind == "variable":
            # Có khoảng: phần chắc chắn (ít nhất) về đúng ngày, phần còn lại lắt nhắt trong tháng.
            r = s.income_range
            base = (r[0] if r else s.monthly_income * 6 // 10) // 1000 * 1000
            b.add(date(y, m, s.income_day), base, "in", "Gia đình", "Gia đình chuyển tiền",
                  "thu_nhap", "transfer", recurring=True)
            extra = (round(rng.uniform(0, r[1] - r[0])) if r
                     else round(s.monthly_income * rng.uniform(0.2, 0.6)))
            for amount in _split(rng, extra, rng.randint(3, 7)):
                b.add(date(y, m, rng.randint(1, last)), amount, "in", "Khách làm thêm",
                      "Tiền làm thêm", "thu_nhap", "transfer")
        else:
            total = _month_income(s, rng, 0.6, 1.4)
            for amount in _split(rng, total, rng.randint(2, 3), step=500_000):
                b.add(date(y, m, rng.randint(1, last)), amount, "in",
                      rng.choice(["Agency Mặt Trời", "Studio Cầu Vồng", "Cty Biển Xanh"]),
                      "Thanh toán dự án", "thu_nhap", "transfer")
        for e, merchant in zip(s.extra_incomes, extra_merchants, strict=True):
            b.add(date(y, m, min(e.day, days_in_month(y, m))), e.amount, "in", merchant,
                  f"{e.display_name} hằng tháng", "thu_nhap", "transfer", recurring=True)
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
