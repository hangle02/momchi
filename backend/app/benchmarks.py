"""Ước tính ban đầu theo nhóm người cho tài khoản mới (thuần, deterministic, không LLM).

Số liệu: backend/data/benchmarks/spending_vn.json (Khảo sát mức sống dân cư 2024 của Cục Thống kê;
hệ số nghề/tuổi là giả định của đội). Spec: docs/proposal/04-cohort-prior-and-blending.md (bước 1).

    nhóm thu nhập = nhóm KSMS có thu nhập bình quân gần thu nhập của bạn nhất (theo log)
    tỉ lệ 4 nhóm chi = cơ cấu chi đời sống của nhóm thu nhập đó, chuẩn hóa về 100
    chi biến đổi/tháng = chi đời sống/người của khu vực × (thu nhập / thu nhập/người của khu vực)^β
                         × tỉ trọng 4 nhóm (chung cả nước) × hệ số nghề × hệ số tuổi
    cohort_daily = mức đó ÷ 30 (số của nhóm); daily_spend = cohort_daily chặn ≤ 80% × (thu − tiền
    nhà − khoản cố định) (làm tròn xuống), ≥ 20.000đ/ngày. `capped`: hai số khác nhau.
"""

from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

from app.models import AgeBand, CohortPrior, Occupation, Region

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "benchmarks" / "spending_vn.json"
DAILY_CATEGORIES = ("an_uong", "di_chuyen", "mua_sam", "giai_tri")
# Độ co giãn chi tiêu theo thu nhập, suy từ KSMS 2024: nhóm 5 thu nhập gấp 7,42 lần nhóm 1, chi
# đời sống gấp 3,10 lần → β = ln 3,10 / ln 7,42 ≈ 0,56 (test kiểm lại từ file số liệu).
INCOME_ELASTICITY = 0.56
INCOME_RATIO_MIN, INCOME_RATIO_MAX = 0.2, 8.0
SPENDABLE_SHARE = 0.8  # gợi ý không vượt 80% phần còn lại sau tiền nhà và khoản cố định
DAILY_MIN, DAILY_MAX = 20_000, 2_000_000  # = giới hạn ProfileSpec.daily_spend
DAILY_ROUND = 5_000
DAYS_PER_MONTH = 30


@lru_cache(maxsize=1)
def load() -> dict:
    return json.loads(DATA_PATH.read_text("utf-8"))


def normalize_100(raw: dict[str, float]) -> dict[str, int]:
    """Chuẩn hóa về số nguyên tổng đúng 100, chia phần dư lớn nhất (như synth.spend_weights)."""
    total = sum(raw.values())
    exact = {k: v * 100 / total for k, v in raw.items()}
    out = {k: int(v) for k, v in exact.items()}
    for k in sorted(exact, key=lambda k: (-(exact[k] - out[k]), k))[:100 - sum(out.values())]:
        out[k] += 1
    return out


def income_group(monthly_income: int) -> int:
    """Nhóm thu nhập KSMS (1–5) có thu nhập bình quân gần nhất theo log. Thu nhập 0 → nhóm 1."""
    groups = load()["quintiles"]["groups"]
    if monthly_income <= 0:
        return 1
    x = math.log(monthly_income / 1000)
    return 1 + min(range(len(groups)), key=lambda i: abs(math.log(groups[i]["income"]) - x))


def cohort_weights(monthly_income: int) -> dict[str, int]:
    """% chi mỗi ngày theo 4 danh mục của nhóm thu nhập, tổng đúng 100."""
    g = load()["quintiles"]["groups"][income_group(monthly_income) - 1]
    return normalize_100({k: g["structure"][k] for k in DAILY_CATEGORIES})


def _round_daily(v: float) -> int:
    return int(round(v / DAILY_ROUND)) * DAILY_ROUND


def _clamp(daily: int) -> int:
    return min(DAILY_MAX, max(DAILY_MIN, daily))


def cohort_prior(
    monthly_income: int, rent: int = 0, fixed_monthly: int = 0, region: Region | None = None,
    age_band: AgeBand | None = None, occupation: Occupation | None = None,
) -> CohortPrior:
    """Gợi ý mức chi mỗi ngày + tỉ lệ 4 danh mục. Tiền VND (bảng số liệu tính bằng nghìn đồng)."""
    data = load()
    area = data["region_level"][region] if region else "ca_nuoc"
    level = data["level"][area]
    # Tỉ trọng chung cả nước (không theo nhóm thu nhập): tỉ trọng theo nhóm đổi bậc ở ranh giới
    # nhóm, làm gợi ý giảm khi thu nhập tăng thêm 1.000đ.
    daily_share = data["daily_share"]["value"] / 100

    ratio = (monthly_income / 1000) / level["income"] if monthly_income > 0 else INCOME_RATIO_MIN
    ratio = min(INCOME_RATIO_MAX, max(INCOME_RATIO_MIN, ratio))
    monthly = level["spend"] * 1000 * ratio ** INCOME_ELASTICITY * daily_share
    mult = data["multipliers"]
    monthly *= mult["occupation"].get(occupation, 1.0) if occupation else 1.0
    monthly *= mult["age_band"].get(age_band, 1.0) if age_band else 1.0

    cohort_daily = _clamp(_round_daily(monthly / DAYS_PER_MONTH))
    cap = SPENDABLE_SHARE * max(0, monthly_income - rent - fixed_monthly)
    if cohort_daily * DAYS_PER_MONTH > cap:  # làm tròn XUỐNG để không vượt trần 80%
        daily = _clamp(int(cap / DAYS_PER_MONTH) // DAILY_ROUND * DAILY_ROUND)
    else:
        daily = cohort_daily
    return CohortPrior(
        daily_spend=daily,
        cohort_daily=cohort_daily,
        capped=daily != cohort_daily,
        weights=cohort_weights(monthly_income),
        income_group=income_group(monthly_income),
        area=area,
        basis="mixed" if (occupation or age_band) else "official",
        source="Khảo sát mức sống dân cư 2024, Cục Thống kê",
    )
