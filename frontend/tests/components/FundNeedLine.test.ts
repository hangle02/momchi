import { describe, expect, it } from "vitest";
import { needLine } from "../../src/components/funds/FundCard";

describe("needLine (thẻ Quỹ chưa Ổn nói còn cách nhu cầu bao xa)", () => {
  it("đủ thì không có dòng", () => {
    expect(needLine({ need: 300_000, balance: 300_000, until: "2026-12-02", basis: "rhythm" })).toBeNull();
  });
  it("chi tiêu: còn thiếu tới ngày có tiền", () => {
    expect(needLine({ need: 400_000, balance: 60_000, until: "2026-12-02", basis: "rhythm" })).toBe(
      "Còn thiếu ~340k cho chi tiêu tới 2/12",
    );
  });
  it("mục tiêu: tiến độ theo số dư đang hiện trên thẻ, không cộng trước tiền về hôm nay", () => {
    expect(needLine({ need: 1_000_000, balance: 28_000, until: null, basis: "target" }, 0)).toBe(
      "Đang góp dần: 0/1tr",
    );
  });
});
