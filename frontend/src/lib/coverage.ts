// Độ phủ theo nhịp chi thật (design.md §5). Mirror `fund_need` / `fund_coverage` trong
// backend/app/rules/engine.py và `expected_spend` trong backend/app/analyzer/patterns.py.
// Thuần, deterministic; ngày là ISO "YYYY-MM-DD" (UTC để không lệch múi giờ).
import type {
  Analysis,
  Fund,
  IncomeForecast,
  Rule,
  SpendingRhythm,
  Transaction,
  UserState,
} from "./types";

/** Không có nhu cầu (khớp `NO_NEED_COVERAGE` ở backend). */
export const NO_NEED_COVERAGE = 10;
/** Khoản thu "chắc chắn" (design.md §7D: thu không đều chỉ tính một phần). */
export const CERTAIN_INCOME = 0.95;
const DAY_MS = 86_400_000;

function toTime(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function toIso(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  return toIso(toTime(iso) + n * DAY_MS);
}

/** Số ngày từ `from` tới `to` (âm nếu `to` trước `from`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

/** Thứ trong tuần kiểu Python: 0 = thứ 2 … 6 = chủ nhật. */
export function weekdayOf(iso: string): number {
  return (new Date(toTime(iso)).getUTCDay() + 6) % 7;
}

/** Nhu cầu chi dự kiến trong [start, end] (tính cả 2 đầu) theo nhịp thật, không chia đều. */
export function expectedSpend(r: SpendingRhythm, start: string, end: string): number {
  const days = daysBetween(start, end) + 1;
  if (days <= 0) return 0;
  let total = r.daily_baseline * days;
  if (r.cadence === "weekly_lump" && r.lump_weekday != null) {
    for (let i = 0; i < days; i++) {
      if (weekdayOf(addDays(start, i)) === r.lump_weekday) total += r.typical_lump;
    }
  }
  return total;
}

/** Lần có tiền tiếp theo: khoản chắc chắn đầu tiên SAU hôm nay → khoản bất kỳ → hôm nay + 30.
 *  Khoản thu chắc chắn rơi đúng hôm nay không phải "lần tiếp theo": nó coi như đã về
 *  (xem `settleTodayIncome`), khớp backend (`coverage_end`, `forecast_income`). */
export function nextIncomeDate(upcoming: IncomeForecast[], today: string): string {
  const after = upcoming.filter((i) => i.date > today).sort((a, b) => a.date.localeCompare(b.date));
  return (
    after.find((i) => i.certainty >= CERTAIN_INCOME)?.date ?? after[0]?.date ?? addDays(today, 30)
  );
}

/** Tổng các khoản thu chắc chắn dự kiến về đúng hôm nay mà chưa có trong giao dịch. */
export function incomeToday(upcoming: IncomeForecast[], today: string): number {
  return upcoming
    .filter((i) => i.date === today && i.certainty >= CERTAIN_INCOME)
    .reduce((s, i) => s + i.amount, 0);
}

/** Coi khoản thu chắc chắn của hôm nay như đã về: chia theo quy tắc `on_income_split` (nếu đạt
 *  mức tối thiểu), phần còn lại (hoặc cả khoản nếu không có quy tắc) nằm ở ví. Chỉ để tính độ phủ,
 *  không đổi số dư hiển thị. */
export function settleTodayIncome(state: UserState, upcoming: IncomeForecast[]): UserState {
  const income = incomeToday(upcoming, state.today);
  if (income <= 0) return state;
  const split = state.rules.find(
    (r): r is Extract<Rule, { type: "on_income_split" }> =>
      r.type === "on_income_split" && income >= r.min_income,
  );
  const add: Record<string, number> = {};
  let given = 0;
  // Mirror `split_income` (rules/engine.py): bù `fill_to` trước theo thứ tự, phần còn lại chia %.
  for (const [fid, floor] of Object.entries(split?.fill_to ?? {})) {
    const fund = state.funds.find((f) => f.id === fid);
    if (!fund || fund.ai_locked) continue;
    const short = Math.max(0, floor - fund.balance);
    const part = Math.min(income - given, short - (short % 1000));
    if (part <= 0) continue;
    add[fid] = part;
    given += part;
  }
  const rest = income - given;
  for (const [fid, ratio] of Object.entries(split?.allocations ?? {})) {
    const fund = state.funds.find((f) => f.id === fid);
    if (!fund || fund.ai_locked || ratio <= 0) continue;
    const part = Math.floor(rest * ratio);
    add[fid] = (add[fid] ?? 0) + part;
    given += part;
  }
  return {
    ...state,
    funds: state.funds.map((f) => (add[f.id] ? { ...f, balance: f.balance + add[f.id] } : f)),
    wallet_balance: state.wallet_balance + (income - given),
  };
}

function daysInMonth(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Chi trung bình/ngày của từng danh mục: 3 tháng trọn vẹn gần nhất trong `spending_by_category`
 *  ÷ số ngày của các tháng đó (tháng hiện tại dở dang bị bỏ). Dùng cho Quỹ chi tiêu có danh mục
 *  mà analyzer không có nhịp chi (mirror `category_daily_average` ở backend). */
export function categoryDailyAverage(analysis: Analysis, today: string): Record<string, number> {
  const months = Object.keys(analysis.spending_by_category)
    .filter((k) => k < today.slice(0, 7))
    .sort()
    .slice(-3);
  const days = months.reduce((s, k) => s + daysInMonth(k), 0);
  const out: Record<string, number> = {};
  if (days === 0) return out;
  const sums: Record<string, number> = {};
  for (const k of months) {
    for (const [cat, v] of Object.entries(analysis.spending_by_category[k] ?? {})) {
      sums[cat] = (sums[cat] ?? 0) + (v ?? 0);
    }
  }
  for (const [cat, v] of Object.entries(sums)) out[cat] = Math.round(v / days);
  return out;
}

export interface NeedInfo {
  need: number;
  /** Mốc tính nhu cầu (lần có tiền / ngày mua dự kiến), null nếu không theo ngày. */
  until: string | null;
  basis: "rhythm" | "restock" | "bills" | "target" | "none";
}

/** Lần đến hạn kế tiếp (tính cả hôm nay) của khoản hằng tháng ngày `dom` (mirror engine.next_due). */
export function nextDueDate(today: string, dom: number): string {
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const due = `${y}-${String(m).padStart(2, "0")}-${String(Math.min(dom, last)).padStart(2, "0")}`;
    if (due >= today) return due;
    if (m === 12) {
      y += 1;
      m = 1;
    } else m += 1;
  }
  return today;
}

type BillRule = Extract<Rule, { type: "bill_reserve" }>;

const PAID_AMOUNT_TOL = 0.25;
const PAID_FUND_TOL = 0.1;
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

function prevDue(due: string, dom: number): string {
  let y = Number(due.slice(0, 4));
  let m = Number(due.slice(5, 7)) - 1;
  if (m === 0) {
    y -= 1;
    m = 12;
  }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(dom, last)).padStart(2, "0")}`;
}

/** Hóa đơn kỳ `due` đã trả chưa (mirror engine.bill_paid): khoản chi sau điểm giữa kỳ trước và kỳ
 *  này, ≤ hôm nay, khớp tên (±25%) hoặc trừ từ đúng Quỹ (±10%, là hóa đơn gần số tiền nhất). */
export function billPaid(
  rule: BillRule,
  due: string,
  today: string,
  history: Transaction[],
  siblings: BillRule[] = [],
): boolean {
  const name = norm(rule.name);
  const prev = prevDue(due, rule.day_of_month);
  const start = addDays(prev, Math.floor(daysBetween(prev, due) / 2) + 1);
  const others = siblings.filter((o) => o.fund_id === rule.fund_id && o.name !== rule.name);
  return history.some((t) => {
    if (t.direction !== "out" || t.date < start || t.date > today) return false;
    const diff = Math.abs(t.amount - rule.amount);
    const merchant = norm(t.merchant);
    const text = `${merchant} ${norm(t.raw_desc)}`;
    const named = text.includes(name) || (merchant !== "" && name.includes(merchant));
    if (named && diff <= PAID_AMOUNT_TOL * rule.amount) return true;
    return (
      t.fund_id === rule.fund_id &&
      diff <= PAID_FUND_TOL * rule.amount &&
      others.every((o) => Math.abs(t.amount - o.amount) > diff)
    );
  });
}

/** Hạn kế tiếp (tính cả hôm nay) chưa trả của hóa đơn (mirror engine.next_unpaid_due). */
export function nextUnpaidDue(
  rule: BillRule,
  today: string,
  history: Transaction[],
  siblings: BillRule[] = [],
): string {
  const due = nextDueDate(today, rule.day_of_month);
  return billPaid(rule, due, today, history, siblings)
    ? nextDueDate(addDays(due, 1), rule.day_of_month)
    : due;
}

/** Nhu cầu dự kiến của Quỹ (mirror engine.fund_need). `history`: kỳ hóa đơn đã trả không tính. */
export function fundNeedInfo(
  fund: Fund,
  rules: Rule[],
  rhythms: SpendingRhythm[],
  today: string,
  nextIncome: string,
  dailyByCategory: Record<string, number> = {},
  history: Transaction[] = [],
): NeedInfo {
  if (fund.type === "spending") {
    const restock = rules.filter(
      (r): r is Extract<Rule, { type: "restock_reserve" }> =>
        r.type === "restock_reserve" && r.fund_id === fund.id,
    );
    if (restock.length) {
      const until = restock.map((r) => r.next_date).sort()[0];
      return { need: restock.reduce((s, r) => s + r.expected_amount, 0), until, basis: "restock" };
    }
    // Cửa sổ không bao giờ kết thúc trước hôm nay (khớp engine.coverage_end).
    const end = daysBetween(today, nextIncome) - 1 >= 0 ? addDays(nextIncome, -1) : today;
    const days = daysBetween(today, end) + 1;
    const byCat = new Map(rhythms.map((r) => [r.category, r]));
    let need = 0;
    for (const c of fund.categories) {
      const r = byCat.get(c);
      need += r ? expectedSpend(r, today, end) : (dailyByCategory[c] ?? 0) * days;
    }
    return { need, until: nextIncome, basis: "rhythm" };
  }
  if (fund.type === "bills") {
    // Hóa đơn đến hạn TRƯỚC lần có tiền kế tiếp (design.md §5, mirror engine.fund_need): hóa
    // đơn sau ngày tiền về do phần chia lo, không làm Quỹ "Cần vun vén" sai.
    const end = daysBetween(today, nextIncome) - 1 >= 0 ? addDays(nextIncome, -1) : today;
    const bills = rules.filter((r): r is BillRule => r.type === "bill_reserve");
    const need = bills.reduce(
      (s, r) =>
        r.fund_id === fund.id && nextUnpaidDue(r, today, history, bills) <= end ? s + r.amount : s,
      0,
    );
    return { need, until: end, basis: "bills" };
  }
  if (fund.type === "buffer" || fund.type === "goal") {
    return { need: fund.target ?? 0, until: fund.deadline ?? null, basis: "target" };
  }
  return { need: 0, until: null, basis: "none" };
}

export function fundCoverage(
  fund: Fund,
  rules: Rule[],
  rhythms: SpendingRhythm[],
  today: string,
  nextIncome: string,
  dailyByCategory: Record<string, number> = {},
  history: Transaction[] = [],
): number {
  const { need } = fundNeedInfo(fund, rules, rhythms, today, nextIncome, dailyByCategory, history);
  if (need <= 0) {
    // Quỹ chi tiêu có danh mục mà trống: không báo "Ổn" giả.
    if (fund.type === "spending" && fund.categories.length > 0 && fund.balance <= 0) return 0;
    return NO_NEED_COVERAGE;
  }
  return Math.round(Math.min(NO_NEED_COVERAGE, Math.max(0, fund.balance) / need) * 100) / 100;
}

/** Độ phủ cho mọi Quỹ của state. */
export function coverageMap(
  state: UserState,
  analysis: Analysis,
  history: Transaction[] = [],
): Record<string, number> {
  const next = nextIncomeDate(analysis.upcoming_income, state.today);
  const settled = settleTodayIncome(state, analysis.upcoming_income);
  const avg = categoryDailyAverage(analysis, state.today);
  const out: Record<string, number> = {};
  for (const f of settled.funds) {
    out[f.id] = fundCoverage(f, state.rules, analysis.rhythms, state.today, next, avg, history);
  }
  return out;
}

/** Độ phủ và nhu cầu của MỘT Quỹ (dùng ở Chi tiết Quỹ), cùng cách tính với `coverageMap`. */
export function fundCoverageInfo(
  state: UserState,
  analysis: Analysis,
  fundId: string,
  history: Transaction[] = [],
): { coverage: number; info: NeedInfo; balance: number } | null {
  const fund = settleTodayIncome(state, analysis.upcoming_income).funds.find((f) => f.id === fundId);
  if (!fund) return null;
  const next = nextIncomeDate(analysis.upcoming_income, state.today);
  const avg = categoryDailyAverage(analysis, state.today);
  return {
    coverage: fundCoverage(fund, state.rules, analysis.rhythms, state.today, next, avg, history),
    info: fundNeedInfo(fund, state.rules, analysis.rhythms, state.today, next, avg, history),
    // Số dư đã tính phần chia từ khoản thu chắc chắn của hôm nay (cùng số dùng cho độ phủ).
    balance: fund.balance,
  };
}

export interface SafeUntil {
  /** Ngày cuối còn đủ tiền theo nhịp chi; null = hôm nay đã chưa đủ. */
  date: string | null;
  nextIncome: string;
  /** true = đủ tới lần có tiền tiếp theo. */
  untilIncome: boolean;
  /** Tiền dùng cho chi tiêu hằng ngày: Quỹ chi tiêu (trừ Quỹ để dành đồ dùng) + ví. */
  available: number;
  /** Nhu cầu tới hôm trước lần có tiền tiếp theo. */
  need: number;
  /** Phần còn thiếu tới lần có tiền tiếp theo (0 nếu đủ). */
  missing: number;
  /** Tổng các khoản thu chưa chắc chắn dự kiến về trước lần có tiền tiếp theo. */
  uncertainBefore: number;
  /** false = lần có tiền tiếp theo là khoản chưa chắc (Cần tiền gấp không lấy làm mốc tiền ăn). */
  nextIncomeCertain: boolean;
}

/** "An tâm đến ngày …": đi từng ngày, cộng dồn nhu cầu theo nhịp chi tới khi vượt số tiền có. */
export function safeUntil(rawState: UserState, analysis: Analysis): SafeUntil {
  const state = settleTodayIncome(rawState, analysis.upcoming_income);
  const { today } = state;
  const nextIncome = nextIncomeDate(analysis.upcoming_income, today);
  const restockFunds = new Set(
    state.rules.flatMap((r) => (r.type === "restock_reserve" ? [r.fund_id] : [])),
  );
  const daily = state.funds.filter((f) => f.type === "spending" && !restockFunds.has(f.id));
  const cats = new Set(daily.flatMap((f) => f.categories));
  const avg = categoryDailyAverage(analysis, today);
  const known = new Set(analysis.rhythms.map((r) => r.category));
  const rhythms: SpendingRhythm[] = [
    ...analysis.rhythms.filter((r) => cats.has(r.category)),
    // Danh mục chưa có nhịp chi: dùng chi trung bình/ngày.
    ...[...cats]
      .filter((c) => !known.has(c) && (avg[c] ?? 0) > 0)
      .map(
        (c): SpendingRhythm => ({
          category: c,
          cadence: "daily",
          daily_baseline: avg[c],
          typical_lump: 0,
          lump_weekday: null,
          lumps_per_week: 0,
        }),
      ),
  ];
  const available =
    daily.reduce((s, f) => s + Math.max(0, f.balance), 0) + Math.max(0, state.wallet_balance);

  const days = Math.max(0, daysBetween(today, nextIncome));
  let spent = 0;
  let date: string | null = null;
  let exceeded = false;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i);
    spent += rhythms.reduce((s, r) => s + expectedSpend(r, d, d), 0);
    if (spent > available) {
      exceeded = true;
      date = i === 0 ? null : addDays(d, -1);
      break;
    }
  }
  const need = rhythms.reduce((s, r) => s + expectedSpend(r, today, addDays(nextIncome, -1)), 0);
  const uncertainBefore = analysis.upcoming_income
    .filter((i) => i.date > today && i.date < nextIncome && i.certainty < CERTAIN_INCOME)
    .reduce((s, i) => s + i.amount, 0);
  return {
    date: exceeded ? date : nextIncome,
    nextIncome,
    untilIncome: !exceeded,
    available,
    need,
    missing: Math.max(0, need - available),
    uncertainBefore,
    nextIncomeCertain: analysis.upcoming_income.some(
      (i) => i.date === nextIncome && i.certainty >= CERTAIN_INCOME,
    ),
  };
}
