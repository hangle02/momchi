import { describe, expect, it } from "vitest";
import svPlan from "../../../backend/data/fixtures/sinhvien/plan.json";
import { DEFAULT_LEVEL, oneTapApproval, simLineParts } from "../../src/lib/onboarding";
import type { Fund, Plan, SimEvent, SimulationResult } from "../../src/lib/types";

const plan = svPlan as unknown as Plan;

const bills = { id: "nha", name: "Quỹ Nhà", type: "bills" } as Fund;
const buffer = { id: "du-phong", name: "Quỹ Dự phòng", type: "buffer" } as Fund;

function sim(setAside: number, events: SimEvent[] = []): SimulationResult {
  return {
    days: ["2026-10-01", "2026-10-02"],
    balances: {},
    events,
    baseline_end_balance: 1_000_000,
    plan_end_balance: 1_000_000,
    set_aside: setAside,
    coverage: {},
  };
}
const low = (fund_id: string, date = "2026-10-02"): SimEvent => ({
  date,
  kind: "low_balance",
  fund_id,
  amount: 0,
  note: "",
});

describe("oneTapApproval (Dùng kế hoạch này)", () => {
  it("gửi đúng kế hoạch, mức mặc định Hỏi trước và bật trừ đúng Quỹ", () => {
    const body = oneTapApproval(plan);
    expect(body.plan).toBe(plan);
    expect(DEFAULT_LEVEL).toBe("ask_first");
    expect(body.autonomy?.default_level).toBe("ask_first");
    expect(body.autonomy?.paused).toBe(false);
    expect(body.autonomy?.per_action).toEqual({ payment_routing: "auto_notify", wallet_float: "auto_notify" });
  });
});

describe("simLineParts (câu chạy thử ở /plan)", () => {
  it("hóa đơn đủ + để riêng được: nối bằng 'và'", () => {
    expect(simLineParts(sim(838_000), [bills, buffer])).toEqual({
      bills: "tiền nhà, hóa đơn luôn đủ",
      setAside: 838_000,
      joiner: "và",
      tightDays: 0,
    });
  });

  it("hóa đơn đủ nhưng chưa để riêng được: nối bằng 'nhưng' như ResultCard", () => {
    const p = simLineParts(sim(0), [bills, buffer]);
    expect(p?.joiner).toBe("nhưng");
    expect(p?.setAside).toBe(0);
  });

  it("hóa đơn có lúc thiếu: nói thật, đếm ngày căng", () => {
    const p = simLineParts(sim(0, [low("nha"), low("du-phong", "2026-10-01")]), [bills, buffer]);
    expect(p?.bills).toBe("tiền nhà có lúc chưa đủ");
    expect(p?.joiner).toBe("và");
    expect(p?.tightDays).toBe(2);
  });

  it("không có Quỹ hóa đơn: chỉ một vế", () => {
    expect(simLineParts(sim(500_000), [buffer])).toEqual({
      bills: null,
      setAside: 500_000,
      joiner: null,
      tightDays: 0,
    });
  });

  it("không có ngày nào / không có kết quả thì không nói gì", () => {
    expect(simLineParts(null, [bills])).toBeNull();
    expect(simLineParts({ ...sim(1), days: [] }, [bills])).toBeNull();
  });

  it("không bao giờ nói 'dư thêm'", () => {
    for (const s of [sim(0), sim(838_000), sim(0, [low("nha")])]) {
      expect(JSON.stringify(simLineParts(s, [bills, buffer]))).not.toMatch(/dư thêm/);
    }
  });
});
