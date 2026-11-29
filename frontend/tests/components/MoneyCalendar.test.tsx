import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Analysis, Fund, Proposal, Rule, UserState } from "../../src/lib/types";
import MoneyCalendar, {
  axisDays,
  calendarGridDays,
  moneyEvents,
  moneyWindow,
  monthsInWindow,
} from "../../src/components/home/MoneyCalendar";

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
const doDung: Fund = { ...nha, id: "do-dung", name: "Quỹ Đồ dùng cá nhân", type: "spending", categories: [] };

const rules: Rule[] = [
  { type: "bill_reserve", fund_id: "nha", name: "California Fitness", amount: 500_000, day_of_month: 1, remind_days_before: 3 },
  { type: "bill_reserve", fund_id: "nha", name: "Tiền nhà", amount: 4_500_000, day_of_month: 6, remind_days_before: 3 },
  { type: "bill_reserve", fund_id: "nha", name: "Tiền điện", amount: 527_000, day_of_month: 12, remind_days_before: 3 },
  {
    type: "restock_reserve",
    fund_id: "do-dung",
    name: "Đồ dùng cá nhân (Watsons)",
    expected_amount: 513_000,
    next_date: "2026-11-07",
    interval_days: 31,
    remind_days_before: 5,
  },
] as Rule[];

const analysis = {
  upcoming_income: [{ date: "2026-11-05", amount: 15_000_000, certainty: 1, source: "Cty TNHH ABC" }],
  rhythms: [],
  spending_by_category: {},
} as unknown as Analysis;

const restock: Proposal = {
  id: "p-restock",
  kind: "restock_reminder",
  payload: { fund_id: "do-dung", sale: { date: "2026-11-11", name: "Sale 11.11" } },
  reason: "",
  if_not: "",
  status: "pending",
};

const state = { today: "2026-11-02", rules, funds: [nha, doDung] } as unknown as UserState;

describe("Lịch tiền tới ngày lương", () => {
  it("cửa sổ: hôm nay tới lần tiền về chắc chắn + 2 ngày", () => {
    expect(moneyWindow("2026-11-02", analysis)).toEqual({
      start: "2026-11-02",
      end: "2026-11-07",
      income: "2026-11-05",
    });
  });

  it("hóa đơn đến hạn, ngày mua đồ dùng (kèm ngày sale), tiền về; bỏ khoản ngoài cửa sổ", () => {
    const ev = moneyEvents(state, analysis, [restock]);
    expect(ev.map((e) => [e.date, e.kind, e.name, e.amount])).toEqual([
      ["2026-11-05", "income", "Cty TNHH ABC", 15_000_000],
      ["2026-11-06", "bill", "Tiền nhà", 4_500_000],
      ["2026-11-07", "restock", "Watsons", 513_000],
    ]);
    expect(ev[0].certain).toBe(true);
    expect(ev[2].note).toBe("sale 11/11");
  });

  it("trục ngày: mỗi ngày một cột khi cửa sổ ngắn", () => {
    const win = moneyWindow("2026-11-02", analysis);
    expect(axisDays(win, moneyEvents(state, analysis))).toHaveLength(6);
  });

  it("hiện tiền về +15tr, hóa đơn và không có emoji", () => {
    const html = renderToStaticMarkup(<MoneyCalendar state={state} analysis={analysis} proposals={[restock]} />);
    expect(html).toContain("Lịch tiền tới ngày lương");
    expect(html).toContain("+");
    expect(html).toContain("15tr");
    expect(html).toContain("Tiền nhà");
    expect(html).toContain("Còn 3 ngày tới 5/11");
    expect(html).toContain("Tháng 11/2026");
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("sinh lưới lịch đủ tuần từ Thứ 2 và danh sách tháng trong cửa sổ", () => {
    const grid = calendarGridDays("2026-11");
    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toBe("2026-10-26");
    expect(monthsInWindow({ start: "2026-11-02", end: "2026-12-02", income: "2026-12-02" })).toEqual([
      "2026-11",
      "2026-12",
    ]);
  });

  it("nhiều hơn 4 sự kiện trong tháng thì thu gọn với nút Xem thêm", () => {
    const manyAnalysis = {
      upcoming_income: [
        { date: "2026-11-03", amount: 250_000, certainty: 0.6, source: "Bán hàng" },
        { date: "2026-11-07", amount: 250_000, certainty: 0.6, source: "Bán hàng" },
        { date: "2026-11-11", amount: 250_000, certainty: 0.6, source: "Bán hàng" },
        { date: "2026-11-15", amount: 250_000, certainty: 0.6, source: "Bán hàng" },
        { date: "2026-11-16", amount: 1_900_000, certainty: 0.6, source: "Dự án" },
        { date: "2026-12-02", amount: 8_000_000, certainty: 1, source: "Lương" },
      ],
      rhythms: [],
      spending_by_category: {},
    } as unknown as Analysis;
    const html = renderToStaticMarkup(<MoneyCalendar state={state} analysis={manyAnalysis} />);
    expect(html).toContain("Chưa chắc");
    expect(html).toContain("Xem thêm");
  });

  it("bản gọn (Tổng quan): có danh sách khoản sắp tới, không có lưới tháng, nút Xem lịch tháng đang đóng", () => {
    const html = renderToStaticMarkup(
      <MoneyCalendar state={state} analysis={analysis} proposals={[restock]} compact />,
    );
    expect(html).toContain("Còn 3 ngày tới 5/11");
    expect(html).toContain("Cty TNHH ABC");
    expect(html).toContain("Tiền nhà");
    expect(html).toContain("Watsons");
    expect(html).toContain("Xem lịch tháng");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Tháng 11/2026");
    expect(html).not.toContain("Tháng trước");
    expect(html).not.toContain("T2");
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("bản gọn chỉ liệt kê tối đa 5 khoản", () => {
    const many = {
      upcoming_income: [3, 4, 5, 6, 7, 8, 9].map((d) => ({
        date: `2026-11-0${d}`,
        amount: 100_000,
        certainty: d === 9 ? 1 : 0.6,
        source: `Nguồn ${d}`,
      })),
      rhythms: [],
      spending_by_category: {},
    } as unknown as Analysis;
    const html = renderToStaticMarkup(<MoneyCalendar state={state} analysis={many} compact />);
    expect(html.match(/<li /g)).toHaveLength(5);
  });

  it("không đặt compact thì vẫn là lịch đầy đủ", () => {
    const html = renderToStaticMarkup(<MoneyCalendar state={state} analysis={analysis} />);
    expect(html).toContain("Tháng 11/2026");
    expect(html).not.toContain("Xem lịch tháng");
  });
});
