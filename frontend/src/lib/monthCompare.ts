// Một dòng "so với tháng trước" trên Tổng quan (plan.md P0): danh mục chi tiêu đổi nhiều nhất.
// Thuần, không gọi API: tính từ giao dịch có danh mục (Tổng quan tải riêng với labeled=1). Ngày là chuỗi ISO yyyy-mm-dd,
// so sánh theo chuỗi nên không lệch múi giờ.
import { categoryLabel } from "./categories";
import type { Category, Transaction } from "./types";

export interface MonthCompare {
  category: Category;
  label: string;
  current: number;
  previous: number;
  pct: number;
  mode: "mtd" | "full";
  currentLabel: string;
  previousLabel: string;
}

/** Chi tiêu linh hoạt: bỏ thu nhập, chuyển tiền, nhà ở, hóa đơn, gói đăng ký, sửa chữa. */
const VARIABLE = new Set<Category>([
  "an_uong",
  "di_chuyen",
  "mua_sam",
  "giai_tri",
  "cham_soc_ca_nhan",
  "suc_khoe",
  "hoc_tap",
  "khac",
]);
/** Danh mục tháng trước dưới mức này thì không so (phần trăm của số nhỏ dễ gây hiểu lầm). */
const MIN_PREVIOUS = 200_000;
const MIN_PCT = 5;
const MTD_FROM_DAY = 10;

function ym(y: number, m: number): { y: number; m: number } {
  // m có thể là 0 hoặc âm: lùi năm.
  const idx = y * 12 + (m - 1);
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export interface Range {
  from: string;
  to: string;
}

function sumByCategory(txs: Transaction[], r: Range): Map<Category, number> {
  const out = new Map<Category, number>();
  for (const t of txs) {
    if (t.direction !== "out" || t.is_recurring || t.is_unexpected) continue;
    const c = t.category as Category | null;
    if (!c || !VARIABLE.has(c)) continue;
    if (t.date < r.from || t.date > r.to) continue;
    out.set(c, (out.get(c) ?? 0) + Math.abs(t.amount));
  }
  return out;
}

export interface CompareRanges {
  cur: Range;
  prev: Range;
  mode: MonthCompare["mode"];
  currentLabel: string;
  previousLabel: string;
}

/** Hai kỳ đem so (đầu-cuối, gồm cả hai đầu). Kỳ trước dừng ở ngày cuối tháng nếu tháng ngắn hơn. */
export function compareRanges(today: string): CompareRanges | null {
  const [y, m, d] = today.split("-").map(Number);
  if (!y || !m || !d) return null;
  if (d >= MTD_FROM_DAY) {
    const p = ym(y, m - 1);
    return {
      mode: "mtd",
      cur: { from: iso(y, m, 1), to: today },
      prev: { from: iso(p.y, p.m, 1), to: iso(p.y, p.m, Math.min(d, lastDay(p.y, p.m))) },
      currentLabel: "tháng này",
      previousLabel: "cùng kỳ tháng trước",
    };
  }
  const a = ym(y, m - 1);
  const b = ym(y, m - 2);
  return {
    mode: "full",
    cur: { from: iso(a.y, a.m, 1), to: iso(a.y, a.m, lastDay(a.y, a.m)) },
    prev: { from: iso(b.y, b.m, 1), to: iso(b.y, b.m, lastDay(b.y, b.m)) },
    currentLabel: `tháng ${a.m}`,
    previousLabel: `tháng ${b.m}`,
  };
}

export function monthCompare(transactions: Transaction[], today: string): MonthCompare | null {
  const r = compareRanges(today);
  if (!r) return null;
  const { cur, prev, mode, currentLabel, previousLabel } = r;

  const curSum = sumByCategory(transactions, cur);
  const prevSum = sumByCategory(transactions, prev);
  let best: MonthCompare | null = null;
  for (const [category, previous] of prevSum) {
    const current = curSum.get(category) ?? 0;
    if (previous < MIN_PREVIOUS || current <= 0) continue;
    const pct = Math.round(((current - previous) / previous) * 100);
    if (
      !best ||
      Math.abs(pct) > Math.abs(best.pct) ||
      (Math.abs(pct) === Math.abs(best.pct) && previous > best.previous)
    ) {
      best = {
        category,
        label: categoryLabel(category),
        current,
        previous,
        pct,
        mode,
        currentLabel,
        previousLabel,
      };
    }
  }
  if (!best || Math.abs(best.pct) < MIN_PCT) return null;
  return best;
}
