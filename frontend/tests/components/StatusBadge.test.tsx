import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fundStatus } from "../../src/lib/types";
import StatusBadge, { STATUS_META } from "../../src/components/ui/StatusBadge";

describe("StatusBadge (design.md §5)", () => {
  const cases = [
    { status: "ok", label: "Ổn", icon: "check", text: "text-mint-text" },
    { status: "watch", label: "Cần lưu ý", icon: "alert", text: "text-amber-text" },
    {
      status: "tight",
      label: "Cần vun vén",
      icon: "heart",
      text: "text-coral-text",
    },
  ] as const;

  for (const c of cases) {
    it(`${c.status}: màu chữ AA + icon + nhãn`, () => {
      const html = renderToStaticMarkup(<StatusBadge status={c.status} />);
      expect(html).toContain(c.label);
      expect(STATUS_META[c.status].icon).toBe(c.icon);
      expect(html).toContain(c.text);
      expect(html).toContain(`data-status="${c.status}"`);
      // Icon (SVG) chỉ để trang trí; nhãn chữ là thứ screen reader đọc. Không emoji.
      expect(html).toContain('<svg');
      expect(html).toContain('aria-hidden="true"');
      expect(html).not.toMatch(/[\u2600-\u27BF]/);
    });
  }

  it("không dùng màu fill cho chữ", () => {
    for (const m of Object.values(STATUS_META)) {
      expect(m.box).not.toMatch(/\btext-(mint|amber|coral)\b(?!-)/);
    }
  });

  it("khớp với fundStatus theo độ phủ", () => {
    const label = (cov: number) => STATUS_META[fundStatus(cov)].label;
    expect(label(1.3)).toBe("Ổn");
    expect(label(0.9)).toBe("Cần lưu ý");
    expect(label(0.4)).toBe("Cần vun vén");
  });
});
