import { describe, expect, it } from "vitest";
import svPlan from "../../../backend/data/fixtures/sinhvien/plan.json";
import vpPlan from "../../../backend/data/fixtures/vanphong/plan.json";
import {
  applyRuleEdit,
  canRemoveFund,
  clearDraft,
  fieldSpec,
  generalRules,
  fillAmount,
  incomeSplit,
  loadDraft,
  monthlyAmount,
  monthlyEditKind,
  setMonthlyAmount,
  newDraft,
  parseMoney,
  floatSuccessor,
  removalImpact,
  removeFund,
  renameFund,
  replaceRule,
  rulesForFund,
  saveDraft,
  syncKeepInWallet,
  unallocatedShare,
} from "../../src/lib/planDraft";
import { ruleFundId } from "../../src/lib/ruleSentence";
import type { Plan, Rule } from "../../src/lib/types";

const plan = svPlan as unknown as Plan;

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("lưu nháp", () => {
  it("lưu / đọc / xóa theo hồ sơ", () => {
    const s = memStorage();
    expect(loadDraft("sinhvien", s)).toBeNull();
    saveDraft("sinhvien", newDraft(plan, "Đà Lạt"), s);
    expect(loadDraft("sinhvien", s)?.goal).toBe("Đà Lạt");
    expect(loadDraft("vanphong", s)).toBeNull();
    clearDraft("sinhvien", s);
    expect(loadDraft("sinhvien", s)).toBeNull();
  });

  it("dữ liệu hỏng thì coi như chưa có nháp", () => {
    const s = memStorage();
    s.setItem("momchi:plan-draft:sinhvien", "{oops");
    expect(loadDraft("sinhvien", s)).toBeNull();
  });
});

describe("xóa / đổi tên Quỹ", () => {
  it("xóa Quỹ bỏ luôn mức sàn fill_to của Quỹ đó (không thì duyệt bị lỗi)", () => {
    const withFill: Plan = {
      ...plan,
      rules: plan.rules.map((r) =>
        r.type === "on_income_split"
          ? { ...r, fill_to: { "chi-tieu": 1_400_000, nha: 3_300_000, "do-dung": 306_000 } }
          : r,
      ),
    };
    const p = removeFund(withFill, "do-dung");
    expect(incomeSplit(p)!.fill_to).toEqual({ "chi-tieu": 1_400_000, nha: 3_300_000 });
  });

  it("xóa Quỹ bỏ luôn quy tắc + phần chia của Quỹ đó, không đụng Quỹ khác", () => {
    const before = incomeSplit(plan)!.allocations;
    const p = removeFund(plan, "do-dung");
    expect(p.funds.map((f) => f.fund.id)).not.toContain("do-dung");
    expect(p.rules.some((r) => ruleFundId(r) === "do-dung")).toBe(false);
    const after = incomeSplit(p)!.allocations;
    expect("do-dung" in after).toBe(false);
    for (const [k, v] of Object.entries(after)) expect(v).toBe(before[k]);
    // Phần % bỏ đi ở lại ví (không tạo/mất tiền: chỉ đổi nơi tiền nằm).
    expect(unallocatedShare(p)).toBeCloseTo(unallocatedShare(plan) + before["do-dung"], 2);
    expect(plan.funds.some((f) => f.fund.id === "do-dung")).toBe(true); // không sửa bản gốc
  });

  it("không cho xóa Quỹ Dự phòng", () => {
    const buffer = plan.funds.find((f) => f.fund.type === "buffer")!.fund;
    expect(canRemoveFund(buffer)).toBe(false);
    expect(canRemoveFund(plan.funds[0].fund)).toBe(true);
  });

  it("đổi tên có kiểm tra", () => {
    const p = renameFund(plan, "vui-choi", "  Quỹ   Xả hơi ");
    expect("error" in p).toBe(false);
    expect((p as Plan).funds.find((f) => f.fund.id === "vui-choi")!.fund.name).toBe("Quỹ Xả hơi");
    expect(renameFund(plan, "vui-choi", "   ")).toHaveProperty("error");
    expect(renameFund(plan, "vui-choi", "x".repeat(41))).toHaveProperty("error");
  });
});

describe("tiền/tháng & nhóm quy tắc", () => {
  it("monthlyAmount: Quỹ Nhà = mức bù; Quỹ khác = mức bù + % × phần còn lại", () => {
    const split = incomeSplit(plan)!;
    expect(monthlyAmount(plan, "nha")).toBe(split.fill_to!["nha"]);
    const fills = Object.values(split.fill_to!).reduce((s, v) => s + v, 0);
    const base = plan.expected_monthly_income - fills;
    const fill = split.fill_to!["chi-tieu"] ?? 0;
    expect(monthlyAmount(plan, "chi-tieu")).toBe(
      Math.round((fill + split.allocations["chi-tieu"] * base) / 1000) * 1000,
    );
    // Tổng tiền/tháng các Quỹ không vượt thu nhập (engine bù mọi mức trước rồi mới chia %).
    const total = plan.funds.reduce((s, f) => s + (monthlyAmount(plan, f.fund.id) ?? 0), 0);
    expect(total).toBeLessThanOrEqual(plan.expected_monthly_income + 5_000);
    expect(monthlyAmount(plan, "khong-co")).toBeNull();
  });

  it("Quỹ hóa đơn bù tới mức (fill_to): tiền/tháng = mức bù, % các Quỹ khác tính trên phần còn lại", () => {
    const filled: Plan = {
      ...plan,
      expected_monthly_income: 15_000_000,
      rules: plan.rules.map((r) =>
        r.type === "on_income_split"
          ? { ...r, fill_to: { nha: 8_100_000 }, allocations: { "an-uong": 0.6, "du-phong": 0.4 } }
          : r,
      ),
    };
    expect(fillAmount(filled, "nha")).toBe(8_100_000);
    expect(monthlyAmount(filled, "nha")).toBe(8_100_000);
    expect(monthlyAmount(filled, "an-uong")).toBe(Math.round((0.6 * 6_900_000) / 1000) * 1000);
    expect(fillAmount(filled, "an-uong")).toBeNull();
  });

  it("mỗi quy tắc nằm ở đúng một chỗ: thẻ Quỹ hoặc Quy tắc chung", () => {
    const perFund = plan.funds.flatMap((f) => rulesForFund(plan, f.fund.id).map((x) => x.index));
    const general = generalRules(plan).map((x) => x.index);
    expect([...perFund, ...general].sort()).toEqual(plan.rules.map((_, i) => i).sort());
    expect(general.map((i) => plan.rules[i].type)).toContain("on_income_split");
  });
});

describe("parseMoney", () => {
  it("đọc nhiều cách gõ", () => {
    expect(parseMoney("200000")).toBe(200_000);
    expect(parseMoney("200.000")).toBe(200_000);
    expect(parseMoney("200k")).toBe(200_000);
    expect(parseMoney("1,5tr")).toBe(1_500_000);
    expect(parseMoney("2 tr")).toBe(2_000_000);
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("")).toBeNull();
  });
});

describe("applyRuleEdit", () => {
  const bill: Rule = {
    type: "bill_reserve",
    fund_id: "nha",
    name: "Tiền trọ",
    amount: 2_800_000,
    day_of_month: 5,
    remind_days_before: 3,
  };

  it("sửa tiền (int VND) và ngày có kiểm tra", () => {
    expect(applyRuleEdit(bill, "amount", "3tr")).toEqual({ rule: { ...bill, amount: 3_000_000 } });
    expect(applyRuleEdit(bill, "amount", "-5")).toHaveProperty("error");
    expect(applyRuleEdit(bill, "day_of_month", "10")).toEqual({ rule: { ...bill, day_of_month: 10 } });
    expect(applyRuleEdit(bill, "day_of_month", "32")).toHaveProperty("error");
    expect(applyRuleEdit(bill, "day_of_month", "2.5")).toHaveProperty("error");
    expect(applyRuleEdit(bill, "khong_co", "1")).toHaveProperty("error");
  });

  it("sửa % chia: tổng không được vượt 100%", () => {
    const split = incomeSplit(plan)!;
    const ok = applyRuleEdit(split, "allocations.vui-choi", "1"); // tổng đang là 100%: chỉ bớt được
    expect("rule" in ok && ok.rule.type === "on_income_split" && ok.rule.allocations["vui-choi"]).toBe(0.01);
    const bad = applyRuleEdit(split, "allocations.vui-choi", "60");
    expect(bad).toHaveProperty("error");
    expect((bad as { error: string }).error).toContain("vượt 100%");
    expect(fieldSpec(split, "allocations.chi-tieu")).toMatchObject({ kind: "percent", value: "76" });
  });

  it("chu kỳ, ngày và hạn", () => {
    const goal: Rule = { type: "goal_contribution", fund_id: "g", amount: 200_000, period: "weekly" };
    expect(applyRuleEdit(goal, "period", "monthly")).toEqual({ rule: { ...goal, period: "monthly" } });
    expect(applyRuleEdit(goal, "period", "daily")).toHaveProperty("error");
    const sweep: Rule = { type: "sweep_leftover", to_fund: "dp", period: "daily", keep_in_wallet: 0 };
    expect(applyRuleEdit(sweep, "period", "monthly")).toEqual({ rule: { ...sweep, period: "monthly" } });
    const allowance: Rule = {
      type: "daily_allowance",
      from_fund: "chi-tieu",
      amount: 150_000,
      expires_on: "2026-12-01",
    };
    expect(applyRuleEdit(allowance, "expires_on", "")).toEqual({
      rule: { ...allowance, expires_on: null },
    });
    expect(applyRuleEdit(allowance, "expires_on", "1/12")).toHaveProperty("error");
  });
});

const vanphong = vpPlan as unknown as Plan;

function floatRule(p: Plan) {
  return p.rules.find((r) => r.type === "wallet_float") as Extract<Rule, { type: "wallet_float" }>;
}
function sweeps(p: Plan) {
  return p.rules.filter((r) => r.type === "sweep_leftover") as Extract<
    Rule,
    { type: "sweep_leftover" }
  >[];
}

describe("ví đệm và keep_in_wallet luôn bằng nhau", () => {
  it("fixture ban đầu khớp nhau", () => {
    for (const p of [plan, vanphong])
      for (const s of sweeps(p)) expect(s.keep_in_wallet).toBe(floatRule(p).target);
  });

  it("keep_in_wallet chỉ đọc: không sửa trực tiếp được", () => {
    const sweep = sweeps(plan)[0];
    expect(fieldSpec(sweep, "keep_in_wallet")?.readOnlyNote).toContain("tiền sẵn trong ví");
    const res = applyRuleEdit(sweep, "keep_in_wallet", "50k");
    expect(res).toHaveProperty("error");
    expect((res as { error: string }).error).toContain("tiền sẵn trong ví");
  });

  it("sửa wallet_float.target thì mọi sweep_leftover.keep_in_wallet đi theo", () => {
    const wf = floatRule(plan);
    const res = applyRuleEdit(wf, "target", "250k");
    expect("rule" in res).toBe(true);
    const idx = plan.rules.indexOf(wf);
    const next = replaceRule(plan, idx, (res as { rule: Rule }).rule);
    expect(floatRule(next).target).toBe(250_000);
    for (const s of sweeps(next)) expect(s.keep_in_wallet).toBe(250_000);
    // không sửa bản gốc
    for (const s of sweeps(plan)) expect(s.keep_in_wallet).toBe(floatRule(plan).target);
  });

  it("syncKeepInWallet không đổi gì (cùng tham chiếu) khi đã khớp", () => {
    expect(syncKeepInWallet(plan)).toBe(plan);
  });
});

describe("applyRuleEdit: tiền phải > 0 khi backend yêu cầu", () => {
  const bill: Rule = {
    type: "bill_reserve",
    fund_id: "nha",
    name: "Tiền trọ",
    amount: 2_800_000,
    day_of_month: 5,
    remind_days_before: 3,
  };
  const restock: Rule = {
    type: "restock_reserve",
    fund_id: "do-dung",
    name: "Watsons",
    expected_amount: 500_000,
    next_date: "2026-11-07",
    interval_days: 31,
    remind_days_before: 5,
  };

  it("amount / expected_amount / target = 0 bị từ chối bằng câu thân thiện", () => {
    for (const [rule, field] of [
      [bill, "amount"],
      [restock, "expected_amount"],
      [floatRule(plan), "target"],
      [{ type: "goal_contribution", fund_id: "g", amount: 1, period: "weekly" } as Rule, "amount"],
      [{ type: "daily_allowance", from_fund: "a", amount: 1 } as Rule, "amount"],
    ] as [Rule, string][]) {
      const res = applyRuleEdit(rule, field, "0");
      expect(res, `${rule.type}.${field}`).toHaveProperty("error");
      expect((res as { error: string }).error).toContain("lớn hơn 0");
      expect(fieldSpec(rule, field)?.min).toBe(1);
    }
    expect(applyRuleEdit(bill, "amount", "0k")).toHaveProperty("error");
  });

  it("min_income được bằng 0", () => {
    const split = incomeSplit(plan)!;
    expect(applyRuleEdit(split, "min_income", "0")).toEqual({ rule: { ...split, min_income: 0 } });
    expect(fieldSpec(split, "min_income")?.min).toBe(0);
  });

  it("số dương vẫn lưu được", () => {
    expect(applyRuleEdit(restock, "expected_amount", "1")).toEqual({
      rule: { ...restock, expected_amount: 1 },
    });
  });
});

describe("xóa Quỹ liên quan ví đệm", () => {
  it("Quỹ nạp lại tiền lẻ trong ví bị xóa: chuyển sang Quỹ chi tiêu có tỉ lệ chia lớn nhất, giữ quy tắc", () => {
    expect(floatRule(vanphong).top_up_from).toBe("vui-choi");
    const next = removeFund(vanphong, "vui-choi");
    expect(next.funds.some((f) => f.fund.id === "vui-choi")).toBe(false);
    const wf = floatRule(next);
    expect(wf).toBeDefined();
    expect(wf.target).toBe(floatRule(vanphong).target);
    // an-uong (26%) lớn nhất trong các Quỹ chi tiêu còn lại
    expect(wf.top_up_from).toBe("an-uong");
    expect(next.funds.some((f) => f.fund.id === wf.top_up_from && f.fund.type === "spending")).toBe(
      true,
    );
    expect(floatSuccessor(vanphong, "vui-choi")?.id).toBe("an-uong");
  });

  it("hòa tỉ lệ thì lấy Quỹ đứng trước trong kế hoạch", () => {
    // sinhvien: vui-choi và do-dung cùng 3%
    expect(floatRule(plan).top_up_from).toBe("chi-tieu");
    const next = removeFund(plan, "chi-tieu");
    expect(floatRule(next).top_up_from).toBe("vui-choi");
  });

  it("không cho xóa Quỹ chi tiêu cuối cùng; removeFund trả nguyên kế hoạch", () => {
    let p = vanphong;
    for (const id of ["an-uong", "di-chuyen", "vui-choi"]) p = removeFund(p, id);
    const last = p.funds.find((f) => f.fund.type === "spending")!.fund;
    expect(last.id).toBe("do-dung");
    expect(canRemoveFund(last, p)).toBe(false);
    expect(removeFund(p, last.id)).toBe(p);
    expect(floatRule(p).top_up_from).toBe("do-dung");
    // Quỹ không phải chi tiêu vẫn xóa được
    expect(canRemoveFund(p.funds.find((f) => f.fund.type === "bills")!.fund, p)).toBe(true);
  });

  it("xác nhận nêu danh mục hết được tự trừ và nơi nạp lại tiền lẻ trong ví mới", () => {
    const impact = removalImpact(vanphong, "vui-choi");
    expect(impact.categories).toEqual(["giai_tri", "mua_sam"]);
    expect(impact.floatMovesTo?.id).toBe("an-uong");
    expect(removalImpact(vanphong, "do-dung").floatMovesTo).toBeNull();
  });
});

describe("sửa số tiền mỗi tháng của Quỹ", () => {
  const vp = vpPlan as unknown as Plan;
  const sum = (p: Plan) => Object.values(incomeSplit(p)!.allocations).reduce((a, b) => a + b, 0);
  const ok = (r: ReturnType<typeof setMonthlyAmount>): Plan => {
    if ("error" in r) throw new Error(r.error);
    return r.plan;
  };

  it("Quỹ chia % sửa theo số tiền; phần tăng bớt ở Dự phòng, tổng không quá 100%", () => {
    const before = incomeSplit(vp)!.allocations;
    const p = ok(setMonthlyAmount(vp, "vui-choi", 1_200_000));
    expect(Math.abs(monthlyAmount(p, "vui-choi")! - 1_200_000)).toBeLessThanOrEqual(1_000);
    const after = incomeSplit(p)!.allocations;
    expect(after["du-phong"]).toBeLessThan(before["du-phong"]);
    for (const k of ["an-uong", "di-chuyen", "do-dung"]) expect(after[k]).toBe(before[k]);
    expect(sum(p)).toBeLessThanOrEqual(1 + 1e-9);
    // Tổng tiền mỗi tháng vào các Quỹ không đổi: chỉ chuyển giữa Vui chơi và Dự phòng.
    const total = (x: Plan) => x.funds.reduce((s, f) => s + (monthlyAmount(x, f.fund.id) ?? 0), 0);
    expect(Math.abs(total(p) - total(vp))).toBeLessThanOrEqual(2_000);
  });

  it("giảm thì phần dư vào Dự phòng", () => {
    const p = ok(setMonthlyAmount(vp, "vui-choi", 500_000));
    expect(incomeSplit(p)!.allocations["du-phong"]).toBeGreaterThan(incomeSplit(vp)!.allocations["du-phong"]);
    expect(sum(p)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("vượt phần còn lấy được thì báo mức tối đa, không đổi kế hoạch", () => {
    const r = setMonthlyAmount(vp, "vui-choi", 3_000_000);
    expect("error" in r && r.error).toMatch(/tối đa khoảng 1,8tr/);
  });

  it("0đ hoặc số âm thì nhắc bấm Xóa", () => {
    const r = setMonthlyAmount(vp, "vui-choi", 0);
    expect("error" in r && r.error).toMatch(/Xóa/);
  });

  it("Dự phòng tăng chỉ lấy phần chưa chia; giảm thì phần dư ở lại ví", () => {
    expect("error" in setMonthlyAmount(vp, "du-phong", 2_000_000)).toBe(true);
    const p = ok(setMonthlyAmount(vp, "du-phong", 500_000));
    expect(unallocatedShare(p)).toBeGreaterThan(0);
    const others = Object.entries(incomeSplit(p)!.allocations).filter(([k]) => k !== "du-phong");
    for (const [k, v] of others) expect(v).toBe(incomeSplit(vp)!.allocations[k]);
  });

  it("Quỹ hóa đơn sửa mức bù trước, không thấp hơn tổng hóa đơn", () => {
    expect(monthlyEditKind(vp, "nha")).toBe("fill");
    const low = setMonthlyAmount(vp, "nha", 6_000_000);
    expect("error" in low && low.error).toMatch(/6,5tr/);
    const p = ok(setMonthlyAmount(vp, "nha", 9_000_000));
    expect(incomeSplit(p)!.fill_to).toEqual({ nha: 9_000_000 });
    expect("error" in setMonthlyAmount(vp, "nha", 16_000_000)).toBe(true);
  });
});
