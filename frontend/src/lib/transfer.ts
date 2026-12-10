/** Chuyển quỹ (người dùng tự chuyển giữa Quỹ / ví). Phản chiếu luật của backend
 *  `app/rules/fund_transfer.py`: Quỹ đang khóa để dành không rút được, Quỹ Dự phòng chỉ rút phần
 *  vượt mức dự phòng, không vượt số dư; `ai_locked` KHÔNG chặn người dùng (chỉ chặn Momchi).
 *  Backend vẫn là nơi quyết cuối cùng; ở đây chỉ để báo sớm trên màn hình. */
import { bufferSurplus } from "./fundView";
import { heldTotal } from "./holds";
import type { Fund, UserState } from "./types";

export const WALLET_ID = "vi";
export const WALLET_NAME = "Ví MoMo";

export type TransferState = Pick<UserState, "funds" | "wallet_balance" | "today"> &
  Partial<Pick<UserState, "holds">>;

export interface Endpoint {
  id: string;
  name: string;
  /** null = ví MoMo. */
  fund: Fund | null;
  balance: number;
  /** Ví: phần tiền đã gom đang giữ cho khoản sắp chi (không chuyển đi được). */
  held?: number;
}

/** "Quỹ Ăn uống"; tên chưa có chữ "Quỹ" thì thêm vào (như backend). */
export function fundLabel(name: string): string {
  return name.toLocaleLowerCase("vi").startsWith("quỹ") ? name : `Quỹ ${name}`;
}

/** Ví MoMo trước, rồi các Quỹ theo thứ tự kế hoạch. */
export function endpoints(state: TransferState): Endpoint[] {
  return [
    {
      id: WALLET_ID,
      name: WALLET_NAME,
      fund: null,
      balance: state.wallet_balance,
      held: heldTotal({ holds: state.holds }),
    },
    ...state.funds.map((f) => ({ id: f.id, name: fundLabel(f.name), fund: f, balance: f.balance })),
  ];
}

export function endpointOf(state: TransferState, id: string): Endpoint | null {
  return endpoints(state).find((e) => e.id === id) ?? null;
}

/** Ngày mở khóa nếu Quỹ còn đang khóa để dành tại `today` (ISO), không thì null. */
export function lockedUntil(fund: Fund | null, today: string): string | null {
  const until = fund?.saving_lock?.until;
  return until && until > today ? until : null;
}

/** Số tiền chuyển ĐI được từ nơi này: ví = số dư; Quỹ khóa = 0; Dự phòng = phần vượt mức. */
export function available(e: Pick<Endpoint, "fund" | "balance" | "held">, today: string): number {
  if (e.fund === null) return Math.max(0, e.balance - (e.held ?? 0));
  if (lockedUntil(e.fund, today)) return 0;
  if (e.fund.type === "buffer") return bufferSurplus(e.fund);
  return Math.max(0, e.balance);
}

/** 85000 -> "85k", 1500000 -> "1,5tr", 85500 -> "85.500đ" (giống backend `vnd`). */
export function moneyWords(v: number): string {
  if (v === 0) return "0đ";
  if (v >= 1_000_000 && v % 100_000 === 0) return `${v / 1_000_000}tr`.replace(".", ",");
  if (v % 1_000 === 0) return `${v / 1_000}k`;
  return `${v.toLocaleString("vi-VN")}đ`;
}

function dayMonth(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(d)}/${Number(m)}`;
}

export interface TransferCheck {
  /** Đủ điều kiện bấm Chuyển. */
  valid: boolean;
  /** Câu báo (tiếng Việt) khi không hợp lệ; null nếu chưa nhập số tiền hoặc hợp lệ. */
  message: string | null;
}

/** Kiểm trước khi gửi, cùng thứ tự với backend. `amount` null / 0 = chưa nhập (không báo lỗi). */
export function validateTransfer(
  state: TransferState,
  from: string,
  to: string,
  amount: number | null,
): TransferCheck {
  const src = endpointOf(state, from);
  const dst = endpointOf(state, to);
  if (!src || !dst) return { valid: false, message: "Bạn chọn Quỹ để chuyển nha." };
  if (from === to) return { valid: false, message: "Bạn chọn hai nơi khác nhau để chuyển nha." };
  if (amount == null || amount <= 0) return { valid: false, message: null };
  const until = lockedUntil(src.fund, state.today);
  if (until) return { valid: false, message: `${src.name} đang khóa để dành đến ${dayMonth(until)}.` };
  if (src.fund?.type === "buffer") {
    const surplus = bufferSurplus(src.fund);
    if (amount > surplus) {
      return {
        valid: false,
        message: `Quỹ Dự phòng chỉ dùng qua "Cần tiền gấp"; phần vượt mức dự phòng (${moneyWords(surplus)}) bạn chuyển được.`,
      };
    }
  }
  if (amount > src.balance) {
    return { valid: false, message: `${src.name} chỉ còn ${moneyWords(Math.max(0, src.balance))}, chưa đủ ${moneyWords(amount)}.` };
  }
  return { valid: true, message: null };
}

/** Chọn sẵn hai đầu từ `?from=&to=`: id lạ bị bỏ; thiếu đầu nào thì tự chọn (Quỹ → ví, ví → Quỹ đầu). */
export function initialPair(
  state: TransferState,
  from?: string | null,
  to?: string | null,
): { from: string; to: string } {
  const ids = endpoints(state).map((e) => e.id);
  let f = from && ids.includes(from) ? from : null;
  let t = to && ids.includes(to) ? to : null;
  if (f && f === t) t = null;
  if (!f && !t) f = WALLET_ID;
  if (f && !t) t = f === WALLET_ID ? (ids.find((i) => i !== WALLET_ID) ?? WALLET_ID) : WALLET_ID;
  if (!f && t) f = t === WALLET_ID ? (ids.find((i) => i !== WALLET_ID) ?? WALLET_ID) : WALLET_ID;
  return { from: f!, to: t! };
}

/** "Đã chuyển 500k từ Quỹ Vui chơi sang Quỹ Ăn uống." */
export function doneSentence(fromName: string, toName: string, amount: number): string {
  return `Đã chuyển ${moneyWords(amount)} từ ${fromName} sang ${toName}.`;
}

/** Ba nút số tiền nhanh. */
export const QUICK_AMOUNTS = [100_000, 200_000, 500_000];
