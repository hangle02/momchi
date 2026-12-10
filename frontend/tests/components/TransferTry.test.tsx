import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import TransferTry, { recipientNote, ShortTransfer } from "../../src/components/home/TransferTry";
import { DEMO_TRANSFER, transferPayment, transferSources } from "../../src/lib/payments";
import type { Fund, RescueRequest, TransferCheck, UserState } from "../../src/lib/types";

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
    expect(html).toContain("Momchi kiểm tra trước khi chuyển");
    expect(html).toContain("Quỹ Nhà &amp; Hóa đơn");
    expect(html).not.toContain("Quỹ Dự phòng");
    expect(html).not.toContain("Kiểm trước, tin sau");
  });

  it("QR cá nhân: có ô nhập số tiền, mã không kèm số tiền thì ô trống", () => {
    const html = renderToStaticMarkup(
      <TransferTry user="u" state={state} onPaid={() => {}} initialRecipient="Nguyễn Văn Hùng" amountEditable />,
    );
    expect(html).toContain("Chuyển tiền cho Nguyễn Văn Hùng");
    expect(html).toContain("Số tiền");
    expect(html).toMatch(/<input[^>]*value=""/);
    const pre = renderToStaticMarkup(
      <TransferTry user="u" state={state} onPaid={() => {}} initialRecipient="A" initialAmount={2_000_000} amountEditable />,
    );
    expect(pre).toContain('value="2.000.000"');
  });

  it("không có Quỹ nào thì không hiện", () => {
    const empty = { ...state, funds: [fund("du-phong", "Quỹ Dự phòng", "buffer")] };
    expect(renderToStaticMarkup(<TransferTry user="u" state={empty} onPaid={() => {}} />)).toBe("");
  });

  describe("chuyển thiếu tiền: gom từ Quỹ khác", () => {
    const rescue: RescueRequest = { amount: 1_200_000, reason: "Chuyển cho Mẹ 1,2tr", is_need: true };
    const chk = (over: Partial<TransferCheck>): TransferCheck => ({
      level: "ok",
      signals: [],
      checklist: [],
      message: "",
      ...over,
    });
    const render = (check: TransferCheck | null, r: RescueRequest | null = rescue, who = "Mẹ") =>
      renderToStaticMarkup(
        <MemoryRouter>
          <ShortTransfer recipient={who} amount={1_200_000} fundName="Quỹ Ăn uống" check={check} rescue={r} onLater={() => {}} />
        </MemoryRouter>,
      );

    it("người quen chưa bị báo cáo: mời gom & chuyển luôn, không cảnh báo", () => {
      const html = render(chk({ trusted: true }));
      expect(html).toContain("Gom &amp; chuyển cho Mẹ");
      expect(html).toContain("btn btn-primary");
      expect(html).not.toContain("Khoan đã");
    });

    it("người nhận mới: cảnh báo trước, nút chính là để mai, vẫn gom được", () => {
      const html = render(chk({ trusted: false, signals: [{ kind: "new_recipient", text: "" }] }), rescue, "Hùng");
      expect(html).toContain("Khoan đã");
      expect(html).toContain("Bạn chưa từng chuyển tiền cho Hùng.");
      expect(html).toContain("Để mai chuyển");
      expect(html).toContain("Mình đã kiểm tra, vẫn gom");
      expect(html).toContain("gọi lại đúng số");
      expect(html).not.toContain("btn btn-primary");
    });

    it("bị báo cáo: cảnh báo nói rõ đã bị báo cáo dù từng chuyển", () => {
      const html = render(chk({ level: "caution", signals: [{ kind: "reported", text: "" }] }), rescue, "Phát");
      expect(html).toContain("Phát đã bị nhiều người dùng báo cáo");
      expect(html).toContain("Mình đã kiểm tra, vẫn gom");
    });

    it("không có gợi ý gom thì chỉ báo chưa chuyển", () => {
      const html = render(chk({ trusted: true }), null);
      expect(html).toContain("nên Momchi chưa chuyển");
      expect(html).not.toContain("Gom");
    });

    it("dòng nhỏ dưới tên người nhận", () => {
      expect(recipientNote(null)).toBe("Momchi kiểm tra trước khi chuyển");
      expect(recipientNote(chk({ trusted: true }))).toBe("Người bạn từng chuyển");
      expect(recipientNote(chk({}))).toBe("Người nhận mới");
      expect(recipientNote(chk({ signals: [{ kind: "reported", text: "" }] }))).toBe("Đã bị nhiều người báo cáo");
    });
  });
});
