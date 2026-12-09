import { describe, expect, it } from "vitest";
import {
  bufferSurplus,
  bufferSurplusLine,
  openAdvances,
  rulesOfFund,
  statusSentence,
} from "../../src/lib/fundView";
import type { Fund, InternalAdvance, Rule } from "../../src/lib/types";

function fund(over: Partial<Fund> = {}): Fund {
  return {
    id: "an-uong",
    name: "Quỹ Ăn uống",
    emoji: "🍜",
    type: "spending",
    balance: 400_000,
    interest_on: false,
    categories: ["an_uong"],
    ai_locked: false,
    ...over,
  };
}

describe("statusSentence (design.md §5, §8)", () => {
  it("theo nhịp chi: Ổn / Cần lưu ý / Cần vun vén", () => {
    const info = { need: 200_000, until: "2026-12-02", basis: "rhythm" as const };
    expect(statusSentence(fund(), 2, info)).toBe("Đủ tiêu đến ngày 2/12 rồi đó.");
    expect(statusSentence(fund({ balance: 160_000 }), 0.8, info)).toContain("Tiêu nhẹ tay");
    const tight = statusSentence(fund({ balance: 50_000 }), 0.25, info);
    expect(tight).toContain("còn thiếu khoảng 150k");
    expect(tight).not.toMatch(/quá mức|nên bỏ/);
  });

  it("hóa đơn, đồ dùng, mục tiêu, Sinh lời", () => {
    expect(
      statusSentence(fund({ type: "bills", balance: 1_000_000 }), 0.5, {
        need: 2_000_000,
        until: null,
        basis: "bills",
      }),
    ).toBe("Còn thiếu 1tr cho các hóa đơn, Momchi giữ dần trước hạn nha.");
    expect(
      statusSentence(fund({ balance: 513_000 }), 1, {
        need: 513_000,
        until: "2026-11-07",
        basis: "restock",
      }),
    ).toBe("Đã để dành đủ cho đợt mua dự kiến ~7/11 rồi.");
    expect(
      statusSentence(fund({ type: "buffer", balance: 250_000 }), 0.25, {
        need: 1_000_000,
        until: null,
        basis: "target",
      }),
    ).toBe("Đã được 25% mục tiêu 1tr.");
    expect(
      statusSentence(fund({ type: "saving", interest_on: true }), 10, {
        need: 0,
        until: null,
        basis: "none",
      }),
    ).toContain("Sinh lời");
  });

  it("Dự phòng đủ mức thì nói mức dự phòng, không nói mục tiêu", () => {
    expect(
      statusSentence(fund({ type: "buffer", balance: 1_200_000, target: 1_000_000 }), 1.2, {
        need: 1_000_000,
        until: null,
        basis: "target",
      }),
    ).toBe("Đã đủ mức dự phòng rồi, yên tâm nha.");
  });
});

describe("bufferSurplus / bufferSurplusLine (Dự phòng gộp Sinh lời)", () => {
  const buffer = (over: Partial<Fund> = {}) =>
    fund({ id: "du-phong", name: "Quỹ Dự phòng", type: "buffer", categories: [], interest_on: true, ...over });

  it("phần vượt mức dự phòng", () => {
    expect(bufferSurplus(buffer({ balance: 7_200_000, target: 6_000_000 }))).toBe(1_200_000);
    expect(bufferSurplusLine(buffer({ balance: 7_200_000, target: 6_000_000 }))).toBe(
      "Đủ mức dự phòng 6tr · phần dư 1,2tr vẫn sinh lời, rút lúc nào cũng được",
    );
  });

  it("chưa đủ mức, đúng bằng mức, hay chưa đặt mức thì không có dòng dư", () => {
    expect(bufferSurplusLine(buffer({ balance: 500_000, target: 1_000_000 }))).toBeNull();
    expect(bufferSurplusLine(buffer({ balance: 1_000_000, target: 1_000_000 }))).toBeNull();
    expect(bufferSurplusLine(buffer({ balance: 1_000_000, target: null }))).toBeNull();
    expect(bufferSurplus(buffer({ balance: 1_000_000 }))).toBe(0);
  });

  it("chỉ Quỹ Dự phòng; không bật Sinh lời thì không hứa lãi", () => {
    expect(bufferSurplus(fund({ type: "goal", balance: 2_000_000, target: 1_000_000 }))).toBe(0);
    expect(bufferSurplus(fund({ type: "saving", balance: 2_000_000, target: 1_000_000 }))).toBe(0);
    expect(bufferSurplusLine(buffer({ balance: 1_500_000, target: 1_000_000, interest_on: false }))).toBe(
      "Đủ mức dự phòng 1tr · phần dư 500k rút lúc nào cũng được",
    );
  });
});

describe("openAdvances", () => {
  const adv = (id: string, over: Partial<InternalAdvance>): InternalAdvance => ({
    id,
    from_fund: "nha",
    amount: 800_000,
    repaid: 0,
    repay_by: "2026-12-19",
    reason: "",
    ...over,
  });

  it("chỉ khoản đang mở của Quỹ, hạn gần trước, đếm ngược", () => {
    const out = openAdvances(
      [
        adv("done", { repaid: 800_000 }),
        adv("later", { repay_by: "2026-12-19", repaid: 200_000 }),
        adv("soon", { repay_by: "2026-11-02" }),
        adv("late", { repay_by: "2026-10-30" }),
        adv("other", { from_fund: "an-uong" }),
      ],
      "nha",
      "2026-11-02",
    );
    expect(out.map((v) => [v.advance.id, v.dueText])).toEqual([
      ["late", "quá hạn 3 ngày"],
      ["soon", "đến hạn hôm nay"],
      ["later", "còn 47 ngày"],
    ]);
    expect(out[2]).toMatchObject({ left: 600_000, progress: 0.25 });
  });
});

describe("rulesOfFund", () => {
  it("quy tắc riêng + phần chia có Quỹ, giữ vị trí", () => {
    const rules: Rule[] = [
      { type: "on_income_split", min_income: 500_000, allocations: { "an-uong": 0.6, nha: 0.4 } },
      { type: "bill_reserve", fund_id: "nha", name: "Trọ", amount: 1, day_of_month: 5, remind_days_before: 3 },
      { type: "wallet_float", target: 100_000, top_up_from: "an-uong", instant_topup: true },
    ];
    expect(rulesOfFund(rules, "an-uong").map((r) => r.index)).toEqual([0, 2]);
    expect(rulesOfFund(rules, "nha").map((r) => r.index)).toEqual([0, 1]);
  });

  it("Quỹ hóa đơn chỉ có mức bù (fill_to) vẫn thấy quy tắc chia tiền", () => {
    const rules: Rule[] = [
      { type: "on_income_split", min_income: 500_000, allocations: { "an-uong": 1 }, fill_to: { nha: 8_100_000 } },
    ];
    expect(rulesOfFund(rules, "nha").map((r) => r.index)).toEqual([0]);
  });
});
