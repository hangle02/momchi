"""Sinh dữ liệu giao dịch synthetic cho 3 persona demo (3 tháng, seed cố định).

Chạy:  python3 scripts/gen_synthetic.py
Output: backend/data/personas/<persona_id>.json

Mỗi file gồm:
- `transactions`: giao dịch "thô" (category=None) — đầu vào cho analyzer.
- `labels`: nhãn đúng {tx_id: {category, is_recurring}} — dùng để test/eval analyzer.

Dữ liệu hoàn toàn giả lập, không phải dữ liệu MoMo thật.
"""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parents[1] / "backend" / "data" / "personas"
MONTHS = [(2026, 8), (2026, 9), (2026, 10)]

FOOD = ["GrabFood", "ShopeeFood", "Highlands Coffee", "Phúc Long", "Circle K", "Cơm tấm Cô Ba",
        "Bánh mì Huỳnh Hoa", "Phở Hòa", "Katinat", "Bách Hóa Xanh"]
TRANSPORT = ["Grab", "Be", "Xanh SM"]
SHOPPING = ["Shopee", "Lazada", "Tiki", "Uniqlo", "Guardian"]
FUN = ["CGV Cinemas", "Galaxy Cinema", "Steam", "Karaoke Nice"]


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

    def add(self, d: date, amount: int, direction: str, merchant: str, desc: str,
            category: str, recurring: bool = False) -> None:
        tx_id = f"{self.pid}-{len(self.txs) + 1:04d}"
        self.txs.append({
            "id": tx_id, "date": d.isoformat(), "amount": amount, "direction": direction,
            "merchant": merchant, "raw_desc": desc, "category": None, "is_recurring": False,
        })
        self.labels[tx_id] = {"category": category, "is_recurring": recurring}

    def daily_spending(self, y: int, m: int, food_per_day: tuple[int, int],
                       food_range: tuple[int, int], transport_p: float,
                       shopping_p: float, fun_p: float) -> None:
        rng = self.rng
        for day in range(1, days_in_month(y, m) + 1):
            d = date(y, m, day)
            for _ in range(rng.randint(*food_per_day)):
                mer = rng.choice(FOOD)
                self.add(d, rnd_amount(rng, *food_range), "out", mer, f"Thanh toán {mer}", "an_uong")
            if rng.random() < transport_p:
                mer = rng.choice(TRANSPORT)
                self.add(d, rnd_amount(rng, 18_000, 75_000), "out", mer, f"Chuyến xe {mer}",
                         "di_chuyen")
            if rng.random() < shopping_p:
                mer = rng.choice(SHOPPING)
                self.add(d, rnd_amount(rng, 89_000, 650_000), "out", mer, f"Đơn hàng {mer}",
                         "mua_sam")
            if d.weekday() >= 5 and rng.random() < fun_p:
                mer = rng.choice(FUN)
                self.add(d, rnd_amount(rng, 90_000, 350_000), "out", mer, f"Thanh toán {mer}",
                         "giai_tri")

    def dump(self, name: str, bio: str) -> dict:
        self.txs.sort(key=lambda t: (t["date"], t["id"]))
        return {"id": self.pid, "name": name, "bio": bio,
                "transactions": self.txs, "labels": self.labels}


def persona_sinh_vien(seed: int) -> dict:
    """Giống persona B trong case: sinh viên, thu nhập biến động, có Netflix/iCloud."""
    b = Builder("sinhvien", random.Random(seed))
    rng = b.rng
    for y, m in MONTHS:
        b.add(date(y, m, 2), 4_500_000, "in", "Mẹ", "Mẹ chuyển tiền sinh hoạt", "thu_nhap", True)
        for _ in range(rng.randint(6, 9)):  # dạy kèm
            d = date(y, m, rng.randint(3, days_in_month(y, m)))
            b.add(d, 250_000, "in", "Phụ huynh bé Na", "Học phí gia sư", "thu_nhap")
        if rng.random() < 0.7:  # freelance thiết kế không đều
            d = date(y, m, rng.randint(10, 25))
            b.add(d, rnd_amount(rng, 800_000, 2_500_000, 50_000), "in", "Cty Sáng Tạo Xanh",
                  "Thanh toán thiết kế poster", "thu_nhap")
        b.add(date(y, m, 5), 2_800_000, "out", "Chủ trọ cô Lan", "Tiền trọ", "nha_o", True)
        b.add(date(y, m, 10), rnd_amount(rng, 280_000, 460_000), "out", "EVN HCMC",
              "Tiền điện", "nha_o", True)
        b.add(date(y, m, 15), 108_000, "out", "Netflix", "Netflix gói cơ bản", "dang_ky", True)
        b.add(date(y, m, 20), 19_000, "out", "Apple iCloud", "iCloud 50GB", "dang_ky", True)
        b.add(date(y, m, 22), 59_000, "out", "Spotify", "Spotify Premium", "dang_ky", True)
        b.daily_spending(y, m, (1, 2), (25_000, 60_000), 0.3, 0.03, 0.2)
    return b.dump("Bình — sinh viên năm 3",
                  "Thu nhập biến động (gia đình + gia sư + freelance), ở trọ, nhiều gói đăng ký.")


def persona_van_phong(seed: int) -> dict:
    b = Builder("vanphong", random.Random(seed))
    rng = b.rng
    for y, m in MONTHS:
        b.add(date(y, m, 5), 15_000_000, "in", "Cty TNHH ABC", "Lương tháng", "thu_nhap", True)
        b.add(date(y, m, 6), 4_500_000, "out", "Chủ nhà anh Tuấn", "Tiền nhà", "nha_o", True)
        b.add(date(y, m, 6), 2_000_000, "out", "Mẹ", "Gửi tiền về nhà", "chuyen_tien", True)
        b.add(date(y, m, 12), rnd_amount(rng, 450_000, 800_000), "out", "EVN HCMC",
              "Tiền điện", "nha_o", True)
        b.add(date(y, m, 14), 220_000, "out", "FPT Telecom", "Internet", "hoa_don", True)
        b.add(date(y, m, 1), 500_000, "out", "California Fitness", "Phí gym", "suc_khoe", True)
        b.add(date(y, m, 18), 260_000, "out", "YouTube Premium", "YouTube Premium gia đình",
              "dang_ky", True)
        b.daily_spending(y, m, (1, 3), (35_000, 100_000), 0.5, 0.06, 0.4)
    return b.dump("An — nhân viên văn phòng",
                  "Lương cố định 15tr ngày 5, thuê nhà, gửi tiền về nhà hằng tháng.")


def persona_freelancer(seed: int) -> dict:
    b = Builder("freelancer", random.Random(seed))
    rng = b.rng
    clients = ["Agency Mặt Trời", "Studio Cầu Vồng", "Startup Lúa Vàng", "Cty Biển Xanh"]
    for y, m in MONTHS:
        for _ in range(rng.randint(2, 3)):  # thu nhập dồn cục, ngày bất kỳ
            d = date(y, m, rng.randint(1, days_in_month(y, m)))
            mer = rng.choice(clients)
            b.add(d, rnd_amount(rng, 5_000_000, 14_000_000, 500_000), "in", mer,
                  "Thanh toán dự án", "thu_nhap")
        b.add(date(y, m, 1), 5_500_000, "out", "Chủ nhà chị Hà", "Tiền nhà", "nha_o", True)
        b.add(date(y, m, 8), 349_000, "out", "Adobe", "Adobe Creative Cloud", "dang_ky", True)
        b.add(date(y, m, 8), 480_000, "out", "Figma", "Figma Professional", "dang_ky", True)
        b.add(date(y, m, 11), rnd_amount(rng, 500_000, 900_000), "out", "EVN HCMC",
              "Tiền điện", "nha_o", True)
        b.add(date(y, m, 25), 1_200_000, "out", "Bảo hiểm Sống Khỏe", "Phí bảo hiểm sức khỏe",
              "suc_khoe", True)
        b.daily_spending(y, m, (1, 3), (30_000, 130_000), 0.5, 0.1, 0.5)
    return b.dump("Chi — freelancer thiết kế",
                  "Thu nhập dồn cục 2–3 khoản/tháng không cố định ngày, chi tiêu cao và biến động.")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for i, fn in enumerate([persona_sinh_vien, persona_van_phong, persona_freelancer]):
        data = fn(seed=2026 + i)
        path = OUT_DIR / f"{data['id']}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        n_in = sum(1 for t in data["transactions"] if t["direction"] == "in")
        print(f"{path.relative_to(OUT_DIR.parents[2])}: {len(data['transactions'])} giao dịch "
              f"({n_in} khoản thu)")


if __name__ == "__main__":
    main()
