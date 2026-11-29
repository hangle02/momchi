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

import { agendaDayLabel, splitAgenda } from "../../src/components/home/MoneyCalendar";
import type { MoneyEvent } from "../../src/components/home/MoneyCalendar";

describe("lịch tiền trên điện thoại", () => {
  it("gộp các khoản thu chưa chắc thành một dòng", () => {
    const ev: MoneyEvent[] = [
      { date: "2026-11-03", kind: "income", name: "Phụ huynh bé Na", amount: 250_000, fundId: null, certain: false },
      { date: "2026-11-05", kind: "bill", name: "Tiền trọ", amount: 2_800_000, fundId: "nha" },
      { date: "2026-11-07", kind: "income", name: "Phụ huynh bé Na", amount: 250_000, fundId: null, certain: false },
      { date: "2026-12-02", kind: "income", name: "Mẹ", amount: 4_500_000, fundId: null, certain: true },
    ];
    const { rows, maybe } = splitAgenda(ev);
    expect(rows.map((e) => e.name)).toEqual(["Tiền trọ", "Mẹ"]);
    expect(maybe).toEqual({ total: 500_000, count: 2, sources: ["Phụ huynh bé Na"] });
  });
  it("nhãn ngày tương đối", () => {
    expect(agendaDayLabel("2026-11-02", "2026-11-02").rel).toBe("Hôm nay");
    expect(agendaDayLabel("2026-11-03", "2026-11-02").rel).toBe("Ngày mai");
    expect(agendaDayLabel("2026-11-05", "2026-11-02")).toEqual({ day: "T5 5/11", rel: "còn 3 ngày" });
  });
});
