// Khóa để dành (bản phản chiếu backend/app/rules/saving_lock.py): Quỹ khóa không là nguồn trừ tiền;
// mở sớm phải gõ lý do + tên Quỹ, chờ 24 giờ rồi rút đúng số đã xin. Thuần, dễ test.
import { addDays } from "./coverage";
import type { Fund, FundType, UnlockRequest } from "./types";

export const LOCKABLE: FundType[] = ["goal", "saving", "spending"];
export const MIN_REASON = 10;
export const UNLOCK_WAIT_HOURS = 24;

/** Đang khóa để dành. Không truyền `today` thì coi mọi khóa là còn hiệu lực (an toàn khi chọn Quỹ). */
export function lockedOn(f: Fund, today?: string): boolean {
  const l = f.saving_lock;
  if (!l) return false;
  return today ? today < l.until : true;
}

export function canLock(f: Fund): boolean {
  return LOCKABLE.includes(f.type);
}

/** Mốc khóa gợi ý: 1, 3, 6 tháng và hạn mục tiêu (nếu còn ở tương lai). */
export function lockPresets(today: string, deadline?: string | null): { label: string; until: string }[] {
  const out = [
    { label: "1 tháng", until: addDays(today, 30) },
    { label: "3 tháng", until: addDays(today, 91) },
    { label: "6 tháng", until: addDays(today, 182) },
  ];
  if (deadline && deadline > today) out.push({ label: "Tới hạn mục tiêu", until: deadline });
  return out;
}

function vnClock(): string {
  // Giờ hiện tại ở Việt Nam (UTC+7), dạng HH:MM:SS.
  const d = new Date(Date.now() + 7 * 3600_000);
  return d.toISOString().slice(11, 19);
}

/** "Bây giờ" theo đồng hồ của user: ngày `today` (demo có thể khác ngày thật) + giờ thật ở VN. Giống
 *  `_now` ở backend. */
export function nowOn(today: string): Date {
  return new Date(`${today}T${vnClock()}+07:00`);
}

export function unlockReady(req: UnlockRequest, today: string): boolean {
  return nowOn(today).getTime() >= new Date(req.ready_at).getTime();
}

/** "9:05 ngày 3/11" theo giờ Việt Nam. */
export function readyLabel(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  const hh = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} ngày ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

// Không phân biệt hoa thường / khoảng trắng; chữ "Quỹ" ở đầu có hay không đều được (trùng backend).
const norm = (s: string) =>
  s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi").replace(/^quỹ /, "").trim();

export function nameMatches(typed: string, fundName: string): boolean {
  return norm(typed) === norm(fundName);
}

/** Lỗi của form xin mở (trùng backend); hợp lệ thì {}. */
export function unlockErrors(
  fund: Fund,
  f: { amount: number | null; reason: string; confirm: string; endLock: boolean },
): { amount?: string; reason?: string; confirm?: string } {
  const e: { amount?: string; reason?: string; confirm?: string } = {};
  const amount = f.amount ?? 0;
  if (amount < 0 || amount > fund.balance) e.amount = "Số tiền vượt quá số đang có trong Quỹ nha.";
  else if (amount === 0 && !f.endLock) e.amount = "Bạn nhập số tiền muốn rút nha.";
  if (f.reason.trim().replace(/\s+/g, " ").length < MIN_REASON)
    e.reason = "Bạn ghi rõ lý do hơn một chút nha (ít nhất 10 ký tự).";
  if (!nameMatches(f.confirm, fund.name)) e.confirm = `Gõ lại đúng tên "${fund.name}" để xác nhận nha.`;
  return e;
}

/** Câu "cái giá" khi mở sớm: còn bao lâu nữa mới hết khóa, mục tiêu bị lùi bao nhiêu. */
export function costLine(fund: Fund, today: string, amount: number): string {
  const until = fund.saving_lock?.until ?? today;
  const days = Math.max(0, Math.round((Date.parse(until) - Date.parse(today)) / 86_400_000));
  const parts = [`Còn ${days} ngày nữa là tới hạn mở khóa.`];
  if (fund.target && fund.target > 0 && amount > 0) {
    const before = Math.min(100, Math.round((fund.balance / fund.target) * 100));
    const after = Math.min(100, Math.round((Math.max(0, fund.balance - amount) / fund.target) * 100));
    parts.push(`Mục tiêu sẽ lùi từ ${before}% về ${after}%.`);
  }
  return parts.join(" ");
}
