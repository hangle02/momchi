import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import type { Analysis, Fund, Rule, UserState } from "../../src/lib/types";
import UpcomingMoney from "../../src/components/home/UpcomingMoney";
import { MonthCompareLine } from "../../src/pages/Home";
import type { MonthCompare } from "../../src/lib/monthCompare";

const nha: Fund = {
  id: "nha",
  name: "Quỹ Nhà & Hóa đơn",
  emoji: "",
  type: "bills",
  balance: 1_442_000,
  interest_on: false,
  categories: ["nha_o"],
  ai_locked: false,
};

const rules = [
  { type: "bill_reserve", fund_id: "nha", name: "California Fitness", amount: 500_000, day_of_month: 1, remind_days_before: 3 },
  { type: "bill_reserve", fund_id: "nha", name: "Tiền nhà", amount: 4_500_000, day_of_month: 6, remind_days_before: 3 },
  { type: "bill_reserve", fund_id: "nha", name: "Tiền điện", amount: 527_000, day_of_month: 12, remind_days_before: 3 },
  { type: "bill_reserve", fund_id: "nha", name: "Tiền nước", amount: 120_000, day_of_month: 4, remind_days_before: 3 },
] as Rule[];

const analysis = {
  upcoming_income: [{ date: "2026-11-05", amount: 15_000_000, certainty: 1, source: "Cty TNHH ABC" }],
  rhythms: [],
  spending_by_category: {},
} as unknown as Analysis;

const state = { today: "2026-11-02", rules, funds: [nha] } as unknown as UserState;

function upcoming(s: UserState, a: Analysis | null) {
  return renderToStaticMarkup(
    <StaticRouter location="/home">
      <UpcomingMoney state={s} analysis={a} proposals={[]} />
    </StaticRouter>,
  );
}

describe("Sắp tới trên Tổng quan", () => {
  it("chỉ 3 khoản kế tiếp, lịch tháng gập sẵn", () => {
    const html = upcoming(state, analysis);
    expect(html).toContain("Sắp tới");
    expect((html.match(/<li/g) ?? []).length).toBe(3);
    // 4/11 tiền nước, 5/11 lương, 6/11 tiền nhà; ngày 1 đã qua, ngày 12 nằm ngoài 3 khoản.
    expect(html).toContain("Tiền nước");
    expect(html).toContain("Tiền nhà");
    expect(html).not.toContain("California Fitness");
    expect(html).not.toContain("Tiền điện");
    expect(html).toContain("Xem lịch tháng");
    expect(html).toContain('aria-expanded="false"');
  });

  it("điện thoại: 2 khoản + Xem thêm; khoản thứ 3 và nút lịch ẩn dưới lg, desktop vẫn đủ 3", () => {
    const html = upcoming(state, analysis);
    expect(html).toContain("Xem thêm");
    expect(html).toContain("lg:hidden");
    // Khoản thứ 3 (Tiền nhà 6/11) nằm trong danh sách riêng, ẩn dưới lg.
    const tail = html.match(/<ul[^>]*aria-label="Khoản tiền sắp tới, tiếp theo"[^>]*>/);
    expect(tail?.[0]).toContain("hidden lg:block");
    expect(html.indexOf("Tiền nhà")).toBeGreaterThan(html.indexOf("hidden lg:block"));
    expect(html.indexOf("Tiền nước")).toBeLessThan(html.indexOf("hidden lg:block"));
    // Nút lịch tháng chỉ hiện sau "Xem thêm" trên điện thoại.
    expect(html).toMatch(/class="btn-text min-h-11 items-center gap-1 self-start text-sm lg:inline-flex lg:min-h-9 hidden"/);
  });

  it("compact={false}: đủ 3 khoản ở mọi cỡ, không có Xem thêm", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/home">
        <UpcomingMoney state={state} analysis={analysis} proposals={[]} compact={false} />
      </StaticRouter>,
    );
    expect(html).not.toContain("Xem thêm");
    expect(html).not.toContain("hidden lg:block");
    expect((html.match(/<li/g) ?? []).length).toBe(3);
  });

  it("không có khoản nào → một dòng trống", () => {
    const html = upcoming({ ...state, rules: [] } as unknown as UserState, null);
    expect(html).toContain("Chưa có khoản nào sắp tới.");
    expect(html).not.toContain("<li");
  });
});

function line(c: MonthCompare | null) {
  return renderToStaticMarkup(
    <StaticRouter location="/home">
      <MonthCompareLine c={c} />
    </StaticRouter>,
  );
}

const base: MonthCompare = {
  category: "giai_tri",
  label: "Giải trí",
  current: 420_000,
  previous: 1_000_000,
  pct: -58,
  mode: "full",
  currentLabel: "tháng 10",
  previousLabel: "tháng 9",
};

describe("Dòng so với tháng trước", () => {
  it("chi ít hơn: khen, chữ xanh, dẫn tới /month", () => {
    const html = line(base);
    expect(html).toContain("Giải trí tháng 10 giảm 58% so với tháng 9.");
    expect(html).toContain("text-mint-text");
    expect(html).toContain('href="/month"');
  });

  it("chi nhiều hơn: chỉ nói, không đỏ", () => {
    const html = line({ ...base, pct: 55, current: 1_550_000 });
    expect(html).toContain("Giải trí tháng 10 tăng 55% so với tháng 9.");
    expect(html).not.toContain("text-mint-text");
    expect(html).not.toMatch(/red|coral|danger/);
  });

  it("không có gì để so vẫn giữ lối vào Nhìn lại tháng", () => {
    const html = line(null);
    expect(html).toContain("Nhìn lại tháng");
    expect(html).toContain('href="/month"');
  });
});
