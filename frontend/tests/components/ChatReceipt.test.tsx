import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import ChatComposer from "../../src/components/chat/ChatComposer";
import RecordTransaction from "../../src/components/home/RecordTransaction";
import { ReceiptDraft } from "../../src/pages/Chat";
import { presetFromReceipt, receiptTone } from "../../src/lib/receipt";
import type { Fund, ReceiptRead, UserState } from "../../src/lib/types";
import { useChatThread } from "../../src/lib/useChatThread";

const fund = (id: string, categories: string[]): Fund => ({
  id,
  name: id === "an-uong" ? "Quỹ Ăn uống" : "Quỹ Đi lại",
  emoji: "",
  type: "spending",
  balance: 500_000,
  interest_on: false,
  categories,
  ai_locked: false,
});
const funds = [fund("di-lai", ["di_chuyen"]), fund("an-uong", ["an_uong"])];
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
const read = (over: Partial<ReceiptRead> = {}): ReceiptRead => ({
  merchant: "Phở Thìn",
  amount: 65_000,
  category: "an_uong" as ReceiptRead["category"],
  source: "ai",
  note: "Momchi đọc từ ảnh hóa đơn.",
  ...over,
});
const html = (el: JSX.Element) => renderToStaticMarkup(<StaticRouter location="/chat">{el}</StaticRouter>);

describe("ảnh hóa đơn → khoản chi", () => {
  it("điền sẵn số tiền, nơi chi và Quỹ giữ danh mục của hóa đơn", () => {
    expect(presetFromReceipt(read(), funds)).toEqual({
      direction: "out",
      amount: "65.000",
      merchant: "Phở Thìn",
      fund_id: "an-uong",
    });
    expect(presetFromReceipt(read({ category: null }), funds).fund_id).toBe("");
    expect(presetFromReceipt(read({ source: "none", amount: null }), funds)).toEqual({ direction: "out" });
  });

  it("màu khung theo nguồn đọc", () => {
    expect(receiptTone(read())).toContain("mint");
    expect(receiptTone(read({ source: "demo" }))).toContain("amber");
    expect(receiptTone(read({ source: "none" }))).toContain("raised");
  });

  it("ô chat có nút gửi ảnh hóa đơn khi được bật", () => {
    function Harness({ attach }: { attach: boolean }) {
      const thread = useChatThread("u", []);
      return <ChatComposer thread={thread} onAttach={attach ? () => {} : undefined} />;
    }
    expect(html(<Harness attach />)).toContain('aria-label="Gửi ảnh hóa đơn"');
    expect(html(<Harness attach={false} />)).not.toContain("Gửi ảnh hóa đơn");
  });

  it("chat: đọc xong thì hiện Momchi đọc được gì + form ghi điền sẵn", () => {
    const out = html(
      <ReceiptDraft user="u" state={state} reading={false} read={read()} error={null} onClose={() => {}} />,
    );
    expect(out).toContain("Đọc được:");
    expect(out).toContain("Phở Thìn");
    expect(out).toContain('value="65.000"');
    expect(out).toContain("Ghi khoản chi từ ảnh hóa đơn");
    expect(out).toContain("Ghi lại");
  });

  it("chat: đang đọc / lỗi / chưa có ảnh", () => {
    const base = { user: "u", state, read: null, onClose: () => {} };
    expect(html(<ReceiptDraft {...base} reading error={null} />)).toContain("Momchi đang đọc hóa đơn");
    expect(html(<ReceiptDraft {...base} reading={false} error="Ảnh lớn quá" />)).toContain("Ảnh lớn quá");
    expect(html(<ReceiptDraft {...base} reading={false} error={null} />)).toBe("");
  });

  it("Nhập số tiền: có nút đọc từ ảnh hóa đơn khi bật receipt", () => {
    expect(html(<RecordTransaction user="u" state={state} initialOpen receipt />)).toContain("Đọc từ ảnh hóa đơn");
    expect(html(<RecordTransaction user="u" state={state} initialOpen />)).not.toContain("Đọc từ ảnh hóa đơn");
  });
});
