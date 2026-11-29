// "Ghi giao dịch" (docs/accounts-spec.md §2.7, §3.2): người dùng tự ghi một khoản chi / thu hôm nay.
// Hàm thuần: dựng body POST /users/{id}/transactions và kiểm tra form theo đúng giới hạn backend.
import type { Direction, ManualTransaction } from "./types";

export const RECORD_MAX_AMOUNT = 1_000_000_000;
export const MERCHANT_MAX = 60;
export const NOTE_MAX = 120;

export interface RecordForm {
  direction: Direction;
  /** Ô tiền có dấu chấm ngăn nghìn ("85.000"). */
  amount: string;
  merchant: string;
  note: string;
  /** "" = Momchi tự chọn Quỹ. Chỉ dùng cho khoản chi. */
  fund_id: string;
  /** Khoản chi trả bằng tiền mặt. */
  cash: boolean;
}

export const EMPTY_RECORD: RecordForm = {
  direction: "out",
  amount: "",
  merchant: "",
  note: "",
  fund_id: "",
  cash: false,
};

/** "85.000" -> 85000; rỗng -> null. Chỉ lấy chữ số. */
export function amountValue(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

const VND = new Intl.NumberFormat("vi-VN");

export type RecordErrors = Partial<Record<"amount" | "merchant" | "note", string>>;

export function validateRecord(f: RecordForm): RecordErrors {
  const errors: RecordErrors = {};
  const v = amountValue(f.amount);
  if (v == null || v <= 0) errors.amount = "Bạn nhập số tiền giúp Momchi nha.";
  else if (v > RECORD_MAX_AMOUNT)
    errors.amount = `Mỗi lần ghi tối đa ${VND.format(RECORD_MAX_AMOUNT)} đ thôi nha.`;
  const m = f.merchant.trim();
  if (!m) errors.merchant = f.direction === "out" ? "Khoản này chi cho ai / cho việc gì?" : "Tiền này nhận từ đâu?";
  else if (m.length > MERCHANT_MAX) errors.merchant = `Tối đa ${MERCHANT_MAX} ký tự thôi nha.`;
  if (f.note.trim().length > NOTE_MAX) errors.note = `Ghi chú tối đa ${NOTE_MAX} ký tự thôi nha.`;
  return errors;
}

/** Body gửi backend. Khoản thu không có Quỹ / tiền mặt; khoản chi để trống Quỹ là Momchi tự chọn. */
export function buildManualTransaction(f: RecordForm): ManualTransaction {
  const base = {
    direction: f.direction,
    amount: amountValue(f.amount) ?? 0,
    merchant: f.merchant.trim().replace(/\s+/g, " "),
    note: f.note.trim(),
  };
  // Khoản thu không có Quỹ (tiền về ví, Momchi chia theo quy tắc); tiền mặt nhận vào chỉ để theo dõi.
  if (f.direction === "in") return { ...base, fund_id: null, cash: f.cash };
  return { ...base, fund_id: f.fund_id || null, cash: f.cash };
}
