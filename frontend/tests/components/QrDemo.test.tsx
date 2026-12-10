import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import QrCodeSvg, { qrMatrix, qrPath } from "../../src/components/pay/QrCodeSvg";
import QrScanner from "../../src/components/pay/QrScanner";
import { QrFlow, QrSampleList } from "../../src/pages/Pay";
import QrDemo from "../../src/pages/QrDemo";
import { DEMO_QRS, encodeDemoQr, parseScannedQr } from "../../src/lib/demoQr";
import type { UserState } from "../../src/lib/types";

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

const state = {
  user_id: "u",
  today: "2026-11-02",
  funds: [],
  wallet_balance: 0,
  rules: [],
  advances: [],
  autonomy: { paused: false, per_action: {}, default_level: "ask_first", max_auto_amount: 300_000, snooze_days: 7 },
  overrides: [],
  plan_approved: true,
} as unknown as UserState;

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

describe("Pay: quét QR", () => {
  it("khung camera là nút, danh sách mã mẫu thu gọn, có link bộ mã demo", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <QrFlow user="u" state={state} ready onResult={() => undefined} />
      </MemoryRouter>,
    );
    expect(html).toContain("Mở camera quét mã");
    expect(html).toContain("Không có mã để quét? Chạm một mã mẫu");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('href="/qr-demo"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
    expect(html).toContain("Mở bộ mã QR demo");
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
  });
});
