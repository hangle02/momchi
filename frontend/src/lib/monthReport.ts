// Tổng kết tháng trên UI: câu chữ và số hiển thị từ MonthReport (backend tính hết). Thuần, dễ test.
import { formatShortVND } from "./format";
import { monthLabel } from "./history";
import type { MonthFund, MonthReport, MonthSuggestion } from "./types";

export function reportTitle(r: MonthReport): string {
  return `Tổng kết ${monthLabel(r.month).toLowerCase()}${r.partial ? " (tới hôm nay)" : ""}`;
}

export const STATUS_TEXT: Record<MonthFund["status"], string> = {
  over: "Vượt",
  ok: "Vừa",
  under: "Còn dư",
};

/** Phần trăm thanh chi/ngân sách (0–100), ngân sách 0 thì 100 nếu có chi. */
export function barPct(f: MonthFund): number {
  if (f.budget <= 0) return f.spent > 0 ? 100 : 0;
  return Math.min(100, Math.round((f.spent / f.budget) * 100));
}

export function fundLine(f: MonthFund): string {
  const gap = Math.abs(f.spent - f.budget);
  if (f.status === "over") return `Chi ${formatShortVND(f.spent)}, vượt ${formatShortVND(gap)}`;
  if (f.status === "under") return `Chi ${formatShortVND(f.spent)}, còn dư ${formatShortVND(gap)}`;
  return `Chi ${formatShortVND(f.spent)} / ${formatShortVND(f.budget)}`;
}

/** "Trừ đúng Quỹ 12 lần · nạp ví đệm 3 lần · chia tiền về 1 lần"; chưa làm gì thì null. */
export function momchiLine(r: MonthReport): string | null {
  const parts: string[] = [];
  if (r.routed) parts.push(`trừ đúng Quỹ ${r.routed} lần`);
  if (r.topups) parts.push(`nạp ví đệm ${r.topups} lần`);
  if (r.splits) parts.push(`chia tiền về ${r.splits} lần`);
  if (parts.length === 0) return null;
  const s = parts.join(" · ");
  const undone = r.undone ? `. Bạn hoàn tác ${r.undone} lần` : "";
  return `Momchi đã ${s}${undone}.`;
}

export function suggestionLine(s: MonthSuggestion): string {
  return (
    `${s.name} vượt kế hoạch ${s.months_over} tháng liền: trung bình chi ${formatShortVND(s.avg_spent)}, ` +
    `kế hoạch ${formatShortVND(s.budget)}. Tăng phần nhận khi có tiền về từ ${fmtPct(s.current_pct)} lên ` +
    `${fmtPct(s.suggested_pct)}?`
  );
}

export function fmtPct(p: number): string {
  return `${String(Math.round(p * 10) / 10).replace(".", ",")}%`;
}

/** Tháng để chọn: tháng trước (trọn) và tháng này (tới hôm nay). */
export function reportMonths(today: string): { month: string; label: string }[] {
  const [y, m] = today.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return [
    { month: prev, label: `Tháng ${Number(prev.slice(5))}` },
    { month: today.slice(0, 7), label: `Tháng ${m} (tới nay)` },
  ];
}
