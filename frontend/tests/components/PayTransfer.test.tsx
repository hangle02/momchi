import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { recentRecipients, TransferFlow } from "../../src/pages/Pay";
import type { Fund, Transaction, UserState } from "../../src/lib/types";

const t = (merchant: string, date: string, over: Partial<Transaction> = {}): Transaction =>
  ({
    id: `${merchant}-${date}`,
    date,
    amount: 100_000,
    direction: "out",
    merchant,
    raw_desc: "",
    channel: "transfer",
    ...over,
  }) as Transaction;

const fund: Fund = {
  id: "an-uong",
  name: "Quỹ Ăn uống",
  emoji: "",
  type: "spending",
  balance: 1_000_000,
  interest_on: false,
  categories: [],
  ai_locked: false,
};

const state: UserState = {
  user_id: "u",
  today: "2026-11-02",
  funds: [fund],
  wallet_balance: 100_000,
  rules: [],
  advances: [],
  autonomy: { paused: false, per_action: {}, default_level: "ask_first", max_auto_amount: 300_000, snooze_days: 7 },
  overrides: [],
  plan_approved: true,
};

describe("Thanh toán: Chuyển tiền", () => {
  it("người nhận gần đây: mới nhất trước, không trùng, chỉ chuyển khoản đi", () => {
    const txs = [
      t("Mẹ", "2026-10-06"),
      t("Chủ nhà anh Tuấn", "2026-10-05"),
      t(" mẹ ", "2026-09-06"),
      t("Highlands", "2026-10-30", { channel: "linked" }),
      t("Lương", "2026-10-31", { direction: "in" }),
    ];
    expect(recentRecipients(txs)).toEqual(["Mẹ", "Chủ nhà anh Tuấn"]);
    expect(recentRecipients(txs, 1)).toEqual(["Mẹ"]);
  });

  it("hiện người gần đây và ô nhập người nhận", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TransferFlow user="u" state={state} ready txs={[t("Mẹ", "2026-10-06")]} onResult={() => {}} />
      </MemoryRouter>,
    );
    expect(html).toContain("Gần đây");
    expect(html).toContain("Mẹ");
    expect(html).toContain("Người nhận");
    expect(html).toContain("Tiếp tục");
  });

  it("chưa có kế hoạch Quỹ thì nhắc lập trước", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TransferFlow user="u" state={state} ready={false} txs={[]} onResult={() => {}} />
      </MemoryRouter>,
    );
    expect(html).toContain("Lập kế hoạch Quỹ trước");
  });
});
