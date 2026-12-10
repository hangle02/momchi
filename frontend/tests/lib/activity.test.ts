import { describe, expect, it } from "vitest";
import {
  actionGlyph,
  actionGroup,
  addRecords,
  canUndo,
  clearActivity,
  demoNow,
  effectiveRules,
  emptyActivity,
  executedSentence,
  loadActivity,
  mergeActions,
  mergeProposals,
  pendingProposals,
  saveActivity,
} from "../../src/lib/activity";
import type { ActionLog, Proposal, Rule } from "../../src/lib/types";

function mem() {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
  };
}

function action(id: string, at: string, over: Partial<ActionLog> = {}): ActionLog {
  return {
    id,
    at,
    action: "payment_routing",
    description: id,
    reason: "",
    rule_type: null,
    undo_until: null,
    undone: false,
    payload: {},
    ...over,
  };
}

function proposal(id: string, over: Partial<Proposal> = {}): Proposal {
  return { id, kind: "transfer", payload: {}, reason: "", if_not: "", status: "pending", ...over };
}

describe("lưu theo hồ sơ + phiên", () => {
  it("lưu, đọc, xóa; phiên khác không thấy", () => {
    const s = mem();
    const act = { ...emptyActivity(), tickedOn: "2026-11-02" };
    saveActivity("sinhvien", act, s, "s1");
    expect(loadActivity("sinhvien", s, "s1").tickedOn).toBe("2026-11-02");
    expect(loadActivity("sinhvien", s, "s2")).toEqual(emptyActivity());
    clearActivity("sinhvien", s, "s1");
    expect(loadActivity("sinhvien", s, "s1")).toEqual(emptyActivity());
  });

  it("JSON hỏng → rỗng", () => {
    const s = mem();
    s.setItem("momchi:activity:u:s", "{oops");
    expect(loadActivity("u", s, "s")).toEqual(emptyActivity());
  });
});

describe("gộp Nhật ký", () => {
  it("bỏ trùng id, mới nhất trước, áp đã hoàn tác", () => {
    let act = addRecords(emptyActivity(), [action("a2", "2026-11-02T09:00:00+07:00"), null], []);
    act = { ...act, undone: ["a1"] };
    const out = mergeActions(
      [action("a1", "2026-11-01T08:00:00+07:00"), action("a2", "2026-11-02T09:00:00+07:00")],
      act,
    );
    expect(out.map((a) => a.id)).toEqual(["a2", "a1"]);
    expect(out[1].undone).toBe(true);
  });

  it("hoàn tác được trong 24 giờ theo đồng hồ demo", () => {
    const a = action("a", "2026-11-02T08:00:00+07:00", { undo_until: "2026-11-03T08:00:00+07:00" });
    const now = demoNow("2026-11-02", new Date("2026-05-01T03:00:00Z")); // 10:00 giờ VN
    expect(now).toBe(Date.parse("2026-11-02T10:00:00+07:00"));
    expect(canUndo(a, now)).toBe(true);
    expect(canUndo({ ...a, undone: true }, now)).toBe(false);
    expect(canUndo(a, demoNow("2026-11-04"))).toBe(false);
    expect(canUndo({ ...a, undo_until: null }, now)).toBe(false);
  });

  it("nhóm lọc Chi tiêu / Tiết kiệm", () => {
    expect(actionGroup(action("x", "", {}))).toBe("spending");
    expect(actionGroup(action("x", "", { action: "rule", rule_type: "sweep_leftover" }))).toBe(
      "saving",
    );
    expect(actionGroup(action("x", "", { action: "khac" }))).toBe("other");
    expect(actionGroup(action("x", "", { action: "release_hold" }))).toBe("saving");
  });
});

describe("gộp Lời dặn", () => {
  const restock = (id: string): Proposal =>
    proposal(id, {
      kind: "restock_reminder",
      payload: { merchant: "Watsons", expected_date: "2026-11-07" },
    });

  it("Lời dặn của phiên trước, bỏ trùng nhắc đồ dùng cùng cửa hàng + ngày", () => {
    const act = addRecords(emptyActivity(), [], [restock("p-restock-do-dung-20261107")]);
    const out = mergeProposals([restock("p-vanphong-1"), proposal("p2")], act);
    expect(out.map((p) => p.id)).toEqual(["p-restock-do-dung-20261107", "p2"]);
  });

  it("bỏ routing_confirm của fixture trỏ tới giao dịch không có; giữ của phiên", () => {
    const confirm = (id: string, tx: string) =>
      proposal(id, { kind: "routing_confirm", payload: { tx_id: tx } });
    const act = addRecords(emptyActivity(), [], [confirm("mine", "sim-1")]);
    const out = mergeProposals(
      [confirm("fixture", "demo-tx"), confirm("real", "tx-9")],
      act,
      new Set(["tx-9"]),
    );
    expect(out.map((p) => p.id)).toEqual(["mine", "real"]);
  });

  it("áp trạng thái đã chọn, chỉ lấy tối đa 3 đang chờ", () => {
    const act = { ...emptyActivity(), decided: { p1: "rejected" as const } };
    const out = mergeProposals(["p1", "p2", "p3", "p4", "p5"].map((id) => proposal(id)), act);
    expect(out[0].status).toBe("rejected");
    expect(pendingProposals(out).map((p) => p.id)).toEqual(["p2", "p3", "p4"]);
  });
});

describe("quy tắc đã sửa", () => {
  it("chỉ áp khi cùng loại ở cùng vị trí", () => {
    const rules: Rule[] = [
      { type: "goal_contribution", fund_id: "g", amount: 200_000, period: "weekly" },
      { type: "repay_first" },
    ];
    const act = {
      ...emptyActivity(),
      ruleEdits: {
        "0": { type: "goal_contribution", fund_id: "g", amount: 300_000, period: "weekly" } as Rule,
        "1": { type: "wallet_float", target: 1, top_up_from: "x", instant_topup: true } as Rule,
      },
    };
    const out = effectiveRules(rules, act);
    expect(out[0]).toMatchObject({ amount: 300_000 });
    expect(out[1]).toEqual({ type: "repay_first" });
  });
});

describe("việc đã làm đọc như lời kể, Lời dặn chờ mới có dấu hỏi", () => {
  it("executedSentence: câu mệnh lệnh -> \"Đã …\", idempotent, câu khác giữ nguyên", () => {
    expect(executedSentence("Cất 1k tiền thừa trong ví sang Quỹ Dự phòng")).toBe(
      "Đã cất 1k tiền thừa trong ví sang Quỹ Dự phòng.",
    );
    expect(executedSentence("Cất 1k tiền thừa sang Quỹ Dự phòng?")).toBe("Đã cất 1k tiền thừa sang Quỹ Dự phòng.");
    expect(executedSentence("Đã cất 1k tiền thừa sang Quỹ Dự phòng.")).toBe("Đã cất 1k tiền thừa sang Quỹ Dự phòng.");
    expect(executedSentence("Trừ 50k Grab vào Quỹ Ăn uống")).toBe("Trừ 50k Grab vào Quỹ Ăn uống");
  });

  it("Nhật ký đã làm: không còn dấu hỏi; Lời dặn chờ giữ nguyên câu hỏi", () => {
    const old = action("a1", "2026-11-02T21:00:00+07:00", {
      action: "sweep_leftover",
      description: "Cất 1k tiền thừa trong ví sang Quỹ Dự phòng",
      reason: "Cất 1k tiền thừa trong ví sang Quỹ Dự phòng? Ví vẫn giữ lại 0đ tiền sẵn.",
    });
    const [done] = mergeActions([old], emptyActivity());
    expect(done.description).toBe("Đã cất 1k tiền thừa trong ví sang Quỹ Dự phòng.");
    expect(done.reason).toBe("Ví vẫn giữ lại 0đ tiền sẵn.");
    expect(`${done.description} ${done.reason}`).not.toContain("?");

    const waiting = proposal("p1", { reason: "Cất 1k tiền thừa trong ví sang Quỹ Dự phòng? Ví vẫn giữ lại 0đ." });
    const [p] = mergeProposals([waiting], emptyActivity());
    expect(p.reason).toContain("Dự phòng? Ví");
  });

  it("actionGlyph: biểu tượng theo loại việc", () => {
    const g = (act: string, rule: string | null = null) =>
      actionGlyph(action("x", "2026-11-02T08:00:00+07:00", { action: act, rule_type: rule }));
    expect(g("sweep_leftover", "sweep_leftover")).toBe("sweep");
    expect(g("income_split", "on_income_split")).toBe("money-bag");
    expect(g("payment_routing")).toBe("bill");
    expect(g("rescue_advance")).toBe("siren");
    expect(g("repay_advance", "repay_first")).toBe("repay");
    expect(g("create_fund")).toBe("funds");
    expect(g("something_else")).toBeNull();
  });
});
