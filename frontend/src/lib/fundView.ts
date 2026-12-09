// Câu chữ cho thẻ / chi tiết Quỹ (design.md §5, §7D, §8). Thuần, dễ test.
import { addDays, categoryDailyAverage, daysBetween, weekdayOf } from "./coverage";
import type { NeedInfo } from "./coverage";
import { categoryLabel } from "./categories";
import { formatShortDate, formatShortVND } from "./format";
import { ruleFundId } from "./ruleSentence";
import type { Analysis, Fund, InternalAdvance, Rule } from "./types";
import { fundStatus } from "./types";

/** Câu trạng thái theo độ phủ, giọng "mẹ tâm lý": gợi ý, không cằn nhằn. */
export function statusSentence(fund: Fund, coverage: number, info: NeedInfo): string {
  if (fund.type === "saving") {
    return fund.interest_on
      ? "Tiền ở đây đang được Sinh lời, càng nhiều càng tốt nha."
      : "Quỹ nhận tiền thừa mỗi ngày, càng nhiều càng tốt nha.";
  }
  if (info.need <= 0) return "Quỹ chưa có khoản nào cần lo trước.";
  const status = fundStatus(coverage);
  const missing = formatShortVND(Math.max(0, info.need - fund.balance));
  const until = info.until ? formatShortDate(info.until) : null;
  switch (info.basis) {
    case "rhythm":
      if (status === "ok") return `Đủ tiêu đến ngày ${until} rồi đó.`;
      if (status === "watch")
        return `Tiêu nhẹ tay chút là vừa đủ đến ngày ${until} nha (còn thiếu khoảng ${missing}).`;
      return `${fund.name} còn thiếu khoảng ${missing} tới ngày ${until}. Momchi cùng bạn xoay nhé?`;
    case "restock":
      if (status === "ok") return `Đã để dành đủ cho đợt mua dự kiến ~${until} rồi.`;
      return `Còn thiếu ${missing} cho đợt mua dự kiến ~${until}, Momchi để dành dần mỗi tuần.`;
    case "bills":
      if (status === "ok") return "Đã đủ tiền cho các hóa đơn sắp đến hạn.";
      return `Còn thiếu ${missing} cho các hóa đơn, Momchi giữ dần trước hạn nha.`;
    case "target": {
      const pct = Math.min(100, Math.round((fund.balance / info.need) * 100));
      if (status === "ok")
        return fund.type === "buffer" ? "Đã đủ mức dự phòng rồi, yên tâm nha." : "Đã đủ mục tiêu rồi, giỏi quá!";
      return `Đã được ${pct}% mục tiêu ${formatShortVND(info.need)}${until ? `, hạn ${until}` : ""}.`;
    }
    default:
      return "";
  }
}

/** Phần Quỹ Dự phòng vượt mức dự phòng (0 nếu không phải Dự phòng, chưa đặt mức, hoặc chưa đủ).
 *  Tiền thừa cuối ngày cũng vào Dự phòng (backend `planner/merge_saving.py`), nên số dư có thể vượt mức. */
export function bufferSurplus(fund: Pick<Fund, "type" | "balance" | "target">): number {
  if (fund.type !== "buffer" || !fund.target || fund.target <= 0) return 0;
  return Math.max(0, fund.balance - fund.target);
}

/** "Đủ mức dự phòng 6tr · phần dư 1,2tr vẫn sinh lời, rút lúc nào cũng được"; null nếu không dư. */
export function bufferSurplusLine(
  fund: Pick<Fund, "type" | "balance" | "target" | "interest_on">,
): string | null {
  const extra = bufferSurplus(fund);
  if (extra <= 0) return null;
  const tail = fund.interest_on ? "vẫn sinh lời, rút lúc nào cũng được" : "rút lúc nào cũng được";
  return `Đủ mức dự phòng ${formatShortVND(fund.target!)} · phần dư ${formatShortVND(extra)} ${tail}`;
}

export interface AdvanceView {
  advance: InternalAdvance;
  left: number;
  daysLeft: number;
  /** 0..1 */
  progress: number;
  dueText: string;
}

/** Khoản ứng đang mở lấy từ Quỹ (chưa hoàn đủ), hạn gần nhất trước. */
export function openAdvances(
  advances: InternalAdvance[],
  fundId: string,
  today: string,
): AdvanceView[] {
  return advances
    .filter((a) => a.from_fund === fundId && a.repaid < a.amount)
    .sort((a, b) => a.repay_by.localeCompare(b.repay_by))
    .map((a) => {
      const daysLeft = daysBetween(today, a.repay_by);
      const dueText =
        daysLeft > 0
          ? `còn ${daysLeft} ngày`
          : daysLeft === 0
            ? "đến hạn hôm nay"
            : `quá hạn ${-daysLeft} ngày`;
      return {
        advance: a,
        left: a.amount - a.repaid,
        daysLeft,
        progress: a.amount > 0 ? a.repaid / a.amount : 1,
        dueText,
      };
    });
}

/** Quy tắc gắn với Quỹ (kèm vị trí trong `rules` để sửa): quy tắc riêng + phần chia khi có tiền về. */
export function rulesOfFund(rules: Rule[], fundId: string): { rule: Rule; index: number }[] {
  return rules
    .map((rule, index) => ({ rule, index }))
    .filter(
      ({ rule }) =>
        ruleFundId(rule) === fundId ||
        (rule.type === "on_income_split" &&
          ((rule.allocations[fundId] ?? 0) > 0 || (rule.fill_to?.[fundId] ?? 0) > 0)),
    );
}

export interface NeedRow {
  label: string;
  /** Short grey detail ("3 ngày × ~53k", "ngày 6 hằng tháng"). */
  detail?: string;
  amount: number;
}

const WEEKDAY_NAME = ["thứ 2", "thứ 3", "thứ 4", "thứ 5", "thứ 6", "thứ 7", "Chủ nhật"];

/** Nhu cầu của Quỹ tách thành từng phần (cùng cách tính với `fundNeedInfo`), để giải thích con số
 *  "Cần …" ở Chi tiết Quỹ. Rỗng nếu Quỹ không có nhu cầu. */
export function needBreakdown(
  fund: Fund,
  rules: Rule[],
  analysis: Analysis,
  today: string,
  info: NeedInfo,
): NeedRow[] {
  if (info.need <= 0) return [];
  switch (info.basis) {
    case "rhythm": {
      const next = info.until ?? today;
      const end = daysBetween(today, next) - 1 >= 0 ? addDays(next, -1) : today;
      const days = daysBetween(today, end) + 1;
      const avg = categoryDailyAverage(analysis, today);
      const rows: NeedRow[] = [];
      for (const c of fund.categories) {
        const r = analysis.rhythms.find((x) => x.category === c);
        const daily = r ? r.daily_baseline : (avg[c] ?? 0);
        if (daily > 0) {
          rows.push({
            label: fund.categories.length > 1 ? `${categoryLabel(c)} hằng ngày` : "Chi hằng ngày",
            detail: `${days} ngày × ~${formatShortVND(daily)}`,
            amount: daily * days,
          });
        }
        if (r?.cadence === "weekly_lump" && r.lump_weekday != null && r.typical_lump > 0) {
          let n = 0;
          for (let i = 0; i < days; i++) if (weekdayOf(addDays(today, i)) === r.lump_weekday) n++;
          if (n > 0) {
            rows.push({
              label: `Chi lớn ${WEEKDAY_NAME[r.lump_weekday]}`,
              detail: n > 1 ? `${n} lần × ~${formatShortVND(r.typical_lump)}` : undefined,
              amount: r.typical_lump * n,
            });
          }
        }
      }
      return rows;
    }
    case "restock":
      return rules.flatMap((r) =>
        r.type === "restock_reserve" && r.fund_id === fund.id
          ? [{ label: r.name, detail: `dự kiến ~${formatShortDate(r.next_date)}`, amount: r.expected_amount }]
          : [],
      );
    case "bills":
      return rules.flatMap((r) =>
        r.type === "bill_reserve" && r.fund_id === fund.id
          ? [{ label: r.name, detail: `ngày ${r.day_of_month} hằng tháng`, amount: r.amount }]
          : [],
      );
    case "target":
      return [
        {
          label: "Mục tiêu",
          detail: info.until ? `hạn ${formatShortDate(info.until)}` : undefined,
          amount: info.need,
        },
      ];
    default:
      return [];
  }
}
