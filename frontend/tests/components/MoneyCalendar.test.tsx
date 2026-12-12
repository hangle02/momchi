import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Analysis, Fund, Proposal, Rule, UserState } from "../../src/lib/types";
import MoneyCalendar, {
  EventAmount,
  EventMark,
  axisDays,
  calendarGridDays,
  eventGlyph,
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
    const html = renderToStaticMarkup(
      <MoneyCalendar state={state} analysis={analysis} proposals={[restock]} initialDetailOpen />,
    );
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
    const html = renderToStaticMarkup(<MoneyCalendar state={state} analysis={manyAnalysis} initialDetailOpen />);
    expect(html).toContain("Chưa chắc");
    expect(html).toContain("Xem thêm");
  });

  it("mặc định: lịch tháng hiện sẵn, danh sách khoản trong tháng gập sau nút Xem chi tiết", () => {
    const html = renderToStaticMarkup(<MoneyCalendar state={state} analysis={analysis} proposals={[restock]} />);
    expect(html).toContain("Tháng 11/2026");
    expect(html).toContain("T2");
    expect(html).toMatch(/Xem chi tiết \(\d+ khoản\)/);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Xem lịch tháng");
  });

  it("mở chi tiết thì có danh sách và nút Ẩn chi tiết", () => {
    const html = renderToStaticMarkup(
      <MoneyCalendar state={state} analysis={analysis} proposals={[restock]} initialDetailOpen />,
    );
    expect(html).toContain("Ẩn chi tiết");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("Cty TNHH ABC");
  });

  it("số tiền ước lượng viết \"+ ~600k\" / \"- ~513k\", không còn \"~+\"", () => {
    const maybe = { date: "2026-11-04", kind: "income", name: "Việc làm thêm", amount: 600_000, fundId: null, certain: false } as const;
    const sure = { ...maybe, certain: true };
    const restockEv = { date: "2026-11-07", kind: "restock", name: "Watsons", amount: 513_000, fundId: "do-dung" } as const;
    const bill = { date: "2026-11-06", kind: "bill", name: "Tiền nhà", amount: 4_500_000, fundId: "nha" } as const;
    const text = (e: Parameters<typeof EventAmount>[0]["e"]) =>
      renderToStaticMarkup(<EventAmount e={e} />);
    expect(text(maybe)).toContain("+ ~600k");
    expect(text(sure)).toContain("+600k");
    expect(text(restockEv)).toContain("- ~513k");
    expect(text(bill)).toContain("-4,5tr");
    const html = renderToStaticMarkup(
      <MoneyCalendar
        state={state}
        analysis={{ ...analysis, upcoming_income: [{ date: "2026-11-05", amount: 600_000, certainty: 0.5, source: "Làm thêm" }] } as Analysis}
        proposals={[restock]}
        initialDetailOpen
      />,
    );
    expect(html).not.toContain("~+");
    expect(html).toContain("+ ~600k");
  });

  it("biểu tượng theo loại: hóa đơn bill, lương money-bag, thu nhập thêm bolt, đồ dùng bag", () => {
    const base = { date: "2026-11-04", name: "x", amount: 1, fundId: "nha" };
    expect(eventGlyph({ ...base, kind: "bill" })).toBe("bill");
    expect(eventGlyph({ ...base, kind: "income", certain: true })).toBe("money-bag");
    expect(eventGlyph({ ...base, kind: "income", certain: false })).toBe("bolt");
    expect(eventGlyph({ ...base, kind: "restock" })).toBe("bag");
    expect(eventGlyph({ ...base, kind: "sale", amount: null })).toBeNull();
    const html = renderToStaticMarkup(<EventMark e={{ ...base, kind: "bill" }} funds={[nha]} />);
    expect(html).toContain('aria-hidden="true"');
  });
});

describe("khoản dự định (chat ghi giúp)", () => {
  const planned = [
    { id: "plan-1", date: "2026-11-03", title: "Mua dầu gội", amount: 300_000, category: null, created: "2026-11-02", status: "planned" },
    { id: "plan-2", date: "2026-11-04", title: "Đi siêu thị", amount: null, category: null, created: "2026-11-02", status: "planned" },
    { id: "plan-3", date: "2026-11-04", title: "Đã xóa", amount: 1000, category: null, created: "2026-11-02", status: "cancelled" },
    { id: "plan-4", date: "2026-12-30", title: "Ngoài cửa sổ", amount: 1000, category: null, created: "2026-11-02", status: "planned" },
  ];
  const withPlans = { ...state, planned } as unknown as UserState;

  it("hiện khoản dự định trong cửa sổ, bỏ khoản đã xóa và khoản ngoài cửa sổ", () => {
    const ev = moneyEvents(withPlans, analysis).filter((e) => e.kind === "planned");
    expect(ev.map((e) => [e.date, e.name, e.amount, e.plannedId])).toEqual([
      ["2026-11-03", "Mua dầu gội", 300_000, "plan-1"],
      ["2026-11-04", "Đi siêu thị", null, "plan-2"],
    ]);
    expect(eventGlyph(ev[0])).toBe("calendar");
  });

  it("số tiền dự định hiện kiểu ước lượng; không có số thì ghi Dự định", () => {
    const ev = moneyEvents(withPlans, analysis).filter((e) => e.kind === "planned");
    expect(renderToStaticMarkup(<EventAmount e={ev[0]} />)).toContain("~");
    expect(renderToStaticMarkup(<EventAmount e={ev[1]} />)).toContain("Dự định");
  });

  it("chi tiết có nút xóa khi có onCancelPlanned", () => {
    const html = renderToStaticMarkup(
      <MoneyCalendar state={withPlans} analysis={analysis} initialDetailOpen onCancelPlanned={() => {}} />,
    );
    expect(html).toContain("Xóa dự định Mua dầu gội");
    expect(html).toContain("Dự định của bạn, chưa trừ tiền");
  });
});
