"""Số liệu slide: 10 hồ sơ mô phỏng chạy qua đúng API của Momchi, mọi số do code tính.

Chạy lại (không tốn tiền, AI giả lập):
  cd backend && LLM_PROVIDER=mock STORE_BACKEND=memory uv run uvicorn app.main:app --port 8001
  python3 scripts/slide_data/ho_so_mo_phong.py > docs/eval/<ngày>-ho-so-mo-phong.json

Cách đo cho mỗi hồ sơ (giống đời thật, không chọn số đẹp):
  1. Lập kế hoạch (planner; ở chế độ mock là kế hoạch dự phòng bằng code) + mô phỏng "nếu áp dụng
     từ tháng trước"; duyệt kế hoạch.
  2. Ghi một khoản tiền về bằng thu nhập tháng; duyệt các Lời dặn đang chờ như người dùng bấm Duyệt
     (mặc định Momchi "Hỏi trước khi làm").
  3. Thử 5 thanh toán thường ngày (GrabFood, GrabBike, Highlands, Shopee, Bách Hóa Xanh).
  4. Tua 12 ngày: mỗi ngày một bữa ăn đúng mức chi/ngày của hồ sơ, chạy quy tắc (như lịch 21:00),
     duyệt Lời dặn.
  5. Giữa kỳ: "Cần tiền gấp" với một sự cố riêng của hồ sơ.
Hồ sơ sinh ngẫu nhiên (seed) nên mỗi lần chạy số hơi khác; kết quả đã dùng lưu ở docs/eval/.
"""
import json
import sys
import urllib.request

BASE = "http://localhost:8001/api"  # backend mock riêng, không đụng server đang chạy

PROFILES = [
    # tên, tuổi, nghề, mục tiêu, cần gấp (số tiền, lý do), spec
    ("Hải An", 21, "Sinh viên năm 3", "Mua laptop 15 triệu trước khi vào năm 4",
     (1_200_000, "Xe hỏng giữa đường"),
     dict(income_kind="variable", monthly_income=5_000_000, income_day=2, rent=1_800_000, rent_day=5, daily_spend=90_000, cooks=True, balance=1_500_000, subscriptions=["spotify"])),
    ("Quốc Tới", 24, "Nhân viên mới đi làm", "Có quỹ dự phòng bằng 3 tháng lương",
     (2_000_000, "Đi khám răng"),
     dict(income_kind="fixed", monthly_income=12_000_000, income_day=5, rent=3_500_000, rent_day=10, daily_spend=150_000, cooks=False, balance=3_000_000, subscriptions=["netflix"])),
    ("Ánh Hồng", 27, "Freelancer thiết kế", "Đủ tiền sống cho 2 tháng không có khách",
     (3_500_000, "Laptop hỏng"),
     dict(income_kind="lump", monthly_income=18_000_000, income_day=15, rent=4_500_000, rent_day=1, daily_spend=200_000, cooks=True, balance=6_000_000, subscriptions=["netflix", "spotify"])),
    ("Minh Thư", 26, "Nhân viên văn phòng", "Đi Đà Lạt 4 triệu vào tháng sau",
     (1_500_000, "Vỡ màn hình điện thoại"),
     dict(income_kind="fixed", monthly_income=15_000_000, income_day=5, rent=4_000_000, rent_day=5, daily_spend=180_000, cooks=False, balance=2_500_000, subscriptions=["netflix"])),
    ("Gia Huy", 29, "Kỹ sư phần mềm", "Để dành cưới 100 triệu trong 2 năm",
     (5_000_000, "Bố nhập viện"),
     dict(income_kind="fixed", monthly_income=30_000_000, income_day=10, rent=7_000_000, rent_day=10, daily_spend=250_000, cooks=True, balance=10_000_000, subscriptions=["netflix", "spotify"])),
    ("Thảo Vy", 23, "Nhân viên bán hàng", "Trả hết nợ thẻ tín dụng 6 triệu",
     (1_000_000, "Tiền thuốc"),
     dict(income_kind="variable", monthly_income=9_000_000, income_day=1, rent=2_500_000, rent_day=3, daily_spend=120_000, cooks=False, balance=800_000, subscriptions=[])),
    ("Đức Mạnh", 31, "Tài xế công nghệ", "Gửi về quê 3 triệu mỗi tháng",
     (2_500_000, "Sửa xe máy"),
     dict(income_kind="variable", monthly_income=14_000_000, income_day=1, rent=2_000_000, rent_day=5, daily_spend=160_000, cooks=True, balance=2_000_000, subscriptions=[])),
    ("Ngọc Lan", 25, "Giáo viên mầm non", "Học thêm IELTS 8 triệu",
     (1_800_000, "Hỏng xe đạp điện"),
     dict(income_kind="fixed", monthly_income=8_000_000, income_day=5, rent=1_500_000, rent_day=5, daily_spend=100_000, cooks=True, balance=1_200_000, subscriptions=["spotify"])),
    ("Tuấn Kiệt", 22, "Sinh viên làm thêm", "Mua xe máy 20 triệu",
     (800_000, "Đóng học phí bổ sung"),
     dict(income_kind="variable", monthly_income=6_000_000, income_day=10, rent=1_200_000, rent_day=1, daily_spend=80_000, cooks=False, balance=1_000_000, subscriptions=["netflix"])),
    ("Phương Linh", 28, "Chủ shop online", "Tách tiền vốn và tiền sống",
     (4_000_000, "Máy giặt hỏng"),
     dict(income_kind="lump", monthly_income=22_000_000, income_day=20, rent=5_000_000, rent_day=1, daily_spend=220_000, cooks=True, balance=5_000_000, subscriptions=["netflix"])),
]

PAYMENTS = [
    ("GrabFood", "GrabFood - don do an", 85_000, "linked"),
    ("GrabBike", "GrabBike - chuyen xe", 45_000, "linked"),
    ("Highlands Coffee", "Highlands Coffee QR", 55_000, "confirm"),
    ("Shopee", "ShopeePay - don hang", 230_000, "linked"),
    ("Bách Hóa Xanh", "Thanh toán QR Bách Hóa Xanh", 320_000, "confirm"),
]


def call(method, path, body=None, session="s"):
    req = urllib.request.Request(BASE + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "X-Demo-Session": session})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read() or "null")


def approve_all(u, sess):
    """Người dùng bấm Duyệt mọi Lời dặn đang chờ (trừ câu hỏi chọn Quỹ, cần người chọn)."""
    n = 0
    for p in call("GET", f"{u}/proposals?status=pending", session=sess) or []:
        if p.get("kind") == "routing_confirm":
            continue
        try:
            call("POST", f"{u}/proposals/{p['id']}/approve", {}, session=sess)
            n += 1
        except urllib.error.HTTPError:
            pass
    return n


def run(i, prof):
    """Cách đo công bằng: duyệt kế hoạch → tiền về (quy tắc chia chạy thật) → 5 thanh toán thường ngày
    → tua tới giữa kỳ (chạy quy tắc mỗi ngày) → Cần tiền gấp."""
    import datetime as dt
    name, age, job, goal, (need, need_reason), spec = prof
    pid = call("POST", "/profiles", spec)["id"]
    sess = f"fair{i}"
    u = f"/users/{pid}"
    plan = call("POST", f"{u}/plan", {"goal": goal}, session=sess)
    sim = call("POST", f"{u}/simulate", {"plan": plan}, session=sess)
    st = call("POST", f"{u}/plan/approve", {"plan": plan}, session=sess)
    st = st.get("state", st)
    today = dt.date.fromisoformat(st["today"])
    income = plan["expected_monthly_income"] or spec["monthly_income"]
    call("POST", f"{u}/transactions", {"direction": "in", "amount": income, "merchant": "Tiền về tháng 11",
                                         "category": "thu_nhap"}, session=sess)
    approved = approve_all(u, sess)
    after_income = call("GET", f"{u}/state", session=sess)
    routed = []
    for m, d, amt, ch in PAYMENTS:
        r = call("POST", f"{u}/simulate-payment", {"merchant": m, "raw_desc": d, "amount": amt, "channel": ch},
                 session=sess)
        dec = r.get("decision") or {}
        routed.append({"merchant": m, "status": r["status"], "fund": dec.get("fund_id"),
                       "ask": dec.get("needs_confirmation"), "timing": dec.get("timing")})
    # Tua 12 ngày: mỗi ngày một khoản ăn uống đúng mức chi/ngày, rồi chạy quy tắc như lịch 21:00.
    daily = []
    for k in range(1, 13):
        call("POST", f"{u}/clock", {"date": (today + dt.timedelta(days=k)).isoformat()}, session=sess)
        r = call("POST", f"{u}/simulate-payment", {"merchant": "Cơm tấm Cô Ba", "raw_desc": "Chuyển khoản QR quán cơm",
                                                  "amount": spec["daily_spend"], "channel": "confirm"},
                 session=sess)
        daily.append(r["status"])
        call("POST", f"{u}/tick", {"phase": "all"}, session=sess)
        approved += approve_all(u, sess)
    mid = call("GET", f"{u}/state", session=sess)
    rescue = call("POST", f"{u}/rescue", {"amount": need, "reason": need_reason, "is_need": True}, session=sess)
    ev = sim["events"]
    bills_ids = {f["fund"]["id"] for f in plan["funds"] if f["fund"]["type"] == "bills"}
    return {
        "name": name, "age": age, "job": job, "goal": goal, "spec": spec,
        "monthly_income": income,
        "funds": [{"id": f["fund"]["id"], "name": f["fund"]["name"], "type": f["fund"]["type"]} for f in plan["funds"]],
        "split": next((r.get("allocations") for r in plan["rules"] if r.get("type") == "on_income_split"), {}),
        "fill_to": next((r.get("fill_to") for r in plan["rules"] if r.get("type") == "on_income_split"), {}),
        "rules": len(plan["rules"]),
        "sim": {"set_aside": sim["set_aside"], "days": len(sim["days"]),
                "tight_days": len({e["date"] for e in ev if e["kind"] in ("low_balance", "shortfall")}),
                "short_days": len({e["date"] for e in ev if e["kind"] == "shortfall"}),
                "bill_short": sum(1 for e in ev if e["kind"] == "shortfall" and e["fund_id"] in bills_ids),
                "conserved": sim["baseline_end_balance"] <= sim["plan_end_balance"]},
        "after_income": {f["id"]: f["balance"] for f in after_income["funds"]} | {"vi": after_income["wallet_balance"]},
        "routed": routed, "approved": approved, "daily": daily,
        "mid": {f["id"]: f["balance"] for f in mid["funds"]} | {"vi": mid["wallet_balance"], "today": mid["today"]},
        "rescue": {"need": need, "reason": need_reason, "layer": rescue["layer"], "shortfall": rescue["shortfall"],
                   "pay_now": rescue.get("pay_now"),
                   "sources": [(s.get("fund_id"), s.get("amount"), s.get("kind")) for s in rescue["sources"]],
                   "advances": len(rescue["advances"]), "summary": rescue["summary"]},
    }


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else len(PROFILES)
    out = []
    for i, p in enumerate(PROFILES[:n]):
        try:
            out.append(run(i, p))
        except urllib.error.HTTPError as e:
            out.append({"name": p[0], "error": f"{e.code} {e.read()[:300]!r}"})
    print(json.dumps(out, ensure_ascii=False, indent=1))
