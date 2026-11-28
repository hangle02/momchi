import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TransferTry from "../../src/components/home/TransferTry";
import { DEMO_TRANSFER, transferPayment, transferSources } from "../../src/lib/payments";
import type { Fund, UserState } from "../../src/lib/types";

const fund = (id: string, name: string, type: Fund["type"]): Fund => ({
  id,
  name,
  emoji: "",
  type,
  balance: 1_000_000,
  interest_on: false,
  categories: [],
  ai_locked: false,
});

const funds = [
  fund("an-uong", "Quỹ Ăn uống", "spending"),
  fund("du-phong", "Quỹ Dự phòng", "buffer"),
  fund("nha", "Quỹ Nhà & Hóa đơn", "bills"),
];

const state: UserState = {
  user_id: "u",
  today: "2026-11-02",
  funds,
  wallet_balance: 100_000,
  rules: [],
  advances: [],
  autonomy: { paused: false, per_action: {}, default_level: "ask_first", max_auto_amount: 300_000, snooze_days: 7 },
  overrides: [],
  plan_approved: true,
};

describe("chốt chặn chuyển tiền (README §6)", () => {
  it("nguồn tiền: bỏ Quỹ Dự phòng, Quỹ Nhà lên đầu", () => {
    expect(transferSources(funds).map((f) => f.id)).toEqual(["nha", "an-uong"]);
  });

  it("xác nhận chuyển = trả thẳng từ Quỹ đã chọn", () => {
    expect(transferPayment("Hùng", 1_500_000, "nha")).toEqual({
      merchant: "Hùng",
      raw_desc: "Chuyển tiền",
      amount: 1_500_000,
      channel: "confirm",
      fund_id: "nha",
    });
  });

  it("hiện khoản chuyển thử cho người nhận mới, chưa có thẻ cảnh báo", () => {
    const html = renderToStaticMarkup(<TransferTry user="vanphong" state={state} onPaid={() => {}} />);
    expect(html).toContain(`Chuyển tiền cho ${DEMO_TRANSFER.recipient}`);
    expect(html).toContain("Người nhận mới");
    expect(html).toContain("Quỹ Nhà &amp; Hóa đơn");
    expect(html).not.toContain("Quỹ Dự phòng");
    expect(html).not.toContain("Kiểm trước, tin sau");
  });

  it("không có Quỹ nào thì không hiện", () => {
    const empty = { ...state, funds: [fund("du-phong", "Quỹ Dự phòng", "buffer")] };
    expect(renderToStaticMarkup(<TransferTry user="u" state={empty} onPaid={() => {}} />)).toBe("");
  });
});
