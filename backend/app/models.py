"""Domain models dùng chung cho analyzer, planner, rule engine và API.

Quy ước: mọi số tiền là `int` đơn vị VND (không dùng float cho tiền).
"""

from datetime import date
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field

VND = Annotated[int, Field(description="Số tiền VND, số nguyên")]


# ---------- Giao dịch ----------


class Direction(StrEnum):
    IN = "in"
    OUT = "out"


class Category(StrEnum):
    INCOME = "thu_nhap"
    FOOD = "an_uong"
    TRANSPORT = "di_chuyen"
    HOUSING = "nha_o"  # trọ, điện, nước, internet
    BILLS = "hoa_don"
    SUBSCRIPTION = "dang_ky"  # Netflix, iCloud, Spotify...
    SHOPPING = "mua_sam"
    ENTERTAINMENT = "giai_tri"
    EDUCATION = "hoc_tap"
    HEALTH = "suc_khoe"
    TRANSFER = "chuyen_tien"
    OTHER = "khac"


class Transaction(BaseModel):
    id: str
    date: date
    amount: VND = Field(gt=0)
    direction: Direction
    merchant: str
    raw_desc: str = ""
    category: Category | None = None  # None = chưa phân loại (analyzer/LLM sẽ điền)
    is_recurring: bool = False


# ---------- Quỹ ----------


class FundType(StrEnum):
    SPENDING = "spending"  # chi tiêu hằng ngày
    BILLS = "bills"  # hóa đơn / khoản cố định
    GOAL = "goal"  # mục tiêu có hạn (du lịch, laptop...)
    SAVING = "saving"  # tiết kiệm / sinh lời
    BUFFER = "buffer"  # quỹ dự phòng


class Fund(BaseModel):
    id: str
    name: str
    emoji: str = "💰"
    type: FundType
    balance: VND = 0
    target: VND | None = None
    deadline: date | None = None
    interest_on: bool = False  # bật Sinh lời (capability có sẵn của Quỹ)


# ---------- Quy tắc (phần đề xuất bổ sung cho Quỹ) ----------


class OnIncomeSplit(BaseModel):
    """Khi có tiền về ví: chia theo % hoặc số cố định vào các Quỹ."""

    type: Literal["on_income_split"] = "on_income_split"
    min_income: VND = 0  # chỉ áp dụng cho khoản thu >= ngưỡng này
    allocations: dict[str, float] = Field(description="fund_id -> tỉ lệ 0..1, tổng <= 1")


class DailyAllowance(BaseModel):
    """Mỗi sáng rút một khoản cố định từ Quỹ chi tiêu về ví."""

    type: Literal["daily_allowance"] = "daily_allowance"
    from_fund: str
    amount: VND = Field(gt=0)


class SweepLeftover(BaseModel):
    """Cuối ngày/tuần chuyển phần dư trong ví sang một Quỹ (thường là Quỹ sinh lời)."""

    type: Literal["sweep_leftover"] = "sweep_leftover"
    to_fund: str
    period: Literal["daily", "weekly"] = "daily"
    keep_in_wallet: VND = 0


class BillReserve(BaseModel):
    """Giữ đủ tiền cho một khoản định kỳ trước hạn N ngày."""

    type: Literal["bill_reserve"] = "bill_reserve"
    fund_id: str
    name: str
    amount: VND = Field(gt=0)
    day_of_month: int = Field(ge=1, le=31)
    remind_days_before: int = 3


class GoalContribution(BaseModel):
    """Góp định kỳ cho Quỹ mục tiêu."""

    type: Literal["goal_contribution"] = "goal_contribution"
    fund_id: str
    amount: VND = Field(gt=0)
    period: Literal["weekly", "monthly"] = "monthly"


Rule = Annotated[
    OnIncomeSplit | DailyAllowance | SweepLeftover | BillReserve | GoalContribution,
    Field(discriminator="type"),
]


# ---------- Kế hoạch & đề xuất ----------


class FundPlanItem(BaseModel):
    fund: Fund
    reason: str = Field(description="Giải thích bằng tiếng Việt, trích số liệu của chính user")


class Plan(BaseModel):
    """Output của planner (LLM) — luôn phải qua planner.validator trước khi trả về FE."""

    summary: str
    funds: list[FundPlanItem]
    rules: list[Rule]
    expected_monthly_income: VND


class ProposalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class Proposal(BaseModel):
    """Một thay đổi AI muốn làm — chỉ áp dụng khi user duyệt trong Action Center."""

    id: str
    kind: Literal[
        "create_fund", "update_fund", "add_rule", "update_rule", "remove_rule", "transfer"
    ]
    payload: dict
    reason: str
    status: ProposalStatus = ProposalStatus.PENDING
