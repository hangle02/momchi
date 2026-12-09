import { describe, expect, it } from "vitest";
import svPlan from "../../../backend/data/fixtures/sinhvien/plan.json";
import svSim from "../../../backend/data/fixtures/sinhvien/simulate.json";
import vpPlan from "../../../backend/data/fixtures/vanphong/plan.json";
import vpSim from "../../../backend/data/fixtures/vanphong/simulate.json";
import { buildAutonomy, loadApproved, saveApproved } from "../../src/lib/onboarding";
import {
  chartRows,
  defaultActive,
  FUND_COLORS,
  groupByDate,
  joinVi,
  MAX_SERIES,
  seriesList,
  seriesStats,
  summarize,
  toggleSeries,
  dayTones,
} from "../../src/lib/simulation";
import type { Plan, SimulationResult } from "../../src/lib/types";
import { WALLET_ID } from "../../src/lib/types";

const cases = [
  { plan: svPlan as unknown as Plan, sim: svSim as unknown as SimulationResult },
  { plan: vpPlan as unknown as Plan, sim: vpSim as unknown as SimulationResult },
];

describe("series biểu đồ", () => {
  it("mỗi Quỹ + ví có màu riêng; ví cuối, nét đứt", () => {
    for (const { plan, sim } of cases) {
      const s = seriesList(sim, plan.funds.map((f) => f.fund));
      expect(s.map((x) => x.id).sort()).toEqual(Object.keys(sim.balances).sort());
      expect(s[s.length - 1]).toMatchObject({ id: WALLET_ID, dashed: true });
      const fundColors = s.filter((x) => x.id !== WALLET_ID).map((x) => x.color);
      expect(new Set(fundColors).size).toBe(Math.min(fundColors.length, FUND_COLORS.length));
    }
  });

  it("mặc định tối đa 6 đường, luôn có ví; không bật quá 6", () => {
    // Cần nhiều đường hơn MAX_SERIES: An có 6 Quỹ + ví.
    const { plan, sim } = cases[1];
    const s = seriesList(sim, plan.funds.map((f) => f.fund));
    const active = defaultActive(s);
    expect(active.length).toBe(Math.min(MAX_SERIES, s.length));
    expect(active).toContain(WALLET_ID);
    const extra = s.find((x) => !active.includes(x.id))!;
    expect(toggleSeries(active, extra.id)).toEqual(active);
    const off = toggleSeries(active, active[0]);
    expect(off.length).toBe(active.length - 1);
    expect(toggleSeries(off, extra.id)).toContain(extra.id);
  });

  it("chartRows khớp days × balances", () => {
    const { sim } = cases[1];
    const rows = chartRows(sim);
    expect(rows.length).toBe(sim.days.length);
    expect(rows[3][WALLET_ID]).toBe(sim.balances[WALLET_ID][3]);
    expect(seriesStats([5, 2, 8])).toEqual({ start: 5, min: 2, end: 8 });
    expect(seriesStats([])).toEqual({ start: 0, min: 0, end: 0 });
  });
});

describe("tóm tắt mô phỏng", () => {
  it("không có tiền 'dư thêm': cuối kỳ = baseline (+ lãi), để riêng = set_aside", () => {
    for (const { plan, sim } of cases) {
      const s = summarize(sim, plan.funds.map((f) => f.fund));
      expect(s.setAside).toBe(sim.set_aside);
      expect(s.planEnd - s.interest).toBe(s.baselineEnd);
      expect(s.interest).toBeGreaterThanOrEqual(0);
    }
  });

  it("đếm lần Quỹ không đủ, ngày ví âm; tiền nhà luôn đủ khi Quỹ hóa đơn không bị thiếu", () => {
    const { plan, sim } = cases[0];
    const funds = plan.funds.map((f) => f.fund);
    const s = summarize(sim, funds);
    expect(s.lowCount).toBe(sim.events.filter((e) => e.kind === "low_balance").length);
    expect(s.shortfallDays).toBe(3);
    expect(s.billsAlwaysOk).toBe(true);
    expect(s.setAsideFunds).toEqual(["Dự phòng"]);

    const broken: SimulationResult = {
      ...sim,
      events: [...sim.events, { date: "2026-10-05", kind: "low_balance", fund_id: "nha", amount: 1, note: "" }],
    };
    expect(summarize(broken, funds).billsAlwaysOk).toBe(false);
  });

  it("joinVi + groupByDate", () => {
    expect(joinVi(["Dự phòng"])).toBe("Dự phòng");
    expect(joinVi(["A", "B", "C"])).toBe("A, B và C");
    const g = groupByDate(cases[0].sim.events);
    for (let i = 1; i < g.length; i++) expect(g[i - 1].date < g[i].date).toBe(true);
    expect(g.reduce((n, x) => n + x.events.length, 0)).toBe(cases[0].sim.events.length);
  });
});

describe("buildAutonomy", () => {
  it("mặc định Hỏi trước + bật trừ đúng Quỹ", () => {
    const a = buildAutonomy("ask_first", true);
    expect(a).toMatchObject({ paused: false, default_level: "ask_first", max_auto_amount: 300_000 });
    expect(a.per_action).toEqual({ payment_routing: "auto_notify", wallet_float: "auto_notify" });
  });

  it("tắt công tắc thì trừ Quỹ không cao hơn Hỏi trước", () => {
    expect(buildAutonomy("auto_notify", false).per_action.payment_routing).toBe("ask_first");
    expect(buildAutonomy("suggest_only", false).per_action.payment_routing).toBe("suggest_only");
  });

  it("lưu kế hoạch đã duyệt theo hồ sơ", () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const data = { plan: cases[0].plan, autonomy: buildAutonomy("ask_first", true), approved_at: "x" };
    saveApproved("sinhvien", data, s);
    expect(loadApproved("sinhvien", s)).toEqual(data);
    expect(loadApproved("vanphong", s)).toBeNull();
  });
});

describe("dayTones", () => {
  it("một ô mỗi ngày, số ô không êm = số ngày tiền căng", () => {
    for (const [p, sim] of [[svPlan, svSim], [vpPlan, vpSim]] as const) {
      const r = sim as unknown as SimulationResult;
      const tones = dayTones(r);
      expect(tones).toHaveLength(r.days.length);
      const funds = (p as unknown as Plan).funds.map((i) => i.fund);
      expect(tones.filter((t) => t !== "ok")).toHaveLength(summarize(r, funds).tightDays);
    }
  });
});
