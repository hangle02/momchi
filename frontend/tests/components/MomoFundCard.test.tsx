import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import { coverThemeFor, sortFundsList } from "../../src/lib/fundCovers";
import type { Fund, FundStatus, InternalAdvance, Rule } from "../../src/lib/types";
import FundsDonut from "../../src/components/funds/FundsDonut";
import MomoFundCard from "../../src/components/funds/MomoFundCard";

const foodFund: Fund = {
  id: "an-uong",
  name: "Quỹ Ăn uống",
  emoji: "🍜",
  type: "spending",
  balance: 420_000,
  interest_on: false,
  categories: ["an_uong"],
  ai_locked: false,
};

const lockedBillsFund: Fund = {
  id: "nha",
  name: "Quỹ Nhà & Hóa đơn",
  emoji: "🏠",
  type: "bills",
  balance: 2_000_000,
  interest_on: false,
  categories: ["nha_o"],
  ai_locked: true,
};

const rule: Rule = {
  type: "daily_allowance",
  from_fund: "an-uong",
  amount: 120_000,
};

const advances: InternalAdvance[] = [
  {
    id: "adv-1",
    from_fund: "an-uong",
    amount: 300_000,
    repaid: 100_000,
    repay_by: "2026-11-10",
    reason: "sửa xe",
  },
];

describe("MomoFundCard", () => {
  it("hiển thị tên Quỹ, số dư, StatusBadge, Đổi hình và khoản ứng mở", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/funds">
        <MomoFundCard
          fund={foodFund}
          status="ok"
          rule={rule}
          funds={[foodFund, lockedBillsFund]}
          advances={advances}
          today="2026-11-02"
          pickerOpen={false}
          onTogglePicker={() => {}}
          onSelectCover={() => {}}
        />
      </StaticRouter>,
    );
    expect(html).toContain("Quỹ Ăn uống");
    expect(html).toContain("420.000 đ");
    expect(html).toContain("Ổn");
    expect(html).not.toContain("Chủ quỹ");
    expect(html).toContain("Đổi hình");
    expect(html).toContain("Đang cho ứng (sửa xe)");
    expect(html).toContain('href="/funds/an-uong"');
  });

  it("hiện Chủ quỹ khi chưa có status, bộ chọn hình khi pickerOpen = true và Khóa khi ai_locked", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/funds">
        <MomoFundCard
          fund={lockedBillsFund}
          status={null}
          funds={[foodFund, lockedBillsFund]}
          advances={[]}
          today="2026-11-02"
          customCovers={{ nha: "reward" }}
          pickerOpen={true}
          onTogglePicker={() => {}}
          onSelectCover={() => {}}
        />
      </StaticRouter>,
    );
    expect(html).toContain("Khóa");
    expect(html).toContain("Chủ quỹ");
    expect(html).toContain("Chọn hình nền cho Quỹ Nhà &amp; Hóa đơn");
    expect(html).toContain("Tiền thưởng");
  });
});

describe("MomoFundCard Quỹ Dự phòng (gộp Sinh lời)", () => {
  const buffer: Fund = {
    id: "du-phong",
    name: "Quỹ Dự phòng",
    emoji: "",
    type: "buffer",
    balance: 7_200_000,
    target: 6_000_000,
    interest_on: true,
    categories: [],
    ai_locked: false,
  };
  const render = (fund: Fund) =>
    renderToStaticMarkup(
      <StaticRouter location="/funds">
        <MomoFundCard
          fund={fund}
          status="ok"
          funds={[fund]}
          advances={[]}
          today="2026-11-02"
          pickerOpen={false}
          onTogglePicker={() => {}}
          onSelectCover={() => {}}
        />
      </StaticRouter>,
    );

  it("vượt mức thì nói phần dư vẫn sinh lời, rút lúc nào cũng được", () => {
    expect(render(buffer)).toContain("Đủ mức dự phòng 6tr · phần dư 1,2tr vẫn sinh lời, rút lúc nào cũng được");
  });

  it("chưa vượt mức thì không có dòng phần dư", () => {
    expect(render({ ...buffer, balance: 5_000_000 })).not.toContain("phần dư");
  });
});

describe("fundCovers helpers", () => {
  it("chọn đúng cover mặc định hoặc cover tùy chỉnh", () => {
    expect(coverThemeFor(foodFund).id).toBe("food");
    expect(coverThemeFor(foodFund, { "an-uong": "saving" }).id).toBe("saving");
  });

  it("sắp xếp Quỹ theo số dư hoặc mức cần để ý", () => {
    const statuses: Record<string, FundStatus> = {
      "an-uong": "tight",
      nha: "ok",
    };
    const byBalance = sortFundsList([foodFund, lockedBillsFund], "balance_desc", (f) => statuses[f.id]);
    expect(byBalance.map((f) => f.id)).toEqual(["nha", "an-uong"]);

    const byAttention = sortFundsList(
      [lockedBillsFund, foodFund],
      "attention_first",
      (f) => statuses[f.id],
    );
    expect(byAttention.map((f) => f.id)).toEqual(["an-uong", "nha"]);
  });
});

describe("FundsDonut", () => {
  it("hiển thị biểu đồ vòng tròn, tổng tiền và chú thích phần trăm từng Quỹ", () => {
    const html = renderToStaticMarkup(
      <FundsDonut
        total={2_420_000}
        funds={[foodFund, lockedBillsFund]}
        shares={[
          { id: "nha", name: "Quỹ Nhà & Hóa đơn", amount: 2_000_000, pct: 83 },
          { id: "an-uong", name: "Quỹ Ăn uống", amount: 420_000, pct: 17 },
        ]}
      />,
    );
    expect(html).toContain('role="img"');
    expect(html).toContain("Tổng cộng");
    expect(html).toContain("2,4tr");
    expect(html).toContain("83%");
    expect(html).toContain("17%");
    expect(html).toContain("Quỹ Nhà &amp; Hóa đơn");
  });
});
