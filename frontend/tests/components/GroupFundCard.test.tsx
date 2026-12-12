import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GroupFundCard from "../../src/components/funds/GroupFundCard";
import { isGroupFund } from "../../src/lib/proposalView";
import { groupBalance, groupCollected } from "../../src/lib/types";
import type { GroupFund, Proposal } from "../../src/lib/types";

const base: GroupFund = {
  id: "g-1",
  name: "Quỹ nhóm: Sửa xe",
  reason: "Sửa xe",
  target: 1_000_000,
  due: "2026-11-10",
  plan_id: "rescue-1",
  created: "2026-11-02",
  message: "Mẹ ơi con cần góp 1tr sửa xe",
  contributions: [],
  withdrawn: 0,
  status: "active",
};

describe("GroupFundCard", () => {
  it("chưa ai góp: hiện lời nhờ để copy, chưa có nút rút", () => {
    const html = renderToStaticMarkup(<GroupFundCard user="u" group={base} />);
    expect(html).toContain("Quỹ nhóm: Sửa xe");
    expect(html).toContain("Mẹ ơi con cần góp 1tr sửa xe");
    expect(html).toContain("Ghi tiền góp");
    expect(html).not.toContain("về ví");
  });

  it("đã góp: tiến độ, người góp, nút rút đúng số còn trong Quỹ nhóm", () => {
    const g = {
      ...base,
      contributions: [
        { date: "2026-11-03", amount: 600_000, who: "Mẹ" },
        { date: "2026-11-04", amount: 200_000, who: "" },
      ],
      withdrawn: 300_000,
    };
    expect(groupCollected(g)).toBe(800_000);
    expect(groupBalance(g)).toBe(500_000);
    const html = renderToStaticMarkup(<GroupFundCard user="u" group={g} />);
    expect(html).toContain('aria-valuenow="80"');
    expect(html).toContain("Mẹ góp");
    expect(html).toContain("Người thân góp");
    expect(html).toMatch(/Rút 500k về ví/);
    expect(html).not.toContain("Mẹ ơi con cần");
    expect(html).not.toContain("Đóng Quỹ nhóm");
  });

  it("rút hết rồi: cho đóng Quỹ nhóm", () => {
    const g = { ...base, contributions: [{ date: "2026-11-03", amount: 100_000, who: "Mẹ" }], withdrawn: 100_000 };
    expect(renderToStaticMarkup(<GroupFundCard user="u" group={g} />)).toContain("Đóng Quỹ nhóm");
  });
});

describe("isGroupFund", () => {
  const p = (kind: string, src?: string) =>
    ({ kind, payload: src ? { source: { kind: src } } : {} }) as unknown as Proposal;
  it("chỉ gợi ý Quỹ nhóm của Cần tiền gấp", () => {
    expect(isGroupFund(p("rescue", "group_fund"))).toBe(true);
    expect(isGroupFund(p("rescue", "collect_receivable"))).toBe(false);
    expect(isGroupFund(p("transfer"))).toBe(false);
  });
});
