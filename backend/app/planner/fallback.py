"""Kế hoạch mẫu khi LLM không cho ra kế hoạch hợp lệ (thuần, deterministic).

Template: Quỹ theo khoản cố định (Nhà & Hóa đơn) + 50/30/20 (thiết yếu / "muốn" ≤ 30% / tiết kiệm).
Khoản cố định thường đã chiếm gần nửa thu nhập nên 50/30/20 là trần/sàn chứ không chia cứng:
- Nhà & Hóa đơn = đủ khoản định kỳ; Đồ dùng = tiền/tháng của chu kỳ mua;
  Ăn uống/Di chuyển = chi thật;
- "muốn" (Vui chơi tự do) tối đa 30%; Dự phòng tối thiểu max(5%, chi bất thường TB/tháng);
- thiếu chỗ thì cắt "muốn" trước, rồi chi tiêu, rồi Mục tiêu; còn dư thì vào Dự phòng / Mục tiêu
  (Dự phòng đã bật Sinh lời, nhận cả tiền thừa trong ví cuối tháng; không có Quỹ Sinh lời riêng).
Số liệu trong `reason` lấy từ PlanContext (do analyzer tính), không bịa.
"""

from __future__ import annotations

import math
from datetime import date, timedelta

from app.analyzer.text import norm
from app.models import (
    BillReserve,
    Category,
    DailyAllowance,
    Fund,
    FundPlanItem,
    FundType,
    OnIncomeSplit,
    Plan,
    RecurringPayment,
    RepayFirst,
    RestockReserve,
    SweepLeftover,
    WalletFloat,
)
from app.planner.context import BILL_BASE_CATEGORIES, NON_BILL_CATEGORIES, PlanContext

SPLIT_TRANSPORT_MIN = 500_000  # di chuyển ≥ 500k/tháng thì tách Quỹ Di chuyển riêng
# Tài khoản thật: có chi đi lại là tách (Ăn uống riêng, Đi lại riêng, mỗi Quỹ nhận đúng số nó cần).
# Hồ sơ demo giữ ngưỡng trên (Bình dùng Quỹ Chi tiêu chung + hạn mức ngày; plan cache theo bố cục
# đó).
SPLIT_TRANSPORT_MIN_DECLARED = 1
MAX_FUNDS = 6
WANTS_MAX_PCT = 30
BUFFER_MIN_PCT = 5
GOAL_MIN_PCT = 5
BILL_RESERVE_MIN = 300_000  # chỉ đặt bill_reserve cho khoản cố định từ mức này
MIN_INCOME_REGULAR = 500_000
MIN_INCOME_VARIABLE = 200_000
# Thu nhập không đều: mỗi khoản về bù trước cho Quỹ thiết yếu (on_income_split.fill_to).
FILL_DAYS = 14  # chi ăn uống/di chuyển của ~2 tuần (khoảng cách thường gặp giữa hai khoản về)
PEAK_MAX_RATIO = 1.15  # cận trên hóa đơn/tháng không vượt quá 115% mức trung bình
WANT_CATEGORIES = (Category.ENTERTAINMENT, Category.SHOPPING)
WEEKDAYS = ["thứ 2", "thứ 3", "thứ 4", "thứ 5", "thứ 6", "thứ 7", "chủ nhật"]
CATEGORY_NAMES = {
    Category.FOOD: "ăn uống", Category.TRANSPORT: "di chuyển", Category.ENTERTAINMENT: "giải trí",
    Category.SHOPPING: "mua sắm", Category.PERSONAL_CARE: "đồ dùng cá nhân",
    Category.HOUSING: "nhà ở", Category.BILLS: "hóa đơn", Category.SUBSCRIPTION: "gói đăng ký",
    Category.HEALTH: "sức khỏe", Category.EDUCATION: "học tập", Category.TRANSFER: "chuyển tiền",
    Category.REPAIR: "sửa chữa", Category.OTHER: "khoản khác",
}

FUND_META = {  # id chuẩn → (tên, emoji, loại)
    "nha": ("Quỹ Nhà & Hóa đơn", "🏠", FundType.BILLS),
    "chi-tieu": ("Quỹ Chi tiêu", "🍜", FundType.SPENDING),
    "an-uong": ("Quỹ Ăn uống", "🍜", FundType.SPENDING),
    "di-chuyen": ("Quỹ Di chuyển", "🛵", FundType.SPENDING),
    "vui-choi": ("Quỹ Vui chơi tự do", "🎈", FundType.SPENDING),
    "do-dung": ("Quỹ Đồ dùng cá nhân", "🧴", FundType.SPENDING),
    "du-phong": ("Quỹ Dự phòng", "🛟", FundType.BUFFER),
    "muc-tieu": ("Quỹ Mục tiêu", "🎯", FundType.GOAL),
    # Bản mẫu không còn tạo Quỹ này (gộp vào Dự phòng, xem merge_saving.py), nhưng id vẫn nằm trong
    # prompt planner (đổi prompt làm hỏng cassette eval): LLM viết "sinh-loi" thì code gộp sau.
    "sinh-loi": ("Quỹ Sinh lời", "🌱", FundType.SAVING),
}


def approx_vnd(v: int) -> str:
    """Số tiền làm tròn để đọc: 2_800_000 → "2,8tr", 15_000_000 → "15tr", 349_000 → "349k"."""
    if v >= 1_000_000:
        return f"{round(v / 100_000) / 10:g}tr".replace(".", ",")
    if v >= 1_000:
        return f"{round(v / 1_000)}k"
    return f"{v}đ"


def _pct_ceil(amount: int, income: int) -> int:
    return math.ceil(100 * amount / income) if amount > 0 else 0


def _pct_round(amount: int, income: int) -> int:
    return max(1, round(100 * amount / income)) if amount > 0 else 0


def next_due(day_of_month: int, today: date) -> date:
    """Ngày đến hạn tiếp theo (≥ today) của khoản trả vào ngày `day_of_month` hằng tháng."""
    y, m = today.year, today.month
    for _ in range(2):
        last = (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)).day
        d = date(y, m, min(day_of_month, last))
        if d >= today:
            return d
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return d


def bill_name(r: RecurringPayment) -> str:
    words = norm(r.merchant).split()
    if "evn" in words or "dien" in words:
        return "Tiền điện"
    if "tro" in words:
        return "Tiền trọ"
    if r.category == Category.HOUSING:
        return "Tiền nhà"
    if r.category == Category.TRANSFER:
        return f"Gửi {r.merchant}"
    return r.merchant


# ---------- Bố cục Quỹ ----------


def layout(ctx: PlanContext) -> dict[str, list[Category]]:
    """id Quỹ → danh mục, theo thứ tự hiển thị. Mỗi danh mục thuộc tối đa 1 Quỹ."""
    spent = ctx.spend_avg
    bill_cats = [c for c in BILL_BASE_CATEGORIES if spent.get(c, 0) > 0]
    for r in ctx.recurring:
        if r.category not in NON_BILL_CATEGORIES and r.category not in bill_cats:
            bill_cats.append(r.category)
    cycle_cats: list[Category] = []
    for c in ctx.cycles:
        if (c.category not in bill_cats and c.category not in (Category.FOOD, Category.TRANSPORT)
                and c.category not in cycle_cats):
            cycle_cats.append(c.category)
    want_cats = [c for c in WANT_CATEGORIES if spent.get(c, 0) > 0 and c not in cycle_cats]

    split = spent.get(Category.TRANSPORT, 0) >= (
        SPLIT_TRANSPORT_MIN_DECLARED if ctx.real_account else SPLIT_TRANSPORT_MIN)
    funds: dict[str, list[Category]] = {}
    if bill_cats:
        funds["nha"] = bill_cats
    if split:
        funds["an-uong"] = [Category.FOOD]
        funds["di-chuyen"] = [Category.TRANSPORT]
    else:
        funds["chi-tieu"] = [Category.FOOD, Category.TRANSPORT]
    if want_cats:
        funds["vui-choi"] = want_cats
    if cycle_cats:
        funds["do-dung"] = cycle_cats
    funds["du-phong"] = []
    if ctx.goal_fund:
        funds["muc-tieu"] = []
    # Không có Quỹ Sinh lời riêng: tiền thừa trong ví vào Dự phòng (đã bật Sinh lời).

    if len(funds) > MAX_FUNDS and split:
        funds = _merge_daily(funds)
    return funds


def _merge_daily(funds: dict[str, list[Category]]) -> dict[str, list[Category]]:
    out: dict[str, list[Category]] = {}
    for fid, cats in funds.items():
        if fid == "an-uong":
            out["chi-tieu"] = [Category.FOOD, Category.TRANSPORT]
        elif fid != "di-chuyen":
            out[fid] = cats
    return out


def bill_recurring(ctx: PlanContext, bill_cats: list[Category]) -> list[RecurringPayment]:
    return [r for r in ctx.recurring if r.category in bill_cats]


def bills_monthly(ctx: PlanContext, bill_cats: list[Category]) -> int:
    """Tiền Quỹ Nhà cần mỗi tháng: max(tổng khoản định kỳ, chi TB thật của các danh mục đó)."""
    fixed = sum(r.amount for r in bill_recurring(ctx, bill_cats))
    actual = sum(ctx.spend_avg.get(c, 0) for c in bill_cats)
    return max(fixed, actual)


def bills_peak(ctx: PlanContext, bill_cats: list[Category]) -> int:
    """Cận trên tiền nhà + hóa đơn một tháng: tháng cao nhất đã trọn (bỏ khoản bất thường), không
    thấp hơn `bills_monthly`. VD An: TB 8.019k nhưng tháng 8 là 8.132k (tiền điện cao)."""
    peak = max((sum(m.get(c, 0) for c in bill_cats) for m in ctx.spend_months), default=0)
    avg = bills_monthly(ctx, bill_cats)
    # Chặn trên: một tháng lỡ trả 2 kỳ (VD trả tiền nhà sớm 1 ngày sang tháng trước) không được
    # đẩy mức bù lên gấp rưỡi.
    return max(avg, min(peak, round(avg * PEAK_MAX_RATIO)))


def bills_forecast(ctx: PlanContext, bill_cats: list[Category]) -> int:
    """Tiền nhà + hóa đơn dự đoán cho một tháng: cận trên của khoảng các tháng qua (`bills_peak`,
    tháng hóa đơn cao nhất) làm tròn lên 100k. Quỹ hóa đơn được bù tới đúng mức này mỗi lần có
    tiền về (`on_income_split.fill_to`), không chia theo %, nên không dồn thừa qua các tháng."""
    need = bills_peak(ctx, bill_cats)
    return math.ceil(need / 100_000) * 100_000 if need > 0 else 0


def split_base(ctx: PlanContext, funds: dict[str, list[Category]] | None = None) -> int:
    """Phần thu nhập/tháng được chia theo %: thu nhập trừ mọi phần bù trước (`fill_floors`), đúng
    như `split_income` bù fill_to rồi mới chia % phần còn lại."""
    funds = layout(ctx) if funds is None else funds
    filled = sum(fill_floors(ctx, funds).values())  # Quỹ Nhà (+ chi thiết yếu khi không đều)
    return max(1, ctx.income - filled)


def restock_weekly(c) -> int:
    """Mức góp đều mỗi tuần để đủ tiền cho đợt mua kế tiếp của chu kỳ `c`."""
    return math.ceil(c.typical_amount * 7 / c.interval_days)


def restock_monthly(ctx: PlanContext) -> int:
    return sum(round(c.typical_amount * 30 / c.interval_days) for c in ctx.cycles)


# ---------- Tỉ lệ chia ----------


def shares(ctx: PlanContext, funds: dict[str, list[Category]]) -> dict[str, int]:
    """Điểm % cho mỗi Quỹ, tổng đúng 100. Quỹ Nhà không có %: nó được bù tới `bills_forecast`
    trước (fill_to), các Quỹ còn lại chia % trên phần còn lại của thu nhập. Quỹ đã có mức bù
    (thu nhập không đều) chỉ cần % cho phần chi vượt mức bù."""
    inc = split_base(ctx, funds)
    floors = fill_floors(ctx, funds)
    pct: dict[str, int] = {}
    if "do-dung" in funds:
        pct["do-dung"] = _pct_ceil(max(0, restock_monthly(ctx) - floors.get("do-dung", 0)), inc)
    for fid in ("chi-tieu", "an-uong", "di-chuyen"):
        if fid in funds:
            spend = sum(ctx.spend_avg.get(c, 0) for c in funds[fid])
            pct[fid] = max(1, _pct_round(max(0, spend - floors.get(fid, 0)), inc))
    if "vui-choi" in funds:
        wants = sum(ctx.spend_avg.get(c, 0) for c in funds["vui-choi"])
        pct["vui-choi"] = min(WANTS_MAX_PCT, max(1, _pct_round(wants, inc)))
    pct["du-phong"] = max(BUFFER_MIN_PCT, _pct_ceil(ctx.unexpected_monthly, inc))
    if "muc-tieu" in funds:
        pct["muc-tieu"] = GOAL_MIN_PCT

    over = sum(pct.values()) - 100
    # Cắt theo thứ tự: "muốn" → chi tiêu hằng ngày → Mục tiêu → Dự phòng (giữ ≥ 1%). Thu nhập
    # quá thấp so với hóa đơn (VD tiền nhà gần bằng lương) thì cắt cả Đồ dùng rồi Nhà: tổng chia
    # không bao giờ vượt 100%.
    # Đồ dùng cắt trước chi hằng ngày: thu nhập gần bằng tiền nhà thì tiền ăn được ưu tiên.
    for fid in ("vui-choi", "do-dung", "an-uong", "chi-tieu", "di-chuyen", "muc-tieu",
                "du-phong"):
        if over <= 0:
            break
        if fid in pct:
            cut = min(over, pct[fid] - 1)
            pct[fid] -= cut
            over -= cut
    rest = 100 - sum(pct.values())
    if rest > 0:
        if "muc-tieu" in funds:
            pct["muc-tieu"] += rest - rest // 2
            pct["du-phong"] += rest // 2
        else:
            pct["du-phong"] += rest
    return {fid: p for fid, p in pct.items() if p > 0}


def fill_floors(ctx: PlanContext, funds: dict[str, list[Category]]) -> dict[str, int]:
    """Mức sàn bù trước khi chia %, theo thứ tự ưu tiên.

    Thu nhập đều: chỉ Quỹ Nhà, bù tới tiền nhà + hóa đơn dự đoán của một tháng.
    Thu nhập không đều: chi thiết yếu ~FILL_DAYS ngày (giữ tiền ăn trước, như rescue) → hóa đơn
    cả tháng → đợt mua đồ dùng kế tiếp. Đo bằng mô phỏng 30 ngày: thứ tự này ít ngày ví âm nhất
    mà không thiếu hóa đơn (bù hóa đơn trước làm Quỹ Ăn uống cạn sớm hơn)."""
    if ctx.income_type == "regular":
        bills = bills_forecast(ctx, funds["nha"]) if "nha" in funds else 0
        return {"nha": bills} if bills > 0 else {}
    out: dict[str, int] = {}
    for fid in ("chi-tieu", "an-uong", "di-chuyen"):
        if fid in funds:
            out[fid] = round(sum(ctx.spend_avg.get(c, 0) for c in funds[fid]) * FILL_DAYS / 30)
    if "nha" in funds:
        out["nha"] = bills_forecast(ctx, funds["nha"])
    if "do-dung" in funds:
        out["do-dung"] = sum(c.typical_amount for c in ctx.cycles)
    return {fid: -(-v // 1000) * 1000 for fid, v in out.items() if v > 0}


# ---------- Lý do (giọng Momchi) ----------


def _fixed_list(items: list[RecurringPayment]) -> str:
    top = sorted(items, key=lambda r: -r.amount)[:3]
    names = [bill_name(r) for r in top]
    names = [n if i == 0 or not n.startswith(("Tiền ", "Gửi ")) else n[0].lower() + n[1:]
             for i, n in enumerate(names)]
    return ", ".join(f"{n} {approx_vnd(r.amount)} ngày {r.day_of_month}"
                     for n, r in zip(names, top, strict=True))


def _rhythm_text(ctx: PlanContext, cat: Category) -> str:
    r = ctx.rhythm(cat)
    if r and r.cadence == "weekly_lump" and r.lump_weekday is not None:
        return (f" Bạn hay đi chợ {WEEKDAYS[r.lump_weekday]} (~{approx_vnd(r.typical_lump)}), "
                f"các ngày khác chỉ khoảng {approx_vnd(r.daily_baseline)}, nên Momchi tính theo "
                "nhịp đó chứ không chia đều theo ngày.")
    return ""


def _of_income(pct: int, ctx: PlanContext) -> int:
    """Điểm % chia (trên phần còn lại sau khi bù Quỹ Nhà) đổi ra % của cả thu nhập, để câu chữ
    khớp với số tiền người dùng thấy (VD 61% phần còn lại = 28% lương)."""
    return max(1, round(pct * split_base(ctx) / max(1, ctx.income))) if pct > 0 else 0


def bills_reason(ctx: PlanContext, cats: list[Category]) -> str:
    """Lý do của Quỹ Nhà & Hóa đơn: các khoản cố định chính + mức bù mỗi lần có tiền về."""
    items = bill_recurring(ctx, cats)
    need = bills_monthly(ctx, cats)
    head = (f"{_fixed_list(items)}. Tổng khoảng {approx_vnd(need)}/tháng" if items
            else f"Nhà ở, hóa đơn khoảng {approx_vnd(need)}/tháng")
    return (f"{head}. Mỗi lần có tiền về, Momchi chỉ bù Quỹ này cho đủ "
            f"{approx_vnd(bills_forecast(ctx, cats))} (tháng hóa đơn cao nhất), vừa một tháng tiền "
            "nhà và hóa đơn, không để dồn thừa.")


def _monthly(pct: int, ctx: PlanContext) -> str:
    return approx_vnd(round(split_base(ctx) * pct / 100))


def _reason(fid: str, cats: list[Category], pct: dict[str, int], ctx: PlanContext) -> str:
    p = pct.get(fid, 0)
    avg = ctx.spend_avg
    months = (f"Theo câu trả lời và {ctx.observed_days} ngày bạn ghi lại," if ctx.observed_days
              else "Theo câu trả lời," if ctx.declared
              else f"{ctx.months} tháng qua" if ctx.months > 1 else "Tháng qua")
    if fid == "nha":
        return bills_reason(ctx, cats)
    if fid in ("chi-tieu", "an-uong", "di-chuyen"):
        parts = [f"{CATEGORY_NAMES[c]} khoảng {approx_vnd(avg[c])}/tháng"
                 for c in cats if avg.get(c, 0) > 0]
        head = f"{months} bạn chi {', '.join(parts)}." if parts else "Cho các khoản chi hằng ngày."
        return f"{head}{_rhythm_text(ctx, Category.FOOD) if Category.FOOD in cats else ''}"
    if fid == "vui-choi":
        wants = sum(avg.get(c, 0) for c in cats)
        names = ", ".join(CATEGORY_NAMES[c] for c in cats)
        text = f"{names.capitalize()} khoảng {approx_vnd(wants)}/tháng."
        if round(split_base(ctx) * p / 100) < wants * 0.9:
            text += (f" Momchi đề xuất ~{_monthly(p, ctx)} để dành chỗ cho các Quỹ cần thiết hơn "
                     "như Nhà & Hóa đơn, Dự phòng.")
        else:
            text += (f" Quỹ này nhận khoảng {_of_income(p, ctx)}% thu nhập "
                     f"(~{_monthly(p, ctx)}/tháng), tiêu thoải mái mà "
                     "không đụng tiền ăn.")
        return text
    if fid == "do-dung":
        c = ctx.cycles[0]
        more = f" (và {len(ctx.cycles) - 1} cửa hàng khác)" if len(ctx.cycles) > 1 else ""
        weekly = restock_weekly(c)
        days_left = (c.next_date - ctx.today).days
        when = f"{c.next_date.day}/{c.next_date.month}"
        head = (f"Bạn mua đồ dùng ở {c.merchant}{more} khoảng {c.interval_days} ngày/lần, mỗi lần "
                f"~{approx_vnd(c.typical_amount)} (lần tới ~{when}). ")
        if 0 <= days_left < 7:
            return (head + f"Lần tới ~{when} chỉ còn {days_left} ngày nên đợt này cần đủ "
                    f"~{approx_vnd(c.typical_amount)}, sau đó ~{approx_vnd(weekly)}/tuần để các "
                    "đợt sau không bị hụt.")
        return head + (f"Mỗi tuần để dành ~{approx_vnd(weekly)} thì tới lúc mua không bị hụt.")
    if fid == "du-phong":
        if ctx.unexpected:
            t = max(ctx.unexpected, key=lambda t: t.amount)
            total = sum(u.amount for u in ctx.unexpected)
            head = (f"{months} bạn có {len(ctx.unexpected)} khoản ngoài dự kiến, tổng "
                    f"{approx_vnd(total)} (lớn nhất là {t.merchant} {approx_vnd(t.amount)} "
                    f"tháng {t.date.month}).")
        else:
            head = ("Chưa thấy khoản ngoài dự kiến nào, nhưng có sẵn dự phòng thì lúc hỏng máy, "
                    "ốm đau bạn đỡ phải xoay.")
        return (f"{head} Momchi đề xuất dự phòng {approx_vnd(ctx.buffer_target)}, góp khoảng "
                f"{_of_income(p, ctx)}% thu nhập. Quỹ này chỉ dùng khi bạn bấm \"Cần tiền gấp\" "
                "cho việc cần.")
    if fid == "muc-tieu":
        return (f"Cho mục tiêu của bạn: \"{ctx.goal}\". Quỹ nhận khoảng {_of_income(p, ctx)}% "
                f"thu nhập (~{_monthly(p, ctx)}/tháng). Bạn sửa tên, số tiền và hạn cho đúng ý "
                "nhé.")
    return ""


def daily_allowance_amount(ctx: PlanContext, pct: dict[str, int], daily_fund: str) -> int:
    """Dùng đúng số user nói; chỉ hạ xuống mức trần khi vượt phần thu vào Quỹ (mức bù + % phần
    còn lại, × 30 ngày)."""
    floor = fill_floors(ctx, layout(ctx)).get(daily_fund, 0)
    monthly = floor + split_base(ctx) * pct.get(daily_fund, 0) // 100
    cap = monthly // 30 // 10_000 * 10_000
    return min(ctx.daily_amount, cap) if ctx.daily_amount else cap


def _summary(ctx: PlanContext, funds: dict[str, list[Category]], pct: dict[str, int]) -> str:
    days = ctx.certain_income_days
    if ctx.income_type == "regular" and ctx.declared and len(days) >= 2:
        # Tài khoản thật khai nhiều nguồn thu hằng tháng: nói đủ các ngày tiền về.
        listed = [f"ngày {d}" for d in days]
        when = f", về khoảng {', '.join(listed[:-1])} và {listed[-1]}"
        text = f"Thu nhập của bạn khoảng {approx_vnd(ctx.income)}/tháng{when}."
    elif ctx.income_type == "regular":
        when = (f" về đều khoảng ngày {ctx.next_certain_income.date.day}"
                if ctx.next_certain_income else " về khá đều")
        text = f"Thu nhập của bạn khoảng {approx_vnd(ctx.income)}/tháng{when}."
    else:
        text = (f"Thu nhập của bạn lên xuống theo tháng (từ {approx_vnd(ctx.income_min)} đến "
                f"{approx_vnd(ctx.income_max)}), nên mỗi khoản tiền về Momchi bù trước cho tiền ăn "
                f"và hóa đơn, phần còn lại mới chia theo %.")
    doing = []
    if "nha" in funds:
        doing.append("giữ trước tiền cho các khoản cố định")
    if "do-dung" in funds:
        doing.append(f"để dành sẵn cho đợt mua ở {ctx.cycles[0].merchant}")
    if "muc-tieu" in funds:
        doing.append("góp dần cho mục tiêu của bạn")
    doing.append(f"góp khoảng {_of_income(pct['du-phong'], ctx)}% thu nhập vào Quỹ Dự phòng")
    head = ", ".join(doing[:-1])
    tail = f"{head} và {doing[-1]}" if head else doing[-1]
    text = f"{text} Momchi {tail}. Bạn xem và sửa từng thẻ nhé."
    if ctx.wants_daily and ctx.daily_amount:
        daily_fund = "chi-tieu" if "chi-tieu" in funds else "an-uong"
        amount = daily_allowance_amount(ctx, pct, daily_fund)
        if 0 < amount < ctx.daily_amount:
            name = FUND_META[daily_fund][0]
            text += (f" Tiền tiêu mỗi ngày {approx_vnd(ctx.daily_amount)} bạn muốn vượt "
                     f"phần {name} nhận mỗi tháng, nên Momchi đề xuất ~{approx_vnd(amount)}/ngày, "
                     "bạn chỉnh được.")
    return text


# ---------- Kế hoạch ----------


def _fund(fid: str, cats: list[Category], ctx: PlanContext) -> Fund:
    name, emoji, ftype = FUND_META[fid]
    fund = Fund(id=fid, name=name, emoji=emoji, type=ftype, categories=cats)
    if fid == "nha":
        dues = [next_due(r.day_of_month, ctx.today) for r in bill_recurring(ctx, cats)]
        fund.target = bills_forecast(ctx, cats) or None
        fund.needed_by = min(dues) if dues else None
    elif fid == "do-dung":
        mine = [c for c in ctx.cycles if c.category in cats]
        fund.target = sum(c.typical_amount for c in mine) or None
        fund.needed_by = min((c.next_date for c in mine), default=None)
    elif fid == "du-phong":
        fund.target = ctx.buffer_target
    return fund


def fallback_plan(ctx: PlanContext) -> Plan:
    funds = layout(ctx)
    pct = shares(ctx, funds)
    daily_fund = "chi-tieu" if "chi-tieu" in funds else "an-uong"
    owner = {c: fid for fid, cats in funds.items() for c in cats}

    rules: list = [
        RepayFirst(),
        OnIncomeSplit(
            min_income=MIN_INCOME_REGULAR if ctx.income_type == "regular" else MIN_INCOME_VARIABLE,
            allocations={fid: p / 100 for fid, p in pct.items()},
            fill_to=fill_floors(ctx, funds),
        ),
    ]
    if "nha" in funds:
        for r in sorted(bill_recurring(ctx, funds["nha"]), key=lambda r: r.day_of_month):
            if r.amount >= BILL_RESERVE_MIN:
                rules.append(BillReserve(fund_id="nha", name=bill_name(r), amount=r.amount,
                                         day_of_month=r.day_of_month))
    for c in ctx.cycles:
        fid = owner.get(c.category)
        if fid:
            rules.append(RestockReserve(
                fund_id=fid, name=f"Đồ dùng cá nhân ({c.merchant})",
                expected_amount=c.typical_amount, next_date=c.next_date,
                interval_days=c.interval_days))
    if ctx.wants_daily:
        amount = daily_allowance_amount(ctx, pct, daily_fund)
        if amount > 0:
            rules.append(DailyAllowance(from_fund=daily_fund, amount=amount))
    rules.append(WalletFloat(target=ctx.wallet_float, top_up_from=daily_fund))
    rules.append(SweepLeftover(to_fund="du-phong", period="monthly",
                              keep_in_wallet=ctx.wallet_float))

    items = [FundPlanItem(fund=_fund(fid, cats, ctx), reason=_reason(fid, cats, pct, ctx))
             for fid, cats in funds.items()]
    return Plan(summary=_summary(ctx, funds, pct), funds=items, rules=rules,
                expected_monthly_income=ctx.income)
