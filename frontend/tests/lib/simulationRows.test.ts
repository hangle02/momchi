import { describe, expect, it } from "vitest";
import svPlan from "../../../backend/data/fixtures/sinhvien/plan.json";
import svSim from "../../../backend/data/fixtures/sinhvien/simulate.json";
import { incomeSplit } from "../../src/lib/planDraft";
import { eventRows, notableRows } from "../../src/lib/simulation";
import type { Plan, SimulationResult } from "../../src/lib/types";

const plan = svPlan as unknown as Plan;
const sim = svSim as unknown as SimulationResult;
const funds = plan.funds.map((f) => f.fund);

describe("danh sách sự kiện mô phỏng", () => {
  it("gộp mỗi khoản tiền về với lần chia cùng ngày thành một dòng", () => {
    const rows = eventRows(sim, funds, incomeSplit(plan)?.allocations);
    const incomes = sim.events.filter((e) => e.kind === "income").length;
    expect(rows.filter((r) => r.kind === "income").length).toBe(incomes);
    expect(rows.some((r) => r.kind === "income_split")).toBe(false);
    const first = rows.find((r) => r.kind === "income")!;
    expect(first.split!.length).toBeGreaterThan(0);
    expect(rows.length).toBe(sim.events.length - incomes);
  });

  it("mặc định chỉ dòng đáng chú ý, tối đa 8, tin xấu luôn còn", () => {
    const rows = eventRows(sim, funds, incomeSplit(plan)?.allocations);
    const shown = notableRows(rows, 8);
    expect(shown.length).toBeLessThanOrEqual(8);
    expect(shown.some((r) => r.kind === "payment" && !r.notable)).toBe(false);
    expect(shown.some((r) => r.kind === "shortfall")).toBe(true);
    expect(shown.some((r) => r.kind === "low_balance")).toBe(true);
    const dates = shown.map((r) => r.date);
    expect([...dates].sort()).toEqual(dates);
  });

  it("ví âm nhiều ngày gộp thành một dòng có số ngày", () => {
    const rows = eventRows(sim, funds);
    const n = sim.events.filter((e) => e.kind === "shortfall").length;
    const merged = notableRows(rows, 50).filter((r) => r.kind === "shortfall");
    expect(merged.length).toBe(1);
    expect(merged[0].count ?? 1).toBe(n);
  });

  it("khoản chia theo từng Quỹ (mỗi Quỹ một sự kiện) cũng gộp vào dòng tiền về", () => {
    const one: SimulationResult = {
      ...sim,
      events: [
        { date: "2026-10-06", kind: "income", fund_id: "vi", amount: 250000, note: "Phụ huynh bé Na" },
        { date: "2026-10-06", kind: "income_split", fund_id: "nha", amount: 112000, note: "ví → Quỹ Nhà" },
        { date: "2026-10-06", kind: "income_split", fund_id: "chi-tieu", amount: 105000, note: "ví → Chi tiêu" },
        { date: "2026-10-06", kind: "sweep_leftover", fund_id: "sinh-loi", amount: 2000, note: "" },
        { date: "2026-10-08", kind: "sweep_leftover", fund_id: "sinh-loi", amount: 3000, note: "" },
      ],
    };
    const rows = eventRows(one, funds);
    expect(rows[0].split).toEqual([
      { fundId: "nha", amount: 112000 },
      { fundId: "chi-tieu", amount: 105000 },
    ]);
    const shown = notableRows(rows);
    expect(shown.length).toBe(2);
    expect(shown[1]).toMatchObject({ kind: "sweep_leftover", count: 2, amount: 5000 });
  });
});
