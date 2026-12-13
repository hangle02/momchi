// Câu dễ hiểu cho từng loại quy tắc Quỹ (design.md §6). Thuần, không phụ thuộc React để dễ test.
import { formatShortDate, formatShortVND, spokenVND } from "./format";
import type { Fund, InternalAdvance, Rule } from "./types";
import { WALLET_ID } from "./types";

/** Một mảnh của câu. `field` có giá trị = phần số liệu người dùng chạm vào để sửa.
 *  `strong` = số liệu do Momchi tính (in đậm nhưng không sửa trực tiếp). */
export interface RuleSegment {
  text: string;
  field?: string;
  strong?: boolean;
  /** Nhãn đọc cho screen reader của nút sửa (mặc định `Sửa ${text}`). */
  label?: string;
}

export interface RuleContext {
  funds?: Fund[];
  advances?: InternalAdvance[];
  /** "Hôm nay" của demo (ISO) — dùng để tính số tuần còn lại cho restock_reserve. */
  today?: string;
}

const DAY_MS = 86_400_000;
const PERIOD_WORD = { daily: "ngày", weekly: "tuần", monthly: "tháng" } as const;

function money(n: number): string {
  return n === 0 ? "0đ" : formatShortVND(n);
}

function fundName(id: string, ctx: RuleContext, short = false): string {
  if (id === WALLET_ID) return "ví";
  const name = ctx.funds?.find((f) => f.id === id)?.name ?? id;
  return short ? name.replace(/^Quỹ\s+/, "") : name;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);
}

/** Số tiền để dành mỗi tuần để tới `next_date` đủ `expected_amount`.
 *  Khớp backend `weekly_saving_for`: số tuần = max(1, floor(số ngày / 7)), làm tròn lên tới đồng,
 *  không trừ số dư Quỹ. */
export function restockWeekly(rule: Extract<Rule, { type: "restock_reserve" }>, ctx: RuleContext) {
  const days = ctx.today ? daysBetween(ctx.today, rule.next_date) : rule.interval_days;
  const weeks = Math.max(1, Math.floor(days / 7));
  return Math.max(0, Math.ceil(rule.expected_amount / weeks));
}

/** Tên hoá đơn chèn giữa câu: viết thường chữ cái đầu ("Tiền trọ" -> "tiền trọ"). */
/** Lowercase only common-noun bill names mid-sentence ("Tiền trọ" → "tiền trọ"); brand and
 *  person names keep their capital ("California Fitness", "Gửi Mẹ" stays readable). */
function lowerFirst(s: string): string {
  return /^(Tiền|Hóa đơn|Hoá đơn|Phí|Gói|Gửi)\b/u.test(s) ? s.charAt(0).toLocaleLowerCase("vi") + s.slice(1) : s;
}

const moneyField = (n: number): Pick<RuleSegment, "label"> => ({
  label: `Sửa ${spokenVND(n)}`,
});
const dateField = (iso: string): Pick<RuleSegment, "label"> => ({
  label: `Sửa ngày ${formatShortDate(iso)}`,
});

function expires(on: string | null | undefined): RuleSegment[] {
  return on
    ? [
        { text: " (đến hết " },
        { text: formatShortDate(on), field: "expires_on", ...dateField(on) },
        { text: ")" },
      ]
    : [];
}

export function ruleSegments(rule: Rule, ctx: RuleContext = {}): RuleSegment[] {
  switch (rule.type) {
    case "on_income_split": {
      const segs: RuleSegment[] = [
        { text: "Tiền về " },
        {
          text: rule.min_income > 0 ? `từ ${money(rule.min_income)}` : "bất kể số",
          field: "min_income",
          ...(rule.min_income > 0 ? moneyField(rule.min_income) : {}),
        },
      ];
      const fill = Object.entries(rule.fill_to ?? {}).filter(([, v]) => v > 0);
      if (fill.length > 0) {
        const parts = fill.map(([fid, v]) => `${fundName(fid, ctx, true)} đủ ${money(v)}`);
        segs.push({ text: `: bù ${parts.join(", ")} · chia ` });
      } else {
        segs.push({ text: ": chia " });
      }
      Object.entries(rule.allocations).forEach(([fid, ratio], i) => {
        if (i > 0) segs.push({ text: ", " });
        const pct = `${Math.round(ratio * 100)}%`;
        segs.push({
          text: pct,
          field: `allocations.${fid}`,
          label: `Sửa tỉ lệ ${pct} vào ${fundName(fid, ctx)}`,
        });
        segs.push({ text: ` ${fundName(fid, ctx, true)}` });
      });
      return [...segs, ...expires(rule.expires_on)];
    }
    case "daily_allowance":
      return [
        { text: "Mỗi sáng chuyển " },
        {
          text: money(rule.amount),
          field: "amount",
          ...moneyField(rule.amount),
        },
        { text: ` từ ${fundName(rule.from_fund, ctx, true)} về ví` },
        ...expires(rule.expires_on),
      ];
    case "sweep_leftover":
      return [
        { text: "Cuối " },
        { text: PERIOD_WORD[rule.period], field: "period" },
        { text: ", cất tiền thừa ví (chừa " },
        // Chỉ đọc: luôn bằng mức ví đệm (wallet_float.target), sửa ở quy tắc ví đệm.
        { text: money(rule.keep_in_wallet), strong: true },
        { text: `) vào ${fundName(rule.to_fund, ctx, true)}` },
      ];
    case "sweep_surplus":
      return [
        { text: "Tiền về " },
        {
          text: rule.min_income > 0 ? `từ ${money(rule.min_income)}` : "bất kể số",
          field: "min_income",
          ...(rule.min_income > 0 ? moneyField(rule.min_income) : {}),
        },
        { text: `: gom phần dư Quỹ chi tiêu vào ${fundName(rule.to_fund, ctx, true)}` },
      ];
    case "bill_reserve":
      return [
        { text: "Giữ " },
        {
          text: `${money(rule.amount)} ${lowerFirst(rule.name)}`,
          field: "amount",
          label: `Sửa ${spokenVND(rule.amount)} ${lowerFirst(rule.name)}`,
        },
        { text: " trước " },
        { text: `ngày ${rule.day_of_month}`, field: "day_of_month" },
        { text: " · nhắc trước " },
        {
          text: `${rule.remind_days_before} ngày`,
          field: "remind_days_before",
        },
      ];
    case "goal_contribution":
      return [
        { text: "Mỗi " },
        { text: rule.period === "weekly" ? "tuần" : "tháng", field: "period" },
        { text: " góp " },
        {
          text: money(rule.amount),
          field: "amount",
          ...moneyField(rule.amount),
        },
        { text: ` vào ${fundName(rule.fund_id, ctx, true)}` },
      ];
    case "restock_reserve": {
      const weekly = restockWeekly(rule, ctx);
      return [
        { text: `${rule.name} (` },
        { text: `~${rule.interval_days} ngày`, field: "interval_days" },
        { text: " · ~" },
        {
          text: formatShortDate(rule.next_date),
          field: "next_date",
          ...dateField(rule.next_date),
        },
        { text: " · ~" },
        {
          text: money(rule.expected_amount),
          field: "expected_amount",
          ...moneyField(rule.expected_amount),
        },
        ...(weekly > 0
          ? [
              { text: "): góp " },
              {
                text: money(Math.ceil(weekly / 10_000) * 10_000),
                strong: true,
              },
              { text: "/tuần" },
            ]
          : [{ text: "): đã đủ" }]),
        { text: ", nhắc trước " },
        {
          text: `${rule.remind_days_before} ngày`,
          field: "remind_days_before",
        },
      ];
    }
    case "wallet_float":
      return [
        { text: "Giữ sẵn " },
        {
          text: money(rule.target),
          field: "target",
          ...moneyField(rule.target),
        },
        { text: " trong ví · trừ xong " },
        { text: "nạp lại từ đúng Quỹ", strong: true },
      ];
    case "repay_first": {
      const open = (ctx.advances ?? [])
        .filter((a) => a.repaid < a.amount)
        .sort((a, b) => a.repay_by.localeCompare(b.repay_by));
      const next = open[0];
      if (!next)
        return [
          { text: "Có tiền về, " },
          { text: "ưu tiên hoàn Quỹ đã mượn", strong: true },
          { text: " trước" },
        ];
      return [
        { text: "Ưu tiên " },
        { text: `hoàn ${fundName(next.from_fund, ctx)}`, strong: true },
        { text: " (còn " },
        { text: money(next.amount - next.repaid), strong: true },
        { text: " · hạn " },
        { text: formatShortDate(next.repay_by), strong: true },
        { text: ")" },
      ];
    }
  }
}

/** Câu thuần văn bản (dùng cho aria, chat, test). */
export function ruleText(rule: Rule, ctx: RuleContext = {}): string {
  return ruleSegments(rule, ctx)
    .map((s) => s.text)
    .join("");
}

/** Quỹ mà quy tắc chủ yếu tác động tới (on_income_split / repay_first không thuộc riêng Quỹ nào). */
export function ruleFundId(rule: Rule): string | null {
  switch (rule.type) {
    case "bill_reserve":
    case "goal_contribution":
    case "restock_reserve":
      return rule.fund_id;
    case "sweep_leftover":
    case "sweep_surplus":
      return rule.to_fund;
    case "daily_allowance":
      return rule.from_fund;
    case "wallet_float":
      return rule.top_up_from;
    default:
      return null;
  }
}

/** Quy tắc chính để hiện trên thẻ Quỹ: quy tắc đầu tiên gắn với Quỹ đó. */
export function mainRuleFor(fundId: string, rules: Rule[]): Rule | undefined {
  return rules.find((r) => ruleFundId(r) === fundId);
}
