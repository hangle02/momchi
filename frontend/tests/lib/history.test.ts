import { describe, expect, it } from "vitest";
import {
  availableMonths,
  dayHeading,
  filterHistory,
  groupByDay,
  monthSummary,
  normalizeText,
} from "../../src/lib/history";
import type { HistoryFilter } from "../../src/lib/history";
import type { Transaction } from "../../src/lib/types";

const tx = (id: string, date: string, over: Partial<Transaction> = {}): Transaction => ({
  id,
  date,
  amount: 50_000,
  direction: "out",
  merchant: "Quán",
  raw_desc: "Quán",
  channel: "confirm",
  category: "an_uong",
  is_recurring: false,
  is_unexpected: false,
  fund_id: null,
  ...over,
});

const ALL: HistoryFilter = { month: "all", direction: "all", fundId: "all", category: "all", q: "" };

const data: Transaction[] = [
  tx("t1", "2026-10-30", { merchant: "Phở Thìn", raw_desc: "Quét QR - Phở Thìn", amount: 60_000, fund_id: "an-uong" }),
  tx("t2", "2026-11-02", { merchant: "Mẹ", raw_desc: "Mẹ chuyển", amount: 4_500_000, direction: "in", category: "thu_nhap" }),
  tx("t3", "2026-11-02", { merchant: "Grab", raw_desc: "GrabFood - đơn", amount: 85_000, fund_id: "an-uong", channel: "linked" }),
  tx("t4", "2026-11-03", { merchant: "Cà phê Đen", raw_desc: "Cà phê Đen", amount: 30_000, channel: "cash" }),
  tx("t5", "2026-11-03", { merchant: "Điều chỉnh sau khi đếm", amount: 10_000, channel: "cash" }),
];

describe("filterHistory", () => {
  it("lọc theo tháng", () => {
    expect(filterHistory(data, { ...ALL, month: "2026-10" }).map((t) => t.id)).toEqual(["t1"]);
    expect(filterHistory(data, ALL)).toHaveLength(5);
  });
  it("lọc theo chiều", () => {
    expect(filterHistory(data, { ...ALL, direction: "in" }).map((t) => t.id)).toEqual(["t2"]);
    expect(filterHistory(data, { ...ALL, direction: "out" })).toHaveLength(4);
  });
  it("lọc theo Quỹ và 'none'", () => {
    expect(filterHistory(data, { ...ALL, fundId: "an-uong" }).map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(filterHistory(data, { ...ALL, fundId: "none" }).map((t) => t.id)).toEqual(["t2", "t4", "t5"]);
  });
  it("tìm không phân biệt hoa thường và dấu", () => {
    expect(filterHistory(data, { ...ALL, q: "pho thin" }).map((t) => t.id)).toEqual(["t1"]);
    expect(filterHistory(data, { ...ALL, q: "CA PHE DEN" }).map((t) => t.id)).toEqual(["t4"]);
    expect(filterHistory(data, { ...ALL, q: "grabfood" }).map((t) => t.id)).toEqual(["t3"]);
    expect(filterHistory(data, { ...ALL, q: "zzz" })).toEqual([]);
  });
  it("kết hợp nhiều bộ lọc", () => {
    const r = filterHistory(data, { month: "2026-11", direction: "out", fundId: "none", category: "all", q: "ca phe" });
    expect(r.map((t) => t.id)).toEqual(["t4"]);
  });
  it("normalizeText xử lý đ", () => {
    expect(normalizeText("  Đường Đỏ ")).toBe("duong do");
  });
});

describe("groupByDay", () => {
  it("ngày mới nhất trước, trong ngày id giảm dần", () => {
    const g = groupByDay(data);
    expect(g.map((d) => d.date)).toEqual(["2026-11-03", "2026-11-02", "2026-10-30"]);
    expect(g[0].items.map((t) => t.id)).toEqual(["t5", "t4"]);
    expect(g[1].items.map((t) => t.id)).toEqual(["t3", "t2"]);
  });
  it("không đổi mảng gốc, rỗng thì rỗng", () => {
    const copy = [...data];
    groupByDay(data);
    expect(data).toEqual(copy);
    expect(groupByDay([])).toEqual([]);
  });
});

describe("monthSummary", () => {
  it("tổng chi, thu, bỏ khoản điều chỉnh", () => {
    const s = monthSummary(data);
    expect(s).toEqual({ spent: 60_000 + 85_000 + 30_000, received: 4_500_000, count: 5 });
  });
  it("rỗng", () => {
    expect(monthSummary([])).toEqual({ spent: 0, received: 0, count: 0 });
  });
});

describe("availableMonths", () => {
  it("mới nhất trước, không trùng", () => {
    expect(availableMonths(data)).toEqual(["2026-11", "2026-10"]);
  });
});

describe("dayHeading", () => {
  it("thứ, ngày/tháng", () => {
    expect(dayHeading("2026-11-02")).toBe("Thứ 2, 2/11");
    expect(dayHeading("2026-11-01")).toBe("Chủ nhật, 1/11");
  });
});

import { axisTicks, barLabel, breakdown, monthlyTrend, shiftMonth } from "../../src/lib/history";

describe("biến động thu chi", () => {
  const today = "2026-11-02";
  const flow: Transaction[] = [
    tx("a1", "2026-09-01", { amount: 100_000 }),
    tx("a2", "2026-09-20", { amount: 300_000, category: "mua_sam" }),
    tx("b1", "2026-10-02", { amount: 200_000 }),
    tx("b2", "2026-10-15", { amount: 500_000, category: "mua_sam", fund_id: "mua" }),
    tx("c1", "2026-11-01", { amount: 80_000 }),
    tx("c2", "2026-11-02", { amount: 40_000, category: "di_chuyen" }),
    tx("c3", "2026-11-09", { amount: 999_000 }), // sau hôm nay: không tính
    tx("i1", "2026-11-01", { amount: 5_000_000, direction: "in", category: "thu_nhap" }),
    tx("adj", "2026-11-01", { merchant: "Điều chỉnh sau khi đếm", amount: 70_000 }),
  ];

  it("shiftMonth qua năm", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-11", 2)).toBe("2027-01");
    expect(shiftMonth("2026-03", -6)).toBe("2025-09");
  });

  it("monthlyTrend: 6 tháng, cả tháng và cùng kỳ", () => {
    const bars = monthlyTrend(flow, today, "out");
    expect(bars.map((b) => b.month)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(bars[3]).toMatchObject({ total: 400_000, samePeriod: 100_000, isCurrent: false });
    expect(bars[4]).toMatchObject({ total: 700_000, samePeriod: 200_000 });
    expect(bars[5]).toMatchObject({ total: 120_000, samePeriod: 120_000, isCurrent: true });
    expect(monthlyTrend(flow, today, "in")[5].total).toBe(5_000_000);
  });

  it("breakdown tháng này so với cùng kỳ tháng trước", () => {
    const rows = breakdown(flow, "2026-11", today, "out", "category");
    expect(rows).toEqual([
      { key: "an_uong", amount: 80_000, delta: 80_000 - 200_000 },
      { key: "di_chuyen", amount: 40_000, delta: 40_000 },
    ]);
  });

  it("breakdown tháng cũ so với cả tháng trước, giữ dòng đã về 0", () => {
    const rows = breakdown(flow, "2026-10", today, "out", "fund");
    expect(rows).toEqual([
      { key: "mua", amount: 500_000, delta: 500_000 },
      { key: "none", amount: 200_000, delta: 200_000 - 400_000 },
    ]);
    const cat = breakdown(flow, "2026-10", today, "out", "category");
    expect(cat.find((r) => r.key === "mua_sam")).toEqual({ key: "mua_sam", amount: 500_000, delta: 200_000 });
  });

  it("tổng các dòng bằng cột của tháng", () => {
    const bars = monthlyTrend(flow, today, "out");
    for (const m of ["2026-09", "2026-10"]) {
      const sum = breakdown(flow, m, today, "out", "category").reduce((s, r) => s + r.amount, 0);
      expect(sum).toBe(bars.find((b) => b.month === m)!.total);
    }
  });

  it("lọc theo danh mục", () => {
    expect(filterHistory(flow, { ...ALL, category: "di_chuyen" }).map((t) => t.id)).toEqual(["c2"]);
  });

  it("axisTicks tròn số và phủ đỉnh", () => {
    expect(axisTicks(0)).toEqual([0]);
    expect(axisTicks(7_300_000)).toEqual([0, 2_000_000, 4_000_000, 6_000_000, 8_000_000]);
    expect(axisTicks(700_000)).toEqual([0, 200_000, 400_000, 600_000, 800_000]);
  });

  it("barLabel", () => {
    expect(barLabel("2026-06", false)).toBe("T6");
    expect(barLabel("2026-11", true)).toBe("Nay");
  });
});
