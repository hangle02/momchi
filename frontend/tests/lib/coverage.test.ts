import { describe, expect, it } from "vitest";
import {
  addDays,
  billPaid,
  categoryDailyAverage,
  coverageMap,
  expectedSpend,
  fundCoverage,
  fundCoverageInfo,
  fundNeedInfo,
  incomeToday,
  nextIncomeDate,
  NO_NEED_COVERAGE,
  safeUntil,
  settleTodayIncome,
  weekdayOf,
} from "../../src/lib/coverage";
import type { Analysis, Fund, Rule, SpendingRhythm, UserState } from "../../src/lib/types";
import { fundStatus } from "../../src/lib/types";

const MON = "2026-11-02"; // thứ 2
const FRI = "2026-11-06";

function fund(over: Partial<Fund>): Fund {
  return {
    id: "an-uong",
    name: "Quỹ Ăn uống",
    emoji: "🍜",
    type: "spending",
    balance: 0,
    interest_on: false,
    categories: ["an_uong"],
    ai_locked: false,
    ...over,
  };
}

const cooking: SpendingRhythm = {
  category: "an_uong",
  cadence: "weekly_lump",
  daily_baseline: 50_000,
  typical_lump: 600_000,
  lump_weekday: 6, // chủ nhật đi siêu thị
  lumps_per_week: 1,
};

function analysis(over: Partial<Analysis> = {}): Analysis {
  return {
    income_by_month: {},
    income_type: "regular",
    upcoming_income: [],
    recurring: [],
    spending_by_category: {},
    rhythms: [cooking],
    restock_cycles: [],
    unexpected: [],
    receivables: [],
    insights: [],
    ...over,
  };
}

function state(over: Partial<UserState> = {}): UserState {
  return {
    user_id: "u",
    today: MON,
    funds: [],
    wallet_balance: 0,
    rules: [],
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
    ...over,
  };
}

describe("ngày", () => {
  it("thứ kiểu Python và cộng ngày qua tháng", () => {
    expect(weekdayOf(MON)).toBe(0);
    expect(weekdayOf("2026-11-08")).toBe(6);
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
  });
});

describe("expectedSpend (mirror patterns.expected_spend)", () => {
  it("không chia đều: chỉ cộng đợt lớn vào ngày đi chợ", () => {
    expect(expectedSpend(cooking, MON, "2026-11-05")).toBe(200_000);
    expect(expectedSpend(cooking, MON, "2026-11-08")).toBe(7 * 50_000 + 600_000);
    expect(expectedSpend(cooking, FRI, MON)).toBe(0);
  });
});

describe("độ phủ (design.md §5, rule-engine R2.3)", () => {
  it("ca An: thứ 2, Quỹ 400k, thứ 6 có lương → cần 200k, độ phủ 2.0, Ổn", () => {
    const f = fund({ balance: 400_000 });
    const info = fundNeedInfo(f, [], [cooking], MON, FRI);
    expect(info).toEqual({ need: 200_000, until: FRI, basis: "rhythm" });
    const c = fundCoverage(f, [], [cooking], MON, FRI);
    expect(c).toBe(2);
    expect(fundStatus(c)).toBe("ok");
  });

  it("Quỹ đồ dùng có restock_reserve: so với số tiền đợt mua", () => {
    const f = fund({ id: "do-dung", categories: ["cham_soc_ca_nhan"], balance: 384_750 });
    const rules: Rule[] = [
      {
        type: "restock_reserve",
        fund_id: "do-dung",
        name: "Watsons",
        expected_amount: 513_000,
        next_date: "2026-11-07",
        interval_days: 31,
        remind_days_before: 5,
      },
    ];
    expect(fundCoverage(f, rules, [], MON, FRI)).toBe(0.75);
    expect(fundNeedInfo(f, rules, [], MON, FRI).until).toBe("2026-11-07");
  });

  it("Nhà & Hóa đơn, Dự phòng, Sinh lời", () => {
    const rules: Rule[] = [
      { type: "bill_reserve", fund_id: "nha", name: "Tiền trọ", amount: 2_000_000, day_of_month: 5, remind_days_before: 3 },
      { type: "bill_reserve", fund_id: "nha", name: "Điện", amount: 500_000, day_of_month: 10, remind_days_before: 3 },
    ];
    const nha = fund({ id: "nha", type: "bills", categories: [], balance: 1_250_000 });
    // Chỉ hóa đơn đến hạn trước lần có tiền (FRI): tiền trọ ngày 5 tính, tiền điện ngày 10 thì không.
    expect(fundCoverage(nha, rules, [], MON, FRI)).toBe(0.63);
    // Hóa đơn đều sau ngày tiền về → không có nhu cầu trước đó, không báo "Cần vun vén" sai.
    const later: Rule[] = [{ ...rules[1] }];
    expect(fundCoverage(nha, later, [], MON, FRI)).toBe(NO_NEED_COVERAGE);
    const buffer = fund({ id: "dp", type: "buffer", categories: [], balance: 250_000, target: 1_000_000 });
    expect(fundCoverage(buffer, [], [], MON, FRI)).toBe(0.25);
    const saving = fund({ id: "sl", type: "saving", categories: [], balance: 0 });
    expect(fundCoverage(saving, [], [], MON, FRI)).toBe(NO_NEED_COVERAGE);
  });
});

describe("nextIncomeDate", () => {
  const up = [
    { date: MON, amount: 4_500_000, certainty: 1, source: "Mẹ" },
    { date: "2026-11-03", amount: 250_000, certainty: 0.8, source: "Dạy kèm" },
    { date: "2026-12-02", amount: 4_500_000, certainty: 1, source: "Mẹ" },
  ];
  it("khoản chắc chắn đầu tiên sau hôm nay", () => {
    expect(nextIncomeDate(up, MON)).toBe("2026-12-02");
  });
  it("không có khoản chắc chắn → khoản đầu tiên; không có gì → +30 ngày", () => {
    expect(nextIncomeDate(up.slice(0, 2), MON)).toBe("2026-11-03");
    expect(nextIncomeDate([], MON)).toBe("2026-12-02");
  });
});

describe("safeUntil (an tâm đến ngày …)", () => {
  const daily: SpendingRhythm = { ...cooking, cadence: "daily", typical_lump: 0, lump_weekday: null };
  const up = [{ date: addDays(MON, 10), amount: 5_000_000, certainty: 1, source: "Lương" }];

  it("đủ tới lần có tiền về", () => {
    const s = safeUntil(
      state({ funds: [fund({ balance: 500_000 })], wallet_balance: 0 }),
      analysis({ rhythms: [daily], upcoming_income: up }),
    );
    expect(s).toMatchObject({ untilIncome: true, date: addDays(MON, 10), missing: 0 });
  });

  it("lần có tiền tiếp theo chưa chắc → nextIncomeCertain false (Home nói rõ 'nếu về đúng hẹn')", () => {
    const st = state({ funds: [fund({ balance: 500_000 })], wallet_balance: 0 });
    const sure = safeUntil(st, analysis({ rhythms: [daily], upcoming_income: up }));
    expect(sure.nextIncomeCertain).toBe(true);
    const freelance = [{ ...up[0], certainty: 0.5, source: "Khách" }];
    const unsure = safeUntil(st, analysis({ rhythms: [daily], upcoming_income: freelance }));
    expect(unsure).toMatchObject({ nextIncome: addDays(MON, 10), nextIncomeCertain: false });
  });

  it("thiếu: ngày cuối còn đủ + phần còn thiếu, tính cả ví", () => {
    const s = safeUntil(
      state({ funds: [fund({ balance: 200_000 })], wallet_balance: 100_000 }),
      analysis({
        rhythms: [daily],
        upcoming_income: [
          ...up,
          { date: addDays(MON, 3), amount: 250_000, certainty: 0.5, source: "Dạy kèm" },
        ],
      }),
    );
    expect(s.untilIncome).toBe(false);
    expect(s.date).toBe(addDays(MON, 5)); // 6 ngày × 50k = 300k
    expect(s.available).toBe(300_000);
    expect(s.missing).toBe(200_000);
    expect(s.uncertainBefore).toBe(250_000);
  });

  it("bỏ qua Quỹ để dành đồ dùng và Quỹ không phải chi tiêu", () => {
    const s = safeUntil(
      state({
        funds: [
          fund({ balance: 0 }),
          fund({ id: "do-dung", categories: ["cham_soc_ca_nhan"], balance: 9_000_000 }),
          fund({ id: "nha", type: "bills", categories: ["nha_o"], balance: 9_000_000 }),
        ],
        rules: [
          {
            type: "restock_reserve",
            fund_id: "do-dung",
            name: "Watsons",
            expected_amount: 500_000,
            next_date: FRI,
            interval_days: 30,
            remind_days_before: 5,
          },
        ],
      }),
      analysis({ rhythms: [daily], upcoming_income: up }),
    );
    expect(s.date).toBeNull();
    expect(s.available).toBe(0);
  });

  it("coverageMap cho mọi Quỹ", () => {
    const m = coverageMap(
      state({ funds: [fund({ balance: 400_000 })] }),
      analysis({ upcoming_income: [{ date: FRI, amount: 1, certainty: 1, source: "x" }] }),
    );
    expect(m).toEqual({ "an-uong": 2 });
  });
});

// Ca "Bình" (sinhvien): ngày demo 2/11, mẹ chuyển 4,5tr đúng 2/11 nhưng tiền chưa có trong giao dịch.
describe("khoản thu rơi đúng hôm nay (sinhvien 2/11)", () => {
  const T = "2026-11-02";
  const upcoming = [
    { date: T, amount: 4_500_000, certainty: 1, source: "Mẹ" },
    { date: "2026-11-05", amount: 250_000, certainty: 0.8, source: "Phụ huynh bé Na" },
    { date: "2026-11-20", amount: 1_700_000, certainty: 0.5, source: "Cty Sáng Tạo Xanh" },
    { date: "2026-12-02", amount: 4_500_000, certainty: 1, source: "Mẹ" },
  ];
  const rhythms: SpendingRhythm[] = [
    { category: "an_uong", cadence: "weekly_lump", daily_baseline: 56_036, typical_lump: 166_000, lump_weekday: 5, lumps_per_week: 1.25 },
    { category: "di_chuyen", cadence: "daily", daily_baseline: 16_089, typical_lump: 0, lump_weekday: null, lumps_per_week: 0 },
  ];
  const split: Rule = {
    type: "on_income_split",
    min_income: 200_000,
    allocations: { nha: 0.45, "chi-tieu": 0.42, "du-phong": 0.13 },
    expires_on: null,
  };
  const funds = [
    fund({ id: "nha", type: "bills", categories: ["nha_o"], balance: 495_000 }),
    fund({ id: "chi-tieu", categories: ["an_uong", "di_chuyen"], balance: 462_000 }),
    fund({ id: "du-phong", type: "buffer", categories: [], balance: 55_000, target: 1_000_000 }),
  ];
  const st = state({ today: T, funds, rules: [split], wallet_balance: 100_000 });
  const an = analysis({ rhythms, upcoming_income: upcoming });

  it("khoản chắc chắn đúng hôm nay không phải 'lần có tiền tiếp theo'", () => {
    expect(nextIncomeDate(upcoming, T)).toBe("2026-12-02");
    expect(incomeToday(upcoming, T)).toBe(4_500_000);
  });

  it("coi như đã về: chia theo on_income_split, phần dư vào ví", () => {
    const s = settleTodayIncome(st, upcoming);
    expect(s.funds.find((f) => f.id === "chi-tieu")!.balance).toBe(462_000 + 1_890_000);
    expect(s.funds.find((f) => f.id === "nha")!.balance).toBe(495_000 + 2_025_000);
    expect(s.wallet_balance).toBe(100_000);
    // số dư gốc không bị đổi
    expect(st.funds[1].balance).toBe(462_000);
  });

  it("fill_to (thu nhập không đều): bù mức sàn trước theo thứ tự, phần còn lại mới chia %", () => {
    const fillSplit: Rule = { ...split, fill_to: { "chi-tieu": 1_000_000, nha: 2_000_000 } } as Rule;
    const s = settleTodayIncome({ ...st, rules: [fillSplit] }, upcoming);
    const bal = (id: string) => s.funds.find((f) => f.id === id)!.balance;
    const rest = 4_500_000 - 538_000 - 1_505_000;
    expect(bal("chi-tieu")).toBe(1_000_000 + Math.floor(rest * 0.42));
    expect(bal("nha")).toBe(2_000_000 + Math.floor(rest * 0.45));
    // bảo toàn tiền
    const total = (x: UserState) => x.wallet_balance + x.funds.reduce((a, f) => a + f.balance, 0);
    expect(total(s)).toBe(total(st) + 4_500_000);
  });

  it("fill_to lớn hơn khoản về: chỉ bù Quỹ đầu tiên, không chia % nữa", () => {
    const fillSplit: Rule = { ...split, fill_to: { "chi-tieu": 9_000_000, nha: 9_000_000 } } as Rule;
    const s = settleTodayIncome({ ...st, rules: [fillSplit] }, upcoming);
    expect(s.funds.find((f) => f.id === "chi-tieu")!.balance).toBe(462_000 + 4_500_000);
    expect(s.funds.find((f) => f.id === "nha")!.balance).toBe(495_000);
    expect(s.wallet_balance).toBe(100_000);
  });

  it("không có quy tắc chia thì cả khoản nằm ở ví; khoản không chắc chắn thì bỏ qua", () => {
    const noRule = settleTodayIncome({ ...st, rules: [] }, upcoming);
    expect(noRule.wallet_balance).toBe(4_600_000);
    const unsure = settleTodayIncome(st, [{ ...upcoming[0], certainty: 0.8 }]);
    expect(unsure).toBe(st);
  });

  it("Quỹ Chi tiêu không còn 'Cần vun vén' sai", () => {
    const withToday = coverageMap(st, an)["chi-tieu"];
    const income = upcoming.slice(1);
    const ignoredToday = coverageMap(st, analysis({ rhythms, upcoming_income: income }))["chi-tieu"];
    expect(withToday).toBeGreaterThanOrEqual(0.75);
    expect(fundStatus(withToday)).not.toBe("tight");
    expect(fundStatus(ignoredToday)).toBe("tight"); // trước khi sửa: bị bỏ qua khoản hôm nay
    expect(fundCoverageInfo(st, an, "chi-tieu")!.coverage).toBe(withToday);
  });

  it("an tâm đến ngày: tiền mẹ chuyển hôm nay được tính", () => {
    const s = safeUntil(st, an);
    expect(s.available).toBe(462_000 + 1_890_000 + 100_000);
    expect(s.nextIncome).toBe("2026-12-02");
    const none = safeUntil(st, analysis({ rhythms, upcoming_income: upcoming.slice(1) }));
    expect(none.available).toBe(462_000 + 100_000);
  });
});

describe("Quỹ chi tiêu không có nhịp chi (mirror backend fund_need)", () => {
  const T = "2026-11-02";
  const an = analysis({
    rhythms: [],
    spending_by_category: {
      "2026-07": { giai_tri: 310_000 },
      "2026-08": { giai_tri: 620_000, mua_sam: 31_000 },
      "2026-09": { giai_tri: 300_000 },
      "2026-10": { giai_tri: 930_000, mua_sam: 62_000 },
      "2026-11": { giai_tri: 9_000_000 }, // tháng hiện tại dở dang: bỏ qua
    },
  });

  it("chi trung bình/ngày = tổng 3 tháng trọn vẹn gần nhất ÷ số ngày", () => {
    // Aug 31 + Sep 30 + Oct 31 = 92 ngày
    expect(categoryDailyAverage(an, T)).toEqual({
      giai_tri: Math.round((620_000 + 300_000 + 930_000) / 92),
      mua_sam: Math.round(93_000 / 92),
    });
  });

  it("nhu cầu = trung bình/ngày × độ dài cửa sổ; Quỹ trống không bao giờ Ổn", () => {
    const vui = fund({ id: "vui-choi", categories: ["giai_tri", "mua_sam"], balance: 0 });
    const avg = categoryDailyAverage(an, T);
    const info = fundNeedInfo(vui, [], [], T, FRI, avg);
    const days = 4; // 2/11 → 5/11
    expect(info.need).toBe((avg.giai_tri + avg.mua_sam) * days);
    expect(fundCoverage(vui, [], [], T, FRI, avg)).toBe(0);
    expect(fundStatus(fundCoverage(vui, [], [], T, FRI, avg))).toBe("tight");
    const full = { ...vui, balance: info.need };
    expect(fundStatus(fundCoverage(full, [], [], T, FRI, avg))).toBe("ok");
  });

  it("không có số liệu gì mà Quỹ trống: vẫn không Ổn; Quỹ có tiền: Ổn", () => {
    const f = fund({ id: "x", categories: ["suc_khoe"], balance: 0 });
    expect(fundCoverage(f, [], [], T, FRI, {})).toBe(0);
    expect(fundCoverage({ ...f, balance: 10_000 }, [], [], T, FRI, {})).toBe(NO_NEED_COVERAGE);
  });
});

describe("hóa đơn đã trả (mirror engine.bill_paid)", () => {
  const rent = { type: "bill_reserve", fund_id: "nha", name: "Tiền nhà", amount: 4_500_000, day_of_month: 6, remind_days_before: 3 } as const;
  const gym = { type: "bill_reserve", fund_id: "nha", name: "California Fitness", amount: 500_000, day_of_month: 1, remind_days_before: 3 } as const;
  const power = { type: "bill_reserve", fund_id: "nha", name: "Tiền điện", amount: 527_000, day_of_month: 12, remind_days_before: 3 } as const;
  const tx = (date: string, amount: number, merchant: string, raw = "", fund_id: string | null = null) => ({
    id: date + merchant, date, amount, direction: "out" as const, merchant, raw_desc: raw,
    channel: "linked" as const, category: null, is_recurring: false, is_unexpected: false, fund_id,
  });

  it("khớp tên hoặc Quỹ, bỏ khoản trả trễ của kỳ trước, không nhầm gym với tiền điện", () => {
    expect(billPaid(rent, "2026-11-06", "2026-11-05", [tx("2026-11-05", 4_500_000, "Chủ nhà", "Tiền nhà")])).toBe(true);
    expect(billPaid(rent, "2026-11-06", "2026-11-05", [tx("2026-10-12", 4_500_000, "Chủ nhà", "Tiền nhà")])).toBe(false);
    const gymPaid = [tx("2026-12-01", 500_000, "California Fitness", "", "nha")];
    expect(billPaid(power, "2026-12-12", "2026-12-10", gymPaid, [gym, power])).toBe(false);
  });

  it("độ phủ Quỹ Nhà không tính kỳ đã trả sớm", () => {
    const fund = { id: "nha", name: "Quỹ Nhà", emoji: "", type: "bills" as const, balance: 700_000, target: null, interest_on: false, categories: [], ai_locked: false };
    const paid = [tx("2026-11-03", 4_500_000, "Chủ nhà", "Tiền nhà", "nha")];
    expect(fundNeedInfo(fund, [rent], [], "2026-11-03", "2026-12-05").need).toBe(4_500_000);
    expect(fundNeedInfo(fund, [rent], [], "2026-11-03", "2026-12-05", {}, paid).need).toBe(0);
  });
});
