// Mirror của backend/app/models.py — sửa model bên backend thì cập nhật ở đây.
// Tiền luôn là số nguyên VND.

export type Direction = "in" | "out";
/** "cash": tiền mặt user tự khai qua chat, chỉ ghi để theo dõi (không chuyển tiền trong app). */
export type PaymentChannel = "confirm" | "linked" | "transfer" | "cash";

/** Mirror `Category` trong models.py. */
export type Category =
  | "thu_nhap"
  | "an_uong"
  | "di_chuyen"
  | "nha_o"
  | "hoa_don"
  | "dang_ky"
  | "mua_sam"
  | "giai_tri"
  | "hoc_tap"
  | "suc_khoe"
  | "chuyen_tien"
  | "cham_soc_ca_nhan"
  | "sua_chua"
  | "khac";

/** Ví MoMo, được coi như một "fund" đặc biệt trong simulator. */
export const WALLET_ID = "vi";

export interface Transaction {
  id: string;
  date: string; // ISO yyyy-mm-dd
  amount: number;
  direction: Direction;
  merchant: string;
  raw_desc: string;
  channel: PaymentChannel;
  category: string | null;
  is_recurring: boolean;
  is_unexpected: boolean;
  fund_id: string | null;
}

export type FundType = "spending" | "bills" | "goal" | "saving" | "buffer";

/** Mỗi Fund là một Quỹ MoMo thật. */
export interface Fund {
  id: string;
  name: string;
  emoji: string;
  type: FundType;
  balance: number;
  target?: number | null;
  deadline?: string | null;
  interest_on: boolean;
  categories: string[];
  needed_by?: string | null;
  ai_locked: boolean;
  /** Người dùng khóa để dành (khác ai_locked): trước `until` không lấy tiền ra được. */
  saving_lock?: SavingLock | null;
}

export interface MonthFund {
  fund_id: string;
  name: string;
  budget: number;
  spent: number;
  /** saving: Quỹ mua theo chu kỳ đang để dành cho lần mua tới. */
  status: "over" | "ok" | "under" | "saving";
  /** Một câu theo nhịp chi / lý do vượt (backend viết từ số liệu). */
  note?: string | null;
}

/** Chạy lại tháng đó với kế hoạch hiện tại: kế hoạch giúp được gì. */
export interface PlanEffect {
  set_aside: number;
  bills_ok: boolean;
  warnings: number;
  days: number;
}

export interface MonthSuggestion {
  fund_id: string;
  name: string;
  current_pct: number;
  suggested_pct: number;
  months_over: number;
  avg_spent: number;
  budget: number;
}

/** GET /month-report: tổng kết tháng (code tính, không AI). */
export interface MonthReport {
  month: string;
  partial: boolean;
  headline: string;
  fixed_names: string[];
  plan_effect?: PlanEffect | null;
  income: number;
  spent: number;
  fixed_count: number;
  fixed_total: number;
  funds: MonthFund[];
  routed: number;
  topups: number;
  splits: number;
  undone: number;
  saved: number;
  suggestions: MonthSuggestion[];
}

export interface UnlockRequest {
  amount: number;
  reason: string;
  end_lock: boolean;
  requested_at: string;
  ready_at: string;
}

export interface SavingLock {
  until: string;
  unlock?: UnlockRequest | null;
}

export interface UnlockAsk {
  amount: number;
  reason: string;
  confirm_name: string;
  end_lock?: boolean;
}

export interface RescueScenario {
  date: string;
  amount: number;
  reason: string;
  is_need: boolean;
  story: string;
}

export interface Persona {
  id: string;
  name: string;
  bio: string;
  /** Tổng tiền lúc bắt đầu demo (VND), nằm hết ở ví cho tới khi duyệt kế hoạch. */
  starting_balance: number;
  rescue_scenario?: RescueScenario | null;
  /** Hồ sơ người dùng tự tạo (không có trong danh sách 3 hồ sơ mẫu, không có tình huống mẫu). */
  custom?: boolean;
}

export type IncomeKind = "fixed" | "variable" | "lump";

/** Body POST /profiles: mọi field tùy chọn, backend có default. Tiền VND số nguyên. */
export type CustomSubscriptionCategory = "dang_ky" | "hoa_don" | "hoc_tap" | "suc_khoe" | "khac";

/** Khoản trả hằng tháng người dùng tự thêm (backend: models.CustomSubscription). */
export interface CustomSubscription {
  name: string;
  amount: number;
  day: number;
  category: CustomSubscriptionCategory;
}

/** Loại nguồn thu thêm (ngoài nguồn thu chính). */
export type ExtraIncomeKind = "gia_dinh" | "lam_them" | "cho_thue" | "khac";

/** Nguồn thu thêm hằng tháng (backend: models.ExtraIncome): chuyển vào đều đặn vào `day`. */
export interface ExtraIncome {
  kind: ExtraIncomeKind;
  /** Tên tự đặt, chỉ dùng cho "khac". */
  label?: string | null;
  amount: number;
  day: number;
}

export type Region = "ha_noi" | "tp_hcm" | "thanh_thi" | "nong_thon";
export type AgeBand = "duoi_23" | "23_30" | "31_45" | "tren_45";
export type Occupation = "sinh_vien" | "van_phong" | "cong_nhan" | "tu_do" | "kinh_doanh" | "khac";

/** POST /benchmarks/suggest: gợi ý mức chi mỗi ngày theo nhóm người giống bạn (backend CohortQuery). Tiền VND. */
export interface CohortQuery {
  monthly_income: number;
  rent?: number;
  fixed_monthly?: number;
  region?: Region | null;
  age_band?: AgeBand | null;
  occupation?: Occupation | null;
}

/** Ước tính ban đầu theo nhóm (backend CohortPrior). `weights`: % chi mỗi ngày theo 4 danh mục, tổng 100. */
export interface CohortPrior {
  /** Gợi ý cho bạn (đã chặn theo tiền nhà, khoản trả hằng tháng). */
  daily_spend: number;
  /** Mức của nhóm người giống bạn, chưa chặn. */
  cohort_daily: number;
  /** daily_spend khác cohort_daily. */
  capped: boolean;
  weights: Record<string, number>;
  income_group: number;
  area: "thanh_thi" | "nong_thon" | "ca_nuoc";
  basis: "official" | "mixed";
  source: string;
}

export interface ProfileSpec {
  income_kind?: IncomeKind;
  /** Nguồn thu chính. Tổng thu = monthly_income + tổng extra_incomes. */
  monthly_income?: number;
  /** Thất thường / dồn cục: tháng ít nhất, nhiều nhất (monthly_income = trung bình). */
  income_min?: number;
  income_max?: number;
  income_day?: number;
  /** Nguồn thu thêm (tối đa 3); không có thì bỏ hẳn trường. */
  extra_incomes?: ExtraIncome[];
  rent?: number;
  rent_day?: number;
  daily_spend?: number;
  subscriptions?: string[];
  custom_subscriptions?: CustomSubscription[];
  cooks?: boolean;
  balance?: number;
  /** Câu hỏi thêm sau form (tài khoản thật). Không trả lời = để mặc định. */
  spend_focus?: SpendFocus[];
  commute?: Commute | null;
  runs_short?: RunsShort | null;
  surprise_kind?: SurpriseKind | null;
  surprise_amount?: number;
  goal_kind?: GoalKind | null;
  goal_text?: string | null;
  goal_amount?: number;
  goal_months?: number;
  /** Câu hỏi nhóm (không bắt buộc): Momchi dùng để gợi ý mức chi theo số liệu thống kê. */
  region?: Region | null;
  age_band?: AgeBand | null;
  occupation?: Occupation | null;
}

/** Chi tiêu hằng ngày dồn vào đâu nhiều nhất (tối đa 2). */
export type SpendFocus = "an_uong" | "di_chuyen" | "mua_sam" | "giai_tri";
/** Đi lại: xe của mình / gọi xe / xe buýt, đi bộ. */
export type Commute = "own" | "ride" | "public";
export type RunsShort = "often" | "sometimes" | "rarely";
export type SurpriseKind = "xe" | "suc_khoe" | "thiet_bi" | "khac";
export type GoalKind = "du_lich" | "cong_nghe" | "hoc" | "khac";

export interface RoutingDecision {
  tx_id: string;
  category: string;
  sources: [string, number][];
  /** Quỹ dự định chịu khoản này (kể cả khi Quỹ đang trống); null = chưa có Quỹ. */
  fund_id?: string | null;
  confidence: number;
  needs_confirmation: boolean;
  note: string;
  /** pay_from_fund: trả thẳng từ Quỹ · refill_after: ví đệm trả, nạp lại từ Quỹ ·
   *  topup_before: nạp từ Quỹ trước khi trừ (tính năng đề xuất MoMo). */
  timing: "pay_from_fund" | "refill_after" | "topup_before";
  topup_before: number;
  refill_after: number;
  shortfall: number;
}

/** Nhịp chi của một danh mục (VD đi chợ mỗi chủ nhật) — design.md §5. */
export interface SpendingRhythm {
  category: string;
  cadence: "daily" | "weekly_lump" | "irregular";
  daily_baseline: number;
  typical_lump: number;
  lump_weekday: number | null; // 0 = thứ 2 … 6 = chủ nhật
  lumps_per_week: number;
}

/** Chu kỳ mua sắm (VD Watsons ~31 ngày/lần ~513k) — design.md §7H. */
export interface RestockCycle {
  merchant: string;
  category: string;
  interval_days: number;
  typical_amount: number;
  last_date: string;
  next_date: string;
  occurrences: number;
  confidence: number;
}

export type AutonomyLevel = "suggest_only" | "ask_first" | "auto_notify";

export interface AutonomySettings {
  paused: boolean;
  per_action: Record<string, AutonomyLevel>;
  default_level: AutonomyLevel;
  max_auto_amount: number;
  snooze_days: number;
}

export type ProposalStatus = "pending" | "approved" | "rejected" | "expired";

export type ProposalKind =
  | "create_fund"
  | "update_fund"
  | "add_rule"
  | "update_rule"
  | "remove_rule"
  | "transfer"
  | "rescue"
  | "routing_confirm"
  | "raise_autonomy"
  | "restock_reminder"
  | "record_income"
  | "release_hold";

/** "Lời dặn của Momchi": làm gì · vì sao · nếu không làm thì sao. */
export interface Proposal {
  id: string;
  kind: ProposalKind;
  payload: Record<string, unknown>;
  reason: string;
  if_not: string;
  status: ProposalStatus;
  /** Ngày tạo theo đồng hồ demo (Lời dặn từ chat). */
  created_on?: string | null;
  /** Ngày duyệt / bỏ qua theo đồng hồ demo; bỏ qua thì không hỏi lại trong snooze_days. */
  decided_on?: string | null;
}

/** Body tùy chọn của POST /proposals/{pid}/approve. */
export interface ProposalDecision {
  /** routing_confirm: Quỹ user chọn (mặc định candidates[0]); transfer thiếu from_fund: Quỹ nguồn. */
  fund_id?: string | null;
  /** routing_confirm: "Lần sau cũng vậy" (mặc định true). */
  remember?: boolean;
}

// ---------- Quy tắc Quỹ (8 loại, design.md §6) ----------

export interface OnIncomeSplit {
  type: "on_income_split";
  min_income: number;
  allocations: Record<string, number>; // fund_id -> tỉ lệ 0..1, tổng <= 1
  expires_on?: string | null;
  /** Thu nhập không đều: fund_id -> mức sàn (VND) bù trước khi chia %, theo thứ tự ưu tiên. */
  fill_to?: Record<string, number>;
}

export interface DailyAllowance {
  type: "daily_allowance";
  from_fund: string;
  amount: number;
  expires_on?: string | null;
}

export interface SweepLeftover {
  type: "sweep_leftover";
  to_fund: string;
  period: "daily" | "weekly" | "monthly";
  keep_in_wallet: number;
}

/** Khi có tiền về, trước khi chia: gom phần vượt mức cần của các Quỹ chi tiêu vào `to_fund`. */
export interface SweepSurplus {
  type: "sweep_surplus";
  to_fund: string;
  min_income: number;
}

export interface BillReserve {
  type: "bill_reserve";
  fund_id: string;
  name: string;
  amount: number;
  day_of_month: number;
  remind_days_before: number;
}

export interface GoalContribution {
  type: "goal_contribution";
  fund_id: string;
  amount: number;
  period: "weekly" | "monthly";
}

export interface RestockReserve {
  type: "restock_reserve";
  fund_id: string;
  name: string;
  expected_amount: number;
  next_date: string;
  interval_days: number;
  remind_days_before: number;
}

export interface WalletFloat {
  type: "wallet_float";
  target: number;
  top_up_from: string;
  instant_topup: boolean;
}

export interface RepayFirst {
  type: "repay_first";
}

export type Rule =
  | OnIncomeSplit
  | DailyAllowance
  | SweepLeftover
  | SweepSurplus
  | BillReserve
  | GoalContribution
  | RestockReserve
  | WalletFloat
  | RepayFirst;

export type RuleType = Rule["type"];

// ---------- Payment routing ----------

export interface RoutingOverride {
  match: string; // chuỗi con trong merchant/raw_desc, không phân biệt hoa thường
  fund_id: string;
}

// ---------- Cần tiền gấp ----------

export interface InternalAdvance {
  id: string;
  from_fund: string;
  amount: number;
  repaid: number;
  repay_by: string;
  reason: string;
}

export type RescueSourceKind =
  | "fund"
  | "reduce_need"
  | "frugal_mode"
  | "pause_subscription"
  | "collect_receivable"
  | "group_fund"
  | "extra_income"
  | "credit";

export interface RescueSource {
  kind: RescueSourceKind;
  label: string;
  amount: number;
  available_on: string;
  certainty: number;
  fund_id: string | null;
  /** Tin soạn sẵn (nhắc nợ, nhờ gia đình) để người dùng TỰ GỬI. */
  message?: string;
  /** frugal_mode: hạn mức ngày tạm thời (có expires_on). */
  rule?: DailyAllowance | null;
  /** Lớp 1: mức tối đa của thanh kéo (null = chỉ giới hạn bởi số dư). */
  max_amount?: number | null;
}

/** Thanh toán gốc bị thất bại mà "Cần tiền gấp" lo trọn; "Gom & thanh toán" ghi đúng giao dịch này. */
export interface RescuePayment {
  tx_id: string;
  merchant: string;
  raw_desc?: string;
  channel?: PaymentChannel;
  category?: Category | null;
}

export interface RescuePlan {
  id: string;
  need: number;
  reason: string;
  is_need: boolean;
  layer: 1 | 2;
  sources: RescueSource[];
  advances: InternalAdvance[];
  shortfall: number;
  checkpoint: string | null;
  summary: string;
  on_date?: string | null;
  /** cần chi + chi thiết yếu đến lần có tiền kế tiếp − tiền đang có */
  gap?: number;
  next_income?: string | null;
  /** lớp 1 đủ trả khoản cần chi ngay khi bấm "Gom & thanh toán" */
  pay_now?: boolean;
  /** 1 câu hỏi lại để giảm số tiền cần chi */
  question?: string;
  risks?: string[];
  /** Ứng Quỹ Nhà: chia tạm thời cho khoản thu chắc chắn kế tiếp, thêm vào quy tắc khi xác nhận. */
  income_split?: OnIncomeSplit | null;
  /** Thanh toán gốc (từ RouteResult.rescue), nếu có. */
  payment?: RescuePayment | null;
  status?: "draft" | "confirmed";
}

/** POST /users/{id}/rescue/confirm: chỉ `plan.id` được dùng để tìm bản đã lưu. */
export interface RescueConfirmPlanRequest extends RescueConfirmRequest {
  plan: RescuePlan;
}

export interface RescueConfirmResult {
  state: UserState;
  plan: RescuePlan;
  action: ActionLog | null;
  proposals: Proposal[];
  transaction: Transaction | null;
  message: string;
}

// ---------- Nhật ký vun vén ----------

export interface ActionLog {
  id: string;
  at: string; // ISO datetime
  action: string;
  description: string;
  reason: string;
  rule_type: string | null;
  undo_until: string | null;
  undone: boolean;
  /** Dữ liệu để hoàn tác / "Đổi Quỹ" (payment_routing: tx_id, fund_id, amount, timing…). */
  payload: Record<string, unknown>;
}

// ---------- Kế hoạch ----------

export interface FundPlanItem {
  fund: Fund;
  reason: string;
}

export interface IncomeSourceChange {
  source: string;
  before: number;
  after: number;
  since: string; // "YYYY-MM-DD"
}

/** Thu nhập định kỳ đổi mức (lương tăng/giảm). before/after = trung bình mỗi tháng (VND). */
export interface IncomeChange {
  direction: "up" | "down";
  since: string; // "YYYY-MM"
  before: number;
  after: number;
  sources: IncomeSourceChange[];
}

/** save = Quỹ chi tiêu giữ số cũ, phần tăng vào Dự phòng; spend = mỗi Quỹ giữ tỉ lệ cũ. */
export type IncomeChoice = "save" | "spend";

export interface Plan {
  summary: string;
  funds: FundPlanItem[];
  rules: Rule[];
  expected_monthly_income: number;
  income_change?: IncomeChange | null;
  /** Khi thu nhập tăng: luôn "save" hoặc "spend"; khi giảm hoặc không đổi: null. */
  income_choice?: IncomeChoice | null;
  /** Đã trả lời câu hỏi lương tăng chưa (false = Momchi đang tạm theo "save"). */
  income_choice_confirmed?: boolean;
}

// ---------- Analyzer (GET /users/{id}/analysis) ----------

export interface IncomeForecast {
  date: string;
  amount: number;
  certainty: number; // 1.0 = đều; < 1 = không chắc
  source: string;
}

export interface RecurringPayment {
  merchant: string;
  amount: number;
  day_of_month: number;
  category: Category;
}

export interface Receivable {
  who: string;
  amount: number;
  since: string;
  note: string;
}

/** Nhận xét dạng dữ liệu; FE viết câu chữ từ `data`. */
export interface Insight {
  kind: string;
  data: Record<string, unknown>;
}

export interface Analysis {
  income_change?: IncomeChange | null;
  income_by_month: Record<string, number>; // "YYYY-MM" -> tổng thu
  income_type: "regular" | "variable";
  upcoming_income: IncomeForecast[];
  recurring: RecurringPayment[];
  spending_by_category: Record<string, Partial<Record<Category, number>>>; // "YYYY-MM" -> ...
  rhythms: SpendingRhythm[];
  restock_cycles: RestockCycle[];
  unexpected: Transaction[];
  receivables: Receivable[];
  insights: Insight[];
  /** "YYYY-MM" đã kết thúc và nằm trọn trong khoảng có dữ liệu (backend tính). */
  complete_months?: string[];
}

// ---------- Simulator (POST /users/{id}/simulate) ----------

export type SimEventKind =
  | "income"
  | "income_split"
  | "payment"
  | "daily_allowance"
  | "sweep_leftover"
  | "bill_reserve"
  | "goal_contribution"
  | "restock_reserve"
  | "wallet_float"
  | "repay_advance"
  | "low_balance"
  | "shortfall"; // ví âm: ngoài đời Momchi gợi ý "Cần tiền gấp"

export interface SimEvent {
  date: string;
  kind: SimEventKind;
  fund_id: string; // WALLET_ID nếu là ví
  amount: number;
  note: string;
}

export interface SimulationResult {
  days: string[];
  /** fund_id -> số dư cuối mỗi ngày, cùng độ dài với `days`; luôn có WALLET_ID. */
  balances: Record<string, number[]>;
  events: SimEvent[];
  baseline_end_balance: number;
  /** Bằng baseline (+ lãi Sinh lời): quy tắc chỉ chuyển tiền giữa các Quỹ, không tạo ra tiền. */
  plan_end_balance: number;
  /** Tiền đã để riêng vào Quỹ Dự phòng / Sinh lời / Mục tiêu trong kỳ. */
  set_aside: number;
  /** Độ phủ cuối kỳ theo nhịp chi thật; 10.0 = không có nhu cầu. Dùng với fundStatus(). */
  coverage: Record<string, number>;
}

// ---------- Tiền đã gom về ví (WalletHold) ----------

/** Một nguồn của khoản giữ: lấy từ Quỹ nào ("vi" = phần dư sẵn trong ví), bao nhiêu, đã trả về bao nhiêu. */
export interface HoldSource {
  fund_id: string;
  amount: number;
  returned: number;
}

/** Tiền đã gom về Ví MoMo cho khoản sắp chi ("Gom về Ví MoMo" ở Cần tiền gấp), chưa trả cho ai. */
export interface WalletHold {
  id: string;
  plan_id: string;
  reason: string;
  amount: number;
  used: number;
  released: number;
  created: string;
  sources: HoldSource[];
  status: "active" | "closed";
}

/** POST /users/{id}/holds/{hid}/settle: `spent` null = không dùng nữa. */
export interface HoldSettleResult {
  state: UserState;
  action: ActionLog | null;
  released: number;
  kept: number;
  message: string;
}

// ---------- Trạng thái người dùng ----------

export interface UserState {
  user_id: string;
  today: string;
  funds: Fund[];
  wallet_balance: number;
  rules: Rule[];
  advances: InternalAdvance[];
  autonomy: AutonomySettings;
  overrides: RoutingOverride[];
  plan_approved: boolean;
  income_choice?: { since: string; choice: IncomeChoice } | null;
  /** Thu nhập dự kiến/tháng của kế hoạch đã duyệt; 0 = chưa biết. */
  expected_monthly_income?: number;
  /** Phương án "Cần tiền gấp" của phiên (nháp gần nhất + đã xác nhận). */
  rescue_plans?: RescuePlan[];
  /** Tài khoản thật: ngày cuối Momchi đã chạy trọn quy tắc khi bù ngày (null = chưa chạy). */
  last_run?: string | null;
  /** Khoản thanh toán đã chia theo hóa đơn; hoàn tác thì mất bản ghi. */
  receipt_splits?: ReceiptSplitRecord[];
  /** Tiền đã gom về Ví MoMo cho khoản sắp chi (chưa trả cho ai). */
  holds?: WalletHold[];
  /** Khoản dự định chi người dùng nhờ chat ghi lại (chỉ nhắc trên Lịch tiền, không giữ tiền). */
  planned?: PlannedSpend[];
  /** Quỹ nhóm tạm nhờ gia đình góp (Cần tiền gấp). Tiền trong đó chưa phải của người dùng. */
  group_funds?: GroupFund[];
}

/** Mirror `GroupContribution` (backend/app/models.py). */
export interface GroupContribution {
  date: string;
  amount: number;
  who: string;
}

/** Mirror `GroupFund` (backend/app/models.py). Số dư = tổng góp − đã rút về ví. */
export interface GroupFund {
  id: string;
  name: string;
  reason: string;
  target: number;
  due: string | null;
  plan_id: string | null;
  created: string;
  message: string;
  contributions: GroupContribution[];
  withdrawn: number;
  status: "active" | "closed";
}

export function groupCollected(g: GroupFund): number {
  return g.contributions.reduce((s, c) => s + c.amount, 0);
}

export function groupBalance(g: GroupFund): number {
  return groupCollected(g) - g.withdrawn;
}

/** Mirror `PlannedSpend` (backend/app/models.py). */
export interface PlannedSpend {
  id: string;
  date: string;
  title: string;
  amount: number | null;
  category: Category | null;
  created: string;
  status: "planned" | "cancelled";
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  /** Lời dặn mới (hoặc thẻ đang chờ trùng) trong lượt trả lời này. */
  proposals: Proposal[];
  at?: string | null;
  /** Cuộc trò chuyện chứa tin này (null/thiếu = cuộc đầu "legacy"). */
  session?: string | null;
}

/** Một cuộc trò chuyện (GET /chat/sessions); id "legacy" = cuộc đầu. */
export interface ChatSessionInfo {
  id: string;
  title: string;
  started_at?: string | null;
  last_at?: string | null;
  count: number;
  current: boolean;
}

export interface ChatSessionCreated {
  session: string;
  sessions: ChatSessionInfo[];
}

// ---------- Payment routing (POST /route, /simulate-payment) ----------

/** applied: đã thanh toán (Momchi trừ đúng Quỹ → `action`, hoặc ví trả) ·
 *  pending: ví đã trả, chuyển tiền từ Quỹ chờ duyệt → `proposals` ·
 *  failed: thanh toán thất bại; `rescue` có giá trị khi Quỹ + ví đều không đủ. */
export type RouteStatus = "applied" | "pending" | "failed";

export interface RouteResult {
  status: RouteStatus;
  decision: RoutingDecision;
  transaction: Transaction | null;
  action: ActionLog | null;
  proposals: Proposal[];
  /** Điền sẵn cho màn "Cần tiền gấp". */
  rescue: RescueRequest | null;
  message: string;
  state: UserState;
  /** Nhiều việc trong một lần (VD tự ghi khoản thu: quy tắc chia tiền chạy cho nhiều Quỹ). */
  actions?: ActionLog[];
}

// ---------- Tài khoản (docs/accounts-spec.md §2.5) ----------

export type AccountKind = "real" | "demo";

/** Tài khoản đang đăng nhập. `user_id` là id dùng cho `/users/{id}`: tài khoản thật là
 *  "acct:<username>", tài khoản demo là persona ("vanphong"…). Không bao giờ có mật khẩu. */
export interface AccountView {
  username: string;
  display_name: string;
  kind: AccountKind;
  persona: string | null;
  has_profile: boolean;
  user_id: string;
}

export interface AuthResult {
  token: string;
  account: AccountView;
}

export interface SignupRequest {
  username: string;
  password: string;
  display_name?: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

/** Body POST /users/{id}/transactions: người dùng tự ghi một khoản chi / thu hôm nay. */
export interface ManualTransaction {
  direction: Direction;
  /** VND, 1 .. 1.000.000.000. */
  amount: number;
  /** 1–60 ký tự. */
  merchant: string;
  /** ≤ 120 ký tự. */
  note?: string;
  category?: Category | null;
  /** Chỉ cho khoản chi; null = Momchi tự chọn Quỹ. */
  fund_id?: string | null;
  /** Tiền mặt: khoản đếm lại cho khớp (backend tự đặt tên, không tính vào phân tích). */
  adjust?: boolean;
  /** Khoản chi trả bằng tiền mặt: chỉ ghi lại, không trừ ví / Quỹ. */
  cash?: boolean;
}

// ---------- Request bodies ----------

export interface PlanRequest {
  goal?: string | null; // tối đa 300 ký tự
  income_choice?: IncomeChoice | null;
}

/** POST /plan/approve: kế hoạch user đã giữ/sửa + mức tự động chọn ở bước duyệt.
 *  `balance` của Quỹ bị bỏ qua: backend tự chia tiền trong ví (giữ lại ví đệm). */
export interface PlanApproveRequest {
  plan: Plan;
  autonomy?: AutonomySettings | null;
}

/** POST /plan/split-preview: tiền đang có trong ví sẽ chia vào các Quỹ thế nào lúc duyệt (cùng code với
 *  /plan/approve, không đổi gì). `moves` có đủ mọi Quỹ của kế hoạch (0 được); `notes` chỉ có ở vài Quỹ. */
export interface SplitPreview {
  wallet_before: number;
  moves: Record<string, number>;
  wallet_after: number;
  notes: Record<string, string>;
}

export interface SimulateRequest {
  plan?: Plan | null;
}

export interface RescueRequest {
  amount: number;
  reason: string;
  is_need?: boolean;
  on_date?: string | null; // mặc định "hôm nay" của UserState
  /** Demo: nạp trạng thái mẫu ngay trước sự cố, "hôm nay" = rescue_scenario.date. */
  scenario?: boolean;
  /** Từ RouteResult.rescue: `amount` = toàn bộ hóa đơn, ghi đúng giao dịch gốc khi trả. */
  payment?: RescuePayment | null;
}

export interface RescueConfirmRequest {
  adjustments?: Record<string, number>; // fund_id -> số tiền chỉnh bằng thanh kéo
  /** "pay": gom rồi trả luôn (phương án có `payment`); "hold": gom về Ví MoMo và giữ cho khoản sắp chi. */
  mode?: "pay" | "hold" | null;
}

export interface ChatRequest {
  text: string;
}

/** POST /users/{id}/simulate-payment: VD "Thử đặt GrabFood 85k". */
export interface SimulatePaymentRequest {
  merchant: string;
  raw_desc?: string;
  amount: number;
  channel?: PaymentChannel;
  /** Quỹ user tự chọn làm nguồn tiền (VD chuyển tiền sau chốt chặn); bỏ trống = Momchi trừ đúng Quỹ. */
  fund_id?: string | null;
  /** Trả bằng tiền đã gom (WalletHold.id); phần còn lại (nếu có) đi như thanh toán thường. */
  hold_id?: string | null;
}

/** POST /users/{id}/transfer-check: chấm dấu hiệu trước khoản chuyển tiền (không đổi state). */
export interface TransferCheckRequest {
  recipient: string;
  amount: number;
  /** Quỹ định lấy tiền; null = ví. */
  fund_id?: string | null;
}

/** POST /users/{id}/funds/transfer: người dùng tự chuyển giữa Quỹ / ví ("vi" = ví MoMo). */
export interface FundTransferRequest {
  from_fund: string;
  to_fund: string;
  amount: number;
  note?: string | null;
}

export interface FundTransferResult {
  state: UserState;
  action: ActionLog;
}

export interface TransferSignal {
  kind: "reported" | "new_recipient" | "unusual_amount" | "protected_fund" | "plan_short";
  text: string;
}

/** `caution` khi có từ 2 dấu hiệu: thẻ nhắc + `checklist`. Momchi không chặn, user quyết. */
export interface TransferCheck {
  level: "ok" | "caution";
  signals: TransferSignal[];
  checklist: string[];
  message: string;
  /** Đã từng chuyển cho người này và người này chưa bị báo cáo: thiếu tiền thì gom luôn. */
  trusted?: boolean;
}

/** POST /users/{id}/clock: đổi "hôm nay" của demo (ISO date "YYYY-MM-DD"). */
export interface ClockRequest {
  date: string;
}

/** POST /users/{id}/tick: morning (ví đệm, hạn mức ngày, nhắc đồ dùng) · evening (giữ tiền hóa
 *  đơn, góp Mục tiêu / Đồ dùng, quét phần dư) · all (mặc định). */
export interface TickRequest {
  phase?: "morning" | "evening" | "all";
}

/** Việc Momchi vừa làm (Nhật ký) và Lời dặn mới trong lượt chạy quy tắc. */
export interface TickResult {
  state: UserState;
  actions: ActionLog[];
  proposals: Proposal[];
  events: SimEvent[];
}

/** Trạng thái màu của Quỹ theo độ phủ (design.md §5). */
export type FundStatus = "ok" | "watch" | "tight";

export function fundStatus(coverage: number): FundStatus {
  if (coverage >= 1) return "ok";
  if (coverage >= 0.75) return "watch";
  return "tight";
}

/** POST /users/{id}/receipt: đọc ảnh hóa đơn để điền sẵn một khoản chi (không đổi state). */
export interface ReceiptRead {
  merchant: string | null;
  amount: number | null;
  category: Category | null;
  /** ai = đọc bằng AI; demo = AI giả lập (số mẫu); none = không đọc được, nhập tay. */
  source: "ai" | "demo" | "none";
  note: string;
}

// ---------- Nhà Mình: AI đọc câu thiết lập, soạn câu "Con hơi kẹt" (backend app/family_ai.py) ----------

export interface FamilySetupDraft {
  scenario: "lixi" | "study" | "allowance" | null;
  name: string | null;
  age: number | null;
  monthly: number | null;
  deposit_day: number | null;
  rent: number | null;
  rent_day: number | null;
  utilities: number | null;
  weekly: number | null;
  threshold: number | null;
  /** ai = AI đọc câu; rule = code đọc câu (không có AI); none = chưa hiểu, chọn tay. */
  source: "ai" | "rule" | "none";
  note: string;
}

export interface FamilyStuckDraft {
  messages: string[];
  source: "ai" | "rule";
}

// ---------- Chia hóa đơn nhiều món vào Quỹ (POST /users/{id}/receipt/items, /split-preview, /split) ----------

/** Một món trên hóa đơn: số tiền đã trừ giảm giá, danh mục do AI đọc (không có thu_nhap). */
export interface ReceiptItem {
  name: string;
  amount: number;
  category: Category;
}

/** POST /users/{id}/receipt/items: đọc từng món trên hóa đơn (không đổi state). */
export interface ReceiptItemsRead {
  merchant: string | null;
  total: number | null;
  items: ReceiptItem[];
  /** ai = đọc bằng AI; demo = AI giả lập (hóa đơn mẫu); none = không đọc được. */
  source: "ai" | "demo" | "none";
  note: string;
}

export interface ReceiptItemsRequest {
  image_base64: string;
  media_type: string;
  /** Số tiền của khoản thanh toán (nếu chia một khoản đã trả): bản demo co giãn cho khớp. */
  expected_total?: number | null;
}

export interface ReceiptSplitGroup {
  /** null = chưa có Quỹ nào phù hợp. */
  fund_id: string | null;
  amount: number;
  /** Vị trí các món (trong danh sách gửi lên) thuộc Quỹ này. */
  item_indexes: number[];
}

export interface ReceiptSplitMove {
  from_fund: string;
  to_fund: string;
  amount: number;
}

export interface ReceiptSplitPreviewRequest {
  tx_id?: string;
  items: ReceiptItem[];
}

/** Gợi ý chia (không đổi state). `paid_from` = Quỹ đã trả khoản này (null khi trả tiền mặt). */
export interface ReceiptSplitPreview {
  groups: ReceiptSplitGroup[];
  paid_from: string | null;
  moves: ReceiptSplitMove[];
  warnings: string[];
}

export interface ReceiptSplitItem {
  name: string;
  amount: number;
  fund_id: string;
  /** Danh mục AI đọc; khoản tiền mặt của mỗi Quỹ lấy danh mục chiếm nhiều tiền nhất. */
  category?: Category | null;
}

export interface ReceiptSplitRequest {
  /** Có: chia khoản đã trả qua MoMo (các Quỹ trả lại Quỹ đã trả). Không: ghi tiền mặt theo Quỹ. */
  tx_id?: string;
  merchant?: string;
  items: ReceiptSplitItem[];
}

export interface ReceiptSplitResult {
  status: "applied";
  /** Các khoản trả lại đã làm (rỗng khi trả tiền mặt). */
  moves: ReceiptSplitMove[];
  warnings: string[];
  /** Một dòng Nhật ký (hoàn tác được); null khi trả tiền mặt. */
  action: ActionLog | null;
  /** Các khoản tiền mặt đã ghi (mỗi Quỹ một khoản); rỗng khi chia khoản MoMo. */
  transactions: Transaction[];
  message: string;
  state: UserState;
}

export interface ReceiptSplitRecord {
  tx_id: string;
  action_id: string;
  on: string;
  merchant: string | null;
  moves: ReceiptSplitMove[];
}

/* ---------- Nhà Mình trên backend (app/family_group.py) ---------- */

export type FamilyRole = "owner" | "parent" | "child";

export interface FamilyMemberView {
  /** Mã thành viên cho POST …/family/remove. */
  id: string;
  name: string;
  role: FamilyRole;
  child_id: string | null;
  is_me: boolean;
}

/** GET/PUT /users/{id}/family. `data` là FamilyState (frontend/src/lib/family.ts), null khi chưa có. */
export interface FamilyView {
  role: FamilyRole;
  owner_name: string;
  child_id: string | null;
  data: Record<string, unknown> | null;
  version: number;
  /** Mã mời ba/mẹ cùng quản lý: chỉ ba mẹ thấy. */
  parent_code: string | null;
  members: FamilyMemberView[];
}
