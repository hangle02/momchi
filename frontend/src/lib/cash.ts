// Tiền mặt (chỉ theo dõi): số dư = tiền mặt nhận vào − tiền mặt đã chi, từ các khoản người dùng tự
// ghi với kênh "cash". Không đụng ví, Quỹ hay "an tâm đến ngày" (backend không chạy quy tắc cho tiền
// mặt và analyzer không tính tiền mặt nhận vào là thu nhập).
import type { Transaction } from "./types";

export interface CashSummary {
  /** Nhận vào − đã chi. Âm = đã ghi chi nhiều hơn số tiền mặt đã khai. */
  balance: number;
  received: number;
  spent: number;
  /** Mới nhất trước. */
  recent: Transaction[];
  /** Đã có ít nhất một khoản tiền mặt được ghi. */
  tracked: boolean;
}

export function cashSummary(txs: Transaction[], limit = 5): CashSummary {
  const cash = txs.filter((t) => t.channel === "cash");
  const received = cash.filter((t) => t.direction === "in").reduce((s, t) => s + t.amount, 0);
  const spent = cash.filter((t) => t.direction === "out").reduce((s, t) => s + t.amount, 0);
  const recent = [...cash]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, limit);
  return { balance: received - spent, received, spent, recent, tracked: cash.length > 0 };
}

/** "Đếm lại": tiền thật trong ví khác số đang theo dõi → một khoản điều chỉnh cho khớp. */
export function countAdjustment(
  balance: number,
  counted: number,
): { direction: "in" | "out"; amount: number } | null {
  const diff = counted - balance;
  if (diff === 0) return null;
  return { direction: diff > 0 ? "in" : "out", amount: Math.abs(diff) };
}

export const ADJUST_MERCHANT = "Điều chỉnh sau khi đếm";

/** Chi tiền mặt trong tháng `month` ("YYYY-MM") theo danh mục, nhiều nhất trước. Không tính khoản
 *  điều chỉnh sau khi đếm (không phải một lần chi thật). */
export function cashSpendByCategory(
  txs: Transaction[],
  month: string,
): { total: number; rows: { category: string; amount: number }[] } {
  const by = new Map<string, number>();
  for (const t of txs) {
    if (t.channel !== "cash" || t.direction !== "out" || !t.date.startsWith(month)) continue;
    if (t.merchant === ADJUST_MERCHANT) continue;
    const c = t.category ?? "khac";
    by.set(c, (by.get(c) ?? 0) + t.amount);
  }
  const rows = [...by].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  return { total: rows.reduce((s, r) => s + r.amount, 0), rows };
}

/** Các khoản tiền mặt nhóm theo ngày, ngày mới nhất trước. */
export function cashByDay(txs: Transaction[]): { date: string; items: Transaction[] }[] {
  const cash = txs
    .filter((t) => t.channel === "cash")
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const out: { date: string; items: Transaction[] }[] = [];
  for (const t of cash) {
    const last = out[out.length - 1];
    if (last && last.date === t.date) last.items.push(t);
    else out.push({ date: t.date, items: [t] });
  }
  return out;
}
