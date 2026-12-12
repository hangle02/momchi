import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RescueReceipt, receiptTime, rescueAmount, rescueKind } from "../../src/components/pay/RescueConfirm";
import type { RescueConfirmResult, RescuePlan, UserState } from "../../src/lib/types";

const state = {
  user_id: "sinhvien:t",
  today: "2026-11-02",
  wallet_balance: 120_000,
  funds: [
    { id: "du-phong", name: "Quỹ Dự phòng", emoji: "", type: "buffer", balance: 45_000, interest_on: false, categories: [], ai_locked: false },
  ],
} as unknown as UserState;

const plan = {
  id: "rescue-1",
  need: 300_000,
  reason: "Sửa xe",
  is_need: true,
  layer: 1,
  sources: [
    { kind: "fund", label: "Quỹ Dự phòng", amount: 300_000, available_on: "2026-11-02", certainty: 1, fund_id: "du-phong" },
    { kind: "family", label: "Nhờ gia đình", amount: 0, available_on: "2026-11-02", certainty: 0.5, fund_id: null },
  ],
  advances: [],
  shortfall: 0,
  checkpoint: null,
  summary: "",
  payment: { tx_id: "tx-9", merchant: "Tiệm xe Minh", raw_desc: "Thanh toán QR" },
} as unknown as RescuePlan;

const result = (over: Partial<RescueConfirmResult> = {}): RescueConfirmResult => ({
  state,
  plan,
  action: {
    id: "act-1", at: "2026-11-02T14:05:00+07:00", action: "rescue", description: "", reason: "",
    rule_type: null, undo_until: null, undone: false, payload: {},
  },
  proposals: [],
  transaction: null,
  message: "",
  ...over,
});

describe("RescueConfirm helpers", () => {
  it("loại giao dịch theo khoản gốc", () => {
    expect(rescueKind(plan)).toBe("pay");
    expect(rescueKind({ payment: { tx_id: "x", merchant: "Lan", raw_desc: "Chuyển tiền cho Lan" } })).toBe("transfer");
    expect(rescueKind({ payment: null })).toBe("hold");
  });

  it("số tiền: trả đúng khoản cần chi; gom về ví thì cả phần đã gom", () => {
    expect(rescueAmount(plan, 350_000)).toBe(300_000);
    expect(rescueAmount({ ...plan, payment: null }, 350_000)).toBe(350_000);
  });

  it("thời gian biên nhận", () => {
    expect(receiptTime("2026-11-02T14:05:00+07:00", "2026-11-02")).toBe("14:05 · 2/11/2026");
    expect(receiptTime(null, "2026-11-02")).toBe("2/11/2026");
  });
});

describe("RescueReceipt", () => {
  it("như biên nhận ví: thành công, số tiền, người nhận, Quỹ bị trừ, ví sau, thời gian, mã", () => {
    const out = renderToStaticMarkup(
      <RescueReceipt
        result={result({
          transaction: {
            id: "tx-rescue-7", date: "2026-11-02", amount: 300_000, direction: "out", merchant: "Tiệm xe Minh",
            raw_desc: "", channel: "confirm", category: null, is_recurring: false, is_unexpected: false, fund_id: null,
          },
        })}
      />,
    );
    expect(out).toContain("Thanh toán thành công");
    expect(out).toContain("Cho Tiệm xe Minh");
    expect(out).toContain("Quỹ Dự phòng");
    expect(out).toContain("Ví sau giao dịch");
    expect(out).toContain("14:05 · 2/11/2026");
    expect(out).toContain("tx-rescue-7");
    expect(out).not.toContain("Nhờ gia đình"); // nguồn lớp 2 không phải tiền đã chuyển
  });

  it("gom về ví: tiêu đề riêng", () => {
    const out = renderToStaticMarkup(<RescueReceipt result={result({ plan: { ...plan, payment: null } })} />);
    expect(out).toContain("Đã gom về Ví MoMo");
    expect(out).toContain("Giữ riêng trong Ví MoMo");
  });
});
