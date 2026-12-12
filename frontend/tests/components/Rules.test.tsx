import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import { RulesView } from "../../src/pages/Rules";
import type { Fund, Rule, UserState } from "../../src/lib/types";

const fund = (id: string, name: string, type: Fund["type"], locked = false): Fund => ({
  id,
  name,
  emoji: "x",
  type,
  balance: 100_000,
  interest_on: false,
  categories: [],
  ai_locked: locked,
});

const split: Rule = {
  type: "on_income_split",
  min_income: 1_000_000,
  allocations: { "chi-tieu": 0.5, "hoc-phi": 0.2 },
};
const allowance: Rule = { type: "daily_allowance", from_fund: "chi-tieu", amount: 120_000 };
const goal: Rule = { type: "goal_contribution", fund_id: "hoc-phi", amount: 500_000, period: "monthly" };

const base: UserState = {
  user_id: "sinhvien:t",
  today: "2026-11-02",
  funds: [fund("chi-tieu", "Quỹ Chi tiêu", "spending"), fund("hoc-phi", "Quỹ Học phí", "goal", true)],
  wallet_balance: 0,
  rules: [split, allowance, goal],
  advances: [],
  autonomy: {
    paused: false,
    per_action: {},
    default_level: "ask_first",
    max_auto_amount: 300_000,
    snooze_days: 7,
  },
  overrides: [],
  plan_approved: true,
};

const html = (state: UserState) =>
  renderToStaticMarkup(
    <StaticRouter location="/rules">
      <RulesView user="sinhvien" state={state} />
    </StaticRouter>,
  );

describe("Trang Quy tắc", () => {
  it("gom quy tắc theo Quỹ, mỗi Quỹ có link Mở Quỹ", () => {
    const out = html(base);
    expect(out).toContain("Quỹ Chi tiêu");
    expect(out).toContain("Quỹ Học phí");
    expect(out).toContain('href="/funds/chi-tieu"');
    expect(out).toContain('href="/funds/hoc-phi"');
    expect(out).toContain("Mở Quỹ");
    expect(out.indexOf("Quỹ Chi tiêu")).toBeLessThan(out.indexOf('data-rule="daily_allowance"'));
  });

  it("quy tắc chia tiền khi có lương nằm ở thẻ Quy tắc chung, chỉ một lần", () => {
    const out = html(base);
    expect(out).toContain("Quy tắc chung");
    expect(out.match(/data-rule="on_income_split"/g)).toHaveLength(1);
    expect(out.indexOf("Quy tắc chung")).toBeLessThan(out.indexOf('data-rule="on_income_split"'));
  });

  it("có link nhờ Momchi thêm quy tắc tới /chat", () => {
    const out = html(base);
    expect(out).toContain("Nhờ Momchi thêm quy tắc");
    expect(out).toContain('href="/chat"');
  });

  it("Quỹ khóa với Momchi: không có nút sửa, Quỹ thường có", () => {
    const out = html(base);
    const lockedCard = out.slice(out.indexOf("Quỹ Học phí"));
    expect(lockedCard).not.toContain('data-rule="goal_contribution"><button');
    expect(lockedCard).toContain("Khóa với Momchi");
    // Quỹ Chi tiêu (không khóa) có phần gạch chân bấm được.
    const openCard = out.slice(out.indexOf("Quỹ Chi tiêu"), out.indexOf("Quỹ Học phí"));
    expect(openCard).toContain("<button");
  });

  it("chưa có quy tắc nào thì hiện trạng thái trống", () => {
    const out = html({ ...base, rules: [] });
    expect(out).toContain("Chưa có quy tắc nào");
    expect(out).not.toContain("Quy tắc chung");
    expect(out).not.toContain("Mở Quỹ");
  });
});
