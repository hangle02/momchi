import { describe, expect, it } from "vitest";
import {
  barPct,
  bullet,
  statusTag,
  effectLines,
  fixedLine,
  fundNote,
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
  headline: "",
  fixed_names: [],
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
    expect(reportTitle({ ...base, month: "2026-11", partial: true })).toBe("Tổng kết tháng 11/2026");
  });

  it("chọn tháng trước và tháng này, qua năm đúng", () => {
    expect(reportMonths("2026-11-02", 2)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(reportMonths("2027-01-05", 1)).toEqual(["2026-12", "2027-01"]);
    expect(reportMonths("2026-11-02")).toHaveLength(7);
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

  it("câu dưới Quỹ: ưu tiên câu theo nhịp của backend", () => {
    const f = { fund_id: "do-dung", name: "Đồ dùng", budget: 591_000, spent: 0, status: "saving" as const };
    expect(fundNote(f)).toBe("Chưa chi khoản nào · kế hoạch 591k");
    expect(fundNote({ ...f, note: "Đang để dành cho lần mua Watsons khoảng 7/12: hiện có 224k / 513k." })).toContain(
      "Watsons",
    );
  });

  it("khoản cố định kèm tên, thêm dấu … khi còn khoản khác", () => {
    expect(fixedLine({ ...base, fixed_count: 0 })).toBeNull();
    expect(fixedLine({ ...base, fixed_names: ["Chủ nhà anh Tuấn", "EVN HCMC", "Netflix"] })).toBe(
      "Đã trả 6 khoản cố định (8tr): Chủ nhà anh Tuấn, EVN HCMC, Netflix…",
    );
  });

  it("khối Nhờ kế hoạch Quỹ: không có kết quả mô phỏng thì không hiện", () => {
    expect(effectLines(base)).toEqual([]);
    const lines = effectLines({ ...base, plan_effect: { set_aside: 838_000, bills_ok: true, warnings: 3, days: 31 } });
    expect(lines[0]).toContain("Để riêng được 838k");
    expect(lines).toContain("Tiền nhà, hóa đơn luôn đủ khi tới hạn.");
    expect(lines.at(-1)).toBe("3 ngày tiền căng, Momchi báo trước để bạn kịp xoay.");
    expect(effectLines({ ...base, plan_effect: { set_aside: 0, bills_ok: false, warnings: 0, days: 31 } })).toEqual([
      "Có lúc Quỹ Nhà & Hóa đơn chưa đủ khi tới hạn: Momchi nhắc bù trước vài ngày.",
    ]);
  });

  it("thanh có vạch mốc: phần vượt nối sau vạch kế hoạch", () => {
    const f = { fund_id: "v", name: "Vui chơi", budget: 784_000, spent: 1_523_000, status: "over" as const };
    const b = bullet(f);
    expect(b.mark).toBeCloseTo(51.5, 0);
    expect(b.fill).toBe(b.mark);
    expect(b.fill + b.over).toBeCloseTo(100, 0);
    expect(statusTag(f)).toBe("Vượt 739k");
    const ok = bullet({ ...f, spent: 499_000, budget: 616_000, status: "ok" });
    expect(ok.mark).toBe(100);
    expect(ok.over).toBe(0);
    expect(bullet({ ...f, spent: 0, budget: 0 })).toEqual({ fill: 0, over: 0, mark: null });
    const slightly = bullet({ ...f, spent: 4_248_000, budget: 4_141_200, status: "ok" });
    expect(slightly.over).toBe(0);
    expect(slightly.fill).toBe(100);
    expect(statusTag({ ...f, spent: 499_000, budget: 616_000, status: "under" })).toBe("Còn 117k");
    expect(statusTag({ ...f, status: "saving" })).toBe("Đang để dành");
  });
});
