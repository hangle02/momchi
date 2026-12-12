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

  it("người mới: liệt kê mỗi chỗ làm gì, có Quy tắc và Cần duyệt", () => {
    const html = render(<AppGuide user="u1" />);
    expect(html).toContain("Mới dùng Momchi?");
    for (const s of GUIDE_STEPS) expect(html).toContain(`href="${s.to}"`);
    expect(html).toContain("Quy tắc");
    expect(html).toContain("tiền chỉ đi khi bạn bấm Duyệt");
    expect(html).toContain("Mình biết rồi");
    expect(html).not.toContain("btn-primary");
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
