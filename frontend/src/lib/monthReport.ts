// Tổng kết tháng trên UI: câu chữ và số hiển thị từ MonthReport (backend tính hết). Thuần, dễ test.
import { formatShortVND } from "./format";
import { monthLabel } from "./history";
import type { MonthFund, MonthReport, MonthSuggestion } from "./types";

export function reportTitle(r: MonthReport): string {
  return `Tổng kết ${monthLabel(r.month).toLowerCase()}`;
}

export const STATUS_TEXT: Record<MonthFund["status"], string> = {
  over: "Vượt",
  ok: "Vừa",
  under: "Còn dư",
  saving: "Đang để dành",
};

/** Phần trăm thanh chi/ngân sách (0–100), ngân sách 0 thì 100 nếu có chi. */
export function barPct(f: MonthFund): number {
  if (f.budget <= 0) return f.spent > 0 ? 100 : 0;
  return Math.min(100, Math.round((f.spent / f.budget) * 100));
}

export function fundLine(f: MonthFund): string {
  if (f.spent === 0) return `Chưa chi khoản nào · kế hoạch ${formatShortVND(f.budget)}`;
  const gap = Math.abs(f.spent - f.budget);
  if (f.status === "over") return `Chi ${formatShortVND(f.spent)}, vượt ${formatShortVND(gap)}`;
  if (f.status === "under") return `Chi ${formatShortVND(f.spent)}, còn dư ${formatShortVND(gap)}`;
  return `Chi ${formatShortVND(f.spent)} / ${formatShortVND(f.budget)}`;
}

/** Thanh có vạch mốc kế hoạch (bullet bar), tính theo % chiều dài thanh:
 *  `fill` phần trong kế hoạch, `over` phần vượt (nối sau vạch), `mark` vị trí vạch kế hoạch. */
export function bullet(f: MonthFund): { fill: number; over: number; mark: number | null } {
  const scale = Math.max(f.spent, f.budget);
  if (scale <= 0) return { fill: 0, over: 0, mark: null };
  const pct = (v: number) => Math.round((v / scale) * 1000) / 10;
  const mark = f.budget > 0 ? pct(f.budget) : null;
  // Chỉ tô đỏ khi Quỹ bị tính là vượt (quá 5%); vượt nhẹ trong ngưỡng vẫn là "Đúng kế hoạch".
  if (f.status !== "over") return { fill: pct(f.spent), over: 0, mark };
  return { fill: pct(f.budget), over: pct(f.spent - f.budget), mark };
}

/** Nhãn ngắn bên phải: "Vượt 739k", "Còn 117k", "Đúng kế hoạch", "Đang để dành". */
export function statusTag(f: MonthFund): string {
  if (f.status === "over") return `Vượt ${formatShortVND(f.spent - f.budget)}`;
  if (f.status === "saving") return "Đang để dành";
  if (f.status === "under") return `Còn ${formatShortVND(f.budget - f.spent)}`;
  return "Đúng kế hoạch";
}

/** Câu dưới tên Quỹ: câu theo nhịp / lý do vượt của backend, không có thì số chi so với kế hoạch. */
export function fundNote(f: MonthFund): string {
  return f.note || fundLine(f);
}

/** "Đã trả 6 khoản cố định (8tr): Chủ nhà anh Tuấn, Mẹ, EVN HCMC…" */
export function fixedLine(r: MonthReport): string | null {
  if (r.fixed_count === 0) return null;
  const more = r.fixed_count > r.fixed_names.length ? "…" : "";
  const names = r.fixed_names.length ? `: ${r.fixed_names.join(", ")}${more}` : "";
  return `Đã trả ${r.fixed_count} khoản cố định (${formatShortVND(r.fixed_total)})${names}`;
}

/** Khối "Nhờ kế hoạch Quỹ": kế hoạch giúp được gì trong tháng (chạy lại bằng bộ mô phỏng). */
export function effectLines(r: MonthReport): string[] {
  const e = r.plan_effect;
  if (!e) return [];
  const out: string[] = [];
  if (e.set_aside > 0)
    out.push(
      `Để riêng được ${formatShortVND(e.set_aside)} vào Dự phòng, Sinh lời. Chi chung một ví thì khoản này nằm lẫn và dễ tiêu mất.`,
    );
  out.push(
    e.bills_ok
      ? "Tiền nhà, hóa đơn luôn đủ khi tới hạn."
      : "Có lúc Quỹ Nhà & Hóa đơn chưa đủ khi tới hạn: Momchi nhắc bù trước vài ngày.",
  );
  if (e.warnings > 0) out.push(`${e.warnings} ngày tiền căng, Momchi báo trước để bạn kịp xoay.`);
  return out;
}

/** "Trừ đúng Quỹ 12 lần · nạp ví đệm 3 lần · chia tiền về 1 lần"; chưa làm gì thì null. */
export function momchiLine(r: MonthReport): string | null {
  const parts: string[] = [];
  if (r.routed) parts.push(`trừ đúng Quỹ ${r.routed} lần`);
  if (r.topups) parts.push(`nạp lại tiền lẻ trong ví ${r.topups} lần`);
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

/** Các tháng xem được, cũ trước: `back` tháng trước tới tháng này. Mặc định mở tháng trước (đã trọn). */
export function reportMonths(today: string, back = 6): string[] {
  const [y, m] = today.split("-").map(Number);
  const out: string[] = [];
  for (let i = back; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}
