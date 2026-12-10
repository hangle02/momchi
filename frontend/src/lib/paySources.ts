/* Nguồn tiền cho màn xác nhận thanh toán / chuyển tiền (chọn trong bottom sheet, như ví thật).
 * Thuần: chỉ đọc state. Backend vẫn là nơi quyết cuối cùng (thiếu tiền thì trả `failed` + rescue). */
import { HOLD_PREFIX, activeHolds, holdRemaining } from "./holds";
import { spendingCandidates, transferSources } from "./payments";
import type { Fund, UserState } from "./types";

/** Chưa chọn nguồn: gửi fund_id null, backend tự trừ đúng Quỹ (hoặc hỏi sau). */
export const AUTO_SOURCE = "";

export interface PaySource {
  /** Giá trị gửi đi: "" = chưa chọn (backend tự chọn), "hold:<id>" = tiền đã gom, còn lại là id Quỹ. */
  value: string;
  kind: "auto" | "hold" | "fund";
  title: string;
  detail?: string;
  /** Số dư dùng được (không có với "Momchi tự chọn"). */
  balance?: number;
  fund?: Fund;
}

/** Quét mã cửa hàng: tiền đã gom (mới nhất trước), rồi các Quỹ chi tiêu. `preferred` (Quỹ Momchi
 *  sẽ trừ, từ /route-preview) đứng đầu nhóm Quỹ; là Quỹ Nhà & Hóa đơn thì vẫn được thêm vào. */
export function merchantSources(
  state: Pick<UserState, "funds" | "holds">,
  preferred?: string | null,
): PaySource[] {
  const holds = [...activeHolds(state)]
    .sort((a, b) => b.created.localeCompare(a.created))
    .map<PaySource>((h) => ({
      value: `${HOLD_PREFIX}${h.id}`,
      kind: "hold",
      title: `Tiền đã gom cho ${h.reason}`,
      detail: "Trả từ khoản này, các Quỹ giữ nguyên",
      balance: holdRemaining(h),
    }));
  const spend = spendingCandidates(state.funds);
  const pick = preferred
    ? (spend.find((f) => f.id === preferred) ??
      state.funds.find((f) => f.id === preferred && f.type === "bills" && !f.ai_locked))
    : undefined;
  const funds = pick ? [pick, ...spend.filter((f) => f.id !== pick.id)] : spend;
  return [...holds, ...funds.map(fundSource)];
}

/** Chuyển tiền cho người: Quỹ Nhà & Hóa đơn trước, không có Quỹ Dự phòng / Quỹ đang khóa. */
export function transferSourceList(state: Pick<UserState, "funds">): PaySource[] {
  return transferSources(state.funds).map(fundSource);
}

/** Nguồn chọn sẵn khi chuyển tiền: Quỹ đầu tiên (theo thứ tự trên) còn tiền, không có thì Quỹ đầu. */
export function defaultTransferSource(sources: PaySource[]): string {
  return (sources.find((s) => (s.balance ?? 0) > 0) ?? sources[0])?.value ?? "";
}

function fundSource(f: Fund): PaySource {
  return { value: f.id, kind: "fund", title: f.name, balance: f.balance, fund: f };
}

/** Nguồn đã chọn thiếu bao nhiêu cho số tiền này (0 = đủ, hoặc không biết trước). */
export function sourceShortfall(src: PaySource | undefined, amount: number): number {
  if (!src || src.balance == null || amount <= 0) return 0;
  return Math.max(0, amount - src.balance);
}

/** Số tiền gợi ý chạm nhanh, như ví thật. */
export const QUICK_AMOUNTS = [50_000, 100_000, 200_000, 500_000];

/** Chữ cái đầu của tên (avatar người nhận / cửa hàng): "Nguyễn Văn Hùng" -> "H", "Phở Thìn" -> "P". */
export function initialOf(name: string, person: boolean): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const w = person ? words[words.length - 1] : words[0];
  return (w?.[0] ?? "?").toLocaleUpperCase("vi");
}
