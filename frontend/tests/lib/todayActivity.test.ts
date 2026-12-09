import { describe, expect, it } from "vitest";
import { singleUndo, todayActions, todaySummary } from "../../src/lib/todayActivity";
import type { ActionLog } from "../../src/lib/types";

const log = (over: Partial<ActionLog>): ActionLog => ({
  id: Math.random().toString(36).slice(2),
  at: "2026-11-02T09:00:00+07:00",
  action: "payment_routing",
  description: "",
  reason: "",
  rule_type: null,
  undo_until: "2026-11-03T09:00:00+07:00",
  undone: false,
  payload: {},
  ...over,
});

describe("Hôm nay Momchi đã …", () => {
  it("chỉ lấy việc hôm nay, chưa hoàn tác", () => {
    const xs = [log({}), log({ at: "2026-11-01T09:00:00+07:00" }), log({ undone: true })];
    expect(todayActions(xs, "2026-11-02")).toHaveLength(1);
  });

  it("gom theo loại việc thành một câu", () => {
    const xs = [
      log({ action: "income_split", payload: { amount: 10_000_000, moves: [{}, {}, {}, {}, {}] } }),
      log({}),
      log({}),
      log({ action: "wallet_float" }),
      log({ action: "goal_contribution" }),
    ];
    expect(todaySummary(xs)).toBe(
      "Hôm nay Momchi đã chia 10tr vào 5 Quỹ, trừ đúng Quỹ 2 khoản, nạp lại tiền sẵn trong ví 1 lần, 1 việc khác.",
    );
    expect(todaySummary([])).toBeNull();
  });

  it("nút Hoàn tác 1 chạm chỉ khi có đúng một việc còn trong hạn", () => {
    const now = new Date("2026-11-02T12:00:00+07:00");
    const one = log({ action: "income_split" });
    expect(singleUndo([one], now)?.id).toBe(one.id);
    expect(singleUndo([one, log({})], now)).toBeNull();
    expect(singleUndo([log({ undo_until: "2026-11-02T10:00:00+07:00" })], now)).toBeNull();
    // Lập Quỹ không hoàn tác được: vẫn còn nút cho việc trừ Quỹ.
    expect(singleUndo([log({ action: "create_fund", undo_until: null }), one], now)?.id).toBe(one.id);
  });

  it("duyệt kế hoạch và Cần tiền gấp có câu riêng, không thành 'việc khác'", () => {
    const xs = [
      log({ action: "create_fund", undo_until: null, payload: { funds: { nha: 1, "an-uong": 2, "du-phong": 3 } } }),
      log({}),
      log({ action: "rescue_advance" }),
    ];
    expect(todaySummary(xs)).toBe(
      "Hôm nay Momchi đã lập 3 Quỹ theo kế hoạch bạn duyệt, trừ đúng Quỹ 1 khoản, gom tiền cho 1 khoản cần gấp.",
    );
  });
});

describe("Nhà Mình không hoàn tác 1 chạm", () => {
  it("khoản gửi con không thành singleUndo, cả hai dạng mô tả", async () => {
    const { isFamilyTransfer } = await import("../../src/lib/family");
    expect(isFamilyTransfer("Trừ 100k Chuyển cho Lan qua Nhà Mình")).toBe(true);
    expect(isFamilyTransfer("Nhà Mình · Lan")).toBe(true);
    expect(isFamilyTransfer("Trừ 85k GrabFood vào Quỹ Ăn uống")).toBe(false);
    const now = new Date("2026-11-02T10:00:00+07:00");
    const family = log({ description: "Trừ 100k Chuyển cho Lan qua Nhà Mình" });
    expect(singleUndo([family], now)).toBeNull();
    const grab = log({ description: "Trừ 85k GrabFood" });
    expect(singleUndo([family, grab], now)?.id).toBe(grab.id);
  });
});
