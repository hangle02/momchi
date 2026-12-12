// Đọc chữ người dùng gõ vào ô số tiền. Trước đây chữ cái bị bỏ lặng lẽ (gõ "50k" thành 50 đ,
// gõ "abc" thành ô trống) nên người dùng không biết mình sai gì. Giờ: "k" ở cuối = nghìn,
// ký tự lạ khác thì báo `rejected` để ô hiện một dòng nhắc nhỏ (components/ui/useMoneyInput.tsx).

const VND = new Intl.NumberFormat("vi-VN");

/** Ký tự hợp lệ trong ô tiền ngoài chữ số: ngăn nghìn, khoảng trắng, đơn vị "đ". */
const ALLOWED = /[\d.,\s₫đĐ]/;

export interface MoneyRead {
  /** Chuỗi đã định dạng để hiện lại trong ô ("" nếu chưa có số). */
  text: string;
  /** Người dùng vừa gõ ký tự ô tiền không nhận. */
  rejected: boolean;
}

export function readMoneyInput(raw: string): MoneyRead {
  let s = raw;
  let times = 1;
  // "50k", "50 k", "50K" → 50.000. Chỉ nhận "k" ở cuối, sau một chữ số.
  const k = /^(.*\d)\s*[kK]$/.exec(s);
  if (k) {
    s = k[1];
    times = 1000;
  }
  const rejected = [...s].some((c) => !ALLOWED.test(c));
  const digits = s.replace(/\D/g, "");
  if (!digits) return { text: "", rejected };
  const v = Number(digits) * times;
  return { text: Number.isSafeInteger(v) ? VND.format(v) : VND.format(Number(digits)), rejected };
}

export const MONEY_HINT = "Ô này chỉ nhận số tiền, VD 50.000 hoặc 50k nha.";
