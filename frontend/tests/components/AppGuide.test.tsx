import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppGuide, { GUIDE_STEPS, guideKey } from "../../src/components/home/AppGuide";
import { GroupFundAction } from "../../src/pages/Rescue";
import type { Proposal } from "../../src/lib/types";

const render = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

describe("AppGuide", () => {
  const store = new Map<string, string>();
  beforeEach(() =>
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }),
  );
  afterEach(() => {
    store.clear();
    vi.unstubAllGlobals();
  });

  it("mặc định thu gọn 1 dòng để không đẩy Các Quỹ xuống; mở ra có đủ mục và không dùng từ nội bộ", () => {
    const collapsed = render(<AppGuide user="u1" />);
    expect(collapsed).toContain("Mới dùng Momchi?");
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).not.toContain('href="/rules"');
    expect(collapsed).not.toContain("btn-primary");

    const open = render(<AppGuide user="u1" defaultOpen />);
    expect(open).toContain('aria-expanded="true"');
    for (const s of GUIDE_STEPS) expect(open).toContain(`href="${s.to}"`);
    expect(open).toContain("Quy tắc");
    expect(open).toContain("Tiền chỉ đi khi bạn bấm Duyệt");
    expect(open).toContain("Mình biết rồi");
    expect(open).not.toContain("Lời dặn");
    expect(open).not.toContain("btn-primary");
  });

  it("đã bấm Mình biết rồi thì không hiện nữa", () => {
    localStorage.setItem(guideKey("u1"), "1");
    expect(render(<AppGuide user="u1" />)).toBe("");
  });
});

describe("GroupFundAction (màn kết quả Cần tiền gấp)", () => {
  const p = (status: string) =>
    ({
      id: "p1",
      kind: "rescue",
      status,
      payload: { source: { kind: "group_fund", amount: 1_300_000, message: "Cả nhà ơi, con cần 1,3tr" } },
    }) as unknown as Proposal;

  it("chưa tạo: nút Tạo Quỹ nhóm, mục tiêu và lời nhờ để sao chép", () => {
    const html = render(<GroupFundAction user="u" proposal={p("pending")} />);
    expect(html).toContain("Tạo Quỹ nhóm");
    expect(html).toContain("1,3tr");
    expect(html).toContain("Cả nhà ơi, con cần 1,3tr");
  });

  it("đã tạo: báo đã tạo, link sang trang Quỹ", () => {
    const html = render(<GroupFundAction user="u" proposal={p("approved")} />);
    expect(html).toContain("Đã tạo Quỹ nhóm tạm");
    expect(html).toContain('href="/funds"');
    expect(html).not.toContain(">Tạo Quỹ nhóm<");
  });
});
