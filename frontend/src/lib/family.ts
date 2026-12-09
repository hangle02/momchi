/* Nhà Mình (bản thử): ba mẹ và con cùng dùng Quỹ.
 *
 * Toàn bộ là logic thuần trên một state lưu ở máy (localStorage, xem familyStore.ts), chưa có backend.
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

export type Scenario = "lixi" | "study" | "allowance";
export type Privacy = "total" | "category" | "detail";
export type Category = "food" | "transport" | "study" | "fun" | "game" | "betting" | "bills" | "other";
export type Sticker = "heart" | "star" | "sparkle";

export const SCENARIO_TEXT: Record<Scenario, { title: string; sub: string }> = {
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
}

export type NoticeKind = "ask" | "stuck" | "stuck_generic" | "praise" | "info";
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
  } else {
    child = {
      ...base,
      lixi: { stage: "collecting", split: [...DEFAULT_LIXI_SPLIT], parentOk: false, childOk: false },
      pockets: [{ id: "lixi", name: "Quỹ Lì Xì", balance: 0 }],
    };
  }
  return { state: { ...state, seq, children: [...state.children, child] }, child };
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
const ALWAYS_PUSH: NoticeKind[] = ["ask", "stuck", "stuck_generic"];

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
  if (c.scenario === "allowance") return ["spend"];
  return c.lixi?.stage === "done" ? ["lx-0"] : [];
}

/** Ngăn nhận tiền ba mẹ gửi thêm / tiền rút từ Quỹ khóa. */
export function mainPocket(c: Child): string {
  if (c.scenario === "study") return "free";
  if (c.scenario === "allowance") return "spend";
  return c.lixi?.stage === "done" ? "lx-0" : "lixi";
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
  if (c.allowance?.blocked.includes(input.category)) return "blocked";
  if (input.amount > spendableTotal(c)) return "not_enough";
  if (c.allowance && input.amount > c.allowance.threshold) return "needs_ok";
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
  const [s, id] = nextId(state, "i");
  return updateChild(s, childId, (c) => ({
    ...setBalance(c, to, gift.amount),
    incoming: [...c.incoming, { ...gift, id, date: s.today }],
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

/** Một bên chốt tỉ lệ. Khi cả hai đã chốt: chia Quỹ Lì Xì vào 3 Quỹ, Để dành bị khóa. */
export function confirmLixiSplit(state: FamilyState, childId: string, who: "parent" | "child"): FamilyState {
  return updateChild(state, childId, (c) => {
    if (!c.lixi) return c;
    const lixi = { ...c.lixi, stage: "splitting" as const, [who === "parent" ? "parentOk" : "childOk"]: true };
    if (!(lixi.parentOk && lixi.childOk)) return { ...c, lixi };
    const total = lixiTotal(c);
    const parts = splitAmounts(total, lixi.split);
    const pockets: Pocket[] = [
      { id: "lixi", name: "Quỹ Lì Xì", balance: 0 },
      ...LIXI_POCKETS.map((name, i) => ({ id: `lx-${i}`, name, balance: parts[i], locked: i === 1 })),
    ];
    return { ...c, pockets, lixi: { ...lixi, stage: "done", splitTotal: total } };
  });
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
