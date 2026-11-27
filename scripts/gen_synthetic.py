"""Sinh dữ liệu giao dịch synthetic cho 3 persona demo của Momchi (6 tháng, seed cố định).

Chạy:  cd backend && uv run python ../scripts/gen_synthetic.py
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
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app.store.synth import (  # Builder dùng chung với hồ sơ tự tạo
    MONTHS,
    Builder,
    days_in_month,
    rnd_amount,
)

OUT_DIR = ROOT / "backend" / "data" / "personas"
# Tổng tiền lúc bắt đầu demo ("hôm nay" 2/11/2026), nằm ở ví; plan/approve chia vào các Quỹ.
STARTING_BALANCE = {"sinhvien": 1_200_000, "vanphong": 3_500_000, "freelancer": 9_000_000}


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
                  STARTING_BALANCE[b.pid], receivables, rescue)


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
                  STARTING_BALANCE[b.pid], [], rescue)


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
                  STARTING_BALANCE[b.pid], [], rescue)


def main() -> None:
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
