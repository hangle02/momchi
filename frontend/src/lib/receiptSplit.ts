// Chia hóa đơn nhiều món vào Quỹ (màn /receipt-split): AI đọc từng món, code gợi ý Quỹ cho mỗi món
// (POST /receipt/split-preview), người dùng đổi Quỹ từng món rồi bấm "Chia vào Quỹ". Các phép tính ở
// đây phản chiếu backend/app/rules/receipt_split.py (trả lại theo nhóm, chặn theo số dư). Thuần, dễ test.
import { formatShortDate, formatShortVND } from "./format";
import { lockedOn } from "./savingLock";
import type {
  Fund,
  ReceiptItem,
  ReceiptSplitMove,
  ReceiptSplitPreview,
  ReceiptSplitRecord,
  ReceiptSplitRequest,
  Transaction,
} from "./types";

/** Khoản thanh toán từ mức này trở lên mới gợi ý chia theo hóa đơn. */
export const SPLIT_MIN_AMOUNT = 50_000;
/** Backend nhận lệch tổng tối đa chừng này (làm tròn). */
export const SPLIT_TOLERANCE = 1_000;

/** Một món đã gắn Quỹ (bản nháp người dùng đang xem lại). */
export interface DraftItem extends ReceiptItem {
  fund_id: string;
}

export interface DraftGroup {
  fund_id: string;
  name: string;
  amount: number;
  /** Vị trí món trong bản nháp. */
  indexes: number[];
}

function money(n: number): string {
  const v = Math.round(n);
  return Math.abs(v) < 1_000 ? `${v}đ` : formatShortVND(v);
}

/** Tên Quỹ để hiện; Quỹ đã đóng thì ghi chung chung. */
export function fundName(funds: Pick<Fund, "id" | "name">[], id: string | null | undefined): string {
  return (id && funds.find((f) => f.id === id)?.name) || "Quỹ đã đóng";
}

/** Khoản này đã chia theo hóa đơn chưa (UserState.receipt_splits). */
export function isSplit(txId: string, splits?: ReceiptSplitRecord[] | null): boolean {
  return !!splits?.some((r) => r.tx_id === txId);
}

/** Khoản chi qua MoMo (không phải tiền mặt), đủ lớn, chưa chia: được chia theo hóa đơn. Khoản chưa
 *  gắn Quỹ (VD lịch sử trước kế hoạch) vẫn được: backend tự tìm Quỹ đã trả (`paid_from` của bản gợi ý). */
export function canSplitTx(
  tx: Pick<Transaction, "id" | "direction" | "channel" | "amount"> & { fund_id?: string | null },
  splits?: ReceiptSplitRecord[] | null,
): boolean {
  return (
    tx.direction === "out" &&
    tx.channel !== "cash" &&
    // Chỉ khoản đã thật sự trừ vào một Quỹ (backend mới đặt fund_id): lịch sử trước kế hoạch / ví
    // trả hết thì backend từ chối (NOT_CHARGED), không để người dùng chụp ảnh tốn lượt AI rồi mới báo.
    !!tx.fund_id &&
    tx.amount >= SPLIT_MIN_AMOUNT &&
    !isSplit(tx.id, splits)
  );
}

/** "split" = đã chia, "can" = chia được, null = không hiện gì. */
export function splitStatus(
  tx: Pick<Transaction, "id" | "direction" | "channel" | "amount"> & { fund_id?: string | null },
  splits?: ReceiptSplitRecord[] | null,
): "split" | "can" | null {
  if (isSplit(tx.id, splits)) return "split";
  return canSplitTx(tx, splits) ? "can" : null;
}

/** Đường dẫn màn chia hóa đơn (có tx: chia khoản đã trả; không: tiền mặt). */
export function splitPath(txId?: string | null): string {
  return txId ? `/receipt-split?tx=${encodeURIComponent(txId)}` : "/receipt-split";
}

/** "Khoản WinMart 486k ngày 2/11". */
export function txHeadline(tx: Pick<Transaction, "merchant" | "amount" | "date">): string {
  return `Khoản ${tx.merchant} ${money(tx.amount)} ngày ${formatShortDate(tx.date)}`;
}

/** Quỹ nhận được món (phản chiếu target_problem ở backend): chỉ Quỹ chi tiêu / hóa đơn, bỏ Quỹ
 *  Momchi không được đụng và Quỹ đang khóa để dành. Quỹ đã trả (`paidFrom`) luôn được giữ món. */
export function eligibleFunds(funds: Fund[], today?: string, paidFrom?: string | null): Fund[] {
  return funds.filter(
    (f) =>
      f.id === paidFrom ||
      ((f.type === "spending" || f.type === "bills") && !f.ai_locked && !lockedOn(f, today)),
  );
}

/** Hóa đơn lệch số đã trả quá mức này (tỉ lệ) thì nhờ chụp lại thay vì co giãn âm thầm. */
export const SCALE_MAX_GAP = 0.2;

/** Tổng hóa đơn lệch số đã trả quá nhiều (có lẽ chụp nhầm hóa đơn). */
export function tooFarOff(items: { amount: number }[], paid: number): boolean {
  const sum = items.reduce((s, i) => s + i.amount, 0);
  return paid > 0 && Math.abs(sum - paid) > paid * SCALE_MAX_GAP;
}

/** Co giãn số tiền các món cho tổng đúng bằng `target` (số nguyên, chia phần dư theo phần lẻ lớn
 *  nhất). Món bị co về 0đ thì bỏ (backend không nhận món 0đ). Tổng các món là 0
 *  hoặc đã khớp thì giữ nguyên. */
export function scaleItems<T extends { amount: number }>(items: T[], target: number): T[] {
  const sum = items.reduce((s, i) => s + i.amount, 0);
  if (sum <= 0 || sum === target || target <= 0) return items;
  const raw = items.map((i) => (i.amount * target) / sum);
  const base = raw.map((r) => Math.floor(r));
  let rest = target - base.reduce((s, b) => s + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    base[i] += 1;
    rest -= 1;
  }
  // Món co về 0đ không mang tiền nào nên bỏ đi, tổng vẫn đúng `target`.
  return items.map((it, i) => ({ ...it, amount: base[i] })).filter((it) => it.amount > 0);
}

/** Hóa đơn ghi khác số đã trả: câu giải thích Momchi đã chỉnh các món cho khớp. null nếu khớp. */
export function mismatchNote(receiptTotal: number | null, paid: number | null | undefined): string | null {
  if (paid == null || receiptTotal == null || receiptTotal === paid) return null;
  return `Hóa đơn ghi ${money(receiptTotal)}, khoản đã trả ${money(paid)}. Momchi chỉnh số tiền từng món cho khớp ${money(paid)}.`;
}

/** Gắn Quỹ cho từng món theo gợi ý; món không thuộc nhóm nào về Quỹ đã trả (hoặc `fallback`). */
export function draftFromPreview(
  items: ReceiptItem[],
  preview: Pick<ReceiptSplitPreview, "groups" | "paid_from">,
  fallback: string,
): DraftItem[] {
  const byIndex = new Map<number, string>();
  for (const g of preview.groups ?? []) {
    if (!g.fund_id || !Array.isArray(g.item_indexes)) continue;
    for (const i of g.item_indexes) byIndex.set(i, g.fund_id);
  }
  return items.map((it, i) => ({ ...it, fund_id: byIndex.get(i) ?? preview.paid_from ?? fallback }));
}

/** Nhóm theo Quỹ, Quỹ nhiều tiền trước (cùng số thì theo thứ tự xuất hiện). */
export function groupDraft(items: DraftItem[], funds: Pick<Fund, "id" | "name">[]): DraftGroup[] {
  const map = new Map<string, DraftGroup>();
  items.forEach((it, i) => {
    const g = map.get(it.fund_id) ?? { fund_id: it.fund_id, name: fundName(funds, it.fund_id), amount: 0, indexes: [] };
    g.amount += it.amount;
    g.indexes.push(i);
    map.set(it.fund_id, g);
  });
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

/** "Quỹ Ăn uống · 312k · 5 món". */
export function groupLine(g: Pick<DraftGroup, "name" | "amount" | "indexes">): string {
  return `${g.name} · ${money(g.amount)} · ${g.indexes.length} món`;
}

/** Chuyển một món sang Quỹ khác (bản nháp mới, không sửa bản cũ). */
export function reassign(items: DraftItem[], index: number, fundId: string): DraftItem[] {
  return items.map((it, i) => (i === index ? { ...it, fund_id: fundId } : it));
}

/** Các khoản trả lại: mỗi Quỹ khác Quỹ đã trả trả lại phần của mình, chặn ở số dư đang có. */
export function plannedMoves(
  items: DraftItem[],
  paidFrom: string | null,
  funds: Pick<Fund, "id" | "balance">[],
): { moves: ReceiptSplitMove[]; capped: { fund_id: string; wanted: number; moved: number }[] } {
  if (!paidFrom) return { moves: [], capped: [] };
  const wanted = new Map<string, number>();
  for (const it of items) {
    if (it.fund_id === paidFrom) continue;
    wanted.set(it.fund_id, (wanted.get(it.fund_id) ?? 0) + it.amount);
  }
  const moves: ReceiptSplitMove[] = [];
  const capped: { fund_id: string; wanted: number; moved: number }[] = [];
  for (const [id, amount] of wanted) {
    const balance = Math.max(0, funds.find((f) => f.id === id)?.balance ?? 0);
    const moved = Math.min(amount, balance);
    if (moved < amount) capped.push({ fund_id: id, wanted: amount, moved });
    if (moved > 0) moves.push({ from_fund: id, to_fund: paidFrom, amount: moved });
  }
  moves.sort((a, b) => b.amount - a.amount);
  return { moves, capped };
}

/** "Quỹ Đồ dùng trả lại 128k cho Quỹ Ăn uống." */
export function moveLines(moves: ReceiptSplitMove[], funds: Pick<Fund, "id" | "name">[]): string[] {
  return moves.map((m) => `${fundName(funds, m.from_fund)} trả lại ${money(m.amount)} cho ${fundName(funds, m.to_fund)}.`);
}

/** "Quỹ Đồ dùng chỉ còn 80k, Momchi chuyển 80k." */
export function capWarnings(
  capped: { fund_id: string; moved: number }[],
  funds: Pick<Fund, "id" | "name">[],
): string[] {
  return capped.map((c) =>
    c.moved > 0
      ? `${fundName(funds, c.fund_id)} chỉ còn ${money(c.moved)}, Momchi chuyển ${money(c.moved)}.`
      : `${fundName(funds, c.fund_id)} đang hết tiền, Momchi chưa chuyển được phần của Quỹ này.`,
  );
}

/** Câu tóm tắt việc sẽ làm, ngay trên nút chính. */
export function summaryLines(
  items: DraftItem[],
  paidFrom: string | null,
  funds: Pick<Fund, "id" | "name" | "balance">[],
): string[] {
  if (!paidFrom) {
    return groupDraft(items, funds).map((g) => `Ghi ${money(g.amount)} tiền mặt vào ${g.name}.`);
  }
  const { moves } = plannedMoves(items, paidFrom, funds);
  if (moves.length === 0) return [`Cả hóa đơn thuộc ${fundName(funds, paidFrom)}, không cần chuyển tiền.`];
  return moveLines(moves, funds);
}

/** Body POST /receipt/split. */
export function splitRequest(items: DraftItem[], txId: string | null, merchant: string | null): ReceiptSplitRequest {
  const body: ReceiptSplitRequest = {
    items: items.map((it) => ({ name: it.name, amount: it.amount, fund_id: it.fund_id, category: it.category })),
  };
  if (txId) body.tx_id = txId;
  if (merchant) body.merchant = merchant;
  return body;
}

/** Tổng các món khớp số đã trả (trong sai số làm tròn backend chấp nhận). */
export function totalMatches(items: { amount: number }[], paid: number): boolean {
  const sum = items.reduce((s, i) => s + i.amount, 0);
  return Math.abs(sum - paid) <= SPLIT_TOLERANCE;
}
