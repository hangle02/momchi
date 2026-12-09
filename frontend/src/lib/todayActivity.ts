// "Hôm nay Momchi đã …": tóm tắt việc Momchi tự làm trong ngày (Nhật ký vun vén) cho đầu Tổng quan,
// để người dùng THẤY Momchi đang làm việc và hoàn tác được ngay. Thuần, dễ test.
import { isFamilyTransfer } from "./family";
import { formatShortVND } from "./format";
import type { ActionLog } from "./types";

function amountOf(a: ActionLog): number {
  const v = a.payload.amount;
  return typeof v === "number" ? v : 0;
}

function movesOf(a: ActionLog): number {
  const m = a.payload.moves;
  return Array.isArray(m) ? m.length : 1;
}

/** Việc Momchi đã làm hôm nay (chưa hoàn tác), cũ trước. */
export function todayActions(actions: ActionLog[], today: string): ActionLog[] {
  return actions
    .filter((a) => !a.undone && a.at.slice(0, 10) === today)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** "Hôm nay Momchi đã chia 10tr vào 5 Quỹ, trừ đúng Quỹ 2 khoản." — không có việc nào thì null. */
export function todaySummary(actions: ActionLog[]): string | null {
  if (actions.length === 0) return null;
  const parts: string[] = [];
  const by = (kind: string) => actions.filter((a) => a.action === kind);

  const splits = by("income_split");
  if (splits.length) {
    const total = splits.reduce((s, a) => s + amountOf(a), 0);
    const funds = Math.max(...splits.map(movesOf));
    parts.push(`chia ${formatShortVND(total)} vào ${funds} Quỹ`);
  }
  const routed = by("payment_routing");
  if (routed.length) parts.push(`trừ đúng Quỹ ${routed.length} khoản`);
  const floats = by("wallet_float");
  if (floats.length) parts.push(`nạp lại tiền sẵn trong ví ${floats.length} lần`);
  const sweeps = by("sweep_leftover");
  if (sweeps.length) parts.push(`cất ${formatShortVND(sweeps.reduce((s, a) => s + amountOf(a), 0))} tiền thừa`);
  const created = by("create_fund");
  if (created.length) {
    // payload.funds: { fund_id: số tiền chuyển vào } lúc duyệt kế hoạch.
    const funds = created[0].payload.funds;
    const n = funds && typeof funds === "object" ? Object.keys(funds).length : 0;
    parts.unshift(n ? `lập ${n} Quỹ theo kế hoạch bạn duyệt` : "lập các Quỹ theo kế hoạch bạn duyệt");
  }
  const rescues = by("rescue_advance");
  if (rescues.length) parts.push(`gom tiền cho ${rescues.length} khoản cần gấp`);
  const known = new Set([
    "income_split",
    "payment_routing",
    "wallet_float",
    "sweep_leftover",
    "create_fund",
    "rescue_advance",
  ]);
  const rest = actions.filter((a) => !known.has(a.action)).length;
  if (rest) parts.push(`${rest} việc khác`);
  return `Hôm nay Momchi đã ${parts.join(", ")}.`;
}

/** Việc hoàn tác được bằng 1 chạm ngay trên dòng tóm tắt: khi hôm nay có đúng một việc còn trong hạn
 *  hoàn tác (việc không hoàn tác được như lập Quỹ thì không tính). */
export function singleUndo(actions: ActionLog[], now: Date = new Date()): ActionLog | null {
  // Khoản gửi con qua Nhà Mình không hoàn tác 1 chạm được (tiền đã sang phía con).
  const open = actions.filter(
    (a) => a.undo_until && new Date(a.undo_until).getTime() > now.getTime() && !isFamilyTransfer(a.description),
  );
  return open.length === 1 ? open[0] : null;
}
