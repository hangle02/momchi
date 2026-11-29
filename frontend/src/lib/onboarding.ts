// Bước duyệt kế hoạch (design.md §7A bước 5, §7G). Thuần, dễ test.
import type { KeyValueStorage } from "./session";
import type { AutonomyLevel, AutonomySettings, Plan } from "./types";

export const AUTONOMY_OPTIONS: { level: AutonomyLevel; title: string; desc: string }[] = [
  {
    level: "suggest_only",
    title: "Chỉ gợi ý",
    desc: "Momchi phân tích và đề xuất. Hiện chạy như Hỏi trước: việc nào cũng chờ bạn duyệt.",
  },
  {
    level: "ask_first",
    title: "Hỏi trước khi làm",
    desc: "Mọi việc thành Lời dặn, bạn duyệt bằng 1 chạm. Momchi khuyên dùng mức này lúc đầu.",
  },
  {
    level: "auto_notify",
    title: "Tự làm việc nhỏ, báo sau",
    desc: "Momchi tự chạy quy tắc bạn đã duyệt, mỗi lần tối đa 300k, hoàn tác được trong 24 giờ.",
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
