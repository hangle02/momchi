// Nháp kế hoạch Quỹ trong onboarding (design.md §7A bước 3). Thuần, dễ test.
// Quy tắc tiền: sửa/xóa chỉ đổi cách chia tiền giữa các Quỹ, không tạo ra hay làm mất tiền.
import { formatShortVND } from "./format";
import { ruleFundId } from "./ruleSentence";
import type { KeyValueStorage } from "./session";
import type { Fund, Plan, Rule } from "./types";

export interface PlanDraft {
  plan: Plan;
  /** Quỹ người dùng đã bấm "Giữ". */
  kept: string[];
  /** Người dùng đã sửa/xóa gì đó so với bản Momchi đề xuất. */
  edited: boolean;
  goal: string | null;
}

const KEY = (user: string) => `momchi:plan-draft:${user}`;

type DraftStorage = KeyValueStorage & { removeItem?(key: string): void };

function sessionStore(): DraftStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function newDraft(plan: Plan, goal: string | null = null): PlanDraft {
  return { plan, kept: [], edited: false, goal };
}

export function loadDraft(
  user: string,
  storage: KeyValueStorage | null = sessionStore(),
): PlanDraft | null {
  try {
    const raw = storage?.getItem(KEY(user));
    if (!raw) return null;
    const d = JSON.parse(raw) as PlanDraft;
    return d && d.plan && Array.isArray(d.plan.funds) && Array.isArray(d.plan.rules) ? d : null;
  } catch {
    return null;
  }
}

export function saveDraft(
  user: string,
  draft: PlanDraft,
  storage: KeyValueStorage | null = sessionStore(),
): void {
  try {
    storage?.setItem(KEY(user), JSON.stringify(draft));
  } catch {
    /* hết chỗ / private mode — nháp chỉ sống trong bộ nhớ */
  }
}

/** Bỏ nháp (VD chọn lại hồ sơ: onboarding bắt đầu từ kế hoạch Momchi đề xuất). */
export function clearDraft(user: string, storage: DraftStorage | null = sessionStore()): void {
  try {
    storage?.removeItem?.(KEY(user));
  } catch {
    /* bỏ qua */
  }
}

// ---------- Quỹ ----------

/** Quỹ spending (chi tiêu) còn lại sau khi bỏ `exceptId`. */
function otherSpending(plan: Plan, exceptId: string): Fund[] {
  return plan.funds.map((f) => f.fund).filter((f) => f.type === "spending" && f.id !== exceptId);
}

/** Kế hoạch luôn có Quỹ Dự phòng (design.md §7C) và ít nhất một Quỹ chi tiêu (ví đệm cần nơi nạp
 *  lại, các khoản chi cần Quỹ để trừ đúng). Không truyền `plan` thì chỉ kiểm tra theo loại Quỹ. */
export function canRemoveFund(fund: Fund, plan?: Plan): boolean {
  if (fund.type === "buffer") return false;
  if (plan && fund.type === "spending" && otherSpending(plan, fund.id).length === 0) return false;
  return true;
}

/** Quỹ chi tiêu sẽ nhận vai "nạp lại ví đệm" khi `fundId` bị bỏ: Quỹ có tỉ lệ chia lớn nhất
 *  (hòa thì Quỹ đứng trước trong kế hoạch). */
export function floatSuccessor(plan: Plan, fundId: string): Fund | null {
  const alloc = incomeSplit(plan)?.allocations ?? {};
  let best: Fund | null = null;
  for (const f of otherSpending(plan, fundId)) {
    if (best === null || (alloc[f.id] ?? 0) > (alloc[best.id] ?? 0)) best = f;
  }
  return best;
}

/** Hệ quả của việc bỏ một Quỹ, để nói rõ với người dùng trước khi xác nhận. */
export function removalImpact(
  plan: Plan,
  fundId: string,
): { categories: string[]; floatMovesTo: Fund | null } {
  const fund = plan.funds.find((f) => f.fund.id === fundId)?.fund;
  const isFloatSource = plan.rules.some((r) => r.type === "wallet_float" && r.top_up_from === fundId);
  return {
    categories: fund?.categories ?? [],
    floatMovesTo: isFloatSource ? floatSuccessor(plan, fundId) : null,
  };
}

/** wallet_float.target và sweep_leftover.keep_in_wallet luôn bằng nhau (design.md §7F; backend từ
 *  chối nếu khác). keep_in_wallet chỉ đọc ở UI, nên mọi thay đổi đi qua đây. */
export function syncKeepInWallet(plan: Plan): Plan {
  const wf = plan.rules.find((r) => r.type === "wallet_float");
  if (!wf || wf.type !== "wallet_float") return plan;
  let changed = false;
  const rules = plan.rules.map((r): Rule => {
    if (r.type !== "sweep_leftover" || r.keep_in_wallet === wf.target) return r;
    changed = true;
    return { ...r, keep_in_wallet: wf.target };
  });
  return changed ? { ...plan, rules } : plan;
}

/** Bỏ Quỹ + quy tắc gắn với Quỹ + phần % chia vào Quỹ (phần đó ở lại ví, không chia lại tự động).
 *  Nếu Quỹ là nơi nạp lại ví đệm thì chuyển sang Quỹ chi tiêu khác thay vì xóa quy tắc ví đệm.
 *  Không bỏ Quỹ Dự phòng hay Quỹ chi tiêu cuối cùng (trả về nguyên kế hoạch). */
export function removeFund(plan: Plan, fundId: string): Plan {
  const fund = plan.funds.find((f) => f.fund.id === fundId)?.fund;
  if (!fund || !canRemoveFund(fund, plan)) return plan;
  const successor = floatSuccessor(plan, fundId);
  const rules = plan.rules
    .map((r): Rule =>
      r.type === "wallet_float" && r.top_up_from === fundId && successor
        ? { ...r, top_up_from: successor.id }
        : r,
    )
    .filter((r) => ruleFundId(r) !== fundId)
    .map((r): Rule => {
      if (r.type !== "on_income_split") return r;
      if (!(fundId in r.allocations) && !(fundId in (r.fill_to ?? {}))) return r;
      const allocations = { ...r.allocations };
      delete allocations[fundId];
      if (!r.fill_to) return { ...r, allocations };
      const fill_to = { ...r.fill_to };
      delete fill_to[fundId];
      return { ...r, allocations, fill_to };
    });
  return { ...plan, funds: plan.funds.filter((f) => f.fund.id !== fundId), rules };
}

export const MAX_FUND_NAME = 40;

export function renameFund(plan: Plan, fundId: string, name: string): Plan | { error: string } {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) return { error: "Bạn đặt cho Quỹ một cái tên nha." };
  if (n.length > MAX_FUND_NAME) return { error: `Tên Quỹ tối đa ${MAX_FUND_NAME} ký tự thôi.` };
  return {
    ...plan,
    funds: plan.funds.map((it) =>
      it.fund.id === fundId ? { ...it, fund: { ...it.fund, name: n } } : it,
    ),
  };
}

export function incomeSplit(plan: Plan) {
  return plan.rules.find(
    (r): r is Extract<Rule, { type: "on_income_split" }> => r.type === "on_income_split",
  );
}

/** Mức bù trước của Quỹ (fill_to): mỗi khoản tiền về bù Quỹ cho đủ số này rồi mới chia %. */
export function fillAmount(plan: Plan, fundId: string): number | null {
  const v = incomeSplit(plan)?.fill_to?.[fundId];
  return v != null && v > 0 ? v : null;
}

/** Tiền ước tính mỗi tháng vào Quỹ = mức bù trước + % chia × phần thu nhập còn lại sau MỌI mức
 *  bù (làm tròn nghìn), đúng như engine `split_income`. Mirror `fill_total` (planner/validator.py). */
export function monthlyAmount(plan: Plan, fundId: string): number | null {
  const split = incomeSplit(plan);
  const share = split?.allocations[fundId] ?? 0;
  const fill = fillAmount(plan, fundId) ?? 0;
  if ((share <= 0 && fill <= 0) || plan.expected_monthly_income <= 0) return null;
  const ids = new Set(plan.funds.map((i) => i.fund.id));
  const fills = Object.entries(split?.fill_to ?? {})
    .filter(([fid]) => ids.has(fid))
    .reduce((s, [, v]) => s + v, 0);
  const base = Math.max(0, plan.expected_monthly_income - fills);
  return Math.round((fill + share * base) / 1000) * 1000;
}

export function rulesForFund(plan: Plan, fundId: string): { rule: Rule; index: number }[] {
  return plan.rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => ruleFundId(rule) === fundId);
}

/** Quy tắc không thuộc riêng Quỹ nào trong kế hoạch (chia tiền về, hoàn ứng…). */
export function generalRules(plan: Plan): { rule: Rule; index: number }[] {
  const ids = new Set(plan.funds.map((f) => f.fund.id));
  return plan.rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => {
      const fid = ruleFundId(rule);
      return fid === null || !ids.has(fid);
    });
}

export function replaceRule(plan: Plan, index: number, rule: Rule): Plan {
  return syncKeepInWallet({ ...plan, rules: plan.rules.map((r, i) => (i === index ? rule : r)) });
}

// ---------- Sửa số liệu quy tắc (phần gạch chân của RuleSentence) ----------

export type FieldKind = "money" | "percent" | "days" | "date" | "period";

const MONEY_FIELDS = new Set([
  "amount",
  "min_income",
  "keep_in_wallet",
  "target",
  "expected_amount",
]);
/** Backend yêu cầu > 0 (Field gt=0); chỉ min_income và keep_in_wallet được bằng 0. */
const ZERO_OK_MONEY = new Set(["min_income", "keep_in_wallet"]);
/** Chỉ đọc: luôn theo trường khác (keep_in_wallet theo mức ví đệm). */
const READ_ONLY_NOTE: Record<string, string> = {
  keep_in_wallet: "Mức giữ lại theo mức tiền sẵn trong ví. Bạn sửa ở quy tắc tiền sẵn trong ví, Momchi tự cập nhật theo.",
};
const DAY_LIMITS: Record<string, [number, number]> = {
  day_of_month: [1, 31],
  remind_days_before: [0, 30],
  interval_days: [1, 365],
};
const DATE_FIELDS = new Set(["next_date", "expires_on"]);

export interface FieldSpec {
  kind: FieldKind;
  label: string;
  /** Giá trị hiện tại dạng chuỗi cho ô nhập. */
  value: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  /** Có giá trị = không sửa trực tiếp; đây là lời giải thích cho người dùng. */
  readOnlyNote?: string;
}

const FIELD_LABEL: Record<string, string> = {
  amount: "Số tiền",
  min_income: "Khoản tiền về tối thiểu",
  keep_in_wallet: "Giữ lại trong ví",
  target: "Mức tiền sẵn trong ví",
  expected_amount: "Số tiền dự kiến",
  day_of_month: "Ngày trong tháng",
  remind_days_before: "Nhắc trước (ngày)",
  interval_days: "Chu kỳ (ngày)",
  next_date: "Lần tới",
  expires_on: "Đến hết ngày",
  period: "Bao lâu một lần",
};

function getField(rule: Rule, field: string): unknown {
  if (field.startsWith("allocations.") && rule.type === "on_income_split") {
    return rule.allocations[field.slice("allocations.".length)];
  }
  return (rule as unknown as Record<string, unknown>)[field];
}

export function fieldSpec(rule: Rule, field: string): FieldSpec | null {
  const v = getField(rule, field);
  if (field.startsWith("allocations.")) {
    if (typeof v !== "number") return null;
    return { kind: "percent", label: "Phần trăm", value: String(Math.round(v * 100)), min: 0, max: 100 };
  }
  if (MONEY_FIELDS.has(field) && typeof v === "number")
    return {
      kind: "money",
      label: FIELD_LABEL[field],
      value: String(v),
      min: ZERO_OK_MONEY.has(field) ? 0 : 1,
      readOnlyNote: READ_ONLY_NOTE[field],
    };
  if (field in DAY_LIMITS && typeof v === "number") {
    const [min, max] = DAY_LIMITS[field];
    return { kind: "days", label: FIELD_LABEL[field], value: String(v), min, max };
  }
  if (DATE_FIELDS.has(field))
    return { kind: "date", label: FIELD_LABEL[field], value: typeof v === "string" ? v : "" };
  if (field === "period") {
    const options =
      rule.type === "goal_contribution"
        ? [
            { value: "weekly", label: "Mỗi tuần" },
            { value: "monthly", label: "Mỗi tháng" },
          ]
        : [
            { value: "daily", label: "Cuối ngày" },
            { value: "weekly", label: "Cuối tuần" },
            { value: "monthly", label: "Cuối tháng" },
          ];
    return { kind: "period", label: FIELD_LABEL.period, value: String(v), options };
  }
  return null;
}

/** "200k" -> 200000, "1,5tr" -> 1500000, "200.000" -> 200000. `null` nếu không đọc được. */
export function parseMoney(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/\s|đ|vnd/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:[.,]\d+)?)(k|tr|triệu|m)?$/);
  if (m && m[2]) {
    const n = Number(m[1].replace(",", "."));
    return Math.round(n * (m[2] === "k" ? 1_000 : 1_000_000));
  }
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
  if (/^\d+$/.test(s)) return Number(s);
  return null;
}

export type EditResult = { rule: Rule } | { error: string };

/** Áp một giá trị người dùng nhập vào field của quy tắc, có kiểm tra. */
export function applyRuleEdit(rule: Rule, field: string, raw: string): EditResult {
  const spec = fieldSpec(rule, field);
  if (!spec) return { error: "Phần này chưa sửa được." };
  if (spec.readOnlyNote) return { error: spec.readOnlyNote };
  const set = (value: unknown): Rule => ({ ...rule, [field]: value }) as Rule;

  switch (spec.kind) {
    case "money": {
      const n = parseMoney(raw);
      if (n == null || n < 0)
        return { error: "Bạn nhập số tiền giúp Momchi nha (VD 200000 hoặc 200k)." };
      if (n < spec.min!)
        return { error: "Số tiền cần lớn hơn 0 nha. Muốn bỏ khoản này thì bạn xóa Quỹ hoặc quy tắc." };
      return { rule: set(n) };
    }
    case "days": {
      const n = Number(raw.trim());
      if (!Number.isInteger(n) || n < spec.min! || n > spec.max!)
        return { error: `Bạn chọn số từ ${spec.min} đến ${spec.max} nha.` };
      return { rule: set(n) };
    }
    case "date": {
      const s = raw.trim();
      if (!s && field === "expires_on") return { rule: set(null) };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)))
        return { error: "Ngày chưa đúng định dạng." };
      return { rule: set(s) };
    }
    case "period": {
      if (!spec.options!.some((o) => o.value === raw)) return { error: "Lựa chọn chưa hợp lệ." };
      return { rule: set(raw) };
    }
    case "percent": {
      if (rule.type !== "on_income_split") return { error: "Phần này chưa sửa được." };
      const p = Number(raw.trim().replace("%", "").replace(",", "."));
      if (!Number.isFinite(p) || p < 0 || p > 100) return { error: "Bạn chọn từ 0 đến 100% nha." };
      const fid = field.slice("allocations.".length);
      const allocations = { ...rule.allocations, [fid]: Math.round(p) / 100 };
      const total = Object.values(allocations).reduce((s, x) => s + x, 0);
      if (total > 1 + 1e-9)
        return {
          error: `Tổng các phần chia sẽ là ${Math.round(total * 100)}%, vượt 100%. Bạn bớt ở Quỹ khác trước nha.`,
        };
      return { rule: { ...rule, allocations } };
    }
  }
}

/** Phần % mỗi khoản tiền về chưa chia vào Quỹ nào (ở lại ví). */
export function unallocatedShare(plan: Plan): number {
  const split = incomeSplit(plan);
  if (!split) return 0;
  const total = Object.values(split.allocations).reduce((s, x) => s + x, 0);
  return Math.max(0, Math.round((1 - total) * 100) / 100);
}

// ---------- Sửa số tiền mỗi tháng của một Quỹ (thẻ Quỹ ở màn Kế hoạch) ----------

/** Quỹ này sửa số tiền mỗi tháng kiểu gì: "share" = theo % mỗi khoản tiền về, "fill" = mức bù
 *  trước (Quỹ hóa đơn), null = không có số để sửa (VD Quỹ Mục tiêu góp dần). */
export function monthlyEditKind(plan: Plan, fundId: string): "share" | "fill" | null {
  const split = incomeSplit(plan);
  if (!split || plan.expected_monthly_income <= 0) return null;
  if ((split.allocations[fundId] ?? 0) > 0) return "share";
  if (fillAmount(plan, fundId) != null) return "fill";
  return null;
}

function bufferId(plan: Plan): string | null {
  return plan.funds.find((i) => i.fund.type === "buffer")?.fund.id ?? null;
}

const SHARE_STEP = 10_000; // làm tròn tỉ lệ tới 1/10.000 (10tr/tháng → 1.000đ)

/** Câu giải thích phần chênh lệch khi sửa số tiền mỗi tháng của Quỹ `fundId`. */
export function monthlyEditNote(plan: Plan, fundId: string): string {
  const kind = monthlyEditKind(plan, fundId);
  if (kind === "fill") return "Mỗi lần tiền về, Momchi bù Quỹ này đủ số này trước rồi mới chia cho các Quỹ khác.";
  const buf = bufferId(plan);
  if (kind === "share" && buf && buf !== fundId) {
    const name = plan.funds.find((i) => i.fund.id === buf)!.fund.name;
    return `Tăng thì Momchi lấy phần chưa chia trước, rồi bớt ở ${name}. Giảm thì phần dư vào ${name}.`;
  }
  return "Tăng thì Momchi lấy phần chưa chia trong ví. Giảm thì phần dư ở lại ví.";
}

/** Đặt số tiền ước tính mỗi tháng vào Quỹ, đổi ra tỉ lệ chia (hoặc mức bù trước với Quỹ hóa
 *  đơn). Tổng tỉ lệ không vượt 100%: phần tăng lấy từ phần chưa chia rồi tới Quỹ Dự phòng; phần
 *  giảm trả về Quỹ Dự phòng (không có thì ở lại ví). Chỉ đổi bản nháp, không di chuyển tiền. */
export function setMonthlyAmount(plan: Plan, fundId: string, amount: number): { plan: Plan } | { error: string } {
  const split = incomeSplit(plan);
  const kind = monthlyEditKind(plan, fundId);
  if (!split || !kind) return { error: "Quỹ này chưa sửa được số tiền mỗi tháng." };
  if (!Number.isFinite(amount) || amount <= 0)
    return { error: "Số tiền cần lớn hơn 0 nha. Muốn bỏ Quỹ này thì bạn bấm Xóa." };
  const income = plan.expected_monthly_income;
  const ids = new Set(plan.funds.map((i) => i.fund.id));
  const fills = Object.entries(split.fill_to ?? {}).filter(([fid]) => ids.has(fid));
  const fillTotal = fills.reduce((s, [, v]) => s + v, 0);
  const withSplit = (next: Extract<Rule, { type: "on_income_split" }>): Plan =>
    ({ ...plan, rules: plan.rules.map((r) => (r === split ? next : r)) });

  if (kind === "fill") {
    const bills = plan.rules
      .filter((r): r is Extract<Rule, { type: "bill_reserve" }> => r.type === "bill_reserve" && r.fund_id === fundId)
      .reduce((s, r) => s + r.amount, 0);
    if (amount < bills)
      return { error: `Các hóa đơn của Quỹ này cần khoảng ${formatShortVND(bills)} mỗi tháng, bạn đặt từ mức đó trở lên nha.` };
    const others = fillTotal - (split.fill_to?.[fundId] ?? 0);
    if (others + amount > income)
      return { error: `Thu nhập mỗi tháng khoảng ${formatShortVND(income)}, Quỹ này nhận tối đa ${formatShortVND(Math.max(0, income - others))} nha.` };
    return { plan: withSplit({ ...split, fill_to: { ...split.fill_to, [fundId]: amount } }) };
  }

  const base = income - fillTotal;
  if (base <= 0) return { error: "Thu nhập đã dành hết cho tiền nhà, hóa đơn nên chưa chia thêm được." };
  const fill = split.fill_to?.[fundId] ?? 0;
  const old = split.allocations[fundId] ?? 0;
  const want = Math.round((Math.max(0, amount - fill) / base) * SHARE_STEP) / SHARE_STEP;
  if (want <= 0) return { error: "Số tiền cần lớn hơn 0 nha. Muốn bỏ Quỹ này thì bạn bấm Xóa." };
  const total = Object.values(split.allocations).reduce((s, x) => s + x, 0);
  const free = Math.max(0, 1 - total);
  const buf = bufferId(plan);
  const bufShare = buf && buf !== fundId ? (split.allocations[buf] ?? 0) : 0;
  const delta = want - old;
  if (delta > free + bufShare + 1e-9) {
    const max = Math.round((fill + (old + free + bufShare) * base) / 1000) * 1000;
    return { error: `Quỹ này nhận tối đa khoảng ${formatShortVND(max)} mỗi tháng. Muốn hơn thì bạn bớt ở Quỹ khác trước nha.` };
  }
  const allocations = { ...split.allocations, [fundId]: want };
  if (buf && buf !== fundId && buf in allocations) {
    // Tăng: lấy phần chưa chia trước, thiếu mới bớt Dự phòng. Giảm: trả về Dự phòng.
    const fromBuf = delta > 0 ? Math.max(0, delta - free) : delta;
    allocations[buf] = Math.max(0, Math.round((bufShare - fromBuf) * SHARE_STEP) / SHARE_STEP);
  }
  const sum = Object.values(allocations).reduce((s, x) => s + x, 0);
  if (sum > 1 + 1e-9) return { error: "Tổng các phần chia vượt 100%. Bạn bớt ở Quỹ khác trước nha." };
  return { plan: withSplit({ ...split, allocations }) };
}
