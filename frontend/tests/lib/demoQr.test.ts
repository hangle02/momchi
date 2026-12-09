import { describe, expect, it } from "vitest";
import {
  DEMO_QRS,
  QR_PREFIX,
  encodeDemoQr,
  parseScannedQr,
  qrRawDesc,
  scanFailureText,
} from "../../src/lib/demoQr";

describe("mã QR demo", () => {
  it("mọi mã demo mã hóa rồi đọc lại đúng", () => {
    expect(DEMO_QRS.length).toBeGreaterThanOrEqual(8);
    for (const q of DEMO_QRS) {
      const text = encodeDemoQr(q);
      expect(text.startsWith(QR_PREFIX)).toBe(true);
      const r = parseScannedQr(text);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.qr.kind).toBe(q.kind);
        expect(r.qr.name).toBe(q.name);
        expect(r.qr.note).toBe(q.note);
        expect(r.qr.amount).toBe(q.amount);
      }
    }
  });

  it("có mã tĩnh không kèm số tiền và một mã cá nhân", () => {
    expect(DEMO_QRS.some((q) => q.kind === "merchant" && q.amount == null)).toBe(true);
    const p = DEMO_QRS.find((q) => q.kind === "person");
    expect(p?.name).toBe("Nguyễn Văn Hùng");
    expect(p?.amount).toBeUndefined(); // QR cá nhân tĩnh: người dùng tự nhập số tiền
    expect(DEMO_QRS.find((q) => q.name === "Bách hóa XANH")?.amount).toBe(486_000);
  });

  it("không phải chuỗi VietQR/EMVCo", () => {
    for (const q of DEMO_QRS) expect(encodeDemoQr(q).startsWith("000201")).toBe(false);
  });

  it("tên có dấu, khoảng trắng và ký tự đặc biệt", () => {
    for (const name of ["Cơm tấm Sài Gòn", "Bún bò & Chả", "Tiệm A=B?c#d", "Quán 100% ngon + rẻ"]) {
      const r = parseScannedQr(encodeDemoQr({ kind: "merchant", name, note: "Ghi chú (a&b)", amount: 20_000 }));
      expect(r.ok && r.qr.name).toBe(name);
      expect(r.ok && r.qr.note).toBe("Ghi chú (a&b)");
    }
  });

  it("số tiền: biên 1.000 và 50 triệu, ngoài biên là không hợp lệ", () => {
    const mk = (a: string) => `${QR_PREFIX}k=merchant&n=X&a=${a}`;
    expect(parseScannedQr(mk("1000")).ok).toBe(true);
    expect(parseScannedQr(mk("50000000")).ok).toBe(true);
    for (const bad of ["999", "50000001", "0", "-5", "12.5", "abc", "", "1e6"]) {
      expect(parseScannedQr(mk(bad))).toEqual({ ok: false, reason: "unknown" });
    }
  });

  it("thiếu số tiền thì amount rỗng", () => {
    const r = parseScannedQr(`${QR_PREFIX}k=merchant&n=Tiệm%20bánh%20mì`);
    expect(r.ok && r.qr.amount).toBeUndefined();
    expect(r.ok && r.qr.note).toBe("");
  });

  it("tên rỗng, quá dài hoặc loại sai là không hợp lệ", () => {
    expect(parseScannedQr(`${QR_PREFIX}k=merchant&n=`).ok).toBe(false);
    expect(parseScannedQr(`${QR_PREFIX}k=merchant&n=%20%20`).ok).toBe(false);
    expect(parseScannedQr(`${QR_PREFIX}k=merchant&n=${"a".repeat(61)}`).ok).toBe(false);
    expect(parseScannedQr(`${QR_PREFIX}k=merchant&n=${"a".repeat(60)}`).ok).toBe(true);
    expect(parseScannedQr(`${QR_PREFIX}k=shop&n=X`).ok).toBe(false);
    expect(parseScannedQr(`${QR_PREFIX}n=X`).ok).toBe(false);
  });

  it("mã VietQR/EMVCo và đường dẫn ngân hàng/MoMo là mã thanh toán thật", () => {
    const vietqr =
      "00020101021238570010A000000727012700069704220113VQRQ0000012345020870000005303704540650000062070703A016304ABCD";
    expect(parseScannedQr(vietqr)).toEqual({ ok: false, reason: "real_payment" });
    expect(parseScannedQr("https://nhantien.momo.vn/0909000000")).toEqual({ ok: false, reason: "real_payment" });
    expect(parseScannedQr("https://img.vietqr.io/image/970422-123-compact.png")).toEqual({
      ok: false,
      reason: "real_payment",
    });
    expect(parseScannedQr("momo://?action=pay")).toEqual({ ok: false, reason: "real_payment" });
    expect(scanFailureText("real_payment")).toBe(
      "Đây là mã thanh toán thật. Bản demo chỉ quét mã demo của Momchi.",
    );
  });

  it("chuỗi lạ là unknown", () => {
    for (const t of ["", "hello", "https://example.com/menu", "momchi-pay:v2?k=merchant&n=X", "{}"]) {
      expect(parseScannedQr(t)).toEqual({ ok: false, reason: "unknown" });
    }
  });

  it("raw_desc có tên và ghi chú để định tuyến Quỹ", () => {
    expect(qrRawDesc({ name: "Phở Thìn", note: "Quán ăn" })).toBe("Quét QR - Phở Thìn (Quán ăn)");
    expect(qrRawDesc({ name: "Phở Thìn", note: "" })).toBe("Quét QR - Phở Thìn");
  });
});
