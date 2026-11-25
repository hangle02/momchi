import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import type { Fund, Proposal } from "../../src/lib/types";
import { StartOnboarding } from "../../src/components/funds/FundGrid";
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
    expect(html).toContain("Vì sao");
    expect(html).toContain("Nếu không làm");
    expect(html).toContain('href="/actions"');
    expect(html).toContain("Xem tất cả (5)");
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
    expect(render([])).toContain("Không có Lời dặn nào đang chờ");
  });
});

describe("Chưa duyệt kế hoạch", () => {
  it("dẫn về /insights", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/home">
        <StartOnboarding />
      </StaticRouter>,
    );
    expect(html).toContain('href="/insights"');
  });
});
