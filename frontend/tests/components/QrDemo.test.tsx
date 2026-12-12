import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import QrCodeSvg, { qrMatrix, qrPath } from "../../src/components/pay/QrCodeSvg";
import QrScanner from "../../src/components/pay/QrScanner";
import { ScanHero } from "../../src/pages/Pay";
import { QrSampleList } from "../../src/components/pay/QrSamples";
import QrDemo from "../../src/pages/QrDemo";
import { DEMO_QRS, PERSON_NOTE, encodeDemoQr, parseScannedQr } from "../../src/lib/demoQr";

/** Vẽ ma trận ra điểm ảnh RGBA (nền trắng, viền 4 ô) để jsQR đọc, không cần canvas. */
function rasterize(text: string, scale = 4, margin = 4) {
  const m = qrMatrix(text);
  const size = (m.length + margin * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  m.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (!dark) return;
      for (let y = 0; y < scale; y++)
        for (let x = 0; x < scale; x++) {
          const i = (((r + margin) * scale + y) * size + (c + margin) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
    }),
  );
  return { data, size };
}


describe("trang /qr-demo", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <QrDemo />
    </MemoryRouter>,
  );

  it("có tiêu đề, hướng dẫn và mỗi mã demo một thẻ SVG", () => {
    expect(html).toContain("Mã QR demo");
    expect(html).toContain("Đây là mã giả để demo, không trả tiền thật.");
    expect((html.match(/<svg[^>]*role="img"/g) ?? []).length).toBe(DEMO_QRS.length);
    for (const q of DEMO_QRS) expect(html).toContain(q.name);
    expect(html).toContain("Không kèm số tiền");
    expect(html).toContain("Demo");
  });
});

describe("QrCodeSvg", () => {
  it("số ô đen trong path khớp ma trận, viewBox có viền", () => {
    const text = encodeDemoQr(DEMO_QRS[0]);
    const m = qrMatrix(text);
    const dark = m.flat().filter(Boolean).length;
    expect(qrPath(m).split("M").length - 1).toBe(dark);
    const html = renderToStaticMarkup(<QrCodeSvg text={text} label="x" />);
    expect(html).toContain(`viewBox="0 0 ${m.length + 4} ${m.length + 4}"`);
  });

  it("mỗi mã demo vẽ ra rồi đọc lại bằng jsQR đúng chuỗi gốc", () => {
    for (const q of DEMO_QRS) {
      const text = encodeDemoQr(q);
      const { data, size } = rasterize(text);
      const out = jsQR(data, size, size);
      expect(out?.data).toBe(text);
      const parsed = parseScannedQr(out!.data);
      expect(parsed.ok && parsed.qr.name).toBe(q.name);
    }
  });
});

describe("QR nhận tiền (mã cá nhân tạo trong Momchi)", () => {
  const names = ["Bạn", "Nguyễn Thị Phương Thảo", "Lê Văn Đức & Hoa", "Trần 50%+1"];

  it("tên có dấu / ký tự lạ: vẽ ra rồi đọc lại đúng tên và số tiền", () => {
    for (const name of names) {
      const text = encodeDemoQr({ kind: "person", name, note: PERSON_NOTE, amount: 150_000 });
      const { data, size } = rasterize(text);
      const out = jsQR(data, size, size);
      expect(out?.data).toBe(text);
      const parsed = parseScannedQr(out!.data);
      expect(parsed.ok && parsed.qr).toMatchObject({ kind: "person", name, amount: 150_000, note: PERSON_NOTE });
    }
  });

  it("mã người không dày hơn mã cửa hàng mẫu (camera đọc được từ màn hình)", () => {
    const merchant = Math.max(...DEMO_QRS.map((q) => qrMatrix(encodeDemoQr(q)).length));
    const text = encodeDemoQr({ kind: "person", name: "Nguyễn Thị Phương Thảo", note: PERSON_NOTE, amount: 1_500_000 });
    expect(qrMatrix(text).length).toBeLessThanOrEqual(merchant);
  });

  it("vẫn đọc được mã kiểu cũ (tên mã hóa %XX, có ghi chú)", () => {
    const old = "momchi-pay:v1?k=person&n=Tr%E1%BA%A7n%20Minh%20Ph%C3%A1t&a=150000&d=QR%20c%C3%A1%20nh%C3%A2n";
    const r = parseScannedQr(old);
    expect(r.ok && r.qr).toMatchObject({ name: "Trần Minh Phát", amount: 150_000 });
  });
});

describe("Pay: quét QR", () => {
  it("khối quét mã: nút hồng mở camera, có lối dùng mã mẫu", () => {
    const html = renderToStaticMarkup(<ScanHero ready onScan={() => undefined} onSamples={() => undefined} />);
    expect(html).toContain("Quét mã QR");
    expect(html).toContain("Mở camera quét");
    expect(html).toContain("btn-primary");
    expect(html).toContain("Dùng mã mẫu");
  });

  it("chưa có kế hoạch thì nút quét tắt, không tô hồng", () => {
    const html = renderToStaticMarkup(<ScanHero ready={false} onScan={() => undefined} onSamples={() => undefined} />);
    expect(html).toContain("disabled");
    expect(html).not.toContain("btn-primary");
  });

  it("danh sách mã mẫu đủ các mã, mã không kèm tiền ghi Tự nhập", () => {
    const html = renderToStaticMarkup(<QrSampleList onPick={() => undefined} />);
    for (const q of DEMO_QRS) expect(html).toContain(q.name);
    expect(html).toContain("Tự nhập");
  });
});

describe("QrScanner", () => {
  it("là hộp thoại, có nút Đóng, chọn ảnh và câu hướng dẫn", () => {
    const html = renderToStaticMarkup(<QrScanner onResult={() => undefined} onClose={() => undefined} />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Đóng"');
    expect(html).toContain("playsinline");
    expect(html).toContain('accept="image/*"');
    expect(html).toContain("Chọn ảnh có mã QR");
    expect(html).toContain("Đưa mã QR vào khung");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Quét mã QR demo của Momchi");
    // Không truyền tab thì không có thanh tab đáy.
    expect(html).not.toContain("QR nhận tiền");
  });

  it("có thanh tab đáy như ví thật khi truyền Mã mẫu / QR nhận tiền", () => {
    const html = renderToStaticMarkup(
      <QrScanner onResult={() => undefined} onClose={() => undefined} onSamples={() => undefined} onReceive={() => undefined} />,
    );
    expect(html).toContain("Mã mẫu");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("QR nhận tiền");
  });
});
