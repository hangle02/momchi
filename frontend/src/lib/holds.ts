// Tiền đã gom về Ví MoMo cho khoản sắp chi (WalletHold, backend rules/hold.py). Thuần: chỉ đọc state.
import type { UserState, WalletHold } from "./types";

export const HOLD_PREFIX = "hold:";

/** Phần còn đang giữ của một khoản (mirror `WalletHold.remaining`). */
export function holdRemaining(h: Pick<WalletHold, "amount" | "used" | "released">): number {
  return Math.max(0, h.amount - h.used - h.released);
}

/** Các khoản còn đang giữ tiền (còn hiệu lực và còn dư). */
export function activeHolds(state: Pick<UserState, "holds">): WalletHold[] {
  return (state.holds ?? []).filter((h) => h.status === "active" && holdRemaining(h) > 0);
}

/** Tổng tiền trong ví đang được giữ riêng (không dùng cho việc khác). */
export function heldTotal(state: Pick<UserState, "holds">): number {
  return activeHolds(state).reduce((s, h) => s + holdRemaining(h), 0);
}

/** Phần ví còn tự do sau khi trừ tiền đang giữ (không đụng tới số hiển thị của tổng ví). */
export function freeWallet(state: Pick<UserState, "holds" | "wallet_balance">): number {
  return Math.max(0, state.wallet_balance - heldTotal(state));
}

/** Khoản giữ mới nhất (theo ngày tạo, hòa thì khoản sau trong danh sách). */
export function latestHold(state: Pick<UserState, "holds">): WalletHold | null {
  const list = activeHolds(state);
  let best: WalletHold | null = null;
  for (const h of list) if (!best || h.created >= best.created) best = h;
  return best;
}

/** Giá trị mặc định của ô "Nguồn tiền" khi quét mã cửa hàng: có tiền đã gom thì chọn khoản mới nhất. */
export function defaultSource(state: Pick<UserState, "holds">): string {
  const h = latestHold(state);
  return h ? `${HOLD_PREFIX}${h.id}` : "";
}

/** Mã của khoản giữ nếu giá trị ô chọn là "hold:<id>", không thì null. */
export function holdIdOf(value: string): string | null {
  return value.startsWith(HOLD_PREFIX) ? value.slice(HOLD_PREFIX.length) || null : null;
}

export interface SourceOption {
  value: string;
  label: string;
}

/** Các lựa chọn tiền đã gom ở đầu ô "Nguồn tiền" (mới nhất trước). */
export function holdSourceOptions(
  state: Pick<UserState, "holds">,
  fmt: (n: number) => string,
): SourceOption[] {
  return [...activeHolds(state)]
    .reverse()
    .sort((a, b) => b.created.localeCompare(a.created))
    .map((h) => ({
      value: `${HOLD_PREFIX}${h.id}`,
      label: `Tiền đã gom cho ${h.reason} (còn ${fmt(holdRemaining(h))})`,
    }));
}
