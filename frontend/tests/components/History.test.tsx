import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { HistoryList } from "../../src/pages/History";
import { groupByDay } from "../../src/lib/history";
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

const funds = [{ id: "an-uong", name: "Quỹ Ăn uống" }];

function html(txs: Transaction[]) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <HistoryList days={groupByDay(txs)} funds={funds} />
    </MemoryRouter>,
  );
}

describe("HistoryList", () => {
  const out = html([
    tx("a", "2026-11-02", { merchant: "Grab", raw_desc: "GrabFood - đơn", amount: 85_000, fund_id: "an-uong", channel: "linked" }),
    tx("b", "2026-11-02", { merchant: "Cà phê", channel: "cash", amount: 30_000 }),
    tx("c", "2026-11-02", { merchant: "Netflix", is_recurring: true, category: "dang_ky" }),
    tx("d", "2026-11-01", { merchant: "Mẹ", direction: "in", amount: 4_500_000, category: "thu_nhap" }),
  ]);

  it("có tiêu đề ngày", () => {
    expect(out).toContain("Thứ 2, 2/11");
    expect(out).toContain("Chủ nhật, 1/11");
  });
  it("có nhãn Tiền mặt, Định kỳ, tên Quỹ", () => {
    expect(out).toContain("Tiền mặt");
    expect(out).toContain("Định kỳ");
    expect(out).toContain("Quỹ Ăn uống");
    expect(out).toContain("GrabFood");
  });
  it("hiện số tiền, chi có dấu trừ, thu có dấu cộng", () => {
    expect(out).toContain("85.000");
    expect(out).toContain("4.500.000");
    expect(out).toContain("-");
    expect(out).toContain("+");
  });
  it("dòng có Quỹ là liên kết tới chi tiết Quỹ", () => {
    expect(out).toContain('href="/funds/an-uong"');
    expect(out.match(/href="\/funds\//g)).toHaveLength(1);
  });
});

import { BarChart, BreakdownList, Delta } from "../../src/components/history/FlowStats";

describe("FlowStats", () => {
  it("chi tăng là màu lưu ý, chi giảm là màu an tâm, thu thì ngược lại", () => {
    expect(renderToStaticMarkup(<Delta delta={15_000} dir="out" />)).toContain("text-coral-text");
    expect(renderToStaticMarkup(<Delta delta={-15_000} dir="out" />)).toContain("text-mint-text");
    expect(renderToStaticMarkup(<Delta delta={15_000} dir="in" />)).toContain("text-mint-text");
    expect(renderToStaticMarkup(<Delta delta={0} dir="out" />)).toContain("Không đổi");
  });

  it("biểu đồ đánh dấu tháng đang chọn và ghi Nay", () => {
    const out = renderToStaticMarkup(
      <BarChart
        bars={[
          { month: "2026-10", total: 700_000, samePeriod: 200_000, isCurrent: false },
          { month: "2026-11", total: 120_000, samePeriod: 120_000, isCurrent: true },
        ]}
        picked="2026-11"
        dir="out"
        onPick={() => {}}
      />,
    );
    expect(out).toContain(">Nay<");
    expect(out).toContain("T10");
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it("danh sách theo Quỹ ghi tên Quỹ và Chưa gắn Quỹ", () => {
    const out = renderToStaticMarkup(
      <BreakdownList
        rows={[
          { key: "an-uong", amount: 80_000, delta: -120_000 },
          { key: "none", amount: 40_000, delta: 40_000 },
        ]}
        by="fund"
        dir="out"
        funds={[{ id: "an-uong", name: "Quỹ Ăn uống", type: "spending", categories: ["an_uong"] }]}
        onPick={() => {}}
      />,
    );
    expect(out).toContain("Quỹ Ăn uống");
    expect(out).toContain("Chưa gắn Quỹ");
  });
});
