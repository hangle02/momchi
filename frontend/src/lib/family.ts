/* Nhà Mình (bản thử): ba mẹ và con cùng dùng Quỹ.
 *
 * Toàn bộ là logic thuần trên một state; familyStore.ts lưu state đó lên backend (GET/PUT /family).
 * Mọi hàm trả state mới, không sửa state cũ. Số tiền là số nguyên VND.
 *
 * Bảo toàn tiền: chia Quỹ, chuyển ngăn, đóng tháng không làm tiền sinh ra hay mất đi; chỉ có
 * "tiền vào" (lì xì, ba mẹ gửi, nạp tháng/tuần) và "chi ra" (giao dịch, trả hóa đơn) đổi tổng.
 *
 * Nguyên tắc sản phẩm cài vào code:
 * - Con thấy trước, con tự quyết có báo ba mẹ hay không ("Con hơi kẹt").
 * - Ba mẹ nhận tối đa 2 thông báo "thường" mỗi tuần; việc con chủ động gửi luôn tới.
 * - Không phán xét: câu chữ chỉ nói con còn bao nhiêu, đang làm tốt chỗ nào.
 * - Quyền riêng tư do con chọn; ba mẹ chỉ thấy đúng mức con cho. */

export const DEMO_TODAY = "2026-11-02";
/** Tết Đinh Mùi 2027. */
export const TET_2027 = "2027-02-06";
/** Số thông báo "thường" tối đa gửi ba mẹ mỗi tuần. */
export const WEEKLY_NOTICE_CAP = 2;
/** Dự báo thiếu tiền khi hóa đơn đến hạn trong vòng ngần này ngày. */
export const STUCK_LOOKAHEAD_DAYS = 5;

export type Scenario = "kid" | "lixi" | "study" | "allowance";
export type Privacy = "total" | "category" | "detail";
export type Category = "food" | "transport" | "study" | "fun" | "game" | "betting" | "bills" | "other";
export type Sticker = "heart" | "star" | "sparkle";

export const SCENARIO_TEXT: Record<Scenario, { title: string; sub: string }> = {
  kid: { title: "Con nhỏ: để dành mua món mình thích", sub: "Con chọn món muốn mua, làm việc nhà nhận thưởng, đủ tiền thì tự mua" },
  lixi: { title: "Lì xì", sub: "Quỹ Lì Xì có QR riêng, họ hàng gửi kèm lời chúc, ra Giêng cùng chia" },
  study: { title: "Con học xa nhà", sub: "Nạp tiền tháng, tự trả trọ và điện nước, con thấy hôm nay tiêu được bao nhiêu" },
  allowance: { title: "Tiền tiêu vặt", sub: "Nạp mỗi tuần, khoản lớn thì xin ba mẹ duyệt một chạm" },
};

export const PRIVACY_TEXT: Record<Privacy, { title: string; sub: string }> = {
  total: { title: "Chỉ tổng chi tiêu", sub: "Ba mẹ thấy con đã tiêu bao nhiêu, không thấy tiêu vào đâu" },
  category: { title: "Theo danh mục", sub: "Ba mẹ thấy tổng của Ăn uống, Đi lại, Học tập…" },
  detail: { title: "Chi tiết từng khoản", sub: "Ba mẹ thấy từng giao dịch" },
};

export const CATEGORY_TEXT: Record<Category, string> = {
  food: "Ăn uống",
  transport: "Đi lại",
  study: "Học tập",
  fun: "Giải trí",
  game: "Game",
  betting: "Cá cược",
  bills: "Trọ và hóa đơn",
  other: "Khác",
};

/** Câu nhắn mềm con chọn khi "hơi kẹt". */
export const SOFT_MESSAGES = [
  "Tháng này con hơi hụt chút ạ",
  "Ba mẹ gọi con chút nhé",
  "Con ổn, chỉ muốn nói chuyện với ba mẹ thôi",
];

export interface Pocket {
  id: string;
  name: string;
  balance: number;
  /** Khóa: con muốn rút phải xin ba mẹ duyệt. */
  locked?: boolean;
}

export interface MoneyIn {
  id: string;
  date: string;
  from: string;
  amount: number;
  message: string;
  sticker?: Sticker;
  /** Ngăn nhận tiền (để đếm lì xì từng năm). Dữ liệu cũ không có. */
  to?: string;
  /** Thưởng nhiệm vụ / ba mẹ góp vào mục tiêu (con nhỏ). */
  kind?: "reward" | "match";
  /** Id giao dịch trừ Quỹ của ba mẹ. Chỉ backend gắn (POST …/family/pay); không có là khoản chưa
   *  trừ Quỹ thật (tiền tháng / tiền tuần tự nạp, ba mẹ chưa có Quỹ). */
  paid?: string;
}

export interface Txn {
  id: string;
  date: string;
  merchant: string;
  category: Category;
  amount: number;
  /** Ngăn đã trừ (có thể trừ từ 2 ngăn). */
  from: { pocket: string; amount: number }[];
}

export type AskStatus = "pending" | "approved" | "declined";
export interface Ask {
  id: string;
  date: string;
  kind: "spend" | "withdraw";
  amount: number;
  merchant?: string;
  category?: Category;
  /** Vì sao cần xin: vượt ngưỡng, danh mục bị chặn, rút từ Quỹ khóa. */
  reason: "over_threshold" | "blocked" | "locked";
  status: AskStatus;
}

export type StuckStatus = "asked_child" | "sent" | "dismissed" | "auto_nudged" | "answered";
export interface Stuck {
  id: string;
  date: string;
  source: "child" | "forecast";
  /** Số tiền dự báo thiếu (chỉ con thấy). */
  shortfall: number;
  /** Hóa đơn sắp đến hạn làm thiếu tiền (nếu có). */
  dueDate?: string;
  status: StuckStatus;
  message?: string;
  /** Con có gửi kèm số tiền không. */
  amount?: number | null;
}

export interface Receipt {
  id: string;
  date: string;
  title: string;
  amount: number;
}

export interface StudySettings {
  monthly: number;
  depositDay: number;
  rent: number;
  rentDay: number;
  utilities: number;
}

export interface AllowanceSettings {
  weekly: number;
  /** Khoản chi lớn hơn mức này cần ba mẹ duyệt. */
  threshold: number;
  blocked: Category[];
}

export interface LixiState {
  stage: "collecting" | "splitting" | "done";
  /** Phần trăm Tiêu dần / Để dành / Mục tiêu, tổng 100. */
  split: [number, number, number];
  parentOk: boolean;
  childOk: boolean;
  /** Tổng đã chia lúc chốt (để Tết năm sau nhắc). */
  splitTotal?: number;
}

/** Một năm lì xì đã chia (sổ lì xì). `upTo`: số lời chúc trong `incoming` tính tới lúc chốt. */
export interface LixiYear {
  year: number;
  date: string;
  total: number;
  givers: number;
  split: [number, number, number];
  upTo: number;
}

/* ---------- Con nhỏ (dưới 15): mục tiêu, nhiệm vụ ---------- */

export interface KidSettings {
  /** Trần thưởng bằng tiền mỗi tuần (thứ Hai đến Chủ nhật). */
  weeklyCap: number;
  /** Khoản chi lớn hơn mức này cần ba mẹ duyệt. */
  threshold: number;
  blocked: Category[];
  /** % tiền thưởng tự vào ngăn Mục tiêu khi con đang có mục tiêu. */
  goalShare: number;
}

export type ChoreReward = { kind: "money"; amount: number } | { kind: "star"; stars: number };
export type ChoreRepeat = "once" | "daily" | "weekly";

export interface Chore {
  id: string;
  title: string;
  reward: ChoreReward;
  repeat: ChoreRepeat;
  /** Việc thêm ngoài phần thường ngày (mặc định thưởng tiền); việc thường ngày mặc định thưởng sao. */
  extra: boolean;
  paused?: boolean;
}

export type ChoreRunStatus = "todo" | "done_by_child" | "approved" | "expired";
export interface ChoreRun {
  id: string;
  choreId: string;
  /** Ngày (mỗi ngày), thứ Hai của tuần (mỗi tuần) hoặc "once". */
  period: string;
  date: string;
  status: ChoreRunStatus;
  doneAt?: string;
  decidedAt?: string;
  /** Ba mẹ nhờ làm lại kèm câu này (chọn sẵn). */
  redoNote?: string;
}

export type GoalStatus = "proposed" | "active" | "bought" | "dropped" | "declined";
export interface KidGoal {
  id: string;
  title: string;
  price: number;
  /** Icon minh họa chọn từ bộ có sẵn. */
  image: string;
  status: GoalStatus;
  date: string;
  /** Ba mẹ đồng ý lúc tạo = cho phép con tự mua khi đủ tiền. */
  approvedAt?: string;
  boughtAt?: string;
  /** Giá lúc mua thật. */
  paid?: number;
}

export interface Child {
  id: string;
  name: string;
  age: number;
  scenario: Scenario;
  /** Dưới 15 tuổi: ví phụ ba mẹ tạo. 15–18: chờ con xác minh mở ví, trong lúc chờ dùng ví phụ. */
  wallet: "sub" | "verify_pending";
  /** Con chọn khi nhận lời mời; null là con chưa nhận. */
  privacy: Privacy | null;
  invite: string;
  /** Con bật: nếu con không phản hồi mà sát hạn vẫn thiếu, ba mẹ nhận lời nhắc chung (không số). */
  autoAlert: boolean;
  pockets: Pocket[];
  incoming: MoneyIn[];
  txns: Txn[];
  asks: Ask[];
  stuck: Stuck[];
  receipts: Receipt[];
  /** Kỳ hóa đơn đã trả (YYYY-MM). */
  billsPaidFor?: string;
  study?: StudySettings;
  allowance?: AllowanceSettings;
  lixi?: LixiState;
  lixiYears?: LixiYear[];
  kid?: KidSettings;
  chores?: Chore[];
  choreRuns?: ChoreRun[];
  stars?: number;
  goals?: KidGoal[];
}

export type NoticeKind = "ask" | "stuck" | "stuck_generic" | "praise" | "info" | "chore" | "goal";
export interface Notice {
  id: string;
  date: string;
  childId: string;
  kind: NoticeKind;
  text: string;
  /** false: vượt trần tuần, gộp vào bản tin tuần thay vì đẩy thông báo. */
  pushed: boolean;
  /** Ba mẹ đã xử lý / đã xem. */
  done?: boolean;
  askId?: string;
  stuckId?: string;
  goalId?: string;
}

export interface FamilyState {
  today: string;
  children: Child[];
  notices: Notice[];
  seq: number;
}

export function emptyFamily(today = DEMO_TODAY): FamilyState {
  return { today, children: [], notices: [], seq: 0 };
}

/* ---------- ngày ---------- */

function toDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function addDays(iso: string, n: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}
/** Thứ Hai của tuần chứa ngày này. */
export function weekStart(iso: string): string {
  const d = toDate(iso);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = thứ Hai
  return addDays(iso, -dow);
}
/** Ngày `day` gần nhất từ hôm nay trở đi (tháng này hoặc tháng sau). */
export function nextDayOfMonth(today: string, day: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const clamp = (yy: number, mm: number) => {
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    return toIso(new Date(Date.UTC(yy, mm - 1, Math.min(day, last))));
  };
  if (d <= day) {
    const same = clamp(y, m);
    if (same >= today) return same;
  }
  return m === 12 ? clamp(y + 1, 1) : clamp(y, m + 1);
}

/* ---------- tiền ---------- */

const roundK = (n: number) => Math.floor(n / 1000) * 1000;

export function totalBalance(c: Child): number {
  return c.pockets.reduce((s, p) => s + p.balance, 0);
}
export function pocket(c: Child, id: string): Pocket | undefined {
  return c.pockets.find((p) => p.id === id);
}
function setBalance(c: Child, id: string, delta: number): Child {
  return { ...c, pockets: c.pockets.map((p) => (p.id === id ? { ...p, balance: p.balance + delta } : p)) };
}

/** Chia một khoản theo phần trăm, làm tròn nghìn, phần lẻ dồn vào phần đầu: tổng luôn đúng bằng `total`. */
export function splitAmounts(total: number, percents: number[]): number[] {
  const parts = percents.map((p) => roundK((total * p) / 100));
  const rest = total - parts.reduce((s, x) => s + x, 0);
  parts[0] += rest;
  return parts;
}

/** Đổi phần trăm một ô, hai ô còn lại tự co giãn theo tỉ lệ cũ để tổng vẫn 100. */
export function adjustSplit(split: [number, number, number], index: number, value: number): [number, number, number] {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const others = [0, 1, 2].filter((i) => i !== index);
  const oldRest = others.reduce((s, i) => s + split[i], 0);
  const rest = 100 - v;
  const next: [number, number, number] = [0, 0, 0];
  next[index] = v;
  if (oldRest === 0) {
    next[others[0]] = Math.ceil(rest / 2);
    next[others[1]] = rest - next[others[0]];
  } else {
    next[others[0]] = Math.round((split[others[0]] / oldRest) * rest);
    next[others[1]] = rest - next[others[0]];
  }
  return next;
}

/* ---------- tạo con, mẫu thiết lập ---------- */

export const DEFAULT_STUDY: StudySettings = {
  monthly: 4_000_000,
  depositDay: 1,
  rent: 1_800_000,
  rentDay: 5,
  utilities: 300_000,
};
export const DEFAULT_ALLOWANCE: AllowanceSettings = {
  weekly: 200_000,
  threshold: 100_000,
  blocked: ["game", "betting"],
};
export const DEFAULT_LIXI_SPLIT: [number, number, number] = [50, 30, 20];
export const LIXI_POCKETS = ["Tiêu dần", "Để dành", "Mục tiêu"] as const;

/** Mức riêng tư gợi ý theo tuổi: con càng lớn, ba mẹ thấy càng ít. Con vẫn là người chọn. */
export function suggestedPrivacy(age: number): Privacy {
  if (age < 12) return "detail";
  if (age < 15) return "category";
  return "total";
}

/** Bốn ngăn của con học xa nhà. Ăn uống ~70% phần còn lại sau trọ và điện nước, Tự do nhận phần lẻ.
 *  Tổng các ngăn = tiền tháng. Trả null khi trọ + điện nước vượt tiền tháng. */
export function studyPockets(s: StudySettings): Pocket[] | null {
  const rest = s.monthly - s.rent - s.utilities;
  if (rest < 0) return null;
  const food = roundK(rest * 0.7);
  return [
    { id: "rent", name: "Trọ", balance: s.rent },
    { id: "utilities", name: "Điện nước", balance: s.utilities },
    { id: "food", name: "Ăn uống", balance: food },
    { id: "free", name: "Tự do", balance: rest - food },
  ];
}

export interface NewChild {
  name: string;
  age: number;
  scenario: Scenario;
  study?: StudySettings;
  allowance?: AllowanceSettings;
  kid?: KidSettings;
  chores?: ChoreInput[];
}

export interface ChoreInput {
  title: string;
  reward: ChoreReward;
  repeat: ChoreRepeat;
  extra?: boolean;
}

export const DEFAULT_KID: KidSettings = {
  weeklyCap: 50_000,
  threshold: 50_000,
  blocked: ["game", "betting"],
  goalShare: 100,
};

/** Nhiệm vụ gợi ý: việc thường ngày thưởng sao, việc thêm thưởng tiền (spec 05, nguyên tắc 2). */
export const DEFAULT_CHORES: ChoreInput[] = [
  { title: "Dọn giường", reward: { kind: "star", stars: 1 }, repeat: "daily" },
  { title: "Tự soạn cặp", reward: { kind: "star", stars: 1 }, repeat: "daily" },
  { title: "Rửa xe cùng ba", reward: { kind: "money", amount: 10_000 }, repeat: "weekly", extra: true },
];

/** Ba ngăn của con nhỏ: Tiêu dần (tiêu được), Mục tiêu và Để dành (khóa, rút ra cần ba mẹ). */
export function kidPockets(): Pocket[] {
  return [
    { id: "spend", name: "Tiêu dần", balance: 0 },
    { id: "goal", name: "Mục tiêu", balance: 0, locked: true },
    { id: "save", name: "Để dành", balance: 0, locked: true },
  ];
}

export function addChild(state: FamilyState, input: NewChild): { state: FamilyState; child: Child } {
  const seq = state.seq + 1;
  const id = `c${seq}`;
  const base: Child = {
    id,
    name: input.name.trim() || "Con",
    age: input.age,
    scenario: input.scenario,
    wallet: input.age < 15 ? "sub" : "verify_pending",
    privacy: null,
    invite: `NM-${(1000 + seq * 37).toString(36).toUpperCase()}${seq}`,
    autoAlert: true,
    pockets: [],
    incoming: [],
    txns: [],
    asks: [],
    stuck: [],
    receipts: [],
  };
  let child: Child = base;
  if (input.scenario === "study") {
    const study = input.study ?? DEFAULT_STUDY;
    const pockets = studyPockets(study) ?? studyPockets(DEFAULT_STUDY)!;
    child = {
      ...base,
      study,
      pockets: [...pockets, { id: "saving", name: "Tiết kiệm", balance: 0, locked: true }],
      incoming: [
        { id: `${id}-m0`, date: state.today, from: "Ba mẹ", amount: study.monthly, message: "Tiền tháng của con, ăn uống đầy đủ nha", sticker: "heart" },
      ],
    };
  } else if (input.scenario === "allowance") {
    const allowance = input.allowance ?? DEFAULT_ALLOWANCE;
    child = {
      ...base,
      allowance,
      pockets: [{ id: "spend", name: "Tiền tiêu vặt", balance: allowance.weekly }],
      incoming: [
        { id: `${id}-w0`, date: state.today, from: "Ba mẹ", amount: allowance.weekly, message: "Tuần mới vui nha con", sticker: "star" },
      ],
    };
  } else if (input.scenario === "kid") {
    child = {
      ...base,
      kid: { ...DEFAULT_KID, ...input.kid, blocked: [...(input.kid?.blocked ?? DEFAULT_KID.blocked)] },
      pockets: kidPockets(),
      chores: [],
      choreRuns: [],
      stars: 0,
      goals: [],
    };
  } else {
    child = {
      ...base,
      lixi: { stage: "collecting", split: [...DEFAULT_LIXI_SPLIT], parentOk: false, childOk: false },
      pockets: [{ id: "lixi", name: "Quỹ Lì Xì", balance: 0 }],
    };
  }
  let next: FamilyState = { ...state, seq, children: [...state.children, child] };
  if (input.scenario === "kid") {
    for (const ch of input.chores ?? DEFAULT_CHORES) next = addChore(next, id, ch);
  }
  return { state: next, child: next.children.find((c) => c.id === id)! };
}

export function acceptInvite(state: FamilyState, childId: string, privacy: Privacy): FamilyState {
  return updateChild(state, childId, (c) => ({ ...c, privacy }));
}

export function updateChild(state: FamilyState, childId: string, fn: (c: Child) => Child): FamilyState {
  return { ...state, children: state.children.map((c) => (c.id === childId ? fn(c) : c)) };
}

function nextId(state: FamilyState, prefix: string): [FamilyState, string] {
  const seq = state.seq + 1;
  return [{ ...state, seq }, `${prefix}${seq}`];
}

/* ---------- thông báo cho ba mẹ ---------- */

/** Việc con chủ động gửi (xin duyệt, "hơi kẹt") và lời nhắc chung khi con im lặng luôn được đẩy.
 *  Các loại khác (khen, gợi ý) chỉ đẩy khi tuần này chưa đủ trần, còn lại vào bản tin tuần. */
const ALWAYS_PUSH: NoticeKind[] = ["ask", "stuck", "stuck_generic", "chore", "goal"];

export function pushedThisWeek(state: FamilyState): number {
  const ws = weekStart(state.today);
  return state.notices.filter(
    (n) => n.pushed && !ALWAYS_PUSH.includes(n.kind) && n.date >= ws && n.date < addDays(ws, 7),
  ).length;
}

export function notifyParent(state: FamilyState, n: Omit<Notice, "id" | "date" | "pushed">): FamilyState {
  const [s, id] = nextId(state, "n");
  const pushed = ALWAYS_PUSH.includes(n.kind) || pushedThisWeek(s) < WEEKLY_NOTICE_CAP;
  return { ...s, notices: [...s.notices, { ...n, id, date: s.today, pushed }] };
}

export function markNotice(state: FamilyState, noticeId: string): FamilyState {
  return { ...state, notices: state.notices.map((n) => (n.id === noticeId ? { ...n, done: true } : n)) };
}

/* ---------- chi tiêu ---------- */

/** Ngăn con được tiêu theo tình huống. Trọ, Điện nước, Tiết kiệm, Để dành không bao giờ bị trừ khi chi. */
export function spendablePockets(c: Child): string[] {
  if (c.scenario === "study") return ["food", "free"];
  if (c.scenario === "allowance" || c.scenario === "kid") return ["spend"];
  // Lì xì: có ngăn Tiêu dần từ năm đã chia (kể cả khi đang gom lì xì năm mới).
  return pocket(c, "lx-0") ? ["lx-0"] : [];
}

/** Ngăn nhận tiền ba mẹ gửi thêm / tiền rút từ Quỹ khóa. */
export function mainPocket(c: Child): string {
  if (c.scenario === "study") return "free";
  if (c.scenario === "allowance" || c.scenario === "kid") return "spend";
  return pocket(c, "lx-0") ? "lx-0" : "lixi";
}

export function spendableTotal(c: Child): number {
  return spendablePockets(c).reduce((s, id) => s + (pocket(c, id)?.balance ?? 0), 0);
}

/** Ngày tiền mới về (hết kỳ hiện tại). */
export function nextRefill(c: Child, today: string): string | null {
  if (c.scenario === "study" && c.study) {
    const d = nextDayOfMonth(today, c.study.depositDay);
    return d === today ? nextDayOfMonth(addDays(today, 1), c.study.depositDay) : d;
  }
  if (c.scenario === "allowance") return addDays(weekStart(today), 7);
  return null;
}

/** "Hôm nay còn tiêu được": tiền tiêu được lúc đầu ngày chia đều cho số ngày tới lần tiền về,
 *  trừ phần đã tiêu hôm nay. Làm tròn xuống nghìn, không âm. */
export function todaySpendable(c: Child, today: string): number {
  const refill = nextRefill(c, today);
  const left = spendableTotal(c);
  if (!refill) return left;
  const spentToday = c.txns.filter((t) => t.date === today).reduce((s, t) => s + t.amount, 0);
  const days = Math.max(1, daysBetween(today, refill));
  return Math.max(0, roundK((left + spentToday) / days) - spentToday);
}

export interface SpendInput {
  merchant: string;
  category: Category;
  amount: number;
}
export type SpendOutcome = "ok" | "needs_ok" | "blocked" | "not_enough";

/** Kiểm tra một khoản chi trước khi trừ (không đổi state). */
export function checkSpend(c: Child, input: SpendInput): SpendOutcome {
  const rules = c.allowance ?? c.kid;
  if (rules?.blocked.includes(input.category)) return "blocked";
  if (input.amount > spendableTotal(c)) return "not_enough";
  if (rules && input.amount > rules.threshold) return "needs_ok";
  return "ok";
}

/** Trừ tiền: ăn uống trừ ngăn Ăn uống trước, còn lại trừ Tự do trước; ngăn đầu thiếu thì lấy ngăn kia. */
function debit(state: FamilyState, childId: string, input: SpendInput): FamilyState {
  const [s, id] = nextId(state, "t");
  return updateChild(s, childId, (c) => {
    const order = spendablePockets(c);
    if (c.scenario === "study" && input.category !== "food") order.reverse();
    let left = input.amount;
    const from: Txn["from"] = [];
    let next = c;
    for (const pid of order) {
      const take = Math.min(left, pocket(next, pid)?.balance ?? 0);
      if (take > 0) {
        next = setBalance(next, pid, -take);
        from.push({ pocket: pid, amount: take });
        left -= take;
      }
    }
    if (left > 0) return c; // không đủ: không trừ gì
    return { ...next, txns: [...next.txns, { id, date: s.today, ...input, from }] };
  });
}

/** Con chi một khoản: đủ điều kiện thì trừ luôn; vượt ngưỡng thì tạo yêu cầu duyệt và báo ba mẹ. */
export function spend(state: FamilyState, childId: string, input: SpendInput): { state: FamilyState; outcome: SpendOutcome } {
  const c = state.children.find((x) => x.id === childId);
  if (!c) return { state, outcome: "not_enough" };
  const outcome = checkSpend(c, input);
  if (outcome === "ok") return { state: debit(state, childId, input), outcome };
  if (outcome === "needs_ok") return { state: askParent(state, childId, input, "over_threshold"), outcome };
  return { state, outcome };
}

/** Con bấm "Xin ba mẹ?" (khoản bị chặn hoặc vượt ngưỡng). */
export function askParent(
  state: FamilyState,
  childId: string,
  input: SpendInput,
  reason: Ask["reason"],
): FamilyState {
  const [s, id] = nextId(state, "a");
  const c = s.children.find((x) => x.id === childId)!;
  const ask: Ask = { id, date: s.today, kind: "spend", status: "pending", reason, ...input };
  const withAsk = updateChild(s, childId, (x) => ({ ...x, asks: [...x.asks, ask] }));
  return notifyParent(withAsk, { childId, kind: "ask", askId: id, text: askText(c, ask) });
}

export function askText(c: Child, a: Ask): string {
  if (a.kind === "withdraw") return `${c.name} muốn rút ${shortVnd(a.amount)} từ Quỹ Để dành`;
  return `${c.name} xin ${shortVnd(a.amount)} cho ${a.merchant} (${CATEGORY_TEXT[a.category ?? "other"]})`;
}

/** Con xin rút từ Quỹ khóa (Để dành của Lì xì, Tiết kiệm của học xa nhà). */
export function askWithdraw(state: FamilyState, childId: string, pocketId: string, amount: number): FamilyState {
  const [s, id] = nextId(state, "a");
  const c = s.children.find((x) => x.id === childId)!;
  const p = pocket(c, pocketId);
  if (!p || amount <= 0 || amount > p.balance) return state;
  const ask: Ask = { id, date: s.today, kind: "withdraw", status: "pending", reason: "locked", amount, merchant: pocketId };
  const withAsk = updateChild(s, childId, (x) => ({ ...x, asks: [...x.asks, ask] }));
  return notifyParent(withAsk, { childId, kind: "ask", askId: id, text: askText(c, ask) });
}

/** Ba mẹ duyệt một chạm. Chi tiêu: trừ tiền nếu vẫn đủ. Rút Quỹ khóa: chuyển sang ngăn tiêu được. */
export function decideAsk(state: FamilyState, childId: string, askId: string, approve: boolean): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const a = c?.asks.find((x) => x.id === askId);
  if (!c || !a || a.status !== "pending") return state;
  let s = updateChild(state, childId, (x) => ({
    ...x,
    asks: x.asks.map((y) => (y.id === askId ? { ...y, status: approve ? "approved" : "declined" } : y)),
  }));
  s = { ...s, notices: s.notices.map((n) => (n.askId === askId ? { ...n, done: true } : n)) };
  if (!approve) return s;
  if (a.kind === "withdraw") {
    const to = mainPocket(c);
    return updateChild(s, childId, (x) => setBalance(setBalance(x, a.merchant!, -a.amount), to, a.amount));
  }
  const input = { merchant: a.merchant ?? "", category: a.category ?? "other", amount: a.amount };
  const after = s.children.find((x) => x.id === childId)!;
  if (input.amount > spendableTotal(after)) return s; // đã duyệt nhưng ví không còn đủ
  return debit(s, childId, input);
}

/* ---------- tiền vào (luôn kèm cảm xúc) ---------- */

export function receive(
  state: FamilyState,
  childId: string,
  to: string,
  gift: Omit<MoneyIn, "id" | "date">,
): FamilyState {
  if (gift.amount <= 0) return state;
  // Ngăn chưa có thì không nhận: ghi khoản nhận mà không cộng vào ngăn nào là mất tiền (sổ lệch).
  const c0 = state.children.find((x) => x.id === childId);
  if (!c0 || !pocket(c0, to)) return state;
  const [s, id] = nextId(state, "i");
  return updateChild(s, childId, (c) => ({
    ...setBalance(c, to, gift.amount),
    incoming: [...c.incoming, { ...gift, id, date: s.today, to }],
  }));
}

/* ---------- Lì xì ---------- */

export function lixiTotal(c: Child): number {
  return pocket(c, "lixi")?.balance ?? 0;
}

/** Ngày app gợi ý bật Quỹ Lì Xì (khoảng 23 tháng Chạp, ~7 ngày trước Tết). */
export function lixiSuggestFrom(tet = TET_2027): string {
  return addDays(tet, -7);
}

export function setLixiSplit(state: FamilyState, childId: string, split: [number, number, number]): FamilyState {
  // Đổi tỉ lệ thì cả hai phải chốt lại.
  return updateChild(state, childId, (c) =>
    c.lixi ? { ...c, lixi: { ...c.lixi, split, parentOk: false, childOk: false, stage: "splitting" } } : c,
  );
}

/** Ngăn nhận phần chia lì xì (Tiêu dần, Để dành, Mục tiêu). Con nhỏ dùng luôn ba ngăn của mình. */
export function lixiTargets(c: Child): [string, string, string] {
  return c.scenario === "kid" ? ["spend", "save", "goal"] : ["lx-0", "lx-1", "lx-2"];
}

/** Lời chúc lì xì của năm đang gom (sau lần chốt gần nhất). Dữ liệu cũ không có `to`: tính mọi khoản
 *  không phải ba mẹ gửi. */
export function lixiGiftsThisYear(c: Child): MoneyIn[] {
  const from = c.lixiYears?.at(-1)?.upTo ?? 0;
  return c.incoming.slice(from).filter((m) => m.to === "lixi" || (m.to === undefined && m.from !== "Ba mẹ"));
}

/** Một bên chốt tỉ lệ. Khi cả hai đã chốt: chia Quỹ Lì Xì vào 3 ngăn, Để dành bị khóa.
 *  Năm thứ hai trở đi CỘNG vào các ngăn đã có (không dựng lại, không mất số dư cũ) và ghi một dòng
 *  vào sổ lì xì. */
export function confirmLixiSplit(state: FamilyState, childId: string, who: "parent" | "child"): FamilyState {
  return updateChild(state, childId, (c) => {
    if (!c.lixi) return c;
    const lixi = { ...c.lixi, stage: "splitting" as const, [who === "parent" ? "parentOk" : "childOk"]: true };
    if (!(lixi.parentOk && lixi.childOk)) return { ...c, lixi };
    const total = lixiTotal(c);
    const parts = splitAmounts(total, lixi.split);
    const targets = lixiTargets(c);
    let pockets = c.pockets.map((p) => (p.id === "lixi" ? { ...p, balance: 0 } : p));
    targets.forEach((id, i) => {
      if (pockets.some((p) => p.id === id)) {
        pockets = pockets.map((p) => (p.id === id ? { ...p, balance: p.balance + parts[i] } : p));
      } else {
        pockets = [...pockets, { id, name: LIXI_POCKETS[i], balance: parts[i], locked: i === 1 }];
      }
    });
    const year: LixiYear = {
      year: Number(state.today.slice(0, 4)),
      date: state.today,
      total,
      givers: lixiGiftsThisYear(c).length,
      split: [...lixi.split],
      upTo: c.incoming.length,
    };
    return {
      ...c,
      pockets,
      lixi: { ...lixi, stage: "done", splitTotal: total },
      lixiYears: [...(c.lixiYears ?? []), year],
    };
  });
}

/** Tết mới: mở lại Quỹ Lì Xì (ngăn đã chia năm trước giữ nguyên). Con nhỏ chưa có Quỹ Lì Xì thì tạo. */
export function startLixiYear(state: FamilyState, childId: string): FamilyState {
  return updateChild(state, childId, (c) => {
    if (c.lixi && c.lixi.stage !== "done") return c;
    const pockets = pocket(c, "lixi") ? c.pockets : [...c.pockets, { id: "lixi", name: "Quỹ Lì Xì", balance: 0 }];
    const split = c.lixi?.split ?? DEFAULT_LIXI_SPLIT;
    return { ...c, pockets, lixi: { stage: "collecting", split: [...split], parentOk: false, childOk: false } };
  });
}

/** Phần Để dành tích lũy tới hôm nay (sổ lì xì). */
export function savedSoFar(c: Child): number {
  return pocket(c, lixiTargets(c)[1])?.balance ?? 0;
}

/* ---------- Học xa nhà ---------- */

/** Đến ngày đóng trọ: trả trọ và điện nước từ đúng ngăn, cả hai bên nhận biên nhận (không đẩy thông báo).
 *  Ngăn thiếu thì chỉ trả phần có, phần thiếu chờ (đã được "Con hơi kẹt" báo trước). */
export function payBills(state: FamilyState, childId: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c?.study) return state;
  const period = state.today.slice(0, 7);
  if (c.billsPaidFor === period) return state;
  const rent = Math.min(c.study.rent, pocket(c, "rent")?.balance ?? 0);
  const util = Math.min(c.study.utilities, pocket(c, "utilities")?.balance ?? 0);
  let s = state;
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    const [s2, id] = nextId(s, "r");
    s = s2;
    ids.push(id);
  }
  return updateChild(s, childId, (x) => ({
    ...setBalance(setBalance(x, "rent", -rent), "utilities", -util),
    billsPaidFor: period,
    receipts: [
      ...x.receipts,
      { id: ids[0], date: s.today, title: "Tiền trọ tháng " + Number(period.slice(5)), amount: rent },
      { id: ids[1], date: s.today, title: "Điện nước", amount: util },
    ],
  }));
}

/** Dự báo: hóa đơn sắp đến hạn (≤5 ngày) mà ngăn của nó không đủ thì thiếu bao nhiêu. */
export function forecastShortfall(c: Child, today: string): { amount: number; dueDate: string } | null {
  if (!c.study) return null;
  const due = nextDayOfMonth(today, c.study.rentDay);
  if (c.billsPaidFor === due.slice(0, 7)) return null;
  if (daysBetween(today, due) > STUCK_LOOKAHEAD_DAYS) return null;
  // Tiền tháng về trước hạn trọ thì ngăn Trọ sẽ được nạp đủ: không phải thiếu.
  const deposit = nextDayOfMonth(today, c.study.depositDay);
  if (deposit > today && deposit <= due) return null;
  const need = c.study.rent - (pocket(c, "rent")?.balance ?? 0) + (c.study.utilities - (pocket(c, "utilities")?.balance ?? 0));
  return need > 0 ? { amount: need, dueDate: due } : null;
}

/** Cuối tháng: tiền ăn uống + tự do còn dư chuyển vào Tiết kiệm; ba mẹ nhận một lời khen (thông báo thường). */
export function closeMonth(state: FamilyState, childId: string): { state: FamilyState; saved: number } {
  const c = state.children.find((x) => x.id === childId);
  if (!c?.study) return { state, saved: 0 };
  const saved = (pocket(c, "food")?.balance ?? 0) + (pocket(c, "free")?.balance ?? 0);
  let s = updateChild(state, childId, (x) => ({
    ...x,
    pockets: x.pockets.map((p) =>
      p.id === "food" || p.id === "free" ? { ...p, balance: 0 } : p.id === "saving" ? { ...p, balance: p.balance + saved } : p,
    ),
  }));
  if (saved > 0) {
    s = notifyParent(s, {
      childId,
      kind: "praise",
      text: `Tháng này ${c.name} tiêu khéo, để dành được ${shortVnd(saved)}. Ba mẹ khen con một câu nhé.`,
    });
  }
  return { state: s, saved };
}

/** Ngày nạp tiền tháng: chia lại vào 4 ngăn (ngăn còn dư thì chỉ nạp phần thiếu, phần thừa vào Tự do). */
export function depositMonth(state: FamilyState, childId: string, message: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c?.study) return state;
  const target = studyPockets(c.study);
  if (!target) return state;
  let left = c.study.monthly;
  let s = receive(state, childId, "free", { from: "Ba mẹ", amount: c.study.monthly, message, sticker: "heart" });
  // Đã cộng cả vào Tự do; giờ chuyển nội bộ sang các ngăn cho đủ mức.
  for (const t of target.filter((p) => p.id !== "free")) {
    const cur = pocket(s.children.find((x) => x.id === childId)!, t.id)?.balance ?? 0;
    const top = Math.min(left, Math.max(0, t.balance - cur));
    left -= top;
    s = updateChild(s, childId, (x) => setBalance(setBalance(x, "free", -top), t.id, top));
  }
  return updateChild(s, childId, (x) => ({ ...x, billsPaidFor: undefined }));
}

/** Chủ trọ báo giá mới: ngăn Trọ đang giữ theo giá cũ nên có thể thiếu (dự báo "Con hơi kẹt" sẽ thấy). */
export function changeRent(state: FamilyState, childId: string, rent: number): FamilyState {
  return autoForecast(
    updateChild(state, childId, (c) => (c.study ? { ...c, study: { ...c.study, rent } } : c)),
    childId,
  );
}

/* ---------- Tiền tiêu vặt ---------- */

export function weeklyTopUp(state: FamilyState, childId: string, message: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c?.allowance) return state;
  return receive(state, childId, "spend", { from: "Ba mẹ", amount: c.allowance.weekly, message, sticker: "star" });
}

/* ---------- "Con hơi kẹt" ---------- */

export function openStuck(c: Child): Stuck | undefined {
  return c.stuck.find((x) => x.status === "asked_child");
}

/** Bắt đầu: con tự bấm, hoặc app dự báo thiếu. Chỉ con thấy, ba mẹ chưa biết gì. */
export function startStuck(state: FamilyState, childId: string, source: Stuck["source"]): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c || openStuck(c)) return state;
  const f = forecastShortfall(c, state.today);
  if (source === "forecast" && !f) return state;
  const [s, id] = nextId(state, "k");
  const st: Stuck = { id, date: s.today, source, shortfall: f?.amount ?? 0, dueDate: f?.dueDate, status: "asked_child" };
  return updateChild(s, childId, (x) => ({ ...x, stuck: [...x.stuck, st] }));
}

/** App tự thấy thiếu tiền cho hóa đơn sắp tới: mở "Con hơi kẹt" cho con (mỗi kỳ hóa đơn một lần). */
export function autoForecast(state: FamilyState, childId: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const f = c && forecastShortfall(c, state.today);
  if (!c || !f || c.stuck.some((k) => k.dueDate === f.dueDate)) return state;
  return startStuck(state, childId, "forecast");
}

/** Con chọn gửi: ba mẹ nhận lời nhắc theo hướng tình cảm, kèm câu con chọn và (nếu con muốn) số tiền. */
export function sendStuck(
  state: FamilyState,
  childId: string,
  stuckId: string,
  message: string,
  amount: number | null,
): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c) return state;
  const s = updateChild(state, childId, (x) => ({
    ...x,
    stuck: x.stuck.map((k) => (k.id === stuckId ? { ...k, status: "sent", message, amount } : k)),
  }));
  const tail = amount ? ` (con cần khoảng ${shortVnd(amount)})` : "";
  return notifyParent(s, {
    childId,
    kind: "stuck",
    stuckId,
    text: `${c.name} nhắn: "${message}"${tail}. Dạo này con có vẻ bận rộn, ba mẹ gọi hỏi thăm con nhé.`,
  });
}

/** Con chọn tự lo: không báo ai. */
export function dismissStuck(state: FamilyState, childId: string, stuckId: string): FamilyState {
  return updateChild(state, childId, (x) => ({
    ...x,
    stuck: x.stuck.map((k) => (k.id === stuckId ? { ...k, status: "dismissed" } : k)),
  }));
}

/** Sát hạn (còn ≤1 ngày) mà con chưa phản hồi, con đã bật cảnh báo tự động và vẫn thiếu:
 *  ba mẹ nhận một lời nhắc chung chung, không có con số. Con đã chọn "tự lo" thì tôn trọng, không báo. */
export function checkSilentStuck(state: FamilyState, childId: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const k = c && openStuck(c);
  if (!c || !k || !c.autoAlert || !k.dueDate) return state;
  if (daysBetween(state.today, k.dueDate) > 1) return state;
  if (!forecastShortfall(c, state.today)) return state;
  const s = updateChild(state, childId, (x) => ({
    ...x,
    stuck: x.stuck.map((y) => (y.id === k.id ? { ...y, status: "auto_nudged" } : y)),
  }));
  return notifyParent(s, {
    childId,
    kind: "stuck_generic",
    stuckId: k.id,
    text: `Dạo này ${c.name} có vẻ bận, ba mẹ gọi hỏi thăm con một chút nhé.`,
  });
}

/** Ba mẹ gửi chút tiền kèm lời nhắn. Bên trong: bù ngăn hóa đơn đang thiếu trước, còn lại vào ngăn tiêu được.
 *  Con chỉ thấy số tiền và lời nhắn của ba mẹ. */
export function parentSend(
  state: FamilyState,
  childId: string,
  amount: number,
  message: string,
  sticker?: Sticker,
): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c || amount <= 0) return state;
  const main = mainPocket(c);
  let s = receive(state, childId, main, { from: "Ba mẹ", amount, message, sticker });
  let left = amount;
  if (c.study) {
    for (const [pid, full] of [
      ["rent", c.study.rent],
      ["utilities", c.study.utilities],
    ] as const) {
      const cur = pocket(s.children.find((x) => x.id === childId)!, pid)?.balance ?? 0;
      const top = c.billsPaidFor === s.today.slice(0, 7) ? 0 : Math.min(left, Math.max(0, full - cur));
      left -= top;
      s = updateChild(s, childId, (x) => setBalance(setBalance(x, main, -top), pid, top));
    }
  }
  return closeStuckNotices(s, childId);
}

/** Ba mẹ bấm "Gọi con" hoặc đã gửi tiền: các lời nhắc "hơi kẹt" của con này xong. */
export function closeStuckNotices(state: FamilyState, childId: string): FamilyState {
  const s = updateChild(state, childId, (x) => ({
    ...x,
    stuck: x.stuck.map((k) => (k.status === "sent" || k.status === "auto_nudged" ? { ...k, status: "answered" } : k)),
  }));
  return {
    ...s,
    notices: s.notices.map((n) =>
      n.childId === childId && (n.kind === "stuck" || n.kind === "stuck_generic") ? { ...n, done: true } : n,
    ),
  };
}

/* ---------- Sang ngày mới (bản demo tua thời gian) ---------- */

/** Qua một ngày: ngày nạp thì đóng tháng cũ rồi nạp tháng mới, ngày đóng trọ thì trả hóa đơn,
 *  thứ Hai thì nạp tiền tiêu vặt; sau đó dự báo thiếu tiền và kiểm tra lời nhắc khi con im lặng. */
export function advanceDay(state: FamilyState): FamilyState {
  let s: FamilyState = { ...state, today: addDays(state.today, 1) };
  const day = Number(s.today.slice(8));
  for (const c of state.children) {
    if (c.study) {
      if (day === c.study.depositDay) {
        s = closeMonth(s, c.id).state;
        s = depositMonth(s, c.id, "Tiền tháng mới của con nè, ăn uống đầy đủ nha");
      }
      if (day === c.study.rentDay) s = payBills(s, c.id);
    }
    if (c.allowance && s.today === weekStart(s.today)) s = weeklyTopUp(s, c.id, "Tuần mới vui nha con");
    if (c.chores) s = ensureRuns(s, c.id);
    s = autoForecast(s, c.id);
    s = checkSilentStuck(s, c.id);
  }
  return s;
}

/** Theo kịp ngày của app (VD app đã sang ngày mới): qua từng ngày để không bỏ sót ngày nạp, ngày trả trọ.
 *  Chưa có con thì chỉ đổi ngày. Tối đa 62 ngày một lần. */
export function catchUpTo(state: FamilyState, date: string): FamilyState {
  if (date <= state.today) return state;
  if (state.children.length === 0) return { ...state, today: date };
  let s = state;
  for (let i = 0; i < 62 && s.today < date; i++) s = advanceDay(s);
  return s;
}

/** Một câu trạng thái của con cho ba mẹ (thẻ trên Tổng quan, đầu màn Nhà Mình). */
export function childStatus(state: FamilyState, c: Child): { tone: "ok" | "attention" | "waiting"; text: string } {
  if (!c.privacy) return { tone: "waiting", text: `Chờ ${c.name} nhận lời mời` };
  const open = state.notices.filter((n) => n.childId === c.id && !n.done && n.pushed);
  if (open.some((n) => n.kind === "stuck" || n.kind === "stuck_generic"))
    return { tone: "attention", text: `${c.name} vừa nhắn cho ba mẹ` };
  const asks = open.filter((n) => n.kind === "ask").length;
  if (asks > 0) return { tone: "attention", text: `${c.name} đang chờ ba mẹ duyệt ${asks} khoản` };
  const goal = c.goals?.find((g) => g.status === "proposed");
  if (goal) return { tone: "attention", text: `${c.name} muốn để dành mua ${goal.title}` };
  const done = choresWaiting(c).length;
  if (done > 0) return { tone: "attention", text: `${c.name} làm xong ${done} việc, chờ ba mẹ xem` };
  return { tone: "ok", text: `${c.name} đang ổn` };
}

/* ---------- Ba mẹ thấy gì (theo mức riêng tư con chọn) ---------- */

export interface ParentView {
  privacy: Privacy | null;
  spent: number;
  byCategory?: { category: Category; amount: number }[];
  txns?: Txn[];
}

export function parentView(c: Child): ParentView {
  const spent = c.txns.reduce((s, t) => s + t.amount, 0);
  if (!c.privacy) return { privacy: null, spent: 0 };
  if (c.privacy === "total") return { privacy: "total", spent };
  const map = new Map<Category, number>();
  for (const t of c.txns) map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
  const byCategory = [...map.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  if (c.privacy === "category") return { privacy: "category", spent, byCategory };
  return { privacy: "detail", spent, byCategory, txns: [...c.txns].reverse() };
}

/** Gợi ý ba mẹ nới quyền khi con lớn hơn mức đang xem (VD con 15 tuổi mà ba mẹ vẫn xem chi tiết). */
export function privacyNudge(c: Child): Privacy | null {
  if (!c.privacy) return null;
  const rank: Record<Privacy, number> = { detail: 0, category: 1, total: 2 };
  const s = suggestedPrivacy(c.age);
  return rank[c.privacy] < rank[s] ? s : null;
}

/** Khoản ba mẹ gửi con qua Nhà Mình (merchant "Nhà Mình · <tên>", mô tả "Chuyển cho <tên> qua Nhà Mình").
 *  Không hoàn tác / đổi Quỹ được: tiền đã sang phía con. */
export function isFamilyTransfer(text: string | null | undefined): boolean {
  const t = (text ?? "").trim();
  return t.includes("Nhà Mình · ") || /qua Nhà Mình$/.test(t);
}

/* ---------- định dạng ---------- */

export function shortVnd(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")}tr`;
  return `${Math.round(n / 1000)}k`;
}

/* ---------- Con nhỏ: nhiệm vụ ---------- */

/** Giữ sổ nhiệm vụ gọn: bỏ lần làm đã xong / hết hạn quá ngần này ngày (giới hạn dung lượng Nhà Mình). */
const RUN_KEEP_DAYS = 60;

export function periodOf(repeat: ChoreRepeat, today: string): string {
  if (repeat === "daily") return today;
  if (repeat === "weekly") return weekStart(today);
  return "once";
}

/** Ba mẹ thêm nhiệm vụ. Tiền thưởng phải là bội số 1.000đ và không quá trần tuần; sao từ 1 đến 5. */
export function addChore(state: FamilyState, childId: string, input: ChoreInput): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const title = input.title.trim().slice(0, 40);
  if (!c?.kid || !title) return state;
  const r = input.reward;
  if (r.kind === "money" && (r.amount <= 0 || r.amount % 1000 !== 0 || r.amount > c.kid.weeklyCap)) return state;
  if (r.kind === "star" && (r.stars < 1 || r.stars > 5)) return state;
  const [s, id] = nextId(state, "h");
  const chore: Chore = { id, title, reward: r, repeat: input.repeat, extra: input.extra ?? r.kind === "money" };
  return ensureRuns(updateChild(s, childId, (x) => ({ ...x, chores: [...(x.chores ?? []), chore] })), childId);
}

export function setChorePaused(state: FamilyState, childId: string, choreId: string, paused: boolean): FamilyState {
  const next = updateChild(state, childId, (c) => ({
    ...c,
    chores: (c.chores ?? []).map((h) => (h.id === choreId ? { ...h, paused } : h)),
  }));
  return paused ? next : ensureRuns(next, childId);
}

/** Đầu mỗi kỳ: tạo lần làm mới cho nhiệm vụ đang bật; lần cũ chưa làm thì hết hạn lặng lẽ
 *  (không thông báo, không ghi "trễ", không trừ gì). Gọi nhiều lần trong một kỳ không tạo trùng. */
export function ensureRuns(state: FamilyState, childId: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c?.chores) return state;
  const today = state.today;
  const chores = c.chores;
  let runs = (c.choreRuns ?? []).map((r) => {
    const h = chores.find((x) => x.id === r.choreId);
    if (!h || r.status !== "todo" || h.repeat === "once") return r;
    return r.period !== periodOf(h.repeat, today) ? { ...r, status: "expired" as const } : r;
  });
  runs = runs.filter(
    (r) => !((r.status === "approved" || r.status === "expired") && daysBetween(r.date, today) > RUN_KEEP_DAYS),
  );
  let seq = state.seq;
  for (const h of chores) {
    if (h.paused) continue;
    const period = periodOf(h.repeat, today);
    if (runs.some((r) => r.choreId === h.id && r.period === period)) continue;
    seq += 1;
    runs = [...runs, { id: `r${seq}`, choreId: h.id, period, date: today, status: "todo" }];
  }
  return updateChild({ ...state, seq }, childId, (x) => ({ ...x, choreRuns: runs }));
}

/** Việc của con hôm nay (lần làm của kỳ hiện tại, kèm nhiệm vụ). */
export function todayChores(c: Child, today: string): { run: ChoreRun; chore: Chore }[] {
  const out: { run: ChoreRun; chore: Chore }[] = [];
  for (const h of c.chores ?? []) {
    const period = periodOf(h.repeat, today);
    const run = (c.choreRuns ?? []).find((r) => r.choreId === h.id && r.period === period);
    if (!run || run.status === "expired") continue;
    if (h.paused && run.status === "todo") continue;
    // Việc một lần đã xong từ hôm trước thì thôi hiện.
    if (h.repeat === "once" && run.status === "approved" && run.decidedAt !== today) continue;
    out.push({ run, chore: h });
  }
  return out;
}

/** Lần làm con đã báo xong, đang chờ ba mẹ xem. */
export function choresWaiting(c: Child): { run: ChoreRun; chore: Chore }[] {
  return (c.choreRuns ?? [])
    .filter((r) => r.status === "done_by_child")
    .map((run) => ({ run, chore: (c.chores ?? []).find((h) => h.id === run.choreId)! }))
    .filter((x) => x.chore);
}

/** Một thông báo gom cho ba mẹ (không đẩy từng việc): cập nhật số việc đang chờ, hết việc thì đóng. */
function syncChoreNotice(state: FamilyState, childId: string): FamilyState {
  const c = state.children.find((x) => x.id === childId)!;
  const n = choresWaiting(c).length;
  const open = state.notices.find((x) => x.childId === childId && x.kind === "chore" && !x.done);
  if (n === 0) {
    return open ? { ...state, notices: state.notices.map((x) => (x.id === open.id ? { ...x, done: true } : x)) } : state;
  }
  const text = `${c.name} làm xong ${n} việc, ba mẹ xem nhé.`;
  if (open) return { ...state, notices: state.notices.map((x) => (x.id === open.id ? { ...x, text, date: state.today } : x)) };
  return notifyParent(state, { childId, kind: "chore", text });
}

function setRun(state: FamilyState, childId: string, runId: string, fn: (r: ChoreRun) => ChoreRun): FamilyState {
  return updateChild(state, childId, (c) => ({
    ...c,
    choreRuns: (c.choreRuns ?? []).map((r) => (r.id === runId ? fn(r) : r)),
  }));
}

function findRun(state: FamilyState, childId: string, runId: string) {
  const c = state.children.find((x) => x.id === childId);
  const run = c?.choreRuns?.find((r) => r.id === runId);
  const chore = run && c?.chores?.find((h) => h.id === run.choreId);
  return { c, run, chore };
}

/** Con bấm "Con làm xong rồi". */
export function markChoreDone(state: FamilyState, childId: string, runId: string): FamilyState {
  const { run } = findRun(state, childId, runId);
  if (!run || run.status !== "todo") return state;
  const s = setRun(state, childId, runId, (r) => ({ ...r, status: "done_by_child", doneAt: state.today, redoNote: undefined }));
  return syncChoreNotice(s, childId);
}

/** Câu ba mẹ chọn khi nhờ con làm lại (không nhập chữ tự do ở bản đầu). */
export const REDO_NOTES = ["Còn chút xíu nữa thôi", "Mai mình làm lại nha"];

/** Ba mẹ "Làm lại chút nha": về chưa làm, kèm câu chọn sẵn. Không có nút từ chối, không phạt. */
export function redoChore(state: FamilyState, childId: string, runId: string, note: string): FamilyState {
  const { run } = findRun(state, childId, runId);
  if (!run || run.status !== "done_by_child") return state;
  const s = setRun(state, childId, runId, (r) => ({ ...r, status: "todo", redoNote: note }));
  return syncChoreNotice(s, childId);
}

/** Tiền thưởng (bằng tiền) đã trả tuần này. */
export function rewardPaidThisWeek(c: Child, today: string): number {
  const ws = weekStart(today);
  const we = addDays(ws, 7);
  return c.incoming.filter((m) => m.kind === "reward" && m.date >= ws && m.date < we).reduce((s, m) => s + m.amount, 0);
}

/** Tuần này còn thưởng tiền được bao nhiêu trước khi chạm trần ba mẹ đặt. */
export function rewardRoom(c: Child, today: string): number {
  return Math.max(0, (c.kid?.weeklyCap ?? 0) - rewardPaidThisWeek(c, today));
}

/** Ba mẹ "Giỏi lắm". Thưởng sao: cộng sao. Thưởng tiền: chỉ ghi phía con (nơi gọi phải trừ Quỹ ba mẹ
 *  trước, như "Gửi chút tiền"); vượt trần tuần thì không làm gì. Tiền vào ngăn Mục tiêu theo `goalShare`
 *  khi con đang có mục tiêu, phần còn lại vào Tiêu dần. */
export function approveChore(state: FamilyState, childId: string, runId: string): FamilyState {
  const { c, run, chore } = findRun(state, childId, runId);
  if (!c || !run || !chore || run.status !== "done_by_child") return state;
  let s = state;
  const r = chore.reward;
  if (r.kind === "money") {
    if (r.amount > rewardRoom(c, state.today)) return state;
    s = receive(s, childId, "spend", {
      from: "Ba mẹ",
      amount: r.amount,
      message: `Thưởng: ${chore.title}`,
      sticker: "star",
      kind: "reward",
    });
    const share = activeGoal(c) ? (c.kid?.goalShare ?? 100) : 0;
    const toGoal = share >= 100 ? r.amount : roundK((r.amount * share) / 100);
    if (toGoal > 0) s = updateChild(s, childId, (x) => setBalance(setBalance(x, "spend", -toGoal), "goal", toGoal));
  } else {
    s = updateChild(s, childId, (x) => ({ ...x, stars: (x.stars ?? 0) + r.stars }));
  }
  s = setRun(s, childId, runId, (x) => ({ ...x, status: "approved", decidedAt: state.today }));
  return syncChoreNotice(s, childId);
}

/* ---------- Con nhỏ: mục tiêu ---------- */

/** Ảnh minh họa có sẵn cho mục tiêu (icon nét, không tải ảnh lên). */
export const GOAL_IMAGES = ["box", "book", "bag", "star", "sparkle", "ticket"] as const;

/** Giá mua thật được cao hơn giá đã đặt tối đa 20% mà không phải xin lại. */
export const GOAL_PRICE_SLACK = 0.2;

export function activeGoal(c: Child): KidGoal | undefined {
  return c.goals?.find((g) => g.status === "active");
}
/** Mục tiêu đang chờ ba mẹ hoặc đang để dành (mỗi lúc chỉ một). */
export function openGoal(c: Child): KidGoal | undefined {
  return c.goals?.find((g) => g.status === "proposed" || g.status === "active");
}
export function goalSaved(c: Child): number {
  return pocket(c, "goal")?.balance ?? 0;
}
export function goalLeft(c: Child): number {
  const g = activeGoal(c);
  return g ? Math.max(0, g.price - goalSaved(c)) : 0;
}

/** "Làm thêm N việc là đủ": theo tiền thưởng trung bình mỗi việc trong 4 tuần gần nhất.
 *  Chưa có lần thưởng tiền nào thì null (bỏ vế này). */
export function choresToGo(c: Child, today: string): number | null {
  const left = goalLeft(c);
  if (left <= 0) return 0;
  const since = addDays(today, -28);
  const paid = c.incoming.filter((m) => m.kind === "reward" && m.date >= since).map((m) => m.amount);
  if (paid.length === 0) return null;
  const share = (c.kid?.goalShare ?? 100) / 100;
  const avg = (paid.reduce((s, x) => s + x, 0) / paid.length) * share;
  return avg > 0 ? Math.ceil(left / avg) : null;
}

/** Con đặt mục tiêu: chờ ba mẹ đồng ý (một lần). Đang có mục tiêu thì không đặt thêm. */
export function proposeGoal(
  state: FamilyState,
  childId: string,
  input: { title: string; price: number; image: string },
): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const title = input.title.trim().slice(0, 40);
  if (!c?.kid || openGoal(c) || !title || input.price <= 0) return state;
  const [s, id] = nextId(state, "g");
  const goal: KidGoal = { id, title, price: input.price, image: input.image, status: "proposed", date: s.today };
  const next = updateChild(s, childId, (x) => ({ ...x, goals: [...(x.goals ?? []), goal] }));
  return notifyParent(next, {
    childId,
    kind: "goal",
    goalId: id,
    text: `${c.name} muốn để dành mua ${title} (${shortVnd(input.price)}). Đồng ý thì con tự mua khi đủ tiền.`,
  });
}

/** Ba mẹ "Đồng ý" (cho phép con tự mua khi đủ) hoặc "Mình bàn thêm nha". */
export function decideGoal(state: FamilyState, childId: string, goalId: string, approve: boolean): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const g = c?.goals?.find((x) => x.id === goalId);
  if (!g || g.status !== "proposed") return state;
  const s = updateChild(state, childId, (x) => ({
    ...x,
    goals: (x.goals ?? []).map((y) =>
      y.id === goalId ? { ...y, status: approve ? "active" : "declined", approvedAt: approve ? state.today : undefined } : y,
    ),
  }));
  return { ...s, notices: s.notices.map((n) => (n.goalId === goalId ? { ...n, done: true } : n)) };
}

/** Con bỏ tiền từ Tiêu dần vào Mục tiêu (chuyển nội bộ, tổng không đổi). */
export function saveToGoal(state: FamilyState, childId: string, amount: number): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c || !activeGoal(c) || amount <= 0 || amount > (pocket(c, "spend")?.balance ?? 0)) return state;
  return updateChild(state, childId, (x) => setBalance(setBalance(x, "spend", -amount), "goal", amount));
}

/** Ba mẹ góp thêm vào mục tiêu (tối đa tới khi đủ giá). Như thưởng tiền: nơi gọi trừ Quỹ ba mẹ trước. */
export function matchGoal(state: FamilyState, childId: string, amount: number, message: string, sticker: Sticker = "heart"): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  if (!c || !activeGoal(c)) return state;
  const add = Math.min(amount, goalLeft(c));
  if (add <= 0) return state;
  return receive(state, childId, "goal", { from: "Ba mẹ", amount: add, message, sticker, kind: "match" });
}

export type BuyOutcome = "ok" | "not_enough" | "too_high" | "no_goal";

/** Đủ tiền thì con tự mua: không cần ba mẹ duyệt lại (đã đồng ý lúc tạo). Giá thật cao hơn giá đặt quá
 *  20% thì không mua (con nhờ ba mẹ xem lại). Tiền thừa trong Mục tiêu về Tiêu dần. */
export function buyGoal(state: FamilyState, childId: string, price?: number): { state: FamilyState; outcome: BuyOutcome } {
  const c = state.children.find((x) => x.id === childId);
  const g = c && activeGoal(c);
  if (!c || !g) return { state, outcome: "no_goal" };
  const paid = price ?? g.price;
  if (paid <= 0) return { state, outcome: "not_enough" };
  if (paid > g.price * (1 + GOAL_PRICE_SLACK)) return { state, outcome: "too_high" };
  const saved = goalSaved(c);
  if (saved < paid) return { state, outcome: "not_enough" };
  const [s, tid] = nextId(state, "t");
  const days = daysBetween(g.approvedAt ?? g.date, s.today);
  let next = updateChild(s, childId, (x) => {
    const after = setBalance(setBalance(x, "goal", -saved), "spend", saved - paid);
    return {
      ...after,
      txns: [...after.txns, { id: tid, date: s.today, merchant: g.title, category: "other", amount: paid, from: [{ pocket: "goal", amount: paid }] }],
      goals: (after.goals ?? []).map((y) => (y.id === g.id ? { ...y, status: "bought", boughtAt: s.today, paid } : y)),
    };
  });
  next = notifyParent(next, {
    childId,
    kind: "praise",
    text: `${c.name} đã tự mua được ${g.title} sau ${days} ngày để dành. Ba mẹ khen con một câu nhé.`,
  });
  return { state: next, outcome: "ok" };
}

/** Con đổi ý: tiền trong Mục tiêu về Tiêu dần, không mất đồng nào. Ba mẹ nhận tin, không cần duyệt. */
export function dropGoal(state: FamilyState, childId: string): FamilyState {
  const c = state.children.find((x) => x.id === childId);
  const g = c && openGoal(c);
  if (!c || !g) return state;
  const moved = g.status === "active" ? goalSaved(c) : 0;
  let s = updateChild(state, childId, (x) => ({
    ...setBalance(setBalance(x, "goal", -moved), "spend", moved),
    goals: (x.goals ?? []).map((y) => (y.id === g.id ? { ...y, status: "dropped" } : y)),
  }));
  s = { ...s, notices: s.notices.map((n) => (n.goalId === g.id ? { ...n, done: true } : n)) };
  if (g.status !== "active") return s;
  return notifyParent(s, {
    childId,
    kind: "info",
    text: `${c.name} đổi ý, thôi để dành mua ${g.title}. Tiền đã về ngăn Tiêu dần của con.`,
  });
}
