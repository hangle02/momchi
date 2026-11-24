"""Domain models dùng chung cho analyzer, planner, rule engine, rescue, routing và API.

Quy ước: mọi số tiền là `int` đơn vị VND (không dùng float cho tiền).
Mỗi `Fund` tương ứng một **Quỹ MoMo thật**; Momchi chỉ bổ sung kế hoạch/quy tắc/ứng cứu.
"""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field

VND = Annotated[int, Field(description="Số tiền VND, số nguyên")]

WALLET_ID = "vi"  # ví MoMo được coi như một "fund" đặc biệt trong rule engine/simulator


# ---------- Giao dịch ----------


class Direction(StrEnum):
    IN = "in"
    OUT = "out"


class Category(StrEnum):
    INCOME = "thu_nhap"
    FOOD = "an_uong"
    TRANSPORT = "di_chuyen"
    HOUSING = "nha_o"  # trọ, điện, nước
    BILLS = "hoa_don"  # internet, điện thoại...
    SUBSCRIPTION = "dang_ky"  # Netflix, iCloud, Spotify...
    SHOPPING = "mua_sam"
    ENTERTAINMENT = "giai_tri"
    EDUCATION = "hoc_tap"
    HEALTH = "suc_khoe"
    TRANSFER = "chuyen_tien"
    PERSONAL_CARE = "cham_soc_ca_nhan"  # dầu gội, mỹ phẩm... mua theo chu kỳ vài tuần/tháng
    REPAIR = "sua_chua"  # chi bất ngờ: sửa điện thoại, xe...
    OTHER = "khac"


class PaymentChannel(StrEnum):
    """Cách giao dịch được thực hiện — quyết định cách Momchi trừ đúng Quỹ."""

    CONFIRM = "confirm"  # có màn xác nhận (quét QR, trả hóa đơn): trả thẳng từ Quỹ
    LINKED = "linked"  # ví liên kết tự trừ (Grab, Shopee...): ví đệm trả, nạp lại từ Quỹ
    TRANSFER = "transfer"  # chuyển tiền P2P


class Transaction(BaseModel):
    id: str
    date: date
    amount: VND = Field(gt=0)
    direction: Direction
    merchant: str
    raw_desc: str = ""
    channel: PaymentChannel = PaymentChannel.CONFIRM
    category: Category | None = None  # None = chưa phân loại (analyzer/LLM sẽ điền)
    is_recurring: bool = False
    is_unexpected: bool = False  # khoản chi bất thường (analyzer đánh dấu)
    fund_id: str | None = None  # Quỹ đã chịu khoản chi này (payment routing gán)


# ---------- Quỹ ----------


class FundType(StrEnum):
    SPENDING = "spending"  # chi tiêu (có thể chia nhỏ: Ăn uống, Di chuyển, Vui chơi tự do...)
    BILLS = "bills"  # nhà & hóa đơn
    GOAL = "goal"  # mục tiêu có hạn (du lịch, laptop...)
    SAVING = "saving"  # tiết kiệm / Sinh lời
    BUFFER = "buffer"  # dự phòng cho chi bất ngờ


class Fund(BaseModel):
    id: str
    name: str
    emoji: str = "💰"
    type: FundType
    balance: VND = 0
    target: VND | None = None
    deadline: date | None = None
    interest_on: bool = False  # bật Sinh lời (capability có sẵn của Quỹ)
    # Danh mục chi tiêu Quỹ này chịu — dùng cho payment routing (VD Quỹ Ăn uống: [an_uong]).
    categories: list[Category] = Field(default_factory=list)
    # Ngày gần nhất Quỹ cần đủ tiền (VD hạn trả trọ) — rescue ưu tiên ứng từ Quỹ có needed_by xa.
    needed_by: date | None = None
    ai_locked: bool = False  # người dùng khóa Quỹ này với Momchi (VD Quỹ học phí)


# ---------- Quy tắc Quỹ (phần Momchi bổ sung) ----------


class OnIncomeSplit(BaseModel):
    """Khi có tiền về ví: chia theo tỉ lệ vào các Quỹ."""

    type: Literal["on_income_split"] = "on_income_split"
    min_income: VND = 0  # chỉ áp dụng cho khoản thu >= ngưỡng này
    allocations: dict[str, float] = Field(description="fund_id -> tỉ lệ 0..1, tổng <= 1")
    expires_on: date | None = None  # quy tắc tạm thời (VD tăng % dự phòng sau sự cố)


class DailyAllowance(BaseModel):
    """Mỗi sáng rút một khoản cố định từ Quỹ chi tiêu về ví (cách persona B đang làm tay)."""

    type: Literal["daily_allowance"] = "daily_allowance"
    from_fund: str
    amount: VND = Field(gt=0)
    expires_on: date | None = None  # VD chế độ tằn tiện tạm thời


class SweepLeftover(BaseModel):
    """Cuối ngày/tuần chuyển phần dư trong ví sang một Quỹ (thường là Quỹ Sinh lời)."""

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


class RestockReserve(BaseModel):
    """Để dành dần cho một đợt mua sắm theo chu kỳ (đồ dùng cá nhân, đi chợ lớn…).

    Analyzer dự đoán `next_date` + `expected_amount` từ lịch sử (`RestockCycle`); rule góp đều
    mỗi tuần vào `fund_id` để tới ngày đó đủ tiền, và nhắc trước `remind_days_before` ngày
    (kèm ngày sale gần nhất nếu rơi trước ngày dự kiến hết).
    """

    type: Literal["restock_reserve"] = "restock_reserve"
    fund_id: str
    name: str  # VD "Đồ dùng cá nhân (Hasaki)"
    expected_amount: VND = Field(gt=0)
    next_date: date
    interval_days: int = Field(gt=0)
    remind_days_before: int = 5


class WalletFloat(BaseModel):
    """Ví đệm: luôn giữ sẵn một khoản nhỏ trong ví cho các thanh toán tự trừ (Grab, Shopee…).

    - Mỗi sáng nạp ví lên `target` từ `top_up_from` (Quỹ chịu các khoản chưa có Quỹ riêng).
    - Sau mỗi thanh toán tự trừ, nạp lại đúng số tiền **từ đúng Quỹ** (payment routing) →
      ví quay về mức đệm, chi phí do Quỹ tương ứng chịu. Đây là việc persona B đang làm tay.
    - `instant_topup`: **tính năng đề xuất MoMo bổ sung** — đơn lớn hơn ví đệm thì nạp phần thiếu
      từ đúng Quỹ ngay trước khi trừ tiền. MVP chỉ mô phỏng.
    """

    type: Literal["wallet_float"] = "wallet_float"
    target: VND = Field(gt=0, description="≈ 1–2 ngày chi tiêu tự trừ điển hình (analyzer tính)")
    top_up_from: str
    instant_topup: bool = True


class RepayFirst(BaseModel):
    """Có tiền về thì hoàn các khoản ứng nội bộ (hạn gần nhất trước) trước khi chia vào Quỹ."""

    type: Literal["repay_first"] = "repay_first"


Rule = Annotated[
    OnIncomeSplit
    | DailyAllowance
    | SweepLeftover
    | BillReserve
    | GoalContribution
    | RestockReserve
    | WalletFloat
    | RepayFirst,
    Field(discriminator="type"),
]


# ---------- Nhịp chi tiêu (analyzer) ----------


class SpendingRhythm(BaseModel):
    """Nhịp chi của một danh mục — để tính độ phủ của Quỹ theo nhịp thật, không chia đều theo ngày.

    VD người nấu ăn: cadence="weekly_lump" (đi chợ chủ nhật ~600k) + daily_baseline nhỏ (ăn trưa).
    Ngay sau buổi đi chợ, số dư thấp vẫn là "Ổn" vì cả tuần không cần chi lớn nữa.
    """

    category: Category
    cadence: Literal["daily", "weekly_lump", "irregular"]
    daily_baseline: VND  # chi lặt vặt trung bình/ngày (không tính các đợt lớn)
    typical_lump: VND = 0  # một đợt chi lớn điển hình (đi chợ tuần)
    lump_weekday: int | None = None  # 0=thứ 2 … 6=chủ nhật
    lumps_per_week: float = 0


class RestockCycle(BaseModel):
    """Một chu kỳ mua sắm lặp lại không cố định ngày (VD Hasaki ~40 ngày/lần ~350k)."""

    merchant: str
    category: Category
    interval_days: int
    typical_amount: VND
    last_date: date
    next_date: date
    occurrences: int
    confidence: float = Field(ge=0, le=1)


# ---------- Payment routing: trừ đúng Quỹ khi thanh toán ----------


class RoutingOverride(BaseModel):
    """Người dùng dạy Momchi: giao dịch khớp merchant/từ khóa này luôn trừ vào Quỹ X."""

    match: str = Field(description="Chuỗi con trong merchant/raw_desc, không phân biệt hoa thường")
    fund_id: str


class RoutingDecision(BaseModel):
    """Quyết định trừ đúng Quỹ cho một khoản chi.

    `timing`:
    - pay_from_fund: kênh có màn xác nhận → trả thẳng từ Quỹ (capability có sẵn).
    - refill_after: ví đệm trả trước, ngay sau đó nạp lại `refill_after` từ Quỹ về ví.
    - topup_before: ví đệm không đủ → nạp `topup_before` từ Quỹ ngay trước khi trừ
      (**tính năng đề xuất MoMo bổ sung**), phần còn lại (nếu có) nạp sau.
    """

    tx_id: str
    category: Category
    # Ai chịu chi phí: (fund_id, số tiền) — có thể chia Quỹ + ví khi Quỹ chính không đủ.
    sources: list[tuple[str, VND]]
    timing: Literal["pay_from_fund", "refill_after", "topup_before"] = "pay_from_fund"
    topup_before: VND = 0
    refill_after: VND = 0
    shortfall: VND = 0  # Quỹ + ví đều không đủ → thanh toán sẽ thất bại → gợi ý "Cần tiền gấp"
    confidence: float = Field(ge=0, le=1)
    needs_confirmation: bool = False  # độ tin cậy thấp (VD "Grab" không rõ đồ ăn hay xe) → hỏi user
    note: str = ""  # câu giải thích ngắn hiển thị cho user


# ---------- Ứng cứu (Cần tiền gấp) ----------


class InternalAdvance(BaseModel):
    """Khoản ứng nội bộ: tạm lấy từ một Quỹ, phải hoàn trước `repay_by`."""

    id: str
    from_fund: str
    amount: VND = Field(gt=0)
    repaid: VND = 0
    repay_by: date
    reason: str = ""


class RescueSource(BaseModel):
    kind: Literal[
        "fund",  # lớp 1: ứng từ Quỹ
        "reduce_need",  # giảm số tiền cần chi (sửa tiệm thay vì hãng...)
        "frugal_mode",  # tằn tiện tạm thời
        "pause_subscription",
        "collect_receivable",  # nhắc bạn bè trả nợ
        "group_fund",  # Quỹ nhóm tạm nhờ gia đình/bạn bè
        "extra_income",
        "credit",  # vay/trả sau — chỉ khi mọi cách khác không đủ
    ]
    label: str
    amount: VND
    available_on: date
    certainty: float = Field(ge=0, le=1)
    fund_id: str | None = None


class RescuePlan(BaseModel):
    need: VND
    reason: str
    is_need: bool = True  # "cần" (hỏng máy) hay "muốn" (du lịch tùy hứng)
    layer: Literal[1, 2]  # 1 = ứng nội bộ đủ; 2 = phải gom thêm từ bên ngoài
    sources: list[RescueSource]
    advances: list[InternalAdvance]
    shortfall: VND = 0  # còn thiếu sau khi tính các nguồn chắc chắn
    checkpoint: date | None = None  # D-3 trước hạn sớm nhất: kiểm tra đã hoàn đủ chưa
    summary: str = ""


# ---------- Quyền của Momchi ----------


class AutonomyLevel(StrEnum):
    SUGGEST_ONLY = "suggest_only"  # 0 · chỉ gợi ý
    ASK_FIRST = "ask_first"  # 1 · hỏi trước khi làm (mặc định)
    AUTO_NOTIFY = "auto_notify"  # 2 · tự làm việc nhỏ, báo sau, hoàn tác được


ActionType = Literal[
    "daily_allowance", "sweep_leftover", "income_split", "goal_contribution",
    "bill_reserve", "restock_reserve", "payment_routing", "wallet_float", "repay_advance",
]

# Những việc Momchi KHÔNG BAO GIỜ tự làm, bất kể mức tự động.
NEVER_AUTO = frozenset({
    "external_payment", "advance_from_bills", "create_fund", "close_fund",
    "message_others", "credit",
})


class AutonomySettings(BaseModel):
    paused: bool = False
    per_action: dict[str, AutonomyLevel] = Field(
        default_factory=lambda: {
            "payment_routing": AutonomyLevel.AUTO_NOTIFY,
            "wallet_float": AutonomyLevel.AUTO_NOTIFY,
        }
    )  # trừ đúng Quỹ + ví đệm: user bật ở onboarding vì là chuyển nội bộ & hoàn tác được
    default_level: AutonomyLevel = AutonomyLevel.ASK_FIRST
    max_auto_amount: VND = 300_000  # hạn mức mỗi lần tự động
    snooze_days: int = 7  # đề xuất bị bỏ qua thì không hỏi lại trong N ngày

    def level_for(self, action: str) -> AutonomyLevel:
        if self.paused:
            return AutonomyLevel.SUGGEST_ONLY
        return self.per_action.get(action, self.default_level)


class ActionLog(BaseModel):
    """Nhật ký vun vén: việc Momchi đã làm, vì sao, hoàn tác được đến khi nào."""

    id: str
    at: datetime
    action: str
    description: str
    reason: str
    rule_type: str | None = None
    undo_until: datetime | None = None
    undone: bool = False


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
    """Một "Lời dặn" của Momchi — chỉ áp dụng khi user duyệt.

    Mỗi đề xuất có 3 phần: làm gì (`kind` + `payload`) · vì sao (`reason`) · nếu không làm thì sao.
    """

    id: str
    kind: Literal[
        "create_fund", "update_fund", "add_rule", "update_rule", "remove_rule",
        "transfer", "rescue", "routing_confirm", "raise_autonomy", "restock_reminder",
    ]
    payload: dict
    reason: str
    if_not: str = ""
    status: ProposalStatus = ProposalStatus.PENDING
