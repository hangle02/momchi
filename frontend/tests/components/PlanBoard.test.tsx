import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlanBoard, { splitView } from "../../src/components/ailab/PlanBoard";
import type { Fund, FundType, Plan } from "../../src/lib/types";

const fund = (id: string, name: string, type: FundType, target: number | null = null): Fund => ({
  id,
  name,
  emoji: "",
  type,
  balance: 0,
  target,
  interest_on: false,
  categories: [],
  ai_locked: false,
});

const PLAN: Plan = {
  summary: "Thu nhập của bạn lên xuống theo tháng, nên Momchi bù trước cho tiền ăn và hóa đơn.",
  expected_monthly_income: 23_416_667,
  funds: [
    { fund: fund("nha", "Quỹ Nhà & Hóa đơn", "bills", 8_300_000), reason: "Tiền nhà 5,5tr ngày 1." },
    { fund: fund("an-uong", "Quỹ Ăn uống", "spending"), reason: "Ăn uống khoảng 4,8tr/tháng." },
    { fund: fund("du-phong", "Quỹ Dự phòng", "buffer", 14_500_000), reason: "Một khoản ngoài dự kiến." },
  ],
  rules: [
    {
      type: "on_income_split",
      min_income: 200_000,
      allocations: { nha: 0.36, "an-uong": 0.21, "du-phong": 0.33, "khong-co": 0.1 },
      fill_to: { "an-uong": 2_252_000, nha: 8_255_000 },
    },
    { type: "bill_reserve", fund_id: "nha", name: "Tiền điện", amount: 726_000, day_of_month: 11, remind_days_before: 3 },
    { type: "bill_reserve", fund_id: "nha", name: "Tiền nhà", amount: 5_500_000, day_of_month: 1, remind_days_before: 3 },
  ],
};

describe("splitView", () => {
  it("giữ thứ tự bù trước, bỏ Quỹ không có trong kế hoạch", () => {
    const v = splitView(PLAN);
    expect(v.fill.map((s) => s.fund.id)).toEqual(["an-uong", "nha"]);
    expect(v.shares.map((s) => [s.fund.id, s.pct])).toEqual([
      ["nha", 36],
      ["an-uong", 21],
      ["du-phong", 33],
    ]);
  });

  it("thu nhập đều: không có bước bù trước", () => {
    const rules = PLAN.rules.map((r) => (r.type === "on_income_split" ? { ...r, fill_to: {} } : r));
    expect(splitView({ ...PLAN, rules }).fill).toEqual([]);
  });
});

describe("PlanBoard", () => {
  it("hiện bước bù trước, tỷ lệ và hóa đơn theo ngày, không emoji", () => {
    const html = renderToStaticMarkup(<PlanBoard plan={PLAN} />);
    expect(html).toContain("Thu nhập không đều");
    expect(html).toContain("phần còn lại chia %");
    expect(html).toContain("Nhận 36%");
    expect(html.indexOf("Tiền nhà")).toBeLessThan(html.indexOf("Tiền điện")); // ngày 1 trước ngày 11
    expect(html).toContain("Tất cả quy tắc tự động (3)");
    expect(html).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it("lương đều: chỉ Quỹ Nhà bù tới mức thì không gắn chip 'Thu nhập không đều'", () => {
    const rules = PLAN.rules.map((r) =>
      r.type === "on_income_split"
        ? { ...r, allocations: { "an-uong": 0.6, "du-phong": 0.4 }, fill_to: { nha: 8_200_000 } }
        : r,
    );
    const html = renderToStaticMarkup(<PlanBoard plan={{ ...PLAN, rules }} />);
    expect(html).not.toContain("Thu nhập không đều");
  });
});
