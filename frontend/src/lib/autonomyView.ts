// Quyền của Momchi (spec rescue-chat-permissions R4, design.md §7G). Thuần, dễ test.
import { formatShortVND } from "./format";
import type { AutonomyLevel, AutonomySettings } from "./types";

export interface ActionRow {
  /** `ActionType` của backend (models.py). */
  id: string;
  /** Tên loại việc cho người dùng (mirror `ACTION_LABELS` của rules/autonomy.py). */
  label: string;
  /** Một câu giải thích Momchi làm gì. */
  hint: string;
}

/** Các loại việc đặt mức được (mirror `ActionType`). Thứ tự = thứ tự hiển thị. */
export const ACTION_ROWS: ActionRow[] = [
  {
    id: "payment_routing",
    label: "Trừ đúng Quỹ khi thanh toán",
    hint: "Chuyển giữa các Quỹ của bạn để khoản chi do đúng Quỹ chịu.",
  },
  {
    id: "wallet_float",
    label: "Nạp lại tiền lẻ trong ví",
    hint: "Giữ sẵn một khoản nhỏ trong ví cho Grab, Shopee… rồi nạp lại từ đúng Quỹ.",
  },
  {
    id: "daily_allowance",
    label: "Chuyển hạn mức ngày về ví",
    hint: "Mỗi sáng chuyển một khoản từ Quỹ chi tiêu về ví (nếu bạn bật quy tắc này).",
  },
  {
    id: "sweep_leftover",
    label: "Quét phần dư cuối ngày",
    hint: "Phần dư trong ví chuyển sang Quỹ Sinh lời.",
  },
  {
    id: "income_split",
    label: "Chia tiền khi có tiền về",
    hint: "Chia khoản thu vào các Quỹ theo tỉ lệ bạn đã duyệt. Khi để Tự làm, việc này không bị hạn mức mỗi lần chặn (tiền chỉ đi giữa các Quỹ của bạn).",
  },
  {
    id: "goal_contribution",
    label: "Góp Quỹ Mục tiêu",
    hint: "Góp định kỳ cho Quỹ Mục tiêu.",
  },
  {
    id: "bill_reserve",
    label: "Giữ đủ tiền hóa đơn",
    hint: "Giữ đủ tiền trước hạn tiền nhà, hóa đơn.",
  },
  {
    id: "restock_reserve",
    label: "Để dành đồ dùng cá nhân",
    hint: "Góp dần cho đợt mua đồ dùng sắp tới.",
  },
  {
    id: "repay_advance",
    label: "Hoàn khoản ứng",
    hint: "Có tiền về thì hoàn khoản đã ứng từ Quỹ khác.",
  },
];

export interface LevelOption {
  id: AutonomyLevel;
  label: string;
  hint: string;
}

/** 3 mức tự động (design.md §7G). */
export const LEVELS: LevelOption[] = [
  { id: "suggest_only", label: "Chỉ gợi ý", hint: "Hiện chạy như Hỏi trước: vẫn chờ bạn duyệt" },
  { id: "ask_first", label: "Hỏi trước", hint: "Mọi việc thành Lời dặn, duyệt 1 chạm" },
  { id: "auto_notify", label: "Tự làm, báo sau", hint: "Trong hạn mức, hoàn tác được 24 giờ" },
];

export function levelLabel(level: AutonomyLevel): string {
  return LEVELS.find((l) => l.id === level)?.label ?? level;
}

/** Những việc Momchi không bao giờ tự làm, ở mọi mức (design.md §7G). */
export const NEVER_AUTO_TEXT: string[] = [
  "Chi tiền ra ngoài các Quỹ của bạn",
  "Ứng từ Quỹ Nhà & Hóa đơn",
  "Tạo hoặc đóng Quỹ",
  "Gửi tin cho người khác",
  "Bất cứ việc gì liên quan đến vay",
];

/** Tên việc theo `ActionType`, rơi về chính id nếu lạ. */
export function actionLabel(id: string): string {
  return ACTION_ROWS.find((r) => r.id === id)?.label ?? id;
}

/** Mức đang áp dụng cho một loại việc (chưa tính Tạm dừng). */
export function levelOf(s: AutonomySettings, action: string): AutonomyLevel {
  return s.per_action[action] ?? s.default_level;
}

/** Đặt mức cho một loại việc; bằng mức mặc định thì bỏ key (backend tự rơi về mặc định). */
export function withLevel(
  s: AutonomySettings,
  action: string,
  level: AutonomyLevel,
): AutonomySettings {
  const rest = Object.fromEntries(Object.entries(s.per_action).filter(([k]) => k !== action));
  const per_action = level === s.default_level ? rest : { ...rest, [action]: level };
  return { ...s, per_action };
}

export function togglePaused(s: AutonomySettings): AutonomySettings {
  return { ...s, paused: !s.paused };
}

export function isDirty(a: AutonomySettings, b: AutonomySettings): boolean {
  if (
    a.paused !== b.paused ||
    a.default_level !== b.default_level ||
    a.max_auto_amount !== b.max_auto_amount ||
    a.snooze_days !== b.snooze_days
  )
    return true;
  const keys = new Set([...ACTION_ROWS.map((r) => r.id), ...Object.keys(a.per_action), ...Object.keys(b.per_action)]);
  return [...keys].some((k) => levelOf(a, k) !== levelOf(b, k));
}

/** Hạn mức mỗi lần tự động: các mức gợi ý (VND). */
export const MAX_AUTO_CHOICES = [100_000, 300_000, 500_000, 1_000_000];

/** Số ngày không hỏi lại: các mức gợi ý. */
export const SNOOZE_CHOICES = [3, 7, 14];

export function maxAutoLabel(amount: number): string {
  return amount <= 0 ? "Không tự làm khoản nào" : `Tối đa ${formatShortVND(amount)} mỗi lần`;
}

/** Mức ví đệm gợi ý để chọn (VND). */
export const FLOAT_CHOICES = [100_000, 150_000, 200_000, 300_000];

/** Câu gửi cho Momchi trong chat để soạn Lời dặn đổi ví đệm (Momchi không tự đổi quy tắc). */
export function walletFloatAsk(amount: number): string {
  return `Đổi mức tiền lẻ trong ví (ví đệm) thành ${formatShortVND(amount)}`;
}

/** Cho phép PUT /autonomy: chuẩn hóa số (hạn mức, ngày) về số nguyên không âm. */
export function sanitized(s: AutonomySettings): AutonomySettings {
  return {
    ...s,
    max_auto_amount: Math.max(0, Math.round(s.max_auto_amount)),
    snooze_days: Math.max(0, Math.round(s.snooze_days)),
  };
}
