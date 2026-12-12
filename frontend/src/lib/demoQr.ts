/* Mã QR demo của Momchi. Định dạng riêng (`momchi-pay:v1?...`), cố ý KHÔNG phải VietQR/EMVCo để
 * app ngân hàng thật không bao giờ hiểu đây là mã trả tiền. Thuần hàm, không đụng DOM. */

export type DemoQrKind = "merchant" | "person";

export interface DemoQr {
  id: string;
  kind: DemoQrKind;
  name: string;
  /** Ghi chú ngắn (loại cửa hàng, "QR cá nhân"…). Có thể rỗng. */
  note: string;
  /** Số tiền (đồng). Không có = mã tĩnh, người trả tự nhập. */
  amount?: number;
}

export const QR_PREFIX = "momchi-pay:v1?";
export const QR_NAME_MAX = 60;
export const QR_NOTE_MAX = 60;
export const QR_AMOUNT_MIN = 1_000;
export const QR_AMOUNT_MAX = 50_000_000;

export type ScanFailure = "real_payment" | "unknown";
export type ScanResult = { ok: true; qr: DemoQr } | { ok: false; reason: ScanFailure };

/** Mã demo để in/hiện trên màn hình (trang /qr-demo) và để chọn tay khi không có camera. */
export const DEMO_QRS: DemoQr[] = [
  { id: "pho", kind: "merchant", name: "Phở Thìn", note: "Quán ăn", amount: 60_000 },
  { id: "highlands", kind: "merchant", name: "Highlands Coffee", note: "Cà phê", amount: 55_000 },
  { id: "circlek", kind: "merchant", name: "Circle K", note: "Cửa hàng tiện lợi", amount: 42_000 },
  { id: "bhx", kind: "merchant", name: "Bách hóa XANH", note: "Siêu thị", amount: 486_000 },
  { id: "petrolimex", kind: "merchant", name: "Petrolimex", note: "Xăng dầu", amount: 80_000 },
  { id: "longchau", kind: "merchant", name: "Nhà thuốc Long Châu", note: "Nhà thuốc", amount: 135_000 },
  { id: "banhmi", kind: "merchant", name: "Tiệm bánh mì", note: "Quán ăn" },
  {
    id: "person",
    kind: "person",
    name: "Nguyễn Văn Hùng",
    note: "QR cá nhân · chuyển tiền",
  },
  { id: "person-me", kind: "person", name: "Mẹ", note: "QR cá nhân · người quen" },
  { id: "person-phat", kind: "person", name: "Trần Minh Phát", note: "QR cá nhân · chuyển tiền" },
];

/** Ghi chú mặc định của QR cá nhân: không nhúng vào mã (mã ngắn hơn, dễ quét hơn). */
export const PERSON_NOTE = "QR cá nhân · chuyển tiền";

/** Chỉ thoát các ký tự làm vỡ chuỗi tham số; chữ có dấu giữ nguyên (mã QR ghi UTF-8). Bản
 *  `encodeURIComponent` biến mỗi chữ có dấu thành 6–9 ký tự, mã dày gấp rưỡi, camera khó đọc
 *  khi quét từ màn hình điện thoại khác. */
function escapeParam(v: string): string {
  return v.replace(/[%&=+#]/g, (c) => encodeURIComponent(c));
}

/** Chuỗi để nhúng vào mã QR. */
export function encodeDemoQr(q: Pick<DemoQr, "kind" | "name" | "note" | "amount">): string {
  const parts = [`k=${q.kind}`, `n=${escapeParam(q.name)}`];
  if (q.amount != null) parts.push(`a=${q.amount}`);
  if (q.note && !(q.kind === "person" && q.note === PERSON_NOTE)) parts.push(`d=${escapeParam(q.note)}`);
  return QR_PREFIX + parts.join("&");
}

/** Dạng mã trả tiền thật (VietQR/EMVCo bắt đầu bằng "000201") hoặc đường dẫn ngân hàng/ví. */
const REAL_URL =
  /^(momo|zalopay|vnpay|vietqr):\/\/|\b(momo\.vn|vietqr|napas|zalopay|vnpay|vcb|techcombank|bidv|mbbank|acb\.com|vpbank|[a-z]*bank|tpb|sacombank|agribank|vietinbank)\b/i;

export function looksLikeRealPayment(text: string): boolean {
  const t = text.trim();
  if (t.startsWith("000201")) return true;
  if (t.toLowerCase().startsWith("momchi-pay:")) return false;
  return REAL_URL.test(t);
}

/** Đọc chuỗi quét được. Chỉ nhận mã demo hợp lệ; mã thanh toán thật bị từ chối có chủ đích. */
export function parseScannedQr(text: string): ScanResult {
  const t = (text ?? "").trim();
  if (!t.startsWith(QR_PREFIX)) {
    return { ok: false, reason: looksLikeRealPayment(t) ? "real_payment" : "unknown" };
  }
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(t.slice(QR_PREFIX.length));
  } catch {
    return { ok: false, reason: "unknown" };
  }
  const kind = params.get("k");
  if (kind !== "merchant" && kind !== "person") return { ok: false, reason: "unknown" };

  const name = (params.get("n") ?? "").trim();
  if (name.length < 1 || name.length > QR_NAME_MAX) return { ok: false, reason: "unknown" };

  const note = (params.get("d") ?? "").trim() || (kind === "person" ? PERSON_NOTE : "");
  if (note.length > QR_NOTE_MAX) return { ok: false, reason: "unknown" };

  let amount: number | undefined;
  const rawAmount = params.get("a");
  if (rawAmount != null) {
    if (!/^\d{1,9}$/.test(rawAmount)) return { ok: false, reason: "unknown" };
    amount = Number(rawAmount);
    if (amount < QR_AMOUNT_MIN || amount > QR_AMOUNT_MAX) return { ok: false, reason: "unknown" };
  }

  return { ok: true, qr: { id: "scan", kind, name, note, ...(amount != null ? { amount } : {}) } };
}

/** Mô tả giao dịch gửi cho backend (giúp định tuyến Quỹ). */
export function qrRawDesc(q: Pick<DemoQr, "name" | "note">): string {
  return `Quét QR - ${q.name}${q.note ? ` (${q.note})` : ""}`;
}

export const REAL_PAYMENT_MESSAGE =
  "Đây là mã thanh toán thật. Bản demo chỉ quét mã demo của Momchi.";
export const UNKNOWN_QR_MESSAGE =
  "Momchi chưa đọc được mã này. Bạn thử mã QR demo của Momchi nha.";

export function scanFailureText(reason: ScanFailure): string {
  return reason === "real_payment" ? REAL_PAYMENT_MESSAGE : UNKNOWN_QR_MESSAGE;
}
