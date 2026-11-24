// Mirror của backend/app/models.py — sửa model bên backend thì cập nhật ở đây.
// Tiền luôn là số nguyên VND.

export type Direction = "in" | "out";
export type PaymentChannel = "confirm" | "linked" | "transfer";

export interface Transaction {
  id: string;
  date: string; // ISO yyyy-mm-dd
  amount: number;
  direction: Direction;
  merchant: string;
  raw_desc: string;
  channel: PaymentChannel;
  category: string | null;
  is_recurring: boolean;
  is_unexpected: boolean;
  fund_id: string | null;
}

export type FundType = "spending" | "bills" | "goal" | "saving" | "buffer";

/** Mỗi Fund là một Quỹ MoMo thật. */
export interface Fund {
  id: string;
  name: string;
  emoji: string;
  type: FundType;
  balance: number;
  target?: number | null;
  deadline?: string | null;
  interest_on: boolean;
  categories: string[];
  needed_by?: string | null;
  ai_locked: boolean;
}

export interface RescueScenario {
  date: string;
  amount: number;
  reason: string;
  is_need: boolean;
  story: string;
}

export interface Persona {
  id: string;
  name: string;
  bio: string;
  rescue_scenario?: RescueScenario;
}

export interface RoutingDecision {
  tx_id: string;
  category: string;
  sources: [string, number][];
  confidence: number;
  needs_confirmation: boolean;
  note: string;
  /** pay_from_fund: trả thẳng từ Quỹ · refill_after: ví đệm trả, nạp lại từ Quỹ ·
   *  topup_before: nạp từ Quỹ trước khi trừ (tính năng đề xuất MoMo). */
  timing: "pay_from_fund" | "refill_after" | "topup_before";
  topup_before: number;
  refill_after: number;
  shortfall: number;
}

/** Nhịp chi của một danh mục (VD đi chợ mỗi chủ nhật) — design.md §5. */
export interface SpendingRhythm {
  category: string;
  cadence: "daily" | "weekly_lump" | "irregular";
  daily_baseline: number;
  typical_lump: number;
  lump_weekday: number | null; // 0 = thứ 2 … 6 = chủ nhật
  lumps_per_week: number;
}

/** Chu kỳ mua sắm (VD Watsons ~31 ngày/lần ~513k) — design.md §7H. */
export interface RestockCycle {
  merchant: string;
  category: string;
  interval_days: number;
  typical_amount: number;
  last_date: string;
  next_date: string;
  occurrences: number;
  confidence: number;
}

export type AutonomyLevel = "suggest_only" | "ask_first" | "auto_notify";

export interface AutonomySettings {
  paused: boolean;
  per_action: Record<string, AutonomyLevel>;
  default_level: AutonomyLevel;
  max_auto_amount: number;
  snooze_days: number;
}

export type ProposalStatus = "pending" | "approved" | "rejected";

/** "Lời dặn của Momchi": làm gì · vì sao · nếu không làm thì sao. */
export interface Proposal {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  reason: string;
  if_not: string;
  status: ProposalStatus;
}

/** Trạng thái màu của Quỹ theo độ phủ (design.md §5). */
export type FundStatus = "ok" | "watch" | "tight";

export function fundStatus(coverage: number): FundStatus {
  if (coverage >= 1) return "ok";
  if (coverage >= 0.75) return "watch";
  return "tight";
}
