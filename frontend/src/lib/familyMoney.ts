import type { FamilyState } from "./family";
import { lockedOn } from "./savingLock";
import type { Fund } from "./types";

/* Nhà Mình nối với Quỹ thật của ba mẹ: tiền ba mẹ gửi con được trừ từ một Quỹ của ba mẹ qua
 * đúng đường thanh toán của Momchi (kênh chuyển tiền), nên số dư trên Tổng quan giảm và khoản này
 * hiện trong Lịch sử. Trừ Quỹ và cộng cho con đi chung một request (POST …/family/pay, gọi qua
 * `pay` của useFamily): hỏng bước nào thì không bước nào được ghi. */

/** Quỹ ba mẹ có thể lấy để gửi con: còn tiền, không khóa để dành, không phải Dự phòng.
 *  Quỹ chi tiêu lên đầu, rồi Quỹ nhiều tiền hơn. */
export function sourceFunds(funds: Fund[], today: string): Fund[] {
  const rank = (f: Fund) => (f.type === "spending" ? 0 : f.type === "goal" ? 1 : 2);
  return funds
    .filter((f) => f.balance > 0 && f.type !== "buffer" && !lockedOn(f, today))
    .sort((a, b) => rank(a) - rank(b) || b.balance - a.balance);
}

/** Khoản nhận mới của con mà một hàm vừa thêm, từ "Ba mẹ". Backend trừ Quỹ đúng số tiền của khoản
 *  này (POST …/family/pay), nên ba mẹ góp vượt phần còn thiếu của mục tiêu thì chỉ trừ phần đã góp.
 *  Không có, hoặc có nhiều hơn một khoản, thì null. */
export function newParentCredit(
  before: FamilyState,
  after: FamilyState,
  childId: string,
): { id: string; amount: number } | null {
  const old = new Set(before.children.find((c) => c.id === childId)?.incoming.map((m) => m.id) ?? []);
  const fresh = (after.children.find((c) => c.id === childId)?.incoming ?? []).filter(
    (m) => !old.has(m.id) && m.from === "Ba mẹ",
  );
  return fresh.length === 1 ? { id: fresh[0].id, amount: fresh[0].amount } : null;
}
