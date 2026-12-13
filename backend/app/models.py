"""Domain models dùng chung cho analyzer, planner, rule engine, rescue, routing và API.

Quy ước: mọi số tiền là `int` đơn vị VND (không dùng float cho tiền).
Mỗi `Fund` tương ứng một **Quỹ MoMo thật**; Momchi chỉ bổ sung kế hoạch/quy tắc/ứng cứu.
"""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, model_validator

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
    # Tiền mặt user tự khai qua chat: tiền nằm ngoài MoMo, chỉ GHI để theo dõi ngân sách (gắn
    # category / fund_id), không chuyển tiền trong app, không bao giờ thất bại.
    CASH = "cash"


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


UNLOCK_WAIT_HOURS = 24  # mở khóa để dành trước hạn: phải chờ chừng này giờ


class UnlockRequest(BaseModel):
    """Xin mở Quỹ khóa để dành trước hạn. Chỉ rút được `amount` về ví sau `ready_at`."""

    amount: VND = Field(ge=0)
    reason: str
    end_lock: bool = False  # rút xong thì bỏ khóa luôn
    requested_at: datetime
    ready_at: datetime


class SavingLock(BaseModel):
    """Khóa để dành do NGƯỜI DÙNG đặt (khác `ai_locked` chỉ khóa với Momchi): trước `until`, Quỹ
    không là nguồn trừ tiền ở đâu cả (thanh toán, chọn Quỹ, ứng cứu, quy tắc, chat). Tiền vào vẫn
    bình thường. Muốn dùng sớm: xin mở (`unlock`), chờ UNLOCK_WAIT_HOURS rồi rút đúng số đã xin."""

    until: date
    unlock: UnlockRequest | None = None


class SavingLockSet(BaseModel):
    """PUT /users/{id}/funds/{fund_id}/saving-lock: khóa để dành tới hết ngày trước `until`."""

    until: date


class AiLockSet(BaseModel):
    """PUT /users/{id}/funds/{fund_id}/ai-lock: khóa mức 1 (Momchi không tự chuyển vào / ra Quỹ)."""

    locked: bool


class UnlockAsk(BaseModel):
    """POST .../saving-lock/unlock: xin mở trước hạn (phải gõ lại đúng tên Quỹ)."""

    amount: VND = Field(0, ge=0)
    reason: str = Field(max_length=200)
    confirm_name: str = Field(max_length=60)
    end_lock: bool = False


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
    saving_lock: SavingLock | None = None  # người dùng khóa để dành (không cho lấy tiền ra)

    def locked_on(self, day: date) -> bool:
        """Đang khóa để dành vào ngày `day`: không được lấy tiền ra khỏi Quỹ."""
        return self.saving_lock is not None and day < self.saving_lock.until


# ---------- Quy tắc Quỹ (phần Momchi bổ sung) ----------


class OnIncomeSplit(BaseModel):
    """Khi có tiền về ví: chia theo tỉ lệ vào các Quỹ."""

    type: Literal["on_income_split"] = "on_income_split"
    min_income: VND = 0  # chỉ áp dụng cho khoản thu >= ngưỡng này
    allocations: dict[str, float] = Field(description="fund_id -> tỉ lệ 0..1, tổng <= 1")
    expires_on: date | None = None  # quy tắc tạm thời (VD tăng % dự phòng sau sự cố)
    # Thu nhập không đều: mỗi khoản về, trước hết bù cho Quỹ đủ mức sàn (theo thứ tự khai báo),
    # phần còn lại mới chia theo `allocations`. Tháng ít tiền thì hóa đơn, ăn uống được lo trước,
    # Dự phòng chỉ nhận phần dư. Rỗng = chia % như thường.
    fill_to: dict[str, VND] = Field(
        default_factory=dict,
        description="fund_id -> mức sàn (VND) bù trước khi chia %, theo thứ tự ưu tiên")


class DailyAllowance(BaseModel):
    """Mỗi sáng rút một khoản cố định từ Quỹ chi tiêu về ví (cách persona B đang làm tay)."""

    type: Literal["daily_allowance"] = "daily_allowance"
    from_fund: str
    amount: VND = Field(gt=0)
    expires_on: date | None = None  # VD chế độ tằn tiện tạm thời


class SweepLeftover(BaseModel):
    """Cuối ngày / tuần (tối chủ nhật) / tháng (tối ngày cuối tháng) chuyển phần dư trong ví sang
    một Quỹ để dành (Dự phòng, Sinh lời, Mục tiêu). Người dùng chọn chu kỳ; kế hoạch mới mặc định
    cuối tháng (`planner/sweep_period.py`) vì người dùng không chi đều theo ngày."""

    type: Literal["sweep_leftover"] = "sweep_leftover"
    to_fund: str
    period: Literal["daily", "weekly", "monthly"] = "monthly"
    keep_in_wallet: VND = 0


class SweepSurplus(BaseModel):
    """Có tiền về (≥ `min_income`, VD lương): TRƯỚC khi chia, mỗi Quỹ chi tiêu giữ lại mức cần tới
    lần có tiền kế tiếp (`engine.fund_need`, như độ phủ), phần vượt chuyển sang `to_fund` (Quỹ để
    dành). Quỹ không ước được mức cần thì không gom. Người dùng tự lập qua chat."""

    type: Literal["sweep_surplus"] = "sweep_surplus"
    to_fund: str
    min_income: VND = 0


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
    | SweepSurplus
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
    # Quỹ "dự định" chịu khoản này (override hợp lệ → Quỹ đầu tiên không khóa có danh mục), kể cả
    # khi Quỹ đang trống và không xuất hiện trong `sources`. None = chưa có Quỹ cho khoản này.
    fund_id: str | None = None
    timing: Literal["pay_from_fund", "refill_after", "topup_before"] = "pay_from_fund"
    topup_before: VND = 0
    refill_after: VND = 0
    shortfall: VND = 0  # Quỹ + ví đều không đủ → thanh toán sẽ thất bại → gợi ý "Cần tiền gấp"
    confidence: float = Field(ge=0, le=1)
    needs_confirmation: bool = False  # độ tin cậy thấp (VD "Grab" không rõ đồ ăn hay xe) → hỏi user
    note: str = ""  # câu giải thích ngắn hiển thị cho user


# ---------- Ứng cứu (Cần tiền gấp) ----------


class RescuePayment(BaseModel):
    """Thanh toán gốc (thất bại vì Quỹ + ví không đủ) mà "Cần tiền gấp" lo trọn: khi "Gom & thanh
    toán" thì ghi đúng giao dịch này (id, merchant, mô tả, kênh, danh mục), số tiền = `need`."""

    tx_id: str
    merchant: str
    raw_desc: str = ""
    channel: PaymentChannel = PaymentChannel.CONFIRM
    category: Category | None = None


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
    # Tin soạn sẵn (nhắc nợ, nhờ gia đình) để NGƯỜI DÙNG TỰ GỬI — Momchi không gửi thay.
    message: str = ""
    rule: DailyAllowance | None = None  # frugal_mode: hạn mức ngày tạm thời (có expires_on)
    # Lớp 1: mức tối đa thanh kéo được chỉnh (Quỹ Nhà = phần được ứng, Quỹ thiết yếu = phần dư
    # sau tiền ăn tối thiểu, Quỹ khác = số dư). None = không giới hạn thêm ngoài số dư.
    max_amount: VND | None = None


class RescuePlan(BaseModel):
    """Output của rules/rescue.py (POST /users/{id}/rescue). Mọi số do code tính; LLM chỉ viết
    `question`, `summary` và tin nhắn trong `sources[].message`.

    Tổng nguồn lớp 1 (`kind == "fund"`) + `shortfall` = `need` + phần tiền ăn còn thiếu đến lần có
    tiền kế tiếp (`gap` khi `gap > 0`)."""

    id: str = ""  # dùng cho POST /rescue/{plan_id}/confirm
    need: VND
    reason: str
    is_need: bool = True  # "cần" (hỏng máy) hay "muốn" (du lịch tùy hứng)
    layer: Literal[1, 2]  # 1 = ứng nội bộ đủ; 2 = phải gom thêm từ bên ngoài
    sources: list[RescueSource]
    advances: list[InternalAdvance]
    shortfall: VND = 0  # còn thiếu sau khi tính các nguồn chắc chắn
    checkpoint: date | None = None  # D-3 trước hạn sớm nhất: kiểm tra đã hoàn đủ chưa
    summary: str = ""
    on_date: date | None = None  # ngày lập phương án (đồng hồ demo)
    # cần chi + chi thiết yếu đến lần có tiền kế tiếp − tiền đang có (ví + Quỹ thiết yếu)
    gap: VND = 0
    next_income: date | None = None  # lần có tiền (chắc chắn) kế tiếp dùng để tính khoảng thiếu
    pay_now: bool = False  # lớp 1 đủ trả khoản cần chi ngay khi bấm "Gom & thanh toán"
    question: str = ""  # 1 câu hỏi lại để giảm số tiền cần chi
    risks: list[str] = Field(default_factory=list)  # mô phỏng thấy ngày âm / hoàn không kịp
    # Ứng từ Quỹ Nhà: chia tạm thời cho khoản thu chắc chắn kế tiếp (expires_on = hạn hóa đơn) để
    # Quỹ Nhà đủ tiền hóa đơn sau khi hoàn ứng. Thêm vào quy tắc khi user xác nhận.
    income_split: OnIncomeSplit | None = None
    payment: RescuePayment | None = None  # thanh toán gốc (từ RouteResult.rescue), nếu có
    status: Literal["draft", "confirmed"] = "draft"


class HoldSource(BaseModel):
    """Một nguồn tiền của khoản giữ: lấy từ Quỹ nào (hoặc phần dư ví), bao nhiêu, đã trả về bao
    nhiêu. Phần thừa trả về theo thứ tự ngược lúc lấy (Quỹ "đau" nhất, VD Quỹ Nhà, nhận lại
    trước)."""

    fund_id: str  # WALLET_ID = phần dư sẵn trong ví (không cần trả về đâu)
    amount: VND
    returned: VND = 0


class PlannedSpend(BaseModel):
    """Khoản người dùng DỰ ĐỊNH chi vào một ngày ("note lại, mai mình đi mua dầu gội 300k"): chỉ
    ghi vào Lịch tiền để nhắc, KHÔNG giữ hay trừ tiền. Chat ghi qua tool add_planned."""

    id: str
    date: date
    title: str = Field(min_length=1, max_length=60)
    amount: VND | None = None
    category: Category | None = None
    created: date
    status: Literal["planned", "cancelled"] = "planned"


class GroupContribution(BaseModel):
    """Một lần người thân góp vào Quỹ nhóm tạm (người dùng tự ghi; bản demo không có người khác
    góp thật)."""

    date: date
    amount: VND = Field(gt=0)
    who: str = Field(default="", max_length=40)


class GroupFund(BaseModel):
    """Quỹ nhóm tạm nhờ gia đình / bạn bè góp (Cần tiền gấp → duyệt gợi ý "Quỹ nhóm tạm").

    Tiền trong Quỹ nhóm là tiền người khác góp, CHƯA phải của người dùng: không tính vào tổng
    Quỹ, không chạy quy tắc. Rút về ví thì mới vào ví (`withdrawn`). Số dư = collected − withdrawn.
    """

    id: str
    name: str = Field(min_length=1, max_length=60)
    reason: str = Field(default="", max_length=120)
    target: VND = Field(gt=0)
    due: date | None = None  # mong mọi người góp trước ngày này
    plan_id: str | None = None  # phương án Cần tiền gấp đã sinh ra Quỹ này
    created: date
    message: str = ""  # lời nhờ gia đình Momchi soạn sẵn (người dùng tự gửi)
    contributions: list[GroupContribution] = Field(default_factory=list)
    withdrawn: VND = 0
    status: Literal["active", "closed"] = "active"

    @property
    def collected(self) -> int:
        return sum(c.amount for c in self.contributions)

    @property
    def balance(self) -> int:
        return self.collected - self.withdrawn


class GroupContributeRequest(BaseModel):
    """POST /users/{id}/group-funds/{gid}/contribute."""

    amount: VND = Field(gt=0, le=200_000_000)
    who: str = Field(default="", max_length=40)


class GroupWithdrawRequest(BaseModel):
    """POST /users/{id}/group-funds/{gid}/withdraw. amount None = rút hết."""

    amount: VND | None = Field(default=None, gt=0)


class WalletHold(BaseModel):
    """Tiền đã gom về Ví MoMo cho một khoản sắp chi ("Gom về ví" ở Cần tiền gấp), CHƯA trả cho ai.
    Phần đang giữ (`remaining`) không bị cất sang Quỹ, không bị nạp/ứng/chuyển đi; chỉ dùng
    khi user chọn "Trả bằng tiền đã gom" lúc thanh toán. Dùng ít hơn thì user báo (màn chính hoặc
    chat "chỉ hết 300k") và phần thừa về lại đúng Quỹ đã lấy."""

    id: str
    plan_id: str
    reason: str
    amount: VND  # đã gom và giữ cho khoản này
    used: VND = 0  # đã trả từ khoản giữ
    released: VND = 0  # đã trả phần thừa về Quỹ / thả về ví
    created: date
    sources: list[HoldSource] = Field(default_factory=list)
    status: Literal["active", "closed"] = "active"

    @property
    def remaining(self) -> int:
        return max(0, self.amount - self.used - self.released)


# ---------- Quyền của Momchi ----------


class AutonomyLevel(StrEnum):
    SUGGEST_ONLY = "suggest_only"  # 0 · chỉ gợi ý
    ASK_FIRST = "ask_first"  # 1 · hỏi trước khi làm (mặc định)
    AUTO_NOTIFY = "auto_notify"  # 2 · tự làm việc nhỏ, báo sau, hoàn tác được


ActionType = Literal[
    "daily_allowance", "sweep_leftover", "income_split", "goal_contribution",
    "bill_reserve", "restock_reserve", "payment_routing", "wallet_float", "repay_advance",
]

# Việc chỉ chuyển tiền giữa ví và các Quỹ của chính người dùng, đúng tỉ lệ họ đã duyệt: khi người
# dùng đã chọn "Tự làm, báo sau" cho việc này thì không bị `max_auto_amount` chặn (lương 10tr vẫn tự
# chia). Vẫn hoàn tác được 24 giờ; mặc định vẫn là hỏi trước.
UNCAPPED_AUTO = frozenset({"income_split"})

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
    max_auto_amount: VND = 300_000  # hạn mức mỗi lần tự động (trừ UNCAPPED_AUTO)
    snooze_days: int = 7  # đề xuất bị bỏ qua thì không hỏi lại trong N ngày

    def level_for(self, action: str) -> AutonomyLevel:
        if self.paused:
            return AutonomyLevel.SUGGEST_ONLY
        return self.per_action.get(action, self.default_level)


class MonthFund(BaseModel):
    """Một Quỹ chi tiêu trong tổng kết tháng: ngân sách theo kế hoạch so với chi thật."""

    fund_id: str
    name: str
    budget: VND
    spent: VND
    # saving: Quỹ mua theo chu kỳ đang để dành cho lần mua tới (không phải "dư").
    status: Literal["over", "ok", "under", "saving"]
    note: str | None = None  # một câu theo nhịp chi / lý do vượt (code viết từ số liệu)


class MonthSuggestion(BaseModel):
    """Quỹ vượt ngân sách nhiều tháng liền: đề xuất tăng tỉ lệ khi có tiền về."""

    fund_id: str
    name: str
    current_pct: float
    suggested_pct: float
    months_over: int
    avg_spent: VND
    budget: VND


class PlanEffect(BaseModel):
    """Chạy lại đúng tháng đó với kế hoạch hiện tại (bộ mô phỏng): kế hoạch giúp được gì so với
    chi chung một ví (chi chung thì không có khoản nào được để riêng)."""

    set_aside: VND  # để riêng được vào Dự phòng / Sinh lời / Mục tiêu
    bills_ok: bool  # Quỹ Nhà & Hóa đơn luôn đủ khi tới hạn
    warnings: int  # số ngày ví âm (tiền căng), Momchi báo trước để xoay
    days: int  # số ngày đã chạy lại


class MonthReport(BaseModel):
    """GET /users/{id}/month-report: tổng kết một tháng (code tính, không AI)."""

    month: str  # YYYY-MM
    partial: bool  # tháng đang chạy (chưa hết tháng)
    headline: str = ""  # câu kết luận (code viết từ số liệu)
    fixed_names: list[str] = Field(default_factory=list)
    plan_effect: PlanEffect | None = None
    income: VND
    spent: VND
    fixed_count: int
    fixed_total: VND
    funds: list[MonthFund]
    routed: int  # số lần Momchi trừ đúng Quỹ
    topups: int  # số lần nạp ví đệm
    splits: int  # số lần chia tiền về
    undone: int  # số việc người dùng hoàn tác
    saved: VND  # tiền Momchi chuyển vào Quỹ Mục tiêu / Dự phòng / Tiết kiệm
    suggestions: list[MonthSuggestion]


class MonthSuggestionApply(BaseModel):
    """POST /users/{id}/month-report/suggestion: biến đề xuất thành Lời dặn chờ duyệt."""

    fund_id: str
    percent: float = Field(gt=0, le=90)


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
    # Dữ liệu để hoàn tác / "Đổi Quỹ" (VD payment_routing: tx_id, fund_id, amount, timing…).
    payload: dict = Field(default_factory=dict)


# ---------- Kế hoạch & đề xuất ----------


class FundPlanItem(BaseModel):
    fund: Fund
    reason: str = Field(description="Giải thích bằng tiếng Việt, trích số liệu của chính user")


class IncomeSourceChange(BaseModel):
    """Một nguồn thu định kỳ đổi mức (VD lương 2,5tr → 6tr): số mỗi lần về, trước và sau."""

    source: str
    before: VND
    after: VND
    since: date  # lần đầu nhận theo mức mới


class IncomeChange(BaseModel):
    """Thu nhập/tháng đổi mức hẳn (analyzer/income.py `income_change`): ít nhất một nguồn thu
    định kỳ đã ≥ 2 tháng liền về theo mức mới. Lương tăng thì kế hoạch hỏi lại người dùng muốn
    chi như cũ (phần tăng cất vào Dự phòng) hay chia lại theo mức mới; giảm thì theo mức mới."""

    direction: Literal["up", "down"]
    since: str  # 'YYYY-MM' tháng đầu tiên theo mức mới
    before: VND  # thu nhập TB/tháng các tháng trọn trước `since`
    after: VND  # thu nhập TB/tháng các tháng trọn từ `since`
    sources: list[IncomeSourceChange] = Field(default_factory=list)


# Lương tăng: "save" = chi như cũ, phần tăng cất vào Quỹ Dự phòng; "spend" = chia lại theo mức mới.
IncomeChoice = Literal["save", "spend"]


class IncomeChoiceRecord(BaseModel):
    """Lựa chọn của người dùng cho lần thu nhập đổi mức bắt đầu từ tháng `since`."""

    since: str
    choice: IncomeChoice


class Plan(BaseModel):
    """Output của planner (LLM) — luôn phải qua planner.validator trước khi trả về FE."""

    summary: str
    funds: list[FundPlanItem]
    rules: list[Rule]
    expected_monthly_income: VND
    # Thu nhập đổi mức (lương tăng/giảm): FE hiện câu hỏi / câu báo. `income_choice` là cách kế
    # hoạch này đang theo (lương tăng mà chưa chọn thì "save").
    income_change: IncomeChange | None = None
    income_choice: IncomeChoice | None = None
    # Người dùng đã trả lời câu hỏi lương tăng chưa (False = Momchi đang tạm theo "save").
    income_choice_confirmed: bool = False


class ProposalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"  # Momchi tự đóng vì không còn cần (VD đã đủ tiền / hóa đơn đã trả)


class Proposal(BaseModel):
    """Một "Lời dặn" của Momchi — chỉ áp dụng khi user duyệt.

    Mỗi đề xuất có 3 phần: làm gì (`kind` + `payload`) · vì sao (`reason`) · nếu không làm thì sao.
    """

    id: str
    kind: Literal[
        "create_fund", "update_fund", "add_rule", "update_rule", "remove_rule",
        "transfer", "rescue", "routing_confirm", "raise_autonomy", "restock_reminder",
        "record_income", "release_hold",
    ]
    payload: dict
    reason: str
    if_not: str = ""
    status: ProposalStatus = ProposalStatus.PENDING
    created_on: date | None = None  # ngày tạo theo đồng hồ demo (Lời dặn từ chat)
    # Ngày user duyệt / bỏ qua theo đồng hồ demo. Bị bỏ qua thì không hỏi lại trong
    # `AutonomySettings.snooze_days` ngày tính từ ngày này.
    decided_on: date | None = None


# ---------- Hợp đồng API: response models ----------


class IncomeForecast(BaseModel):
    """Một khoản thu dự kiến trong 30 ngày tới."""

    date: date
    amount: VND
    certainty: float = Field(ge=0, le=1, description="1.0 = thu nhập đều; < 1 = không chắc")
    source: str = ""  # VD "Mẹ", "Gia sư bé Na"


class RecurringPayment(BaseModel):
    """Khoản chi cố định lặp hằng tháng (trọ, điện, gói đăng ký…)."""

    merchant: str
    amount: VND  # số tiền điển hình (trung vị các lần gần nhất)
    day_of_month: int = Field(ge=1, le=31)
    category: Category


class Receivable(BaseModel):
    """Khoản bạn bè còn nợ người dùng (trả hộ nhóm, chưa trả lại đủ)."""

    who: str
    amount: VND
    since: date
    note: str = ""


class Insight(BaseModel):
    """Nhận xét dạng dữ liệu. Câu chữ do FE/LLM viết từ `data`, không bịa thêm số."""

    kind: str  # VD "income_variable", "weekly_lump", "restock_cycle", "unexpected_total"
    data: dict


class Analysis(BaseModel):
    """Output của analyzer cho màn "Momchi hiểu bạn" (GET /users/{id}/analysis)."""

    income_by_month: dict[str, VND] = Field(
        description="'YYYY-MM' -> tổng thu (không gồm tiền bạn bè trả lại)"
    )
    income_type: Literal["regular", "variable"]
    upcoming_income: list[IncomeForecast]
    recurring: list[RecurringPayment]
    spending_by_category: dict[str, dict[Category, VND]] = Field(
        description="'YYYY-MM' -> danh mục -> tổng chi"
    )
    rhythms: list[SpendingRhythm]
    restock_cycles: list[RestockCycle]
    unexpected: list[Transaction]
    receivables: list[Receivable]
    insights: list[Insight]
    complete_months: list[str] = Field(
        default_factory=list,
        description="'YYYY-MM' đã kết thúc VÀ nằm trọn trong khoảng có dữ liệu (cho trung bình)",
    )
    income_change: IncomeChange | None = None


SimEventKind = Literal[
    "income", "income_split", "payment", "daily_allowance", "sweep_leftover", "bill_reserve",
    "goal_contribution", "restock_reserve", "wallet_float", "repay_advance", "low_balance",
    "shortfall",  # ví âm: ngoài đời Momchi gợi ý "Cần tiền gấp"
]


class SimEvent(BaseModel):
    date: date
    kind: SimEventKind
    fund_id: str  # WALLET_ID nếu là ví
    amount: VND
    note: str = ""


class SimulationResult(BaseModel):
    """Output của simulator (POST /users/{id}/simulate).

    `balances[fund_id][i]` là số dư cuối ngày `days[i]`; luôn có khóa WALLET_ID.
    `coverage` là độ phủ cuối kỳ theo nhịp chi thật; không có nhu cầu thì ghi 10.0
    (coverage() trả inf, JSON không có inf).
    """

    days: list[date]
    balances: dict[str, list[VND]]
    events: list[SimEvent]
    # Quy tắc chỉ CHUYỂN tiền giữa các Quỹ, không tạo ra tiền và không bỏ qua khoản chi:
    # chạy lại đúng các khoản chi cũ thì plan_end_balance == baseline_end_balance (+ lãi Sinh lời
    # nếu có). Lợi ích của kế hoạch thể hiện ở `set_aside`, hóa đơn luôn đủ, và các sự kiện.
    baseline_end_balance: VND  # tổng tiền cuối kỳ nếu chi như cũ, không có quy tắc
    plan_end_balance: VND  # tổng tiền cuối kỳ nếu áp dụng kế hoạch
    set_aside: VND = 0  # tiền đã để riêng vào Quỹ Dự phòng / Sinh lời / Mục tiêu trong kỳ
    coverage: dict[str, float]


# ---------- Chia hóa đơn theo từng món (spec chia hóa đơn) ----------

RECEIPT_ITEM_NAME_MAX = 60
RECEIPT_ITEMS_MAX = 60


class ReceiptItem(BaseModel):
    """Một dòng hàng đọc từ hóa đơn (POST /receipt/items) hoặc user gửi lên để xem trước."""

    name: str = Field(min_length=1, max_length=RECEIPT_ITEM_NAME_MAX)
    amount: VND = Field(gt=0, le=1_000_000_000)
    category: Category


class FundMove(BaseModel):
    """Chuyển tiền nội bộ giữa hai Quỹ (cùng dạng `payload.moves` của Nhật ký, undo đọc được)."""

    from_fund: str
    to_fund: str
    amount: VND = Field(gt=0)


class ReceiptSplitRecord(BaseModel):
    """Khoản thanh toán đã chia theo hóa đơn (để Lịch sử hiện "Đã chia theo hóa đơn" và chặn chia
    hai lần). Hoàn tác việc chia trong Nhật ký thì bỏ bản ghi này."""

    tx_id: str
    action_id: str
    on: date
    merchant: str | None = None
    moves: list[FundMove] = Field(default_factory=list)


class UserState(BaseModel):
    """Trạng thái hiện tại của một người dùng demo (GET /users/{id}/state)."""

    user_id: str
    today: date
    funds: list[Fund]
    wallet_balance: VND = 0  # số dư ví MoMo (WALLET_ID), cần cho ví đệm và routing
    rules: list[Rule]
    advances: list[InternalAdvance] = Field(default_factory=list)
    autonomy: AutonomySettings = Field(default_factory=AutonomySettings)
    overrides: list[RoutingOverride] = Field(default_factory=list)
    plan_approved: bool = False
    # Thu nhập dự kiến/tháng của kế hoạch đã duyệt (planner tính); 0 = chưa biết. Validator dùng
    # khi duyệt quy tắc mới qua Lời dặn (VD hạn mức ngày tạm thời).
    expected_monthly_income: VND = 0
    # Phương án "Cần tiền gấp" đã lập trong phiên (nháp gần nhất + đã xác nhận), để confirm theo id.
    rescue_plans: list[RescuePlan] = Field(default_factory=list)
    # Tài khoản thật (ngày thật): ngày cuối engine đã chạy trọn khi bù ngày (spec accounts §2.6).
    last_run: date | None = None
    # Khoản thanh toán đã chia theo hóa đơn (POST /receipt/split có tx_id).
    receipt_splits: list[ReceiptSplitRecord] = Field(default_factory=list)
    # Phiên chat hiện tại ("Cuộc trò chuyện mới"); None = phiên đầu / cũ (tin chưa có `session`).
    chat_session: str | None = None
    # Tiền đã gom về ví cho khoản sắp chi (Cần tiền gấp → "Gom về ví"), chưa trả cho ai.
    holds: list[WalletHold] = Field(default_factory=list)
    # Khoản dự định chi (chỉ để nhắc trên Lịch tiền, không giữ tiền).
    planned: list[PlannedSpend] = Field(default_factory=list)
    # Quỹ nhóm tạm nhờ gia đình góp (ngoài tổng Quỹ của người dùng tới khi rút về ví).
    group_funds: list[GroupFund] = Field(default_factory=list)
    # Câu trả lời lần lương tăng gần nhất (POST /plan `income_choice`); khác `since` thì hỏi lại.
    income_choice: IncomeChoiceRecord | None = None

    @property
    def held(self) -> int:
        """Phần ví đang giữ cho các khoản sắp chi: không ai được tự động dùng."""
        return sum(h.remaining for h in self.holds if h.status == "active")

    @property
    def free_wallet(self) -> int:
        """Số dư ví trừ phần đang giữ: phần Momchi và các quy tắc được dùng."""
        return self.wallet_balance - self.held


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str
    proposals: list[Proposal] = Field(default_factory=list)  # Lời dặn mới tạo trong lượt này
    at: datetime | None = None
    # Phiên chat chứa tin này; None = phiên đầu / tin ghi trước khi có phiên (id "legacy" ở API).
    session: str | None = None


class ChatSessionInfo(BaseModel):
    """Một cuộc trò chuyện trong GET /users/{id}/chat/sessions."""

    id: str  # "legacy" = phiên đầu (tin chưa gắn phiên)
    title: str
    started_at: datetime | None = None
    last_at: datetime | None = None
    count: int
    current: bool = False


class ChatSessionCreated(BaseModel):
    session: str
    sessions: list[ChatSessionInfo]


class ChatSessionSwitch(BaseModel):
    session: str = Field(min_length=1, max_length=64)


# ---------- Hợp đồng API: request bodies ----------


class PlanRequest(BaseModel):
    goal: str | None = Field(default=None, max_length=300)  # VD "Mình muốn để dành đi Đà Lạt"
    income_choice: IncomeChoice | None = None  # trả lời câu hỏi lương tăng; lưu vào state


class PlanApproveRequest(BaseModel):
    """POST /users/{id}/plan/approve: kế hoạch user đã giữ/sửa + mức tự động chọn ở bước duyệt.
    `balance` trong `plan.funds` bị bỏ qua: backend tự chia tiền trong ví theo kế hoạch."""

    plan: Plan
    autonomy: AutonomySettings | None = None


class SplitPreview(BaseModel):
    """POST /users/{id}/plan/split-preview: tiền trong ví sẽ chia vào các Quỹ nếu duyệt kế hoạch
    này (cùng code với lúc duyệt). `moves` có mọi Quỹ trong kế hoạch (0 được); `notes` chỉ có
    câu giải thích cho Quỹ cần (VD hóa đơn lấy từ khoản về sau)."""

    wallet_before: VND
    moves: dict[str, VND]
    wallet_after: VND
    notes: dict[str, str] = Field(default_factory=dict)


class SimulateRequest(BaseModel):
    plan: Plan | None = None  # None = dùng kế hoạch hiện tại / kế hoạch đề xuất


class RescueRequest(BaseModel):
    amount: VND = Field(gt=0)
    reason: str
    is_need: bool = True
    # Không đặt tên `date`: field có default sẽ che kiểu `date` trong class body.
    on_date: date | None = None  # None = "hôm nay" của UserState
    # Demo: nạp trạng thái mẫu ngay trước sự cố (fixtures/<persona>/state-rescue.json) vào phiên,
    # "hôm nay" = rescue_scenario.date, rồi mới lập phương án.
    scenario: bool = False
    # Gợi ý từ một thanh toán thất bại: `amount` = toàn bộ hóa đơn, ghi đúng giao dịch này khi trả.
    payment: RescuePayment | None = None


class RescueConfirmRequest(BaseModel):
    adjustments: dict[str, VND] = Field(
        default_factory=dict, description="fund_id -> số tiền user chỉnh bằng thanh kéo"
    )
    # "pay": gom rồi trả luôn (phương án có `payment` = thanh toán quét mã bị thiếu tiền).
    # "hold": gom về Ví MoMo, giữ cho khoản sắp chi (chưa biết trả cho ai). None = "pay" nếu
    # phương án có `payment`, ngược lại "pay" như cũ (tương thích API cũ; giao diện gửi "hold").
    mode: Literal["pay", "hold"] | None = None


class RescueConfirmPlanRequest(RescueConfirmRequest):
    """POST /users/{id}/rescue/confirm: phương án (chỉ dùng `plan.id` để tìm bản đã lưu, không tin
    số liệu client gửi) + chỉnh của user."""

    plan: RescuePlan


class ChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ProposalDecision(BaseModel):
    """Body (tùy chọn) của POST /proposals/{pid}/approve.

    - `routing_confirm`: `fund_id` = Quỹ user chọn (mặc định Quỹ đầu tiên trong `candidates`),
      `remember` = "☑ Lần sau cũng vậy" (bật sẵn) → lưu RoutingOverride.
    - `transfer` có `from_fund` trống (VD Quỹ Nhà còn thiếu): `fund_id` = Quỹ chuyển tiền đi.
    """

    fund_id: str | None = None
    remember: bool = True


# Độ dài tối đa của merchant / mô tả do client gửi (chuỗi này đi vào prompt LLM).
MERCHANT_MAX = 60
RAW_DESC_MAX = 200


class SimulatePaymentRequest(BaseModel):
    """POST /users/{id}/simulate-payment: giả lập một khoản thanh toán để demo
    (VD "Thử đặt GrabFood 85k"). Ngày = "hôm nay" của UserState, id do backend sinh."""

    merchant: str = Field(min_length=1, max_length=MERCHANT_MAX)
    raw_desc: str = Field("", max_length=RAW_DESC_MAX)
    amount: VND = Field(gt=0)
    channel: PaymentChannel = PaymentChannel.LINKED
    # Quỹ user tự chọn làm nguồn tiền (VD chuyển tiền sau chốt chặn); None = Momchi trừ đúng Quỹ.
    fund_id: str | None = None
    # Trả bằng tiền đã gom (WalletHold.id). Thiếu thì phần còn lại đi như thanh toán thường.
    hold_id: str | None = None


class HoldSettleRequest(BaseModel):
    """POST /users/{id}/holds/{hid}/settle: khoản này thực tế hết bao nhiêu (`spent`, tổng cả phần
    đã trả qua app). None = không dùng nữa, trả hết phần đang giữ về Quỹ."""

    spent: VND | None = Field(default=None, ge=0)


class HoldSettleResult(BaseModel):
    state: UserState
    action: ActionLog | None = None
    released: VND  # số vừa trả về Quỹ / thả về ví
    kept: VND  # số còn giữ (chưa trả qua app)
    message: str


class TransferCheckRequest(BaseModel):
    """POST /users/{id}/transfer-check: chấm dấu hiệu trước khoản chuyển tiền (không đổi state)."""

    recipient: str = Field(min_length=1, max_length=80)
    amount: VND = Field(gt=0)
    fund_id: str | None = None  # Quỹ định lấy tiền; None = ví


# --- Chuyển quỹ (người dùng tự chuyển giữa Quỹ / ví) ---


class FundTransferRequest(BaseModel):
    """POST /users/{id}/funds/transfer: `from_fund` / `to_fund` là id Quỹ hoặc WALLET_ID ("vi")."""

    from_fund: str
    to_fund: str
    amount: VND = Field(gt=0)
    note: str | None = Field(default=None, max_length=60)


class FundTransferResult(BaseModel):
    state: UserState
    action: ActionLog


class TransferSignal(BaseModel):
    kind: Literal["reported", "new_recipient", "unusual_amount", "protected_fund", "plan_short"]
    text: str


class TransferCheck(BaseModel):
    """`caution` khi có từ 2 dấu hiệu: thẻ nhắc + `checklist`. Momchi không chặn, user quyết."""

    level: Literal["ok", "caution"]
    signals: list[TransferSignal] = Field(default_factory=list)
    checklist: list[str] = Field(default_factory=list)
    message: str
    # Đã từng chuyển cho người này và người này chưa bị báo cáo: thiếu tiền thì Momchi gom từ Quỹ
    # khác rồi chuyển luôn. False thì vẫn gom được, nhưng hiện cảnh báo trước.
    trusted: bool = False


class ClockRequest(BaseModel):
    """POST /users/{id}/clock: đổi "hôm nay" của demo (VD sang ngày rescue_scenario.date)."""

    date: date


# ---------- Hợp đồng API: payment routing ----------


class RouteResult(BaseModel):
    """Kết quả POST /users/{id}/route và /simulate-payment (spec payment-routing).

    `status`:
    - applied: thanh toán xong. Momchi đã trừ đúng Quỹ (mức "tự làm, báo sau") → `action`; hoặc
      không có Quỹ nào chịu nên ví trả (không có `action`).
    - pending: thanh toán xong bằng ví; việc chuyển tiền từ Quỹ về ví chờ duyệt → `proposals`.
    - failed: thanh toán thất bại, không tiền nào di chuyển. `rescue` có giá trị khi Quỹ + ví đều
      không đủ (gợi ý "Cần tiền gấp"); không có thì là do ví thiếu mà Momchi chưa được nạp từ Quỹ.
    """

    status: Literal["applied", "pending", "failed"]
    decision: RoutingDecision
    transaction: Transaction | None = None  # giao dịch đã ghi (None khi thất bại)
    action: ActionLog | None = None
    proposals: list[Proposal] = Field(default_factory=list)
    rescue: RescueRequest | None = None  # điền sẵn cho màn "Cần tiền gấp"
    message: str = ""  # câu ngắn cho user, giọng Momchi
    state: UserState
    # Tự ghi khoản thu (POST /transactions): các việc quy tắc khi có tiền về đã làm (có thể nhiều).
    actions: list[ActionLog] = Field(default_factory=list)


# ---------- Hợp đồng API: chia hóa đơn ----------


class ReceiptSplitGroup(BaseModel):
    """Một nhóm món tính vào cùng một Quỹ. `fund_id` None = chưa có Quỹ nào phù hợp."""

    fund_id: str | None
    amount: VND
    item_indexes: list[int]  # vị trí món trong `items` của request


class ReceiptSplitPreviewRequest(BaseModel):
    tx_id: str | None = None  # None = trả tiền mặt (chỉ ghi, không chuyển tiền)
    items: list[ReceiptItem] = Field(min_length=1, max_length=RECEIPT_ITEMS_MAX)


class ReceiptSplitPreview(BaseModel):
    """POST /users/{id}/receipt/split-preview: Momchi gợi ý Quỹ cho từng món, không đổi state."""

    groups: list[ReceiptSplitGroup]
    paid_from: str | None  # Quỹ đã trả khoản thanh toán (None khi trả tiền mặt)
    moves: list[FundMove]  # các Quỹ khác "trả lại" paid_from phần của mình (đã giới hạn số dư)
    warnings: list[str] = Field(default_factory=list)


class ReceiptSplitItem(BaseModel):
    name: str = Field(min_length=1, max_length=RECEIPT_ITEM_NAME_MAX)
    amount: VND = Field(gt=0, le=1_000_000_000)
    fund_id: str
    category: Category | None = None  # danh mục AI đọc; None = theo Quỹ


class ReceiptSplitRequest(BaseModel):
    tx_id: str | None = None  # None = trả tiền mặt: ghi mỗi Quỹ một khoản tiền mặt
    merchant: str | None = Field(default=None, max_length=MERCHANT_MAX)
    items: list[ReceiptSplitItem] = Field(min_length=1, max_length=RECEIPT_ITEMS_MAX)


class ReceiptSplitResult(BaseModel):
    """POST /users/{id}/receipt/split.
    - có `tx_id`: `moves` đã làm, một `action` trong Nhật ký (hoàn tác được 24 giờ);
    - tiền mặt: `transactions` = các khoản tiền mặt đã ghi (mỗi Quỹ một khoản), không chuyển tiền.
    """

    status: Literal["applied"] = "applied"
    moves: list[FundMove] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    action: ActionLog | None = None
    transactions: list[Transaction] = Field(default_factory=list)
    message: str
    state: UserState


# ---------- Hợp đồng API: rule engine (POST /users/{id}/tick) ----------


class TickRequest(BaseModel):
    """Chạy rule engine cho "hôm nay": `morning` (ví đệm, hạn mức ngày, nhắc đồ dùng), `evening`
    (giữ tiền hóa đơn, góp Mục tiêu / Đồ dùng, quét phần dư) hoặc `all` (cả hai)."""

    phase: Literal["morning", "evening", "all"] = "all"


class TickResult(BaseModel):
    """Việc Momchi vừa làm (`actions`) và Lời dặn mới (`proposals`) trong lượt chạy; chạy lại cùng
    ngày không làm lại việc đã làm."""

    state: UserState
    actions: list[ActionLog] = Field(default_factory=list)
    proposals: list[Proposal] = Field(default_factory=list)
    events: list[SimEvent] = Field(default_factory=list)


# ---------- Hợp đồng API: Cần tiền gấp (POST /users/{id}/rescue/confirm) ----------


class RescueConfirmResult(BaseModel):
    """Kết quả "Gom & thanh toán": lớp 1 đã thực hiện (`action`, `transaction` nếu đã trả khoản cần
    chi) + Lời dặn cho các nguồn lớp 2 (`proposals`, user tự quyết / tự gửi tin)."""

    state: UserState
    plan: RescuePlan  # bản đã xác nhận (sau chỉnh của user)
    action: ActionLog | None = None
    proposals: list[Proposal] = Field(default_factory=list)
    transaction: Transaction | None = None
    message: str = ""  # câu kết ấm áp (Peak-End): "Xong rồi! Quỹ Nhà sẽ đủ lại vào ngày 2/11"


# ---------- Hồ sơ tự tạo & tài khoản (spec accounts) ----------

# Khoản đăng ký hồ sơ tự tạo chọn được; thứ tự cố định (bit trong mã hồ sơ, xem store/synth.py).
SUBSCRIPTION_KEYS = ("netflix", "spotify", "youtube", "icloud", "gym", "internet")

IncomeKind = Literal["fixed", "variable", "lump"]


CUSTOM_SUB_CATEGORIES = ("dang_ky", "hoa_don", "hoc_tap", "suc_khoe", "khac")
MAX_CUSTOM_SUBSCRIPTIONS = 10

# Câu hỏi thêm sau form tạo hồ sơ (tài khoản thật), mọi câu bỏ qua được (mặc định = chưa trả lời).
SpendFocus = Literal["an_uong", "di_chuyen", "mua_sam", "giai_tri"]
Commute = Literal["own", "ride", "public"]  # xe riêng / Grab-Be-Xanh SM / xe buýt, đi bộ
RunsShort = Literal["often", "sometimes", "rarely"]  # hết tiền trước kỳ thu nhập tới
SurpriseKind = Literal["xe", "suc_khoe", "thiet_bi", "khac"]
GoalKind = Literal["du_lich", "cong_nghe", "hoc", "khac"]
MAX_SPEND_FOCUS = 2
GOAL_TEXT_MAX = 40

# Câu hỏi nhóm (tài khoản thật, tùy chọn): chọn tỉ lệ chi và gợi ý mức chi mỗi ngày theo số liệu
# KSMS 2024 (app/benchmarks.py, docs/proposal/04-cohort-prior-and-blending.md).
Region = Literal["ha_noi", "tp_hcm", "thanh_thi", "nong_thon"]
AgeBand = Literal["duoi_23", "23_30", "31_45", "tren_45"]
Occupation = Literal["sinh_vien", "van_phong", "cong_nhan", "tu_do", "kinh_doanh", "khac"]


class CustomSubscription(BaseModel):
    """Khoản trả hằng tháng người dùng tự thêm (ngoài danh sách có sẵn), VD "Học tiếng Anh"."""

    name: str = Field(min_length=1, max_length=40)
    amount: int = Field(ge=1_000, le=50_000_000)
    day: int = Field(1, ge=1, le=28, description="Ngày trả trong tháng")
    category: Literal["dang_ky", "hoa_don", "hoc_tap", "suc_khoe", "khac"] = "dang_ky"

    @model_validator(mode="after")
    def _normalize(self) -> "CustomSubscription":
        self.name = " ".join(self.name.split())
        if not self.name:
            raise ValueError("Tên khoản trả hằng tháng đang để trống")
        self.amount = self.amount // 1000 * 1000
        return self


ExtraIncomeKind = Literal["gia_dinh", "lam_them", "cho_thue", "khac"]
MAX_EXTRA_INCOMES = 3
EXTRA_INCOME_LABEL_MAX = 30
# Tên hiển thị của nguồn thu thêm (frontend dùng cùng tên). "khac": nhãn người dùng gõ, nếu có.
EXTRA_INCOME_NAMES: dict[str, str] = {"gia_dinh": "Bố mẹ gửi", "lam_them": "Làm thêm",
                                      "cho_thue": "Cho thuê", "khac": "Khoản khác"}


class ExtraIncome(BaseModel):
    """Nguồn thu hằng tháng ngoài nguồn chính (VD bố mẹ gửi 2tr ngày 1): chuyển khoản về đều
    đúng ngày `day` mỗi tháng. Nguồn chính vẫn là monthly_income / income_day / income_kind."""

    kind: ExtraIncomeKind
    label: str | None = Field(None, max_length=EXTRA_INCOME_LABEL_MAX)
    amount: int = Field(ge=100_000, le=100_000_000)
    day: int = Field(ge=1, le=28, description="Ngày nhận trong tháng")

    @model_validator(mode="before")
    @classmethod
    def _clean_label(cls, data: object) -> object:
        """Gọn nhãn TRƯỚC khi kiểm độ dài: gộp khoảng trắng, rỗng → None; nhãn chỉ có nghĩa với
        "Khoản khác" nên loại khác bỏ luôn (không báo lỗi vì nhãn thừa)."""
        if isinstance(data, dict) and "label" in data:
            label = data["label"]
            data = dict(data)
            if data.get("kind") != "khac":
                data["label"] = None
            elif isinstance(label, str):
                data["label"] = " ".join(label.split()) or None
        return data

    @model_validator(mode="after")
    def _normalize(self) -> "ExtraIncome":
        self.amount = self.amount // 1000 * 1000
        return self

    @property
    def display_name(self) -> str:
        if self.kind == "khac" and self.label:
            return self.label
        return EXTRA_INCOME_NAMES[self.kind]


class ProfileSpec(BaseModel):
    """Câu trả lời khi tự tạo hồ sơ (POST /api/profiles, PUT /auth/me/profile). Tiền VND, làm tròn
    tới nghìn."""

    income_kind: IncomeKind = "fixed"
    monthly_income: int = Field(10_000_000, ge=1_000_000, le=200_000_000)
    income_day: int = Field(5, ge=1, le=28, description="Ngày lương/tiền nhà gửi (fixed/variable)")
    # Thu nhập thất thường / dồn cục: khoảng "từ … đến …" mỗi tháng (góp ý người dùng thử
    # 12/12/2026). Có khoảng thì monthly_income = trung bình hai đầu; lương cố định thì bỏ qua.
    income_min: int | None = Field(None, ge=0, le=200_000_000)
    income_max: int | None = Field(None, ge=0, le=200_000_000)
    rent: int = Field(3_000_000, ge=0, le=100_000_000)
    rent_day: int = Field(5, ge=1, le=28)
    daily_spend: int = Field(120_000, ge=20_000, le=2_000_000)
    subscriptions: list[str] = Field(default_factory=lambda: ["netflix"])
    custom_subscriptions: list[CustomSubscription] = Field(
        default_factory=list, max_length=MAX_CUSTOM_SUBSCRIPTIONS)
    # Nguồn thu hằng tháng thêm (ngoài nguồn chính). Tổng thu = monthly_income + tổng các khoản.
    extra_incomes: list[ExtraIncome] = Field(default_factory=list, max_length=MAX_EXTRA_INCOMES)
    cooks: bool = False
    balance: int = Field(3_000_000, ge=0, le=500_000_000, description="Tiền đang có (ở ví)")
    seed: int = Field(0, ge=0, le=999_999)
    # Câu hỏi thêm (chỉ tài khoản thật dùng; mã hồ sơ khách u_… không chứa, xem synth).
    spend_focus: list[SpendFocus] = Field(default_factory=list, max_length=MAX_SPEND_FOCUS)
    commute: Commute | None = None
    runs_short: RunsShort | None = None
    surprise_kind: SurpriseKind | None = None
    surprise_amount: int = Field(0, ge=0, le=100_000_000)
    goal_kind: GoalKind | None = None
    goal_text: str | None = Field(None, max_length=GOAL_TEXT_MAX)
    goal_amount: int = Field(0, ge=0, le=500_000_000)
    goal_months: int = Field(0, ge=0, le=36)
    # Câu hỏi nhóm (chỉ tài khoản thật dùng; mã hồ sơ khách u_… không chứa, như câu hỏi thêm).
    region: Region | None = None
    age_band: AgeBand | None = None
    occupation: Occupation | None = None

    @property
    def income_range(self) -> tuple[int, int] | None:
        """(ít nhất, nhiều nhất) mỗi tháng nếu người dùng khai khoảng, None nếu không."""
        if self.income_min is None or self.income_max is None:
            return None
        return self.income_min, self.income_max

    @property
    def has_cohort(self) -> bool:
        """Đã trả lời ít nhất một câu nhóm: nền ước tính dùng tỉ lệ chi theo nhóm."""
        return any((self.region, self.age_band, self.occupation))

    @model_validator(mode="after")
    def _normalize(self) -> "ProfileSpec":
        unknown = [s for s in self.subscriptions if s not in SUBSCRIPTION_KEYS]
        if unknown:
            raise ValueError(f"Không có khoản đăng ký: {', '.join(unknown)}")
        for name in ("monthly_income", "rent", "daily_spend", "balance", "surprise_amount",
                     "goal_amount"):
            setattr(self, name, getattr(self, name) // 1000 * 1000)
        if self.income_kind == "fixed" or self.income_min is None or self.income_max is None:
            self.income_min = self.income_max = None
        else:
            self.income_min = self.income_min // 1000 * 1000
            self.income_max = self.income_max // 1000 * 1000
            if self.income_min > self.income_max:
                raise ValueError("Thu nhập ít nhất cần nhỏ hơn hoặc bằng thu nhập nhiều nhất")
            mid = (self.income_min + self.income_max) // 2 // 1000 * 1000
            if mid < 1_000_000:
                raise ValueError("Thu nhập trung bình mỗi tháng cần từ 1.000.000 đ")
            self.monthly_income = mid
        self.subscriptions = [k for k in SUBSCRIPTION_KEYS if k in self.subscriptions]
        self.spend_focus = list(dict.fromkeys(self.spend_focus))
        if self.surprise_amount and self.surprise_kind is None:
            raise ValueError("Có số tiền khoản bất ngờ thì cần chọn loại khoản")
        if self.goal_amount and self.goal_kind is None:
            raise ValueError("Có số tiền mục tiêu thì cần chọn mục tiêu")
        if self.goal_text is not None:
            self.goal_text = " ".join(self.goal_text.split()) or None
        return self


class CohortQuery(BaseModel):
    """POST /benchmarks/suggest: gợi ý mức chi mỗi ngày theo nhóm người giống bạn. Tiền VND."""

    monthly_income: int = Field(ge=0, le=500_000_000, description="Tổng thu mỗi tháng")
    rent: int = Field(0, ge=0, le=100_000_000)
    fixed_monthly: int = Field(0, ge=0, le=100_000_000, description="Khoản trả hằng tháng khác")
    region: Region | None = None
    age_band: AgeBand | None = None
    occupation: Occupation | None = None


class CohortPrior(BaseModel):
    """Ước tính ban đầu theo nhóm (app/benchmarks.py). `weights`: % chi mỗi ngày theo 4 danh mục,
    tổng đúng 100. `basis`: "official" nếu chỉ dùng số Cục Thống kê, "mixed" nếu có hệ số giả định
    (nghề, tuổi)."""

    daily_spend: int  # gợi ý cho bạn (đã chặn theo tiền nhà, khoản cố định)
    cohort_daily: int  # mức của nhóm người giống bạn, chưa chặn
    capped: bool  # daily_spend khác cohort_daily (bị chặn trên hoặc nâng lên mức sàn)
    weights: dict[str, int]
    income_group: int = Field(ge=1, le=5, description="Nhóm thu nhập KSMS gần nhất")
    area: Literal["thanh_thi", "nong_thon", "ca_nuoc"]
    basis: Literal["official", "mixed"]
    source: str


class Account(BaseModel):
    """Tài khoản thật (lưu lâu dài, không TTL). Không bao giờ trả ra API (có password_hash)."""

    username: str  # đã chuẩn hóa chữ thường
    display_name: str = Field(min_length=1, max_length=40)
    password_hash: str  # scrypt$<n>$<r>$<p>$<salt_b64>$<hash_b64>
    created_at: datetime
    profile: ProfileSpec | None = None
    history_end: date | None = None  # ngày cuối của lịch sử giả lập (hôm trước ngày trả lời)
    # Lịch sử nhập từ Quản lý chi tiêu (QLTC) của MoMo (store/qltc.py). Có thì đây là lịch sử của
    # tài khoản (hiện ở màn Giao dịch), thay cho nền ước tính từ câu trả lời; "Bắt đầu lại" giữ nó.
    imported_history: list[Transaction] = Field(default_factory=list)
    failed_logins: int = 0
    locked_until: datetime | None = None


class AuthSession(BaseModel):
    """Phiên đăng nhập. Store chỉ lưu sha256(token), không lưu token."""

    token_hash: str
    username: str
    created_at: datetime
    expires_at: datetime


class AccountView(BaseModel):
    """Thông tin tài khoản trả cho frontend (GET /auth/me…). `user_id` dùng cho /users/{id}:
    "acct:<username>" (tài khoản thật) hoặc persona (tài khoản demo)."""

    username: str
    display_name: str
    kind: Literal["real", "demo"]
    persona: str | None = None
    has_profile: bool = False
    user_id: str


class AuthResult(BaseModel):
    token: str
    account: AccountView


class SignupRequest(BaseModel):
    username: str
    password: str
    display_name: str | None = None


class LoginRequest(BaseModel):
    username: str
    password: str


# Khoản "đếm lại tiền mặt cho khớp": không phải một lần chi / thu thật → analyzer bỏ qua.
CASH_ADJUST_MERCHANT = "Điều chỉnh sau khi đếm"


class ManualTransaction(BaseModel):
    """POST /users/{id}/transactions: người dùng tự ghi một khoản chi / thu thật hôm nay."""

    direction: Direction
    amount: VND = Field(gt=0, le=1_000_000_000)
    merchant: str = Field(min_length=1, max_length=60)
    note: str = Field("", max_length=120)
    category: Category | None = None
    fund_id: str | None = None  # chỉ cho khoản chi: Quỹ người dùng chọn (None = Momchi tự chọn)
    cash: bool = False  # tiền mặt: chỉ ghi để theo dõi, không đổi ví / Quỹ (cả chi lẫn thu)
    adjust: bool = False  # chỉ với cash: khoản đếm lại cho khớp (không tính vào phân tích)


# ---------- Nhà Mình: nhóm gia đình lưu trên backend ----------

FamilyRole = Literal["owner", "parent", "child"]


class FamilyMember(BaseModel):
    """Một tài khoản đã tham gia Nhà Mình của người khác bằng mã mời (chủ nhà không nằm ở đây)."""

    user_id: str
    role: Literal["parent", "child"]
    child_id: str | None = None  # vai con: con nào trong `data.children`
    name: str
    joined_at: datetime


class FamilyRecord(BaseModel):
    """Nhà Mình của một chủ nhà (ba/mẹ tạo đầu tiên). `data` là nguyên JSON FamilyState của frontend
    (logic Nhà Mình chạy ở frontend, frontend/src/lib/family.ts); backend lo mã mời, thành viên,
    chống ghi đè (version tăng mỗi lần ghi) và kiểm sổ tiền từng con (app/family_ledger.py)."""

    owner: str
    version: int = 0
    data: dict[str, Any] = Field(default_factory=dict)
    parent_code: str  # mã mời ba/mẹ thứ hai cùng quản lý
    child_codes: dict[str, str] = Field(default_factory=dict)  # child_id → mã của con
    members: list[FamilyMember] = Field(default_factory=list)


class FamilyMemberView(BaseModel):
    id: str  # mã thành viên (băm user_id, không lộ user_id) cho POST …/family/remove
    name: str
    role: FamilyRole
    child_id: str | None = None
    is_me: bool = False


class FamilyView(BaseModel):
    """GET/PUT /users/{id}/family: Nhà Mình mà user đang ở (của mình, hoặc nhà đã tham gia)."""

    role: FamilyRole
    owner_name: str
    child_id: str | None = None
    data: dict[str, Any] | None = None  # None: chưa có gì (chủ nhà chưa tạo)
    version: int = 0
    parent_code: str | None = None  # chỉ ba mẹ thấy
    members: list[FamilyMemberView] = Field(default_factory=list)


class FamilySaveRequest(BaseModel):
    data: dict[str, Any]
    version: int = Field(ge=0)


class FamilyPayRequest(BaseModel):
    """POST /users/{id}/family/pay: ba mẹ chuyển tiền cho con trong một request. `data` là bản Nhà
    Mình đã cộng tiền cho con (frontend tính bằng hàm thuần), có khoản nhận mới `incoming_id`;
    backend trừ `amount` từ Quỹ `fund_id` của ba mẹ rồi mới lưu, hỏng bước nào thì không đổi gì."""

    data: dict[str, Any]
    version: int = Field(ge=0)
    child_id: str = Field(min_length=1, max_length=40)
    incoming_id: str = Field(min_length=1, max_length=40)
    fund_id: str = Field(min_length=1, max_length=60)
    amount: VND = Field(gt=0)


class FamilyPayResult(BaseModel):
    family: FamilyView
    state: UserState  # UserState của ba mẹ sau khi trừ Quỹ


class FamilyJoinRequest(BaseModel):
    code: str = Field(min_length=1, max_length=20)


class FamilyRemoveRequest(BaseModel):
    member_id: str = Field(min_length=1, max_length=40)
