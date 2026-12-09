import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import type { Fund, Proposal, Rule } from "../../src/lib/types";
import FundGrid, { StartOnboarding, needsAttention, pickFunds } from "../../src/components/funds/FundGrid";
import HomeProposals from "../../src/components/home/HomeProposals";

const doDung: Fund = {
  id: "do-dung",
  name: "Quỹ Đồ dùng cá nhân",
  emoji: "🧴",
  type: "spending",
  balance: 136_000,
  interest_on: false,
  categories: ["cham_soc_ca_nhan"],
  ai_locked: false,
};

const restock: Proposal = {
  id: "p-restock-do-dung-20261107",
  kind: "restock_reminder",
  payload: {
    merchant: "Watsons",
    expected_date: "2026-11-07",
    expected_amount: 513_000,
    sale: { date: "2026-11-11", name: "Sale 11.11" },
    fund_id: "do-dung",
    fund_balance: 136_000,
  },
  reason: "Đồ dùng ở Watsons của bạn chắc sắp hết rồi.",
  if_not: "Nếu chưa cần mua, Momchi để yên.",
  status: "pending",
};

function render(proposals: Proposal[], total = proposals.length) {
  return renderToStaticMarkup(
    <StaticRouter location="/home">
      <HomeProposals
        user="vanphong"
        proposals={proposals}
        total={total}
        funds={[doDung]}
        advances={[]}
        today="2026-11-02"
        onDecided={() => {}}
      />
    </StaticRouter>,
  );
}

describe("Lời dặn trên Tổng quan", () => {
  it("nhắc đồ dùng: ngày dự kiến, đã để dành, ngày sale + 3 phần", () => {
    const html = render([restock], 5);
    expect(html).toContain("Đồ dùng ở Watsons sắp hết");
    expect(html).toContain("7/11");
    expect(html).toContain("còn 5 ngày");
    expect(html).toContain("Sale gần nhất");
    expect(html).toContain("11/11");
    // Giải thích nằm sau nút "Chi tiết", mặc định đóng.
    expect(html).toContain("Chi tiết");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Vì sao");
    expect(html).not.toContain("Nếu không làm");
    expect(html).not.toContain("Đồ dùng ở Watsons của bạn chắc sắp hết rồi.");
    expect(html).toContain('href="/actions"');
    expect(html).toContain("Xem tất cả (5)");
  });

  it("vẫn giữ tiêu đề, dữ kiện chính và nút Duyệt / Bỏ qua", () => {
    const html = render([restock]);
    expect(html).toContain("Đồ dùng ở Watsons sắp hết");
    expect(html).toContain("Dự kiến hết");
    expect(html).toContain("Duyệt");
    expect(html).toContain("Bỏ qua");
  });

  it("routing_confirm thành thẻ hỏi 1 chạm + Lần sau … cũng vậy", () => {
    const html = render([
      {
        id: "p-x-confirm",
        kind: "routing_confirm",
        payload: {
          tx_id: "x",
          raw_desc: "GrabMart - đơn tạp hóa",
          amount: 156_000,
          candidates: ["do-dung"],
          charged_fund: "do-dung",
          remember_match: "grabmart",
        },
        reason: "Đơn GrabMart 156k tính vào Quỹ nào nhỉ?",
        if_not: "",
        status: "pending",
      },
    ]);
    expect(html).toContain("Đơn GrabMart 156k tính vào Quỹ nào nhỉ?");
    expect(html).toContain("Lần sau GrabMart cũng vậy");
    expect(html).toContain("Đồ dùng cá nhân");
  });

  it("không có Lời dặn → câu an tâm", () => {
    expect(render([])).toContain("Không có việc nào cần bạn duyệt");
  });
});

describe("Chưa duyệt kế hoạch", () => {
  it("dẫn về /plan", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/home">
        <StartOnboarding />
      </StaticRouter>,
    );
    expect(html).toContain('href="/plan"');
    expect(html).toContain("Lập kế hoạch Quỹ");
  });
});

describe("Quỹ trên Tổng quan", () => {
  const rules = [
    { type: "restock_reserve", fund_id: "do-dung", name: "Đồ dùng cá nhân (Watsons)", expected_amount: 513_000, next_date: "2026-11-07", interval_days: 31, remind_days_before: 5 },
  ] as unknown as Rule[];
  const funds: Fund[] = Array.from({ length: 6 }, (_, i) => ({
    ...doDung,
    id: i === 0 ? "do-dung" : `q${i}`,
    name: `Quỹ số ${i + 1}`,
  }));
  const grid = (props: { limit?: number; hideRule?: boolean }) =>
    renderToStaticMarkup(
      <StaticRouter location="/home">
        <FundGrid funds={funds} rules={rules} advances={[]} coverage={{}} today="2026-11-02" {...props} />
      </StaticRouter>,
    );

  it("hideRule ẩn câu quy tắc, trang Quỹ (mặc định) vẫn hiện", () => {
    expect(grid({})).toContain("Watsons");
    const html = grid({ hideRule: true });
    expect(html).not.toContain("Watsons");
    expect(html).toContain("Quỹ số 1");
  });

  it("limit chỉ hiện 4 Quỹ đầu", () => {
    const html = grid({ limit: 4, hideRule: true });
    expect(html).toContain("Quỹ số 4");
    expect(html).not.toContain("Quỹ số 5");
  });

  it("limit vẫn hiện Quỹ đang cho ứng hoặc thiếu tiền dù nằm sau, theo thứ tự kế hoạch", () => {
    const adv = { id: "adv-1", from_fund: "q5", amount: 500_000, repaid: 100_000, repay_by: "2026-11-20", reason: "Sửa xe" };
    const shown = pickFunds(funds, [adv], { q4: 0.5, q1: 1.2 }, 4).map((f) => f.name);
    expect(shown).toEqual(["Quỹ số 1", "Quỹ số 2", "Quỹ số 5", "Quỹ số 6"]);
    const html = renderToStaticMarkup(
      <StaticRouter location="/home">
        <FundGrid funds={funds} rules={rules} advances={[adv]} coverage={{}} today="2026-11-02" limit={4} hideRule />
      </StaticRouter>,
    );
    expect(html).toContain("Quỹ số 6");
    expect(html).not.toContain("Quỹ số 5");
    expect(html).toContain("Đang cho ứng");
  });

  it("đã hoàn đủ hoặc Sinh lời thì không giữ chỗ", () => {
    const paid = { id: "adv-2", from_fund: "q5", amount: 500_000, repaid: 500_000, repay_by: "2026-11-20", reason: "x" };
    const saving = funds.map((f) => (f.id === "q4" ? { ...f, type: "saving" as const } : f));
    expect(pickFunds(saving, [paid], { q4: 0.1 }, 4).map((f) => f.id)).toEqual(["do-dung", "q1", "q2", "q3"]);
    expect(needsAttention(saving[4], [paid], { q4: 0.1 })).toBe(false);
  });
});

describe("Câu kết quả thẻ hỏi Quỹ", () => {
  it("trang cha giữ câu: hết Lời dặn chờ vẫn hiện câu kết quả", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/home">
        <HomeProposals
          user="vanphong"
          proposals={[]}
          total={0}
          funds={[doDung]}
          advances={[]}
          today="2026-11-02"
          onDecided={() => {}}
          note="Momchi đã tính 85k vào Quỹ Ăn uống. Lần sau GrabMart cũng tính vào đây."
          onNote={() => {}}
        />
      </StaticRouter>,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Lần sau GrabMart cũng tính vào đây");
  });
});
