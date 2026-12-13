import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { restockWeekly, ruleSegments, ruleText } from "../../src/lib/ruleSentence";
import type { Fund, InternalAdvance, Rule } from "../../src/lib/types";
import ProposalCard from "../../src/components/rules/ProposalCard";
import FundCard from "../../src/components/funds/FundCard";
import RuleSentence from "../../src/components/rules/RuleSentence";

const fund = (id: string, name: string, balance = 0): Fund => ({
  id,
  name,
  emoji: "",
  type: "spending",
  balance,
  interest_on: false,
  categories: [],
  ai_locked: false,
});

const FUNDS = [
  fund("chi_tieu", "Quỹ Chi tiêu"),
  fund("du_phong", "Quỹ Dự phòng"),
  fund("da_lat", "Quỹ Đà Lạt"),
  fund("sinh_loi", "Quỹ Sinh lời"),
  fund("nha", "Quỹ Nhà & Hóa đơn"),
  fund("do_dung", "Quỹ Đồ dùng cá nhân", 0),
];

const ADVANCES: InternalAdvance[] = [
  {
    id: "a2",
    from_fund: "da_lat",
    amount: 300_000,
    repaid: 0,
    repay_by: "2026-12-30",
    reason: "",
  },
  {
    id: "a1",
    from_fund: "nha",
    amount: 800_000,
    repaid: 0,
    repay_by: "2026-12-19",
    reason: "",
  },
  {
    id: "a0",
    from_fund: "nha",
    amount: 100_000,
    repaid: 100_000,
    repay_by: "2026-12-01",
    reason: "",
  },
];

// design.md §6 — mỗi loại một câu, kèm các phần sửa được.
const CASES: { rule: Rule; text: string; fields: string[] }[] = [
  {
    rule: {
      type: "on_income_split",
      min_income: 500_000,
      allocations: { chi_tieu: 0.6, du_phong: 0.2, da_lat: 0.2 },
    },
    text: "Tiền về từ 500k: chia 60% Chi tiêu, 20% Dự phòng, 20% Đà Lạt",
    fields: ["min_income", "allocations.chi_tieu", "allocations.du_phong", "allocations.da_lat"],
  },
  {
    rule: { type: "daily_allowance", from_fund: "chi_tieu", amount: 150_000 },
    text: "Mỗi sáng chuyển 150k từ Chi tiêu về ví",
    fields: ["amount"],
  },
  {
    rule: {
      type: "sweep_leftover",
      to_fund: "sinh_loi",
      period: "daily",
      keep_in_wallet: 20_000,
    },
    text: "Cuối ngày, cất tiền thừa ví (chừa 20k) vào Sinh lời",
    fields: ["period"],
  },
  {
    rule: {
      type: "bill_reserve",
      fund_id: "nha",
      name: "Tiền trọ",
      amount: 2_000_000,
      day_of_month: 5,
      remind_days_before: 3,
    },
    text: "Giữ 2tr tiền trọ trước ngày 5 · nhắc trước 3 ngày",
    fields: ["amount", "day_of_month", "remind_days_before"],
  },
  {
    rule: {
      type: "goal_contribution",
      fund_id: "da_lat",
      amount: 200_000,
      period: "weekly",
    },
    text: "Mỗi tuần góp 200k vào Đà Lạt",
    fields: ["period", "amount"],
  },
  {
    rule: {
      type: "restock_reserve",
      fund_id: "do_dung",
      name: "Đồ dùng ở Watsons",
      expected_amount: 513_000,
      next_date: "2026-11-07",
      interval_days: 31,
      remind_days_before: 5,
    },
    text: "Đồ dùng ở Watsons (~31 ngày · ~7/11 · ~513k): góp 130k/tuần, nhắc trước 5 ngày",
    fields: ["interval_days", "next_date", "expected_amount", "remind_days_before"],
  },
  {
    rule: {
      type: "wallet_float",
      target: 200_000,
      top_up_from: "chi_tieu",
      instant_topup: true,
    },
    text: "Giữ sẵn 200k trong ví · trừ xong nạp lại từ đúng Quỹ",
    fields: ["target"],
  },
  {
    rule: { type: "repay_first" },
    text: "Ưu tiên hoàn Quỹ Nhà & Hóa đơn (còn 800k · hạn 19/12)",
    fields: [],
  },
  {
    rule: { type: "sweep_surplus", to_fund: "du_phong", min_income: 5_000_000 },
    text: "Tiền về từ 5tr: gom phần dư Quỹ chi tiêu vào Dự phòng",
    fields: ["min_income"],
  },
];

// 7/11 cách 7/10 đúng 31 ngày → floor(31/7) = 4 tuần → 513k / 4 = 128.250đ (hiển thị ~130k).
const CTX = { funds: FUNDS, advances: ADVANCES, today: "2026-10-07" };

describe("RuleSentence (design.md §6)", () => {
  it("có đủ 9 loại quy tắc", () => {
    expect(new Set(CASES.map((c) => c.rule.type)).size).toBe(9);
  });

  it("cất tiền thừa theo tháng", () => {
    const monthly: Rule = { type: "sweep_leftover", to_fund: "du_phong", period: "monthly", keep_in_wallet: 0 };
    expect(ruleText(monthly, CTX)).toMatch(/^Cuối tháng, cất tiền thừa/);
  });

  for (const c of CASES) {
    it(`${c.rule.type}: câu dễ hiểu + phần sửa được`, () => {
      expect(ruleText(c.rule, CTX)).toBe(c.text);
      const fields = ruleSegments(c.rule, CTX)
        .filter((s) => s.field)
        .map((s) => s.field);
      expect(fields).toEqual(c.fields);

      const html = renderToStaticMarkup(
        <RuleSentence rule={c.rule} {...CTX} onEdit={() => undefined} />,
      );
      expect(html.match(/<button/g)?.length ?? 0).toBe(c.fields.length);
      for (const f of c.fields) expect(html).toContain(`data-field="${f}"`);
    });
  }

  it("không có onEdit thì không hiện nút sửa", () => {
    const html = renderToStaticMarkup(<RuleSentence rule={CASES[0].rule} funds={FUNDS} />);
    expect(html).not.toContain("<button");
    expect(html).toContain("<strong");
  });

  it("onEdit nhận đúng field và rule", () => {
    const calls: [string, Rule][] = [];
    const rule = CASES[3].rule;
    const el = RuleSentence({ rule, onEdit: (f, r) => calls.push([f, r]) });
    // Duyệt cây React (không cần DOM): tìm nút day_of_month rồi gọi onClick.
    const find = (node: unknown): { props: Record<string, unknown> } | null => {
      if (!node || typeof node !== "object") return null;
      if (Array.isArray(node)) {
        for (const item of node) {
          const hit = find(item);
          if (hit) return hit;
        }
        return null;
      }
      const n = node as { type?: unknown; props?: Record<string, unknown> };
      if (n.props?.["data-field"] === "day_of_month") return n as { props: Record<string, unknown> };
      if (typeof n.type === "function") return find((n.type as (p: unknown) => unknown)(n.props));
      return find(n.props?.children);
    };
    const btn = find(el)!;
    (btn.props.onClick as () => void)();
    expect(calls).toEqual([["day_of_month", rule]]);
  });

  it("các biến thể: tối thiểu 0, theo tuần/tháng, hết hạn, đã để dành đủ, không có khoản ứng", () => {
    expect(
      ruleText(
        {
          type: "on_income_split",
          min_income: 0,
          allocations: { du_phong: 0.1 },
        },
        CTX,
      ),
    ).toBe("Tiền về bất kể số: chia 10% Dự phòng");
    expect(
      ruleText(
        {
          type: "on_income_split",
          min_income: 0,
          allocations: { du_phong: 0.1 },
          fill_to: { chi_tieu: 1_000_000 },
        },
        CTX,
      ),
    ).toBe("Tiền về bất kể số: bù Chi tiêu đủ 1tr · chia 10% Dự phòng");
    expect(
      ruleText(
        {
          type: "daily_allowance",
          from_fund: "chi_tieu",
          amount: 100_000,
          expires_on: "2026-12-20",
        },
        CTX,
      ),
    ).toBe("Mỗi sáng chuyển 100k từ Chi tiêu về ví (đến hết 20/12)");
    expect(
      ruleText(
        {
          type: "sweep_leftover",
          to_fund: "sinh_loi",
          period: "weekly",
          keep_in_wallet: 0,
        },
        CTX,
      ),
    ).toBe("Cuối tuần, cất tiền thừa ví (chừa 0đ) vào Sinh lời");
    expect(
      ruleText(
        {
          type: "goal_contribution",
          fund_id: "da_lat",
          amount: 1_500_000,
          period: "monthly",
        },
        CTX,
      ),
    ).toBe("Mỗi tháng góp 1,5tr vào Đà Lạt");
    const none = { ...CASES[5].rule, expected_amount: 0 } as Rule;
    expect(ruleText(none, CTX)).toContain("~0đ): đã đủ, nhắc trước 5 ngày");
    expect(ruleText({ type: "repay_first" })).toBe(
      "Có tiền về, ưu tiên hoàn Quỹ đã mượn trước",
    );
  });

  it("restock_reserve khớp backend weekly_saving_for (floor tuần, không trừ số dư Quỹ)", () => {
    const rule = CASES[5].rule as Extract<Rule, { type: "restock_reserve" }>;
    expect(restockWeekly(rule, CTX)).toBe(128_250);
    // Số dư Quỹ không ảnh hưởng
    const rich = {
      ...CTX,
      funds: [fund("do_dung", "Quỹ Đồ dùng cá nhân", 600_000)],
    };
    expect(restockWeekly(rule, rich)).toBe(128_250);
    // 26 ngày → floor(26/7) = 3 tuần; dưới 7 ngày → tối thiểu 1 tuần
    expect(restockWeekly(rule, { ...CTX, today: "2026-10-12" })).toBe(171_000);
    expect(restockWeekly(rule, { ...CTX, today: "2026-11-05" })).toBe(513_000);
    // Làm tròn lên tới đồng
    expect(restockWeekly({ ...rule, expected_amount: 100_001 }, { today: "2026-10-24" })).toBe(
      50_001,
    );
  });

  it("tên hoá đơn viết thường chữ cái đầu khi nằm giữa câu", () => {
    const rule = CASES[3].rule as Extract<Rule, { type: "bill_reserve" }>;
    expect(ruleText(rule, CTX)).toBe(
      "Giữ 2tr tiền trọ trước ngày 5 · nhắc trước 3 ngày",
    );
    expect(ruleText({ ...rule, name: "Tiền Điện" }, CTX)).toContain("2tr tiền Điện");
  });

  it("nút sửa có aria-label đọc được", () => {
    const labels = (rule: Rule) =>
      ruleSegments(rule, CTX)
        .filter((s) => s.field)
        .map((s) => s.label ?? `Sửa ${s.text}`);
    expect(labels(CASES[0].rule)).toEqual([
      "Sửa 500 nghìn đồng",
      "Sửa tỉ lệ 60% vào Quỹ Chi tiêu",
      "Sửa tỉ lệ 20% vào Quỹ Dự phòng",
      "Sửa tỉ lệ 20% vào Quỹ Đà Lạt",
    ]);
    expect(labels(CASES[1].rule)).toEqual(["Sửa 150 nghìn đồng"]);
    expect(labels(CASES[5].rule)).toEqual([
      "Sửa ~31 ngày",
      "Sửa ngày 7/11",
      "Sửa 513 nghìn đồng",
      "Sửa 5 ngày",
    ]);
    const html = renderToStaticMarkup(
      <RuleSentence rule={CASES[0].rule} {...CTX} onEdit={() => undefined} />,
    );
    expect(html).toContain('aria-label="Sửa tỉ lệ 60% vào Quỹ Chi tiêu"');
    expect(html).toContain("after:-inset-y-3");
  });

  it("ProposalCard truyền today/advances xuống RuleSentence", () => {
    const html = renderToStaticMarkup(
      <ProposalCard
        proposal={
          {
            id: "p1",
            kind: "add_rule",
            status: "pending",
            payload: { rule: CASES[5].rule },
            reason: "",
            if_not: "",
          } as never
        }
        funds={FUNDS}
        today={CTX.today}
      />,
    );
    expect(html).toContain(
      'góp <strong class="tabular font-semibold text-ink">130k</strong>/tuần',
    );
    const rp = renderToStaticMarkup(
      <ProposalCard
        proposal={
          {
            id: "p2",
            kind: "add_rule",
            status: "pending",
            payload: { rule: { type: "repay_first" } },
            reason: "",
            if_not: "",
          } as never
        }
        funds={FUNDS}
        advances={ADVANCES}
      />,
    );
    expect(rp).toContain('<strong class="tabular font-semibold text-ink">800k</strong>');
    expect(rp).toContain("19/12");
  });

  it("FundCard có onClick: tên truy cập của nút chỉ là tên Quỹ, không lồng nút", () => {
    const html = renderToStaticMarkup(
      <FundCard
        fund={fund("nha", "Quỹ Nhà & Hóa đơn", 1_000_000)}
        rule={CASES[3].rule}
        funds={FUNDS}
        onClick={() => undefined}
      />,
    );
    expect(html.startsWith("<article")).toBe(true);
    expect(html).toContain("after:inset-0");
    expect(html).toMatch(/<button[^>]*>Quỹ Nhà &amp; Hóa đơn<\/button>/);
    const plain = renderToStaticMarkup(<FundCard fund={fund("nha", "Quỹ Nhà", 0)} />);
    expect(plain).not.toContain("<button");
  });
});
