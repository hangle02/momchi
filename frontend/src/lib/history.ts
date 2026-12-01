// Lịch sử giao dịch: lọc, nhóm theo ngày, tổng tháng. Hàm thuần, số tiền là VND nguyên.
import { ADJUST_MERCHANT } from "./cash";
import type { Transaction } from "./types";

export interface HistoryFilter {
  /** "YYYY-MM" hoặc "all". */
  month: string;
  direction: "all" | "out" | "in";
  /** id Quỹ, "all" (mọi giao dịch) hoặc "none" (chưa gắn Quỹ). */
  fundId: string;
  /** Mã danh mục hoặc "all". */
  category: string;
  q: string;
}

export const DEFAULT_FILTER: HistoryFilter = { month: "all", direction: "all", fundId: "all", category: "all", q: "" };

/** Bỏ dấu tiếng Việt, đổi đ → d, chữ thường: "Phở Thìn" -> "pho thin". */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

/** Mới nhất trước: ngày giảm dần, cùng ngày thì id giảm dần. */
function newestFirst(a: Transaction, b: Transaction): number {
  return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
}

export function filterHistory(txs: Transaction[], f: HistoryFilter): Transaction[] {
  const q = normalizeText(f.q);
  return txs.filter((t) => {
    if (f.month !== "all" && !t.date.startsWith(f.month)) return false;
    if (f.direction !== "all" && t.direction !== f.direction) return false;
    if (f.fundId === "none" && t.fund_id) return false;
    if (f.fundId !== "all" && f.fundId !== "none" && t.fund_id !== f.fundId) return false;
    if (f.category !== "all" && (t.category ?? "khac") !== f.category) return false;
    if (q && !normalizeText(`${t.merchant} ${t.raw_desc}`).includes(q)) return false;
    return true;
  });
}

export interface DayGroup {
  date: string;
  items: Transaction[];
}

/** Nhóm theo ngày, ngày mới nhất trước; trong ngày id giảm dần. */
export function groupByDay(txs: Transaction[]): DayGroup[] {
  const sorted = [...txs].sort(newestFirst);
  const groups: DayGroup[] = [];
  for (const t of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.date === t.date) last.items.push(t);
    else groups.push({ date: t.date, items: [t] });
  }
  return groups;
}

export interface MonthSummary {
  spent: number;
  received: number;
  count: number;
}

/** Tổng chi / thu. Bỏ khoản "Điều chỉnh sau khi đếm" (chỉ để ví tiền mặt khớp, không phải chi thu thật).
 *  `count` là số giao dịch đưa vào. */
export function monthSummary(txs: Transaction[]): MonthSummary {
  let spent = 0;
  let received = 0;
  for (const t of txs) {
    if (t.merchant === ADJUST_MERCHANT) continue;
    if (t.direction === "out") spent += Math.round(t.amount);
    else received += Math.round(t.amount);
  }
  return { spent, received, count: txs.length };
}

/** Các tháng có giao dịch ("YYYY-MM"), mới nhất trước. */
export function availableMonths(txs: Transaction[]): string[] {
  return [...new Set(txs.map((t) => t.date.slice(0, 7)))].sort().reverse();
}

const WEEKDAYS = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

/** "2026-11-02" -> "Thứ 2, 2/11". Tính thứ theo lịch UTC để không lệch múi giờ. */
export function dayHeading(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd}, ${d}/${m}`;
}

/** "2026-11" -> "Tháng 11/2026". */
export function monthLabel(month: string): string {
  if (month === "all") return "Tất cả tháng";
  const [y, m] = month.split("-");
  return `Tháng ${Number(m)}/${y}`;
}

// ---- Biến động thu chi (biểu đồ 6 tháng + so sánh theo danh mục / Quỹ) ----

export type FlowDirection = "out" | "in";

/** Có tính vào thống kê không: đúng chiều và không phải khoản điều chỉnh tiền mặt. */
function counts(t: Transaction, dir: FlowDirection): boolean {
  return t.direction === dir && t.merchant !== ADJUST_MERCHANT;
}

/** "2026-11" + k tháng -> "2026-12" (k có thể âm). */
export function shiftMonth(month: string, k: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + k;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Ngày cuối của "cùng kỳ" trong `month`: cùng ngày-trong-tháng với hôm nay, không vượt số ngày của tháng. */
function samePeriodDay(month: string, today: string): number {
  return Math.min(Number(today.slice(8, 10)), daysInMonth(month));
}

export interface MonthBar {
  month: string;
  /** Tổng cả tháng (tháng này: tính đến hôm nay). */
  total: number;
  /** Tổng từ ngày 1 đến cùng ngày-trong-tháng với hôm nay. */
  samePeriod: number;
  isCurrent: boolean;
}

/** `n` tháng gần nhất, tháng cũ trước, tháng của `today` ở cuối. */
export function monthlyTrend(txs: Transaction[], today: string, dir: FlowDirection, n = 6): MonthBar[] {
  const current = today.slice(0, 7);
  const bars: MonthBar[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const month = shiftMonth(current, -k);
    const cut = samePeriodDay(month, today);
    let total = 0;
    let samePeriod = 0;
    for (const t of txs) {
      if (!counts(t, dir) || !t.date.startsWith(month)) continue;
      if (month === current && t.date > today) continue;
      const amt = Math.round(t.amount);
      total += amt;
      if (Number(t.date.slice(8, 10)) <= cut) samePeriod += amt;
    }
    bars.push({ month, total, samePeriod, isCurrent: month === current });
  }
  return bars;
}

export interface BreakdownRow {
  /** Mã danh mục, id Quỹ, hoặc "none" (chưa gắn Quỹ). */
  key: string;
  amount: number;
  /** amount - kỳ so sánh. Dương = nhiều hơn. */
  delta: number;
}

/** Kỳ so sánh của `month`: tháng trước. Nếu `month` là tháng này thì chỉ lấy tháng trước đến cùng ngày,
 *  để so công bằng khi tháng chưa hết. */
export function breakdown(
  txs: Transaction[],
  month: string,
  today: string,
  dir: FlowDirection,
  by: "category" | "fund",
): BreakdownRow[] {
  const prev = shiftMonth(month, -1);
  const isCurrent = month === today.slice(0, 7);
  const prevCut = isCurrent ? samePeriodDay(prev, today) : 31;
  const now = new Map<string, number>();
  const before = new Map<string, number>();
  for (const t of txs) {
    if (!counts(t, dir)) continue;
    const key = by === "category" ? (t.category ?? "khac") : (t.fund_id ?? "none");
    const amt = Math.round(t.amount);
    if (t.date.startsWith(month) && (!isCurrent || t.date <= today)) {
      now.set(key, (now.get(key) ?? 0) + amt);
    } else if (t.date.startsWith(prev) && Number(t.date.slice(8, 10)) <= prevCut) {
      before.set(key, (before.get(key) ?? 0) + amt);
    }
  }
  const keys = new Set([...now.keys(), ...before.keys()]);
  return [...keys]
    .map((key) => {
      const amount = now.get(key) ?? 0;
      return { key, amount, delta: amount - (before.get(key) ?? 0) };
    })
    .sort((a, b) => b.amount - a.amount || a.delta - b.delta || a.key.localeCompare(b.key));
}

/** Trục dọc: bước tròn (1, 2, 5 × 10^k) sao cho có khoảng 4 vạch. Trả về giá trị các vạch từ 0. */
export function axisTicks(max: number, target = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * pow).find((s) => s >= raw) ?? 10 * pow;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

/** Nhãn cột: "T6"; tháng của hôm nay là "Nay" (cột hẹp trên điện thoại). */
export function barLabel(month: string, isCurrent: boolean): string {
  return isCurrent ? "Nay" : `T${Number(month.slice(5, 7))}`;
}
