/** Câu hỏi thêm sau form "Kể Momchi nghe về bạn" (tài khoản thật): vài câu bấm chọn, câu nào cũng
 *  bỏ qua được. Câu trả lời đổi các trường tùy chọn của ProfileSpec (spend_focus, commute, runs_short,
 *  surprise_*, goal_*), backend dùng để dựng nền ước tính và mục tiêu cho kế hoạch.
 *  Thuần logic (không React) để test được. */
import { SUBS } from "../components/onboarding/CreateProfile";
import { formatShortVND } from "./format";
import type { Commute, GoalKind, ProfileSpec, RunsShort, SpendFocus, SurpriseKind } from "./types";

export type QuestionId = "focus" | "commute" | "short" | "surprise" | "goal";

export interface SurpriseAnswer {
  kind: SurpriseKind | "none";
  amount?: number;
}
export interface GoalAnswer {
  kind: GoalKind | "none";
  text?: string;
  amount?: number;
  months?: number;
}

export interface Answers {
  focus?: SpendFocus[] | "skip";
  commute?: Commute | "skip";
  short?: RunsShort | "skip";
  surprise?: SurpriseAnswer | "skip";
  goal?: GoalAnswer | "skip";
}

export const ORDER: QuestionId[] = ["focus", "commute", "short", "surprise", "goal"];

/** Giới hạn trùng ProfileSpec ở backend. */
export const FOLLOW_LIMITS = {
  focusMax: 2,
  surpriseMax: 100_000_000,
  goalMax: 500_000_000,
  monthsMax: 36,
  goalTextMax: 40,
};

export const FOCUS_OPTIONS: { id: SpendFocus; label: string; short: string }[] = [
  { id: "an_uong", label: "Ăn uống", short: "ăn uống" },
  { id: "di_chuyen", label: "Đi lại", short: "đi lại" },
  { id: "mua_sam", label: "Mua sắm", short: "mua sắm" },
  { id: "giai_tri", label: "Cafe, đi chơi", short: "cafe, đi chơi" },
];
export const COMMUTE_OPTIONS: { id: Commute; label: string }[] = [
  { id: "own", label: "Xe của mình" },
  { id: "ride", label: "Grab, Be, Xanh SM" },
  { id: "public", label: "Xe buýt, đi bộ" },
];
export const SHORT_OPTIONS: { id: RunsShort; label: string }[] = [
  { id: "often", label: "Thường xuyên" },
  { id: "sometimes", label: "Thỉnh thoảng" },
  { id: "rarely", label: "Hiếm khi" },
];
export const SURPRISE_OPTIONS: { id: SurpriseKind | "none"; label: string }[] = [
  { id: "none", label: "Không có" },
  { id: "xe", label: "Sửa xe" },
  { id: "suc_khoe", label: "Khám bệnh" },
  { id: "thiet_bi", label: "Hỏng điện thoại, laptop" },
  { id: "khac", label: "Khác" },
];
export const GOAL_OPTIONS: { id: GoalKind | "none"; label: string }[] = [
  { id: "none", label: "Chưa có" },
  { id: "du_lich", label: "Đi du lịch" },
  { id: "cong_nghe", label: "Mua đồ công nghệ" },
  { id: "hoc", label: "Học thêm" },
  { id: "khac", label: "Khác" },
];
export const SURPRISE_AMOUNTS = [500_000, 1_000_000, 2_000_000, 5_000_000];
export const GOAL_AMOUNTS = [2_000_000, 5_000_000, 10_000_000, 20_000_000];
export const GOAL_MONTHS = [3, 6, 12];

/** Tổng khoản trả hằng tháng đã khai (khoản có sẵn theo mã + khoản tự thêm / đã sửa). */
function monthlyFixed(spec: ProfileSpec): number {
  const presets = (spec.subscriptions ?? []).reduce(
    (sum, id) => sum + (SUBS.find((s) => s.id === id)?.item.amount ?? 0),
    0,
  );
  const custom = (spec.custom_subscriptions ?? []).reduce((sum, c) => sum + c.amount, 0);
  return presets + custom;
}

/** Thu nhập không đều, tiền nhà nặng, hay chi gần hết thu nhập thì mới hỏi có hay hết tiền không. */
export function asksShort(spec: ProfileSpec): boolean {
  // Tổng thu = nguồn chính + các nguồn thu thêm (VD lương + bố mẹ gửi).
  const income = (spec.monthly_income ?? 0) + (spec.extra_incomes ?? []).reduce((sum, x) => sum + x.amount, 0);
  if ((spec.income_kind ?? "fixed") !== "fixed") return true;
  if (income <= 0) return true;
  const rent = spec.rent ?? 0;
  if (rent >= 0.35 * income) return true;
  return (spec.daily_spend ?? 0) * 30 + rent + monthlyFixed(spec) >= 0.8 * income;
}

/** Câu q có hỏi không (theo hồ sơ và các câu đã trả lời trước nó). */
export function applies(q: QuestionId, spec: ProfileSpec, answers: Answers): boolean {
  switch (q) {
    case "commute": {
      const f = answers.focus;
      // Chưa trả lời câu trước: tính như sẽ hỏi.
      return f === undefined || f === "skip" || f.length === 0 || f.includes("di_chuyen");
    }
    case "short":
      return asksShort(spec);
    default:
      return true;
  }
}

/** Câu tiếp theo cần hỏi; null = đã đủ. */
export function nextQuestion(spec: ProfileSpec, answers: Answers): QuestionId | null {
  return ORDER.find((q) => answers[q] === undefined && applies(q, spec, answers)) ?? null;
}

/** Các câu đã trả lời (theo thứ tự hỏi), chỉ tính câu còn áp dụng. */
export function answered(spec: ProfileSpec, answers: Answers): QuestionId[] {
  return ORDER.filter((q) => answers[q] !== undefined && applies(q, spec, answers));
}

/** Tổng số câu sẽ hỏi (ước tính tốt nhất theo câu trả lời hiện có), cho dòng "Câu x/y". */
export function totalQuestions(spec: ProfileSpec, answers: Answers): number {
  return ORDER.filter((q) => applies(q, spec, answers)).length;
}

/** Bỏ câu trả lời từ q trở đi (khi quay lại sửa câu q). */
export function dropFrom(answers: Answers, q: QuestionId): Answers {
  const next: Answers = { ...answers };
  for (const id of ORDER.slice(ORDER.indexOf(q))) delete next[id];
  return next;
}

/** Câu hỏi của Momchi, dùng số của chính người dùng. */
export function promptFor(q: QuestionId, spec: ProfileSpec): { text: string; sub?: string } {
  switch (q) {
    case "focus": {
      const daily = spec.daily_spend ?? 0;
      return {
        text:
          daily > 0
            ? `Mỗi ngày bạn tiêu khoảng ${formatShortVND(daily)}. Phần lớn đi vào đâu?`
            : "Tiền tiêu mỗi ngày của bạn phần lớn đi vào đâu?",
        sub: "Chọn tối đa 2.",
      };
    }
    case "commute":
      return { text: "Bạn đi lại chủ yếu bằng gì?" };
    case "short": {
      // Có nguồn thu thêm thì tiền về nhiều ngày: không nêu riêng ngày của nguồn chính.
      const single = !spec.extra_incomes?.length;
      const day = single && spec.income_kind !== "lump" && spec.income_day ? `ngày ${spec.income_day}` : "ngày nhận tiền";
      return { text: `Bạn có hay hết tiền trước ${day} không?` };
    }
    case "surprise":
      return {
        text: "6 tháng qua bạn có khoản chi bất ngờ nào lớn không?",
        sub: "Momchi dùng để tính Quỹ Dự phòng cho vừa.",
      };
    case "goal":
      return { text: "Bạn đang muốn để dành cho điều gì?" };
  }
}

const label = <T extends string>(opts: { id: T; label: string }[], id: T) =>
  opts.find((o) => o.id === id)?.label ?? id;

/** Câu trả lời ngắn để hiện lại trong bong bóng của người dùng. */
export function answerLabel(q: QuestionId, answers: Answers): string {
  const a = answers[q];
  if (a === undefined) return "";
  if (a === "skip") return "Bỏ qua";
  switch (q) {
    case "focus":
      return (a as SpendFocus[]).map((f) => label(FOCUS_OPTIONS, f)).join(", ") || "Bỏ qua";
    case "commute":
      return label(COMMUTE_OPTIONS, a as Commute);
    case "short":
      return label(SHORT_OPTIONS, a as RunsShort);
    case "surprise": {
      const s = a as SurpriseAnswer;
      const amount = cleanMoney(s.amount, FOLLOW_LIMITS.surpriseMax);
      return [label(SURPRISE_OPTIONS, s.kind), s.kind !== "none" && amount > 0 ? formatShortVND(amount) : null]
        .filter(Boolean)
        .join(" · ");
    }
    case "goal": {
      const g = a as GoalAnswer;
      if (g.kind === "none") return label(GOAL_OPTIONS, "none");
      const text = g.kind === "khac" ? cleanText(g.text) : null;
      const amount = cleanMoney(g.amount, FOLLOW_LIMITS.goalMax);
      const months = cleanMonths(g.months);
      return [
        text ?? label(GOAL_OPTIONS, g.kind),
        amount > 0 ? formatShortVND(amount) : null,
        months > 0 ? `${months} tháng` : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
  }
}

/** Một câu ngắn Momchi đáp lại sau khi trả lời: nói Momchi sẽ làm gì, không nhận xét. */
export function reactionFor(q: QuestionId, answer: Answers[QuestionId], _spec?: ProfileSpec): string | null {
  if (answer === undefined || answer === "skip") return null;
  switch (q) {
    case "focus": {
      const f = (answer as SpendFocus[]).filter((x) => FOCUS_OPTIONS.some((o) => o.id === x));
      if (f.length === 0) return null;
      const names = f.map((x) => FOCUS_OPTIONS.find((o) => o.id === x)!.short).join(" và ");
      return `Momchi sẽ dành phần nhiều hơn cho ${names}.`;
    }
    case "commute":
      return {
        own: "Momchi sẽ tính tiền xăng theo mỗi lần đổ.",
        ride: "Momchi sẽ tính tiền gọi xe mỗi ngày.",
        public: "Momchi sẽ tính tiền xe buýt mỗi ngày.",
      }[answer as Commute];
    case "short":
      return {
        often: "Momchi sẽ chia tiền tiêu theo từng ngày cho bạn.",
        // Chỉ "often" đổi kế hoạch (chia tiền tiêu theo ngày): câu khác chỉ ghi nhận, không hứa gì.
        sometimes: "Momchi ghi nhận rồi.",
        rarely: "Momchi ghi nhận rồi.",
      }[answer as RunsShort];
    case "surprise": {
      const s = answer as SurpriseAnswer;
      if (s.kind === "none") return "Momchi vẫn giữ một Quỹ Dự phòng nhỏ cho bạn.";
      return cleanMoney(s.amount, FOLLOW_LIMITS.surpriseMax) > 0
        ? "Momchi sẽ tính khoản này vào Quỹ Dự phòng."
        : "Momchi ghi nhận rồi.";
    }
    case "goal": {
      const g = answer as GoalAnswer;
      if (g.kind === "none") return "Khi nào có mục tiêu, bạn nói Momchi nha.";
      return "Momchi sẽ thêm Quỹ cho mục tiêu này.";
    }
  }
}

/** Tiền: bỏ số lẻ dưới 1.000, kẹp trong [0, max]. */
export function cleanMoney(v: number | undefined, max: number): number {
  if (v == null || !Number.isFinite(v) || v <= 0) return 0;
  return Math.min(Math.floor(v / 1000) * 1000, max);
}

function cleanMonths(v: number | undefined): number {
  if (v == null || !Number.isFinite(v) || v <= 0) return 0;
  return Math.min(Math.floor(v), FOLLOW_LIMITS.monthsMax);
}

function cleanText(t: string | undefined): string | null {
  const s = (t ?? "").trim().replace(/\s+/g, " ").slice(0, FOLLOW_LIMITS.goalTextMax).trim();
  return s || null;
}

/** Ghép câu trả lời vào ProfileSpec. Bỏ qua / "Không có" thì không thêm trường nào (backend dùng mặc định). */
export function applyAnswers(spec: ProfileSpec, answers: Answers): ProfileSpec {
  const out: ProfileSpec = { ...spec };
  const has = (q: QuestionId) => answers[q] !== undefined && answers[q] !== "skip" && applies(q, spec, answers);

  if (has("focus")) {
    const valid = FOCUS_OPTIONS.map((o) => o.id);
    const f = [...new Set(answers.focus as SpendFocus[])].filter((x) => valid.includes(x)).slice(0, FOLLOW_LIMITS.focusMax);
    if (f.length > 0) out.spend_focus = f;
  }
  if (has("commute") && COMMUTE_OPTIONS.some((o) => o.id === answers.commute)) out.commute = answers.commute as Commute;
  if (has("short") && SHORT_OPTIONS.some((o) => o.id === answers.short)) out.runs_short = answers.short as RunsShort;
  if (has("surprise")) {
    const s = answers.surprise as SurpriseAnswer;
    if (s.kind !== "none" && SURPRISE_OPTIONS.some((o) => o.id === s.kind)) {
      out.surprise_kind = s.kind;
      const amount = cleanMoney(s.amount, FOLLOW_LIMITS.surpriseMax);
      if (amount > 0) out.surprise_amount = amount;
    }
  }
  if (has("goal")) {
    const g = answers.goal as GoalAnswer;
    if (g.kind !== "none" && GOAL_OPTIONS.some((o) => o.id === g.kind)) {
      out.goal_kind = g.kind;
      if (g.kind === "khac") {
        const text = cleanText(g.text);
        if (text) out.goal_text = text;
      }
      const amount = cleanMoney(g.amount, FOLLOW_LIMITS.goalMax);
      if (amount > 0) out.goal_amount = amount;
      const months = cleanMonths(g.months);
      if (months > 0) out.goal_months = months;
    }
  }
  return out;
}
