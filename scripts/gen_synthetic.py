"""Sinh dữ liệu giao dịch synthetic cho 3 persona demo của Momchi (6 tháng, seed cố định).

Chạy:  python3 scripts/gen_synthetic.py
Output: backend/data/personas/<persona_id>.json

Mỗi file gồm:
- `transactions`: giao dịch "thô" (category=None) — đầu vào cho analyzer/routing.
  `channel`: confirm (QR/hóa đơn, có màn xác nhận) · linked (ví liên kết tự trừ: Grab, Shopee…)
  · transfer (chuyển tiền P2P).
- `labels`: nhãn đúng {tx_id: {category, is_recurring, is_unexpected}} — để test/eval.
- `receivables`: khoản bạn bè còn nợ (đáp án đúng cho tính năng nhắc nợ).
- `rescue_scenario`: sự cố mẫu cho nút "Cần tiền gấp" khi demo.
- `starting_balance`: tổng tiền lúc bắt đầu demo (nằm hết ở ví, chưa chia Quỹ) — spec core-state.
- `patterns`: đáp án đúng cho nhịp chi — `rhythms` (VD đi chợ mỗi chủ nhật) và `restock_cycles`
  (VD Hasaki ~40 ngày/lần) — để test analyzer. 6 tháng để chu kỳ ~6 tuần có ≥ 4 lần mua.

Lưu ý: merchant "Grab" dùng chung cho GrabFood / GrabBike / GrabMart — routing phải đọc `raw_desc`
để biết trừ Quỹ Ăn uống hay Quỹ Di chuyển (giống thực tế: ví liên kết chỉ hiện "Grab").

Dữ liệu hoàn toàn giả lập, không phải dữ liệu MoMo thật.
"""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parents[1] / "backend" / "data" / "personas"
MONTHS = [(2026, 5), (2026, 6), (2026, 7), (2026, 8), (2026, 9), (2026, 10)]
START, END = date(2026, 5, 1), date(2026, 10, 31)
# Tổng tiền lúc bắt đầu demo ("hôm nay" 2/11/2026), nằm ở ví; plan/approve chia vào các Quỹ.
STARTING_BALANCE = {"sinhvien": 1_200_000, "vanphong": 3_500_000, "freelancer": 9_000_000}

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


def days_in_month(y: int, m: int) -> int:
    nxt = date(y + (m == 12), m % 12 + 1, 1)
    return (nxt - timedelta(days=1)).day


def rnd_amount(rng: random.Random, lo: int, hi: int, step: int = 1000) -> int:
    return rng.randrange(lo // step, hi // step + 1) * step


@dataclass
class Builder:
    pid: str
    rng: random.Random
    txs: list[dict] = field(default_factory=list)
    labels: dict[str, dict] = field(default_factory=dict)
    patterns: dict[str, list] = field(
        default_factory=lambda: {"rhythms": [], "restock_cycles": []})

    def add(self, d: date, amount: int, direction: str, merchant: str, desc: str,
            category: str, channel: str = "confirm", recurring: bool = False,
            unexpected: bool = False) -> None:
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
        d = START + timedelta(days=(weekday - START.weekday()) % 7)
        amounts = []
        while d <= END:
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
        while d <= END:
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

    def dump(self, name: str, bio: str, receivables: list[dict],
             rescue_scenario: dict) -> dict:
        self.txs.sort(key=lambda t: (t["date"], t["id"]))
        return {"id": self.pid, "name": name, "bio": bio,
                "starting_balance": STARTING_BALANCE[self.pid], "transactions": self.txs,
                "labels": self.labels, "receivables": receivables,
                "rescue_scenario": rescue_scenario, "patterns": self.patterns}


def persona_sinh_vien(seed: int) -> dict:
    """Giống persona B trong case: sinh viên, thu nhập biến động, không có tiền để dành."""
    b = Builder("sinhvien", random.Random(seed))
    rng = b.rng
    for y, m in MONTHS:
        b.add(date(y, m, 2), 4_500_000, "in", "Mẹ", "Mẹ chuyển tiền sinh hoạt", "thu_nhap",
              "transfer", recurring=True)
        for _ in range(rng.randint(6, 9)):  # dạy kèm
            d = date(y, m, rng.randint(3, days_in_month(y, m)))
            b.add(d, 250_000, "in", "Phụ huynh bé Na", "Học phí gia sư", "thu_nhap", "transfer")
        if rng.random() < 0.7:  # freelance thiết kế không đều
            d = date(y, m, rng.randint(10, 25))
            b.add(d, rnd_amount(rng, 800_000, 2_500_000, 50_000), "in", "Cty Sáng Tạo Xanh",
                  "Thanh toán thiết kế poster", "thu_nhap", "transfer")
        b.add(date(y, m, 5), 2_800_000, "out", "Chủ trọ cô Lan", "Tiền trọ", "nha_o",
              "transfer", recurring=True)
        b.add(date(y, m, 10), rnd_amount(rng, 280_000, 460_000), "out", "EVN HCMC",
              "Thanh toán hóa đơn tiền điện", "nha_o", "confirm", recurring=True)
        b.add(date(y, m, 15), 108_000, "out", "Netflix", "Netflix gói cơ bản", "dang_ky",
              "linked", recurring=True)
        b.add(date(y, m, 20), 19_000, "out", "Apple iCloud", "iCloud 50GB", "dang_ky",
              "linked", recurring=True)
        b.add(date(y, m, 22), 59_000, "out", "Spotify", "Spotify Premium", "dang_ky",
              "linked", recurring=True)
        b.daily_spending(y, m, (1, 2), (25_000, 50_000), 0.25, 0.02, 0.15)

    # Thứ 7 đi Bách Hóa Xanh mua đồ nấu (nhỏ), đồ dùng cá nhân mua theo đợt ở Hasaki
    b.weekly_grocery(5, 120_000, 220_000, [
        ("Bách Hóa Xanh", "Thanh toán QR Bách Hóa Xanh", "confirm")])
    b.restock_cycle("Hasaki", "Hasaki - dầu gội, sữa rửa mặt, kem chống nắng", "confirm",
                    date(2026, 5, 9), (38, 46), (280_000, 380_000))

    # Chi bất ngờ trong lịch sử (analyzer phải phát hiện → đề xuất Quỹ Dự phòng)
    b.add(date(2026, 9, 9), 650_000, "out", "Tiệm sửa xe Hùng", "Sửa xe máy, thay bố thắng",
          "sua_chua", "confirm", unexpected=True)

    # Giao dịch mơ hồ cho demo routing: GrabMart là Ăn uống hay Mua sắm? → Momchi hỏi 1 lần
    b.add(date(2026, 10, 24), 156_000, "out", "Grab", "GrabMart - đơn tạp hóa", "an_uong",
          "linked")

    # Trả hộ bạn bè → khoản phải thu (một phần đã được trả lại)
    b.add(date(2026, 9, 26), 190_000, "out", "CGV Cinemas", "Vé xem phim 2 người (trả hộ Linh)",
          "giai_tri", "confirm")
    b.add(date(2026, 10, 18), 900_000, "out", "Lẩu Manwah", "Lẩu nhóm 4 người, mình trả trước",
          "an_uong", "confirm")
    b.add(date(2026, 10, 18), 225_000, "in", "Trần Huy", "Huy gửi tiền lẩu", "chuyen_tien",
          "transfer")
    b.add(date(2026, 10, 19), 225_000, "in", "Phạm An", "tra tien lau nha", "chuyen_tien",
          "transfer")
    receivables = [
        {"who": "1 bạn trong nhóm", "amount": 225_000, "since": "2026-10-18",
         "note": "Tiền lẩu Manwah (4 người, mới 2 bạn trả lại)"},
        {"who": "Linh", "amount": 95_000, "since": "2026-09-26", "note": "Vé xem phim CGV"},
    ]
    rescue = {
        "date": "2026-10-28", "amount": 1_500_000, "reason": "Điện thoại vỡ màn hình, cần sửa",
        "is_need": True,
        "story": "Cuối tháng, các Quỹ gần cạn; mẹ chuyển tiền ngày 2/11, tiền trọ hạn 5/11.",
    }
    return b.dump("Bình — sinh viên năm 3",
                  "Thu nhập biến động (gia đình + gia sư + freelance), ở trọ, "
                  "không có tiền để dành.",
                  receivables, rescue)


def persona_van_phong(seed: int) -> dict:
    b = Builder("vanphong", random.Random(seed))
    rng = b.rng
    for y, m in MONTHS:
        b.add(date(y, m, 5), 15_000_000, "in", "Cty TNHH ABC", "Lương tháng", "thu_nhap",
              "transfer", recurring=True)
        b.add(date(y, m, 6), 4_500_000, "out", "Chủ nhà anh Tuấn", "Tiền nhà", "nha_o",
              "transfer", recurring=True)
        b.add(date(y, m, 6), 2_000_000, "out", "Mẹ", "Gửi tiền về nhà", "chuyen_tien",
              "transfer", recurring=True)
        b.add(date(y, m, 12), rnd_amount(rng, 450_000, 800_000), "out", "EVN HCMC",
              "Thanh toán hóa đơn tiền điện", "nha_o", "confirm", recurring=True)
        b.add(date(y, m, 14), 220_000, "out", "FPT Telecom", "Internet", "hoa_don", "confirm",
              recurring=True)
        b.add(date(y, m, 1), 500_000, "out", "California Fitness", "Phí gym", "suc_khoe",
              "linked", recurring=True)
        b.add(date(y, m, 18), 260_000, "out", "YouTube Premium", "YouTube Premium gia đình",
              "dang_ky", "linked", recurring=True)
        b.daily_spending(y, m, (0, 2), (35_000, 70_000), 0.5, 0.05, 0.4)

    # An tự nấu ăn: mỗi chủ nhật đi siêu thị một lần (khoản lớn), trong tuần chỉ ăn trưa
    b.weekly_grocery(6, 450_000, 750_000, [
        ("WinMart", "Thanh toán QR WinMart", "confirm"),
        ("Co.opmart", "Thanh toán QR Co.opmart", "confirm"),
    ])
    b.restock_cycle("Watsons", "Watsons - mỹ phẩm, dầu gội, sữa tắm", "confirm",
                    date(2026, 5, 3), (28, 34), (420_000, 600_000))

    b.add(date(2026, 9, 21), 1_200_000, "out", "Nha khoa Kim", "Khám và trám răng", "suc_khoe",
          "confirm", unexpected=True)
    rescue = {
        "date": "2026-10-20", "amount": 4_000_000, "reason": "Bạn rủ đi Đà Lạt cuối tuần này",
        "is_need": False,
        "story": "Khoản 'muốn', không phải 'cần': không dùng Quỹ Dự phòng; lương về ngày 5/11.",
    }
    return b.dump("An — nhân viên văn phòng",
                  "Lương cố định 15tr ngày 5, tự nấu ăn (đi siêu thị mỗi chủ nhật), "
                  "tháng nào cũng gần hết lương.",
                  [], rescue)


def persona_freelancer(seed: int) -> dict:
    b = Builder("freelancer", random.Random(seed))
    rng = b.rng
    clients = ["Agency Mặt Trời", "Studio Cầu Vồng", "Startup Lúa Vàng", "Cty Biển Xanh"]
    for y, m in MONTHS:
        for _ in range(rng.randint(2, 3)):  # thu nhập dồn cục, ngày bất kỳ
            d = date(y, m, rng.randint(1, days_in_month(y, m)))
            b.add(d, rnd_amount(rng, 5_000_000, 14_000_000, 500_000), "in", rng.choice(clients),
                  "Thanh toán dự án", "thu_nhap", "transfer")
        b.add(date(y, m, 1), 5_500_000, "out", "Chủ nhà chị Hà", "Tiền nhà", "nha_o",
              "transfer", recurring=True)
        b.add(date(y, m, 8), 349_000, "out", "Adobe", "Adobe Creative Cloud", "dang_ky",
              "linked", recurring=True)
        b.add(date(y, m, 8), 480_000, "out", "Figma", "Figma Professional", "dang_ky",
              "linked", recurring=True)
        b.add(date(y, m, 11), rnd_amount(rng, 500_000, 900_000), "out", "EVN HCMC",
              "Thanh toán hóa đơn tiền điện", "nha_o", "confirm", recurring=True)
        b.add(date(y, m, 25), 1_200_000, "out", "Bảo hiểm Sống Khỏe", "Phí bảo hiểm sức khỏe",
              "suc_khoe", "linked", recurring=True)
        b.daily_spending(y, m, (1, 3), (30_000, 130_000), 0.5, 0.1, 0.5)

    b.restock_cycle("Hasaki", "Hasaki - đơn mỹ phẩm, dầu gội", "confirm",
                    date(2026, 5, 14), (45, 55), (500_000, 700_000))

    b.add(date(2026, 8, 17), 2_800_000, "out", "Laptop Care", "Sửa laptop, thay bàn phím",
          "sua_chua", "confirm", unexpected=True)
    rescue = {
        "date": "2026-10-25", "amount": 3_500_000,
        "reason": "Laptop hỏng màn hình, cần để làm việc",
        "is_need": True,
        "story": "Thu nhập dồn cục, chưa chắc ngày nào khách thanh toán; tiền nhà hạn 1/11.",
    }
    return b.dump("Chi — freelancer thiết kế",
                  "Thu nhập dồn cục 2–3 khoản/tháng không cố định ngày, chi tiêu cao và biến động.",
                  [], rescue)


# ---------- Bộ eval "khó" cho phân loại (KHÔNG phải persona demo) ----------
# Giao dịch kiểu ngoài đời: chuyển khoản P2P kèm ghi chú, QR chung "MoMo QR" chỉ có tên quán trong
# mô tả, gõ tắt/không dấu, merchant dùng chung. Viết KHÔNG nhìn bộ từ khóa của analyzer để giữ
# vai trò tập kiểm tra độc lập (đo từ khóa vs từ khóa + LLM). Không chỉnh từ khóa theo tập này.
EVAL_DIR = Path(__file__).resolve().parents[1] / "backend" / "data" / "eval"

# (merchant, raw_desc, channel, category, (min, max))
MESSY: list[tuple[str, str, str, str, tuple[int, int]]] = [
    # Ăn uống
    ("MoMo QR", "TT QR - Quan bun bo Hue Co Hanh", "confirm", "an_uong", (35_000, 60_000)),
    ("MoMo QR", "thanh toan qr - tiem ga ran ong map", "confirm", "an_uong", (45_000, 120_000)),
    ("Nguyễn Thị Lan", "ck tien an trua", "transfer", "an_uong", (40_000, 80_000)),
    ("Trần Minh Khoa", "tra tien tra sua hom qua", "transfer", "an_uong", (30_000, 60_000)),
    ("ShopeePay", "SPay*BUNCHAHN", "linked", "an_uong", (50_000, 90_000)),
    ("MoMo QR", "QR - xe banh trang tron di 7", "confirm", "an_uong", (20_000, 35_000)),
    ("VNPAY", "VNPAY*LAU DE 404", "confirm", "an_uong", (150_000, 400_000)),
    ("Grab", "Grab* GF-8812", "linked", "an_uong", (60_000, 150_000)),
    ("MoMo QR", "TT QR Bach hoa xanh q7", "confirm", "an_uong", (120_000, 450_000)),
    ("MoMo QR", "ck cho Ba Chieu - rau cu", "confirm", "an_uong", (80_000, 250_000)),
    # Di chuyển
    ("Grab", "Grab* GB-2201", "linked", "di_chuyen", (18_000, 45_000)),
    ("MoMo QR", "QR cay xang Petrolimex 24", "confirm", "di_chuyen", (60_000, 120_000)),
    ("VETC", "nap tien ETC xe", "confirm", "di_chuyen", (100_000, 300_000)),
    ("MoMo QR", "gui xe thang - toa nha Bitexco", "confirm", "di_chuyen", (150_000, 300_000)),
    ("Lê Văn Tài", "ck xe om sang q1", "transfer", "di_chuyen", (30_000, 60_000)),
    ("MoMo QR", "TT ve xe khach Phuong Trang", "confirm", "di_chuyen", (250_000, 450_000)),
    # Nhà ở
    ("Phạm Thị Hồng", "tra tien nha thang 10", "transfer", "nha_o", (2_500_000, 4_000_000)),
    ("Phạm Thị Hồng", "dien nuoc phong 302 t10", "transfer", "nha_o", (250_000, 600_000)),
    ("Hoàng Văn Nam", "chuyen tien coc phong", "transfer", "nha_o", (1_500_000, 3_000_000)),
    ("MoMo QR", "TT QR - sua ong nuoc nha", "confirm", "nha_o", (150_000, 400_000)),
    # Hóa đơn
    ("EVNHCMC", "PE0400123456 KY 10/2026", "confirm", "hoa_don", (300_000, 900_000)),
    ("SAWACO", "Ma KH 1234567 T10", "confirm", "hoa_don", (80_000, 200_000)),
    ("Viettel", "nap DT 0987xxx", "confirm", "hoa_don", (50_000, 200_000)),
    ("FPT Telecom", "SGH123456 cuoc thang 10", "confirm", "hoa_don", (180_000, 280_000)),
    # Đăng ký
    ("Apple", "APPLE.COM/BILL", "linked", "dang_ky", (19_000, 59_000)),
    ("Google", "GOOGLE*YouTubePremium", "linked", "dang_ky", (79_000, 79_000)),
    ("VNPAY", "VNPAY*FPTPLAY GOI VIP", "confirm", "dang_ky", (60_000, 90_000)),
    ("ShopeePay", "SPay*CANVA PRO", "linked", "dang_ky", (110_000, 130_000)),
    # Mua sắm
    ("ShopeePay", "SPay*ORDER 260918XYZ", "linked", "mua_sam", (80_000, 600_000)),
    ("MoMo QR", "TT QR - shop quan ao Ha Linh", "confirm", "mua_sam", (150_000, 500_000)),
    ("MoMo QR", "hsk q10", "confirm", "mua_sam", (150_000, 400_000)),
    ("Vũ Thị Mai", "ck tien order ao khoac", "transfer", "mua_sam", (200_000, 450_000)),
    ("MoMo QR", "TT QR The Gioi Di Dong 1532", "confirm", "mua_sam", (300_000, 2_000_000)),
    # Giải trí
    ("MoMo QR", "QR - bida Phuong Nam", "confirm", "giai_tri", (60_000, 150_000)),
    ("Đỗ Quang Huy", "gop tien di Vung Tau", "transfer", "giai_tri", (300_000, 800_000)),
    ("VNPAY", "VNPAY*TICKETBOX CONCERT", "confirm", "giai_tri", (400_000, 1_200_000)),
    ("Google", "GOOGLE*Garena Lien Quan", "linked", "giai_tri", (20_000, 100_000)),
    # Học tập
    ("MoMo QR", "TT QR nha sach Fahasa NVC", "confirm", "hoc_tap", (60_000, 300_000)),
    ("Bùi Thanh Tâm", "hoc phi IELTS thang 11", "transfer", "hoc_tap", (1_500_000, 3_000_000)),
    ("MoMo QR", "photo tai lieu tiem Thanh Tung", "confirm", "hoc_tap", (10_000, 50_000)),
    # Sức khỏe
    ("MoMo QR", "TT QR nha thuoc Long Chau 3/2", "confirm", "suc_khoe", (50_000, 400_000)),
    ("VNPAY", "VNPAY*PHONGKHAM DA KHOA", "confirm", "suc_khoe", (200_000, 800_000)),
    ("MoMo QR", "QR - nha khoa Kim", "confirm", "suc_khoe", (300_000, 1_500_000)),
    # Chuyển tiền (cho/tặng/trả nợ người thân, không phải chi tiêu của danh mục khác)
    ("Nguyễn Văn Bình", "gui me tien thang", "transfer", "chuyen_tien", (500_000, 2_000_000)),
    ("Trần Thu Hà", "tra no hom truoc nha", "transfer", "chuyen_tien", (100_000, 500_000)),
    ("Lý Gia Hân", "mung cuoi Hân", "transfer", "chuyen_tien", (300_000, 1_000_000)),
]


def messy_eval(seed: int = 4242, n: int = 150) -> dict:
    rng = random.Random(seed)
    txs, labels = [], {}
    day0 = date(2026, 9, 1)
    for i in range(n):
        merchant, desc, channel, category, (lo, hi) = MESSY[i % len(MESSY)] if i < len(MESSY) \
            else rng.choice(MESSY)
        tx_id = f"messy-{i + 1:04d}"
        txs.append({
            "id": tx_id, "date": (day0 + timedelta(days=rng.randrange(60))).isoformat(),
            "amount": rnd_amount(rng, lo, hi), "direction": "out", "merchant": merchant,
            "raw_desc": desc, "channel": channel, "category": None, "is_recurring": False,
            "is_unexpected": False, "fund_id": None,
        })
        labels[tx_id] = {"category": category}
    return {"id": "messy", "note": "Bộ eval phân loại, không phải persona demo.",
            "transactions": txs, "labels": labels}


def main() -> None:
    EVAL_DIR.mkdir(parents=True, exist_ok=True)
    messy = messy_eval()
    (EVAL_DIR / "messy.json").write_text(json.dumps(messy, ensure_ascii=False, indent=1),
                                         encoding="utf-8")
    print(f"backend/data/eval/messy.json: {len(messy['transactions'])} giao dịch")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for i, fn in enumerate([persona_sinh_vien, persona_van_phong, persona_freelancer]):
        data = fn(seed=2026 + i)
        path = OUT_DIR / f"{data['id']}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        n_in = sum(1 for t in data["transactions"] if t["direction"] == "in")
        print(f"{path.relative_to(OUT_DIR.parents[2])}: {len(data['transactions'])} giao dịch "
              f"({n_in} khoản vào)")


if __name__ == "__main__":
    main()
