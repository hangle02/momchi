import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { recentRecipients } from "../../src/pages/Pay";
import TransferSend from "../../src/components/pay/TransferSend";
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

const render = (props: Partial<Parameters<typeof TransferSend>[0]> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <TransferSend user="u" state={state} txs={[]} onBack={() => {}} onPaid={() => {}} {...props} />
    </MemoryRouter>,
  );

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

  it("bước chọn người: ô tìm người nhận, avatar người gần đây, nút Tiếp tục", () => {
    const html = render({ txs: [t("Mẹ", "2026-10-06")] });
    expect(html).toContain("Gần đây");
    expect(html).toContain("Mẹ");
    expect(html).toContain("Người nhận");
    expect(html).toContain("Tên hoặc số điện thoại");
    expect(html).toContain("Tiếp tục");
    expect(html).toContain('aria-label="Quay lại"');
  });

  it("có người nhận sẵn (quét QR cá nhân): vào thẳng bước số tiền, có chip số tiền nhanh và nguồn tiền", () => {
    const html = render({ initialRecipient: "Nguyễn Văn Hùng", initialAmount: 200_000 });
    expect(html).toContain("Nguyễn Văn Hùng");
    expect(html).toContain("Momchi kiểm tra trước khi chuyển");
    expect(html).toContain('value="200.000"');
    expect(html).toContain("500.000");
    expect(html).toContain("Lấy từ");
    expect(html).toContain("Quỹ Ăn uống");
    expect(html).toContain("Số tiền chuyển");
  });

  it("nguồn tiền thiếu thì nhắc trước khi bấm", () => {
    const html = render({ initialRecipient: "Mẹ", initialAmount: 1_500_000 });
    expect(html).toContain("thiếu");
  });

  it("không có Quỹ nào chuyển được thì nói rõ", () => {
    const html = render({ state: { ...state, funds: [{ ...fund, type: "buffer" }] } });
    expect(html).toContain("chưa có Quỹ nào chuyển tiền được");
  });
});
