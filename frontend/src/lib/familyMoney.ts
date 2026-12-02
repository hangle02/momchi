import { api } from "./api";
import { lockedOn } from "./savingLock";
import type { Fund, UserState } from "./types";
import { setUserState } from "./userState";

/* Nhà Mình nối với Quỹ thật của ba mẹ: tiền ba mẹ gửi con được trừ từ một Quỹ của ba mẹ qua
 * đúng đường thanh toán của Momchi (POST /simulate-payment, kênh chuyển tiền), nên số dư trên
 * Tổng quan giảm và khoản này hiện trong Lịch sử. Phía con vẫn là bản thử lưu trên máy. */

/** Quỹ ba mẹ có thể lấy để gửi con: còn tiền, không khóa để dành, không phải Dự phòng.
 *  Quỹ chi tiêu lên đầu, rồi Quỹ nhiều tiền hơn. */
export function sourceFunds(funds: Fund[], today: string): Fund[] {
  const rank = (f: Fund) => (f.type === "spending" ? 0 : f.type === "goal" ? 1 : 2);
  return funds
    .filter((f) => f.balance > 0 && f.type !== "buffer" && !lockedOn(f, today))
    .sort((a, b) => rank(a) - rank(b) || b.balance - a.balance);
}

export interface PayResult {
  ok: boolean;
  message: string;
}

/** Trừ tiền thật từ Quỹ ba mẹ chọn. Chỉ khi backend báo "applied" mới coi là đã chuyển. */
export async function payChild(
  user: string,
  childName: string,
  amount: number,
  fundId: string,
): Promise<PayResult & { state: UserState }> {
  const r = await api.simulatePayment(user, {
    merchant: `Nhà Mình · ${childName}`.slice(0, 60),
    raw_desc: `Chuyển cho ${childName} qua Nhà Mình`.slice(0, 120),
    amount,
    channel: "transfer",
    fund_id: fundId,
  });
  setUserState(user, r.state);
  return { ok: r.status === "applied", message: r.message, state: r.state };
}
