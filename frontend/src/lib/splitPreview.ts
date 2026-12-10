// Tiền đang có trong ví đi đâu lúc duyệt kế hoạch: câu tóm tắt và dòng từng Quỹ ở /plan (từ
// POST /plan/split-preview, cùng code với /plan/approve) và câu xác nhận một lần ở Tổng quan sau khi
// duyệt (từ UserState /plan/approve trả về). Thuần, dễ test.
import { formatShortVND } from "./format";
import type { Fund, Plan, SplitPreview } from "./types";

/** "11,8tr", "202k", "500đ" (formatShortVND để trống đơn vị khi dưới 1.000). */
export function shortMoney(amount: number): string {
  const n = Math.round(amount);
  return Math.abs(n) < 1_000 ? `${n}đ` : formatShortVND(n);
}

export function movedOf(preview: SplitPreview): { total: number; count: number } {
  let total = 0;
  let count = 0;
  for (const m of Object.values(preview.moves)) {
    if (m > 0) {
      total += m;
      count += 1;
    }
  }
  return { total, count };
}

/** Câu ngay trên nút duyệt: "Bạn đang có 12tr. Duyệt xong, Momchi chuyển 11,8tr vào 5 Quỹ, để 202k
 *  trong ví." Chỉ đếm Quỹ được chuyển tiền (> 0); ví còn 0 thì bỏ vế "để … trong ví". Luôn tính trên
 *  nguyên một bản xem trước (không lọc theo kế hoạch đang sửa) để các số cộng lại đúng bằng tiền đang
 *  có; đang tải lại thì màn hình làm mờ câu cũ. Ví đang 0 đ thì null. */
export function summaryLine(preview: SplitPreview | null): string | null {
  if (!preview || preview.wallet_before <= 0) return null;
  const have = `Bạn đang có ${shortMoney(preview.wallet_before)}.`;
  const { total, count } = movedOf(preview);
  if (total <= 0) return `${have} Duyệt xong, tiền vẫn ở ví, các Quỹ góp dần từ lần có tiền về.`;
  const wallet = preview.wallet_after > 0 ? `, để ${shortMoney(preview.wallet_after)} trong ví` : "";
  return `${have} Duyệt xong, Momchi chuyển ${shortMoney(total)} vào ${count} Quỹ${wallet}.`;
}

/** Dòng mờ trong thẻ Quỹ: "Chuyển ngay 2,8tr" (kèm " · lý do" nếu backend có ghi, VD "Đủ chi tới
 *  10/12.") | lý do (khi 0) | "Góp từ lần có tiền về".
 *  null khi chưa có bản xem trước, ví đang 0 đ hoặc Quỹ không có trong bản xem trước. */
export function cardLine(fundId: string, preview: SplitPreview | null): string | null {
  if (!preview || preview.wallet_before <= 0) return null;
  if (!(fundId in preview.moves)) return null;
  const m = preview.moves[fundId] ?? 0;
  const note = preview.notes?.[fundId]?.trim();
  if (m > 0) return note ? `Chuyển ngay ${shortMoney(m)} · ${note}` : `Chuyển ngay ${shortMoney(m)}`;
  return note || "Góp từ lần có tiền về";
}

type Money = { funds: Pick<Fund, "id" | "balance">[]; wallet_balance: number };

/** Câu xác nhận sau khi duyệt: "Đã chuyển 11,8tr từ ví vào các Quỹ. 202k để lại trong ví." Không nêu số
 *  Quỹ: ngay dưới là TodayBanner "lập N Quỹ" (đếm cả Quỹ 0 đ), hai con số khác nhau sẽ gây rối.
 *  Tính từ số dư Quỹ sau trừ trước (trước khi duyệt chưa có Quỹ nên thường là số dư sau). Không chuyển
 *  gì thì null. */
export function confirmLine(before: Money | null | undefined, after: Money): string | null {
  const prev = new Map((before?.funds ?? []).map((f) => [f.id, f.balance]));
  let total = 0;
  for (const f of after.funds) {
    const d = f.balance - (prev.get(f.id) ?? 0);
    if (d > 0) total += d;
  }
  if (total <= 0) return null;
  const wallet = after.wallet_balance > 0 ? ` ${shortMoney(after.wallet_balance)} để lại trong ví.` : "";
  return `Đã chuyển ${shortMoney(total)} từ ví vào các Quỹ.${wallet}`;
}

// Câu xác nhận đi từ /plan sang Tổng quan qua sessionStorage và chỉ hiện một lần.
type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const KEY = (user: string) => `momchi:split-confirm:${user}`;

function session(): KV | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function saveConfirm(user: string, line: string | null, storage: KV | null = session()): void {
  try {
    if (line) storage?.setItem(KEY(user), line);
    else storage?.removeItem(KEY(user));
  } catch {
    /* private mode — bỏ qua */
  }
}

export function peekConfirm(user: string, storage: KV | null = session()): string | null {
  try {
    return storage?.getItem(KEY(user)) ?? null;
  } catch {
    return null;
  }
}

export function clearConfirm(user: string, storage: KV | null = session()): void {
  try {
    storage?.removeItem(KEY(user));
  } catch {
    /* bỏ qua */
  }
}

// Tải bản xem trước: đợi `delay` ms sau lần sửa cuối, chỉ nhận kết quả của lần gọi mới nhất, đang tải
// lại thì giữ số cũ, lỗi thì ẩn (null). Tách khỏi React để test được bằng fake timers.
export type SplitPreviewStatus = { preview: SplitPreview | null; loading: boolean };

export function splitPreviewLoader(
  fetch: (plan: Plan) => Promise<SplitPreview>,
  onChange: (s: SplitPreviewStatus) => void,
  delay = 300,
) {
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: SplitPreview | null = null;
  const cancel = () => {
    seq += 1;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  /** `plan` null (hoặc không Quỹ nào) = tắt: không gọi API, không hiện gì. */
  const request = (plan: Plan | null) => {
    cancel();
    const id = seq;
    if (!plan || plan.funds.length === 0) {
      last = null;
      onChange({ preview: null, loading: false });
      return;
    }
    onChange({ preview: last, loading: true });
    timer = setTimeout(() => {
      timer = undefined;
      fetch(plan).then(
        (p) => {
          if (seq !== id) return;
          last = p;
          onChange({ preview: p, loading: false });
        },
        () => {
          if (seq !== id) return;
          last = null;
          onChange({ preview: null, loading: false });
        },
      );
    }, delay);
  };
  return { request, cancel };
}
