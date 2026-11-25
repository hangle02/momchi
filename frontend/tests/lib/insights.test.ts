import { describe, expect, it } from "vitest";
import svAnalysis from "../../../backend/data/fixtures/sinhvien/analysis.json";
import vpAnalysis from "../../../backend/data/fixtures/vanphong/analysis.json";
import {
  avgSpendingByCategory,
  cycleLabel,
  insightText,
  insightViews,
  isEmptyAnalysis,
  restockText,
  rhythmText,
  weekdayName,
} from "../../src/lib/insights";
import type { Analysis } from "../../src/lib/types";

const sv = svAnalysis as unknown as Analysis;
const vp = vpAnalysis as unknown as Analysis;

describe("insightText", () => {
  it("viết câu cho các kind của analyzer thật, dùng đúng số liệu", () => {
    expect(
      insightText({
        kind: "income_pattern",
        data: { income_type: "variable", avg_monthly: 7_550_000, min_month: 6_000_000, max_month: 8_650_000 },
      })?.text,
    ).toContain("từ 6tr đến 8,7tr");
    expect(
      insightText({ kind: "income_pattern", data: { income_type: "regular", avg_monthly: 15_000_000 } })
        ?.text,
    ).toContain("về đều, khoảng 15tr");
    expect(
      insightText({
        kind: "weekly_lump",
        data: { category: "an_uong", weekday: 6, typical_lump: 601_500, daily_baseline: 52_055 },
      })?.text,
    ).toContain("đi chợ vào chủ nhật, khoảng 602k");
    expect(
      insightText({
        kind: "restock_cycle",
        data: { merchant: "Watsons", interval_days: 31, typical_amount: 513_000, next_date: "2026-11-07" },
      })?.text,
    ).toBe("Bạn mua đồ dùng ở Watsons ~1 tháng/lần, mỗi lần ~513k. Lần tới chắc tầm 7/11.");
    expect(
      insightText({ kind: "unexpected_total", data: { count: 2, total: 4_200_000, months: 3 } })?.text,
    ).toContain("3 tháng qua bạn có 2 khoản ngoài dự kiến, tổng 4,2tr");
    expect(
      insightText({
        kind: "category_change",
        data: { category: "cham_soc_ca_nhan", month: "2026-10", amount: 506_000, change_pct: 0.48 },
      })?.text,
    ).toContain("Tháng 10 bạn chi đồ dùng cá nhân 506k, nhiều hơn 2 tháng trước 48%");
    expect(
      insightText({ kind: "recurring_total", data: { count: 6, monthly_total: 8_007_000, share_of_income: 0.53 } })
        ?.text,
    ).toContain("6 khoản cố định hằng tháng, tổng 8tr (~53% thu nhập)");
  });

  it("bỏ qua kind lạ hoặc thiếu số liệu (không bịa số)", () => {
    expect(insightText({ kind: "something_new", data: {} })).toBeNull();
    expect(insightText({ kind: "restock_cycle", data: { merchant: "Hasaki" } })).toBeNull();
  });

  it("fixture cũ của 2 persona ra 3–5 câu", () => {
    for (const a of [sv, vp]) {
      const v = insightViews(a.insights);
      expect(v.length).toBeGreaterThanOrEqual(3);
      expect(v.length).toBeLessThanOrEqual(5);
      for (const x of v) expect(x.text).not.toMatch(/undefined|NaN|\?/);
    }
  });
});

describe("nhịp chi & chu kỳ", () => {
  it("weekday + cycleLabel", () => {
    expect(weekdayName(0)).toBe("thứ 2");
    expect(weekdayName(6)).toBe("chủ nhật");
    expect(weekdayName(null)).toBeNull();
    expect(cycleLabel(31)).toBe("~1 tháng");
    expect(cycleLabel(42)).toBe("~42 ngày");
    expect(cycleLabel(60)).toBe("~2 tháng");
  });

  it("rhythmText theo nhịp thật", () => {
    expect(
      rhythmText({
        category: "an_uong",
        cadence: "weekly_lump",
        daily_baseline: 50_000,
        typical_lump: 600_000,
        lump_weekday: 6,
        lumps_per_week: 1,
      }),
    ).toBe("đi chợ vào chủ nhật ~600k, ngày thường ~50k/ngày");
    expect(
      rhythmText({
        category: "mua_sam",
        cadence: "daily",
        daily_baseline: 0,
        typical_lump: 0,
        lump_weekday: null,
        lumps_per_week: 0,
      }),
    ).toBeNull();
  });

  it("restockText", () => {
    expect(restockText(vp.restock_cycles[0])).toBe("~1 tháng/lần, ~513k · lần tới ~7/11");
  });
});

describe("avgSpendingByCategory", () => {
  it("trung bình/tháng, giảm dần, có tiền nhà của sinh viên", () => {
    const rows = avgSpendingByCategory(sv);
    expect(rows[0].category).toBe("nha_o");
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].avg).toBeGreaterThanOrEqual(rows[i].avg);
    const months = Object.keys(sv.spending_by_category).length;
    const nha = Object.values(sv.spending_by_category).reduce((s, m) => s + (m.nha_o ?? 0), 0);
    expect(rows[0].avg).toBe(Math.round(nha / months));
  });

  it("phân tích rỗng", () => {
    const empty = { ...sv, income_by_month: {}, spending_by_category: {} };
    expect(isEmptyAnalysis(empty)).toBe(true);
    expect(avgSpendingByCategory(empty)).toEqual([]);
    expect(isEmptyAnalysis(sv)).toBe(false);
  });
});
