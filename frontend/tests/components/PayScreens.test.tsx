import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import MerchantConfirm from "../../src/components/pay/MerchantConfirm";
import PayReceipt from "../../src/components/pay/PayReceipt";
import ReceiveQr from "../../src/components/pay/ReceiveQr";
import { AUTO_SOURCE, defaultTransferSource, initialOf, merchantSources, sourceShortfall, transferSourceList } from "../../src/lib/paySources";
import type { Fund, RouteResult, UserState, WalletHold } from "../../src/lib/types";

const anUong: Fund = {
  id: "an-uong",
  name: "Quỹ Ăn uống",
  emoji: "",
  type: "spending",
  balance: 300_000,
  interest_on: false,
  categories: ["an_uong"],
  ai_locked: false,
};
const nha: Fund = { ...anUong, id: "nha", name: "Quỹ Nhà & Hóa đơn", type: "bills", categories: [] };
const duPhong: Fund = { ...anUong, id: "du-phong", name: "Quỹ Dự phòng", type: "buffer", categories: [] };

const state: UserState = {
  user_id: "u",
  today: "2026-11-02",
  funds: [anUong, nha, duPhong],
  wallet_balance: 50_000,
  rules: [],
  advances: [],
  autonomy: { paused: false, per_action: {}, default_level: "ask_first", max_auto_amount: 300_000, snooze_days: 7 },
  overrides: [],
  plan_approved: true,
};

const hold = {
  id: "h1",
  reason: "tiền thuốc",
  amount: 200_000,
  used: 50_000,
  released: 0,
  status: "active",
  created: "2026-11-01",
} as unknown as WalletHold;

describe("nguồn tiền", () => {
  it("quét mã cửa hàng: tiền đã gom trước, rồi Quỹ chi tiêu; không còn mục Momchi tự chọn", () => {
    const list = merchantSources({ ...state, holds: [hold] });
    expect(list.map((s) => s.kind)).toEqual(["hold", "fund"]);
    expect(list[0]).toMatchObject({ value: "hold:h1", balance: 150_000 });
    expect(list[1].value).toBe("an-uong");
    expect(list.some((s) => s.value === AUTO_SOURCE)).toBe(false);
  });

  it("Quỹ Momchi đoán đứng đầu nhóm Quỹ; Quỹ Nhà & Hóa đơn được thêm khi là Quỹ đoán", () => {
    const an2: Fund = { ...anUong, id: "di-chuyen", name: "Quỹ Di chuyển" };
    const funds = [anUong, an2, nha, duPhong];
    expect(merchantSources({ funds }, "di-chuyen").map((s) => s.value)).toEqual(["di-chuyen", "an-uong"]);
    expect(merchantSources({ funds }, "nha").map((s) => s.value)).toEqual(["nha", "an-uong", "di-chuyen"]);
    expect(merchantSources({ funds }, "du-phong").map((s) => s.value)).toEqual(["an-uong", "di-chuyen"]);
  });

  it("chuyển tiền: Quỹ Nhà & Hóa đơn trước, không có Quỹ Dự phòng", () => {
    expect(transferSourceList(state).map((s) => s.value)).toEqual(["nha", "an-uong"]);
  });

  it("chuyển tiền chọn sẵn Quỹ đầu tiên còn tiền", () => {
    const empty = { ...nha, balance: 0 };
    expect(defaultTransferSource(transferSourceList({ funds: [anUong, empty] }))).toBe("an-uong");
    expect(defaultTransferSource(transferSourceList({ funds: [{ ...anUong, balance: 0 }, empty] }))).toBe("nha");
    expect(defaultTransferSource([])).toBe("");
  });

  it("thiếu bao nhiêu: chỉ tính khi biết số dư", () => {
    const [f] = transferSourceList({ funds: [anUong] });
    expect(sourceShortfall(f, 500_000)).toBe(200_000);
    expect(sourceShortfall(f, 100_000)).toBe(0);
    expect(sourceShortfall({ value: "", kind: "auto", title: "x" }, 9_000_000)).toBe(0);
  });

  it("chữ cái avatar: người lấy tên, cửa hàng lấy chữ đầu", () => {
    expect(initialOf("Nguyễn Văn Hùng", true)).toBe("H");
    expect(initialOf("phở Thìn", false)).toBe("P");
    expect(initialOf("  ", true)).toBe("?");
  });
});

describe("Xác nhận thanh toán", () => {
  const render = (qr: Parameters<typeof MerchantConfirm>[0]["qr"]) =>
    renderToStaticMarkup(
      <MerchantConfirm user="u" state={state} qr={qr} onBack={() => {}} onPaid={() => {}} />,
    );

  it("mã kèm số tiền: số tiền cố định, đang hỏi Quỹ, nút chọn nguồn tiền, thanh tổng tiền", () => {
    const html = render({ id: "pho", kind: "merchant", name: "Phở Thìn", note: "Quán ăn", amount: 60_000 });
    expect(html).toContain("Xác nhận thanh toán");
    expect(html).toContain("Phở Thìn");
    expect(html).toContain("60.000");
    expect(html).not.toContain("<input");
    expect(html).toContain("Momchi đang chọn Quỹ");
    expect(html).not.toContain("Momchi tự chọn");
    expect(html).toContain("nguồn tiền</button>");
    expect(html).toContain("Tổng thanh toán");
    expect(html).toContain("btn-primary");
    expect((html.match(/btn-primary/g) ?? []).length).toBe(1);
  });

  it("mã tĩnh: có ô nhập số tiền và câu nhắc", () => {
    const html = render({ id: "banhmi", kind: "merchant", name: "Tiệm bánh mì", note: "Quán ăn" });
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain("Mã này không kèm số tiền");
  });
});

describe("Biên lai", () => {
  const base: RouteResult = {
    status: "applied",
    decision: {
      tx_id: "t1",
      category: "an_uong",
      sources: [["an-uong", 60_000]],
      fund_id: "an-uong",
      confidence: 1,
      needs_confirmation: false,
      note: "",
      timing: "pay_from_fund",
      topup_before: 0,
      refill_after: 0,
      shortfall: 0,
    },
    transaction: {
      id: "t1",
      date: "2026-11-02",
      amount: 60_000,
      direction: "out",
      merchant: "Phở Thìn",
      raw_desc: "Phở Thìn",
      channel: "confirm",
      category: "an_uong",
      is_recurring: false,
      is_unexpected: false,
      fund_id: "an-uong",
    },
    action: null,
    proposals: [],
    rescue: null,
    message: "Đã trả 60k từ Quỹ Ăn uống.",
    state,
  } as unknown as RouteResult;

  const render = (r: RouteResult, kind: "pay" | "transfer" = "pay") =>
    renderToStaticMarkup(
      <MemoryRouter>
        <PayReceipt user="u" state={state} result={r} kind={kind} onDone={() => {}} onAgain={() => {}} />
      </MemoryRouter>,
    );

  it("thành công: tiêu đề, số tiền lớn, Quỹ bị trừ, ngày, nút Xong", () => {
    const html = render(base);
    expect(html).toContain("Thanh toán thành công");
    expect(html).toContain("60.000");
    expect(html).toContain("Quỹ Ăn uống");
    expect(html).toContain("2/11/2026");
    expect(html).toContain("Xong");
    expect(html).toContain("Giao dịch khác");
  });

  it("chuyển tiền ghi Đến người nhận", () => {
    const html = render(base, "transfer");
    expect(html).toContain("Chuyển tiền thành công");
    expect(html).toContain("Đến Phở Thìn");
  });

  it("thất bại có ứng cứu: nút chính mở Cần tiền gấp, không liệt kê Quỹ bị trừ", () => {
    const html = render({
      ...base,
      status: "failed",
      rescue: { amount: 60_000, reason: "Phở Thìn" } as RouteResult["rescue"],
    });
    expect(html).toContain("Chưa thanh toán được");
    expect(html).toContain("Mở Cần tiền gấp");
    expect(html).toContain("/rescue?amount=60000");
    expect(html).not.toContain("còn ");
    expect(html).not.toContain(">Xong<");
  });
});

describe("QR nhận tiền", () => {
  it("mã của bạn có tên và ghi rõ là mã demo", () => {
    const html = renderToStaticMarkup(<ReceiveQr name="An" onBack={() => {}} />);
    expect(html).toContain("QR nhận tiền");
    expect(html).toContain("Mã QR nhận tiền của An");
    expect(html).toContain("không nhận tiền thật");
    expect(html).toContain("Thêm số tiền vào mã");
  });
});
