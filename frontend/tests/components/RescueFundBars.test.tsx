import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RescueFundBars from "../../src/components/rescue/RescueFundBars";
import type { FundTakeRow } from "../../src/lib/rescue";
import type { Fund } from "../../src/lib/types";

const fund: Fund = {
  id: "nha",
  name: "Quỹ Nhà",
  emoji: "",
  type: "bills",
  balance: 2_000_000,
  interest_on: false,
  categories: [],
  ai_locked: false,
};

const row = (over: Partial<FundTakeRow>): FundTakeRow => ({
  fundId: "nha",
  name: "Quỹ Nhà",
  fund,
  before: 2_000_000,
  take: 500_000,
  after: 1_500_000,
  repayBy: null,
  ...over,
});

describe("RescueFundBars", () => {
  it("không có Quỹ nào bị lấy thì không vẽ gì", () => {
    expect(renderToStaticMarkup(<RescueFundBars rows={[]} />)).toBe("");
  });

  it("mỗi Quỹ một thanh: số bị lấy, còn lại, phần lấy theo tỉ lệ số dư", () => {
    const html = renderToStaticMarkup(<RescueFundBars rows={[row({})]} />);
    expect(html).toContain("Quỹ Nhà");
    expect(html).toContain("−");
    expect(html).toContain("Còn");
    expect(html).toContain("width:25%");
    expect(html).toContain("có 2000000 đồng, lấy 500000 đồng, còn 1500000 đồng");
    expect(html).not.toContain("tự hoàn");
  });

  it("khoản ứng ghi hạn Momchi tự hoàn", () => {
    const html = renderToStaticMarkup(<RescueFundBars rows={[row({ repayBy: "2026-11-30" })]} />);
    expect(html).toContain("Momchi tự hoàn trước");
    expect(html).toContain("30/11");
  });
});
