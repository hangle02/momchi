// Bước duyệt kế hoạch (design.md §7A bước 5, §7G). Thuần, dễ test.
import type { KeyValueStorage } from "./session";
import { summarize } from "./simulation";
import type { AutonomyLevel, AutonomySettings, Fund, Plan, PlanApproveRequest, SimulationResult } from "./types";

export const AUTONOMY_OPTIONS: { level: AutonomyLevel; title: string; desc: string }[] = [
  {
    level: "suggest_only",
    title: "Chỉ gợi ý",
    desc: "Momchi chỉ đề xuất, việc nào cũng chờ bạn.",
  },
  {
    level: "ask_first",
    title: "Hỏi trước khi làm",
    desc: "Mỗi việc chờ bạn duyệt 1 chạm.",
  },
  {
    level: "auto_notify",
    title: "Tự làm việc nhỏ, báo sau",
    desc: "Tự chạy quy tắc đã duyệt, tối đa 300k/lần, hoàn tác trong 24 giờ.",
  },
];

export const DEFAULT_LEVEL: AutonomyLevel = "ask_first";
/** Khớp default backend AutonomySettings. */
export const DEFAULT_MAX_AUTO = 300_000;
export const DEFAULT_SNOOZE_DAYS = 7;

const RANK: Record<AutonomyLevel, number> = { suggest_only: 0, ask_first: 1, auto_notify: 2 };

/** Công tắc "tự trừ đúng Quỹ" bật → trừ đúng Quỹ + nạp ví đệm tự làm (chuyển nội bộ, hoàn tác được);
 *  tắt → theo mức chung nhưng không cao hơn "Hỏi trước". */
export function buildAutonomy(level: AutonomyLevel, autoRouting: boolean): AutonomySettings {
  const routing: AutonomyLevel = autoRouting
    ? "auto_notify"
    : RANK[level] > RANK.ask_first
      ? "ask_first"
      : level;
  return {
    paused: false,
    default_level: level,
    per_action: { payment_routing: routing, wallet_float: routing },
    max_auto_amount: DEFAULT_MAX_AUTO,
    snooze_days: DEFAULT_SNOOZE_DAYS,
  };
}

/** Câu giải thích khi công tắc "tự trừ đúng Quỹ" tắt, theo mức tự động đang chọn. */
export function routingOffNote(level: AutonomyLevel): string {
  return level === "suggest_only"
    ? "Đang tắt: Momchi chỉ gợi ý Quỹ nên trừ, bạn tự chuyển."
    : "Đang tắt: Momchi sẽ hỏi bạn trước mỗi lần trừ Quỹ.";
}

export interface ApprovedOnboarding {
  plan: Plan;
  autonomy: AutonomySettings;
  approved_at: string;
}

const KEY = (user: string) => `momchi:onboarding:${user}`;

function local(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Backend chưa có endpoint lưu kế hoạch đã duyệt: tạm lưu ở trình duyệt (P0 sẽ nối). */
export function saveApproved(
  user: string,
  data: ApprovedOnboarding,
  storage: KeyValueStorage | null = local(),
): void {
  try {
    storage?.setItem(KEY(user), JSON.stringify(data));
  } catch {
    /* bỏ qua */
  }
}

export function loadApproved(
  user: string,
  storage: KeyValueStorage | null = local(),
): ApprovedOnboarding | null {
  try {
    const raw = storage?.getItem(KEY(user));
    return raw ? (JSON.parse(raw) as ApprovedOnboarding) : null;
  } catch {
    return null;
  }
}

/** "Đặt lại demo": bỏ bản duyệt đã lưu ở trình duyệt. */
export function clearApproved(
  user: string,
  storage: (KeyValueStorage & { removeItem?(k: string): void }) | null = local(),
): void {
  try {
    storage?.removeItem?.(KEY(user));
  } catch {
    /* bỏ qua */
  }
}

/** Body của "Dùng kế hoạch này" ở /plan: duyệt một chạm với mức mặc định "Hỏi trước" và bật trừ
 *  đúng Quỹ, giống ApproveStep ở /simulate khi bạn không đổi gì. */
export function oneTapApproval(plan: Plan): PlanApproveRequest {
  return { plan, autonomy: buildAutonomy(DEFAULT_LEVEL, true) };
}

/** Các vế của câu kết quả chạy thử ở /plan. */
export interface SimLineParts {
  /** Vế tiền nhà / hóa đơn; null khi kế hoạch không có Quỹ hóa đơn. */
  bills: string | null;
  /** Số tiền để riêng được; 0 = chưa để riêng được. */
  setAside: number;
  /** Chữ nối vế hóa đơn với vế để riêng ("và" / "nhưng"); null khi chỉ có một vế. */
  joiner: "và" | "nhưng" | null;
  tightDays: number;
}

/** Một câu kết quả chạy thử tháng trước ở /plan, cùng số liệu với ResultCard ở /simulate. Quy tắc
 *  chỉ chuyển tiền giữa các Quỹ nên không bao giờ nói "dư thêm". null = không có gì để nói. */
export function simLineParts(sim: SimulationResult | null, funds: Fund[]): SimLineParts | null {
  if (!sim || sim.days.length === 0) return null;
  const s = summarize(sim, funds);
  const bills = s.hasBills ? (s.billsAlwaysOk ? "tiền nhà, hóa đơn luôn đủ" : "tiền nhà có lúc chưa đủ") : null;
  const setAside = Math.max(0, s.setAside);
  const joiner = bills == null ? null : s.billsAlwaysOk && setAside <= 0 ? "nhưng" : "và";
  return { bills, setAside, joiner, tightDays: s.tightDays };
}
