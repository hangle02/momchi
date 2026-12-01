import { describe, expect, it } from "vitest";
import {
  barPct,
  fmtPct,
  fundLine,
  momchiLine,
  reportMonths,
  reportTitle,
  suggestionLine,
} from "../../src/lib/monthReport";
import type { MonthReport } from "../../src/lib/types";

const base: MonthReport = {
  month: "2026-10",
  partial: false,
  income: 15_000_000,
  spent: 14_361_000,
  fixed_count: 6,
  fixed_total: 8_007_000,
  funds: [],
  routed: 0,
  topups: 0,
  splits: 0,
  undone: 0,
  saved: 0,
  suggestions: [],
};

describe("tổng kết tháng", () => {
  it("tiêu đề có tháng và đánh dấu tháng đang chạy", () => {
    expect(reportTitle(base)).toBe("Tổng kết tháng 10/2026");
    expect(reportTitle({ ...base, month: "2026-11", partial: true })).toBe("Tổng kết tháng 11/2026 (tới hôm nay)");
  });

  it("chọn tháng trước và tháng này, qua năm đúng", () => {
    expect(reportMonths("2026-11-02").map((m) => m.month)).toEqual(["2026-10", "2026-11"]);
    expect(reportMonths("2027-01-05")[0].month).toBe("2026-12");
  });

  it("thanh và câu của từng Quỹ", () => {
    const over = { fund_id: "a", name: "Vui chơi", budget: 738_000, spent: 854_000, status: "over" as const };
    expect(barPct(over)).toBe(100);
    expect(fundLine(over)).toBe("Chi 854k, vượt 116k");
    const under = { ...over, spent: 369_000, status: "under" as const };
    expect(barPct(under)).toBe(50);
    expect(fundLine(under)).toContain("còn dư");
    expect(barPct({ ...over, budget: 0, spent: 0 })).toBe(0);
  });

  it("Momchi đã làm gì: chưa làm gì thì null", () => {
    expect(momchiLine(base)).toBeNull();
    expect(momchiLine({ ...base, routed: 12, splits: 1, undone: 1 })).toBe(
      "Momchi đã trừ đúng Quỹ 12 lần · chia tiền về 1 lần. Bạn hoàn tác 1 lần.",
    );
  });

  it("câu đề xuất có số tháng, mức chi và % cũ/mới", () => {
    const s = {
      fund_id: "vui-choi",
      name: "Quỹ Vui chơi tự do",
      current_pct: 10.9,
      suggested_pct: 19,
      months_over: 3,
      avg_spent: 1_279_000,
      budget: 738_480,
    };
    expect(suggestionLine(s)).toBe(
      "Quỹ Vui chơi tự do vượt kế hoạch 3 tháng liền: trung bình chi 1,3tr, kế hoạch 738k. " +
        "Tăng phần nhận khi có tiền về từ 10,9% lên 19%?",
    );
    expect(fmtPct(10.85)).toBe("10,9%");
  });
});
