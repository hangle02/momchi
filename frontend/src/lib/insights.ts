// Câu chữ cho màn "Momchi hiểu bạn" (design.md §7A). Thuần: số liệu lấy từ Analysis, FE chỉ viết câu.
import { categoryLabel } from "./categories";
import { formatShortDate, formatShortVND } from "./format";
import type { Analysis, Insight, RestockCycle, SpendingRhythm } from "./types";

const WEEKDAYS = ["thứ 2", "thứ 3", "thứ 4", "thứ 5", "thứ 6", "thứ 7", "chủ nhật"];

/** 0 = thứ 2 … 6 = chủ nhật (khớp backend). */
export function weekdayName(d: number | null | undefined): string | null {
  return d == null ? null : (WEEKDAYS[d] ?? null);
}

/** 31 -> "~1 tháng", 60 -> "~2 tháng", 42 -> "~42 ngày". */
export function cycleLabel(days: number): string {
  for (const months of [1, 2, 3]) {
    if (Math.abs(days - 30 * months) <= 4) return `~${months} tháng`;
  }
  return `~${days} ngày`;
}

const k = (n: unknown) => (typeof n === "number" ? formatShortVND(n) : "?");
const num = (n: unknown): number | null => (typeof n === "number" && isFinite(n) ? n : null);
const str = (s: unknown): string | null => (typeof s === "string" && s ? s : null);

/** Một câu Momchi nhận xét (hiện cạnh dấu Momchi, không kèm emoji). */
export interface InsightView {
  text: string;
}

/** Câu cho một Insight; `null` nếu kind lạ hoặc thiếu số liệu (không bịa số). */
export function insightText(ins: Insight): InsightView | null {
  const d = ins.data ?? {};
  switch (ins.kind) {
    case "income_pattern": {
      const avg = num(d.avg_monthly);
      if (avg == null) return null;
      if (d.income_type === "regular")
        return { text: `Thu nhập của bạn về đều, khoảng ${k(avg)} mỗi tháng.` };
      return {
        text: `Thu nhập của bạn lên xuống theo tháng, từ ${k(d.min_month)} đến ${k(
          d.max_month,
        )} (trung bình ~${k(avg)}). Momchi sẽ chia theo % mỗi khoản tiền về.`,
      };
    }
    case "income_regular": {
      if (num(d.amount) == null) return null;
      const day = num(d.day_of_month);
      return {
        text: `Lương ${k(d.amount)} về đều${day ? ` ngày ${day}` : ""} hằng tháng.`,
      };
    }
    case "income_variable":
      if (num(d.min) == null || num(d.max) == null) return null;
      return {
        text: `Thu nhập của bạn lên xuống theo tháng, từ ${k(d.min)} đến ${k(d.max)}.`,
      };
    case "spend_ratio": {
      const r = num(d.ratio);
      if (r == null) return null;
      return {
        text: `Mỗi tháng bạn chi khoảng ${Math.round(r * 100)}% thu nhập (${k(d.avg_spend)} / ${k(
          d.avg_income,
        )}).`,
      };
    }
    case "unexpected_total": {
      const count = num(d.count);
      if (!count) return null;
      const months = num(d.months);
      const items = Array.isArray(d.items) ? (d.items as { merchant?: string }[]) : [];
      const first = count === 1 && items[0]?.merchant ? ` (${items[0].merchant})` : "";
      return {
        text: `${months ? `${months} tháng qua` : "Thời gian qua"} bạn có ${count} khoản ngoài dự kiến${first}, tổng ${k(
          d.total,
        )}. Có Quỹ Dự phòng thì lần sau đỡ hơn nhiều.`,
      };
    }
    case "weekly_lump": {
      const day = weekdayName(num(d.weekday));
      if (!day || num(d.typical_lump) == null) return null;
      const what = d.category === "an_uong" ? "đi chợ" : `chi ${categoryLabel(str(d.category))}`;
      return {
        text: `Bạn hay ${what} vào ${day}, khoảng ${k(d.typical_lump)}; các ngày khác chỉ ~${k(
          d.daily_baseline,
        )}/ngày. Momchi tính theo đúng nhịp đó, không chia đều.`,
      };
    }
    case "restock_cycle": {
      const days = num(d.interval_days);
      const merchant = str(d.merchant);
      if (!days || !merchant) return null;
      const next = str(d.next_date);
      return {
        text: `Bạn mua đồ dùng ở ${merchant} ${cycleLabel(days)}/lần, mỗi lần ~${k(
          d.typical_amount,
        )}${next ? `. Lần tới chắc tầm ${formatShortDate(next)}` : ""}.`,
      };
    }
    case "receivables_total":
    case "receivables_open": {
      const count = num(d.count);
      if (!count) return null;
      return {
        text: `Bạn bè còn nợ bạn ${count} khoản, tổng ${k(
          d.total,
        )}. Khi cần, Momchi soạn sẵn tin nhắc, bạn tự gửi.`,
      };
    }
    case "category_change": {
      const pct = num(d.change_pct);
      const month = str(d.month);
      if (pct == null || !month) return null;
      return {
        text: `Tháng ${Number(month.slice(5))} bạn chi ${categoryLabel(
          str(d.category),
        ).toLowerCase()} ${k(d.amount)}, nhiều hơn 2 tháng trước ${Math.round(pct * 100)}%.`,
      };
    }
    case "recurring_total": {
      const count = num(d.count);
      if (!count) return null;
      const share = num(d.share_of_income);
      return {
        text: `Bạn có ${count} khoản cố định hằng tháng, tổng ${k(d.monthly_total)}${
          share != null ? ` (~${Math.round(share * 100)}% thu nhập)` : ""
        }. Momchi giữ trước phần này để luôn đủ trước hạn.`,
      };
    }
    case "top_category":
      if (num(d.monthly_avg) == null) return null;
      return {
        text: `Bạn chi nhiều nhất cho ${categoryLabel(str(d.category)).toLowerCase()}, ~${k(
          d.monthly_avg,
        )}/tháng.`,
      };
    default:
      return null;
  }
}

/** Tối đa 5 câu insight đọc được. */
export function insightViews(insights: Insight[]): InsightView[] {
  return insights.map(insightText).filter((v): v is InsightView => v !== null).slice(0, 5);
}

/** Câu nhịp chi; `null` nếu danh mục gần như không chi. */
export function rhythmText(r: SpendingRhythm): string | null {
  if (r.cadence === "weekly_lump") {
    const day = weekdayName(r.lump_weekday);
    const what = r.category === "an_uong" ? "đi chợ" : "chi dồn";
    return `${what} ${day ? `vào ${day}` : "mỗi tuần"} ~${formatShortVND(
      r.typical_lump,
    )}, ngày thường ~${formatShortVND(r.daily_baseline)}/ngày`;
  }
  if (r.daily_baseline <= 0) return null;
  if (r.cadence === "daily") return `đều mỗi ngày, ~${formatShortVND(r.daily_baseline)}/ngày`;
  return `lúc có lúc không, trung bình ~${formatShortVND(r.daily_baseline)}/ngày`;
}

export function restockText(c: RestockCycle): string {
  return `${cycleLabel(c.interval_days)}/lần, ~${formatShortVND(c.typical_amount)} · lần tới ~${formatShortDate(
    c.next_date,
  )}`;
}

/** Chi trung bình mỗi tháng theo danh mục, giảm dần (bỏ thu nhập). */
export function avgSpendingByCategory(a: Analysis): { category: string; avg: number }[] {
  const months = Object.values(a.spending_by_category);
  if (months.length === 0) return [];
  const totals: Record<string, number> = {};
  for (const m of months) {
    for (const [c, v] of Object.entries(m)) {
      if (c === "thu_nhap" || !v) continue;
      totals[c] = (totals[c] ?? 0) + v;
    }
  }
  return Object.entries(totals)
    .map(([category, total]) => ({ category, avg: Math.round(total / months.length) }))
    .filter((x) => x.avg > 0)
    .sort((x, y) => y.avg - x.avg);
}

/** Phân tích rỗng: chưa có giao dịch nào. */
export function isEmptyAnalysis(a: Analysis): boolean {
  return (
    Object.keys(a.income_by_month).length === 0 && Object.keys(a.spending_by_category).length === 0
  );
}

export function averageIncome(a: Analysis): number {
  const v = Object.values(a.income_by_month);
  return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : 0;
}
