import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { HistoryList } from "../../src/pages/History";
import {
  DoneView,
  PickView,
  ReadingView,
  ReviewView,
  SplitEntryLink,
  UnreadableView,
} from "../../src/pages/ReceiptSplit";
import { groupByDay } from "../../src/lib/history";
import type { DraftItem } from "../../src/lib/receiptSplit";
import type {
  ActionLog,
  Fund,
  ReceiptItemsRead,
  ReceiptSplitResult,
  RouteResult,
  Transaction,
  UserState,
} from "../../src/lib/types";

const noop = () => {};
const wrap = (el: ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

const fund = (id: string, name: string, over: Partial<Fund> = {}): Fund => ({
  id,
  name,
  emoji: "",
  type: "spending",
  balance: 500_000,
  interest_on: false,
  categories: [],
  ai_locked: false,
  ...over,
});
const anUong = fund("an-uong", "Quỹ Ăn uống");
const doDung = fund("do-dung", "Quỹ Đồ dùng", { balance: 80_000 });
const funds = [anUong, doDung];

const tx: Transaction = {
  id: "t1",
  date: "2026-11-02",
  amount: 486_000,
  direction: "out",
  merchant: "WinMart",
  raw_desc: "WinMart",
  channel: "confirm",
  category: "an_uong",
  is_recurring: false,
  is_unexpected: false,
  fund_id: "an-uong",
};

const read: ReceiptItemsRead = {
  merchant: "Siêu thị (bản demo)",
  total: 495_000,
  items: [],
  source: "demo",
  note: "Bản demo: Momchi dùng hóa đơn mẫu.",
};

const draft: DraftItem[] = [
  { name: "Rau củ", amount: 100_000, category: "an_uong", fund_id: "an-uong" },
  { name: "Thịt heo", amount: 258_000, category: "an_uong", fund_id: "an-uong" },
  { name: "Dầu gội", amount: 128_000, category: "cham_soc_ca_nhan", fund_id: "do-dung" },
];

const primaries = (html: string) => (html.match(/btn-primary/g) ?? []).length;

describe("ReceiptSplit: bước chụp", () => {
  it("có tx thì ghi khoản nào, một nút chính Chụp hóa đơn", () => {
    const html = wrap(<PickView tx={tx} error={null} onPick={noop} />);
    expect(html).toContain("Khoản WinMart 486k ngày 2/11");
    expect(html).toContain("Chụp hóa đơn");
    expect(primaries(html)).toBe(1);
  });
  it("tiền mặt: câu cho tiền mặt, có lỗi thì hiện", () => {
    const html = wrap(<PickView tx={null} error="Ảnh lỗi" onPick={noop} />);
    expect(html).toContain("tiền mặt");
    expect(html).toContain("Ảnh lỗi");
  });
  it("đang đọc", () => {
    expect(wrap(<ReadingView />)).toContain("Momchi đang đọc hóa đơn…");
  });
  it("không đọc được: Chụp lại + ghi tay, không có nút chính", () => {
    const html = wrap(<UnreadableView note="Ảnh mờ quá." cash onRetake={noop} />);
    expect(html).toContain("Ảnh mờ quá.");
    expect(html).toContain("Chụp lại");
    expect(html).toContain('href="/cash"');
    expect(primaries(html)).toBe(0);
  });
});

describe("ReceiptSplit: xem lại", () => {
  const review = (over: Partial<Parameters<typeof ReviewView>[0]> = {}) =>
    wrap(
      <ReviewView
        read={read}
        tx={tx}
        draft={draft}
        funds={funds}
        allFunds={funds}
        paidFrom="an-uong"
        warnings={null}
        error={null}
        busy={false}
        onReassign={noop}
        onApply={noop}
        onRetake={noop}
        {...over}
      />,
    );

  it("nhóm theo Quỹ, câu trả lại, cảnh báo số dư, một nút chính", () => {
    const html = review();
    expect(html).toContain("Siêu thị (bản demo)");
    expect(html).toContain("Quỹ Ăn uống · 358k · 2 món");
    expect(html).toContain("Quỹ Đồ dùng · 128k · 1 món");
    expect(html).toContain("Quỹ Đồ dùng trả lại 80k cho Quỹ Ăn uống.");
    expect(html).toContain("Quỹ Đồ dùng chỉ còn 80k, Momchi chuyển 80k.");
    expect(html).toContain("Chia vào Quỹ");
    expect(primaries(html)).toBe(1);
  });
  it("bản demo và hóa đơn lệch số đã trả thì nói rõ", () => {
    const html = review();
    expect(html).toContain("Bản demo: Momchi dùng hóa đơn mẫu.");
    expect(html).toContain("Hóa đơn ghi 495k, khoản đã trả 486k.");
  });
  it("cảnh báo của bản gợi ý hiện khi chưa đổi gì", () => {
    expect(review({ warnings: ["Cảnh báo từ gợi ý"] })).toContain("Cảnh báo từ gợi ý");
  });
  it("mở bảng chọn Quỹ cho một món", () => {
    const html = review({ openItem: 2 });
    expect(html).toContain('aria-label="Chọn Quỹ cho Dầu gội"');
    expect(html).toContain('aria-pressed="true"');
  });
  it("cả hóa đơn thuộc Quỹ đã trả: không có nút chính, chỉ câu kết quả + về Lịch sử", () => {
    const html = review({ draft: draft.map((d) => ({ ...d, fund_id: "an-uong" })) });
    expect(html).toContain("Cả hóa đơn thuộc Quỹ Ăn uống, không cần chuyển tiền.");
    expect(primaries(html)).toBe(0);
    expect(html).not.toContain("Chia vào Quỹ");
    expect(html).toContain('href="/history"');
  });
  it("Quỹ khác hết tiền: không có gì để chuyển, không có nút chính", () => {
    const html = review({ allFunds: [anUong, { ...doDung, balance: 0 }] });
    expect(primaries(html)).toBe(0);
    expect(html).toContain("đang hết tiền");
  });
  it("khoản MoMo chưa tìm được Quỹ đã trả: báo rõ, không có nút chính", () => {
    const html = review({ paidFrom: null });
    expect(html).toContain("chưa tính vào Quỹ nào");
    expect(primaries(html)).toBe(0);
  });
  it("tiền mặt: ghi theo Quỹ, không chuyển tiền", () => {
    const html = review({ tx: null, paidFrom: null });
    expect(html).toContain("Ghi 358k tiền mặt vào Quỹ Ăn uống.");
    expect(html).toContain("không trừ ví hay Quỹ");
    expect(html).not.toContain("trả lại");
  });
});

describe("ReceiptSplit: xong", () => {
  const action: ActionLog = {
    id: "a1",
    at: "2026-11-02T10:00:00",
    action: "receipt_split",
    description: "Chia hóa đơn WinMart: Quỹ Đồ dùng trả lại 80k cho Quỹ Ăn uống.",
    reason: "",
    rule_type: null,
    undo_until: null,
    undone: false,
    payload: {},
  };
  const result: ReceiptSplitResult = {
    status: "applied",
    moves: [{ from_fund: "do-dung", to_fund: "an-uong", amount: 80_000 }],
    transactions: [],
    message: "",
    state: {} as UserState,
    action,
    warnings: ["Quỹ Đồ dùng chỉ còn 80k, Momchi chuyển 80k."],
  };
  it("một dòng việc đã làm + Hoàn tác, không có nút chính", () => {
    const html = wrap(<DoneView result={result} cash={false} undone={false} busy={false} error={null} onUndo={noop} onAgain={noop} />);
    expect(html).toContain("Chia hóa đơn WinMart");
    expect(html).toContain("Hoàn tác");
    expect(html).toContain('href="/history"');
    expect(primaries(html)).toBe(0);
  });
  it("tiền mặt: hiện câu backend báo đã ghi gì", () => {
    const cash: ReceiptSplitResult = {
      ...result,
      action: null,
      moves: [],
      warnings: [],
      message: "Đã ghi hóa đơn tiền mặt 486k: 358k vào Quỹ Ăn uống, 128k vào Quỹ Đồ dùng.",
    };
    const html = wrap(<DoneView result={cash} cash undone={false} busy={false} error={null} onUndo={noop} onAgain={noop} />);
    expect(html).toContain("358k vào Quỹ Ăn uống");
    expect(html).not.toContain("Hoàn tác");
  });
  it("đã hoàn tác thì báo và cho chia lại", () => {
    const html = wrap(<DoneView result={result} cash={false} undone busy={false} error={null} onUndo={noop} onAgain={noop} />);
    expect(html).toContain("Đã hoàn tác");
    expect(html).toContain("Chia lại");
    expect(html).not.toContain("Hoàn tác</button>");
  });
});

describe("Lối vào", () => {
  const state = { funds, receipt_splits: [] } as unknown as UserState;
  const res = (over: Partial<RouteResult> = {}) => ({ status: "applied", transaction: tx, ...over }) as RouteResult;
  it("sau thanh toán ≥ 50k: nút chữ Chụp hóa đơn để chia đúng Quỹ", () => {
    const html = wrap(<SplitEntryLink result={res()} state={state} />);
    expect(html).toContain("Chụp hóa đơn để chia đúng Quỹ");
    expect(html).toContain('href="/receipt-split?tx=t1"');
  });
  it("ví trả, chờ duyệt nạp lại (pending) hoặc chưa trừ Quỹ nào: không hiện (backend chưa cho chia)", () => {
    expect(wrap(<SplitEntryLink result={res({ status: "pending" })} state={state} />)).toBe("");
    expect(
      wrap(<SplitEntryLink result={res({ transaction: { ...tx, fund_id: null } })} state={state} />),
    ).toBe("");
  });
  it("khoản nhỏ, thất bại hoặc đã chia thì không hiện", () => {
    expect(wrap(<SplitEntryLink result={res({ transaction: { ...tx, amount: 30_000 } })} state={state} />)).toBe("");
    expect(wrap(<SplitEntryLink result={res({ status: "failed" })} state={state} />)).toBe("");
    expect(wrap(<SplitEntryLink result={res({ transaction: null })} state={state} />)).toBe("");
    const split = {
      ...state,
      receipt_splits: [{ tx_id: "t1", merchant: "WinMart", on: "2026-11-02", action_id: "a1", moves: [] }],
    } as UserState;
    expect(wrap(<SplitEntryLink result={res()} state={split} />)).toBe("");
  });
  it("Lịch sử: chia được thì có nút chữ, đã chia thì dòng mờ", () => {
    const html = wrap(
      <HistoryList
        days={groupByDay([tx, { ...tx, id: "t2", merchant: "Bách hóa Xanh" }, { ...tx, id: "t3", amount: 20_000 }])}
        funds={funds}
        splits={[{ tx_id: "t2", merchant: "Bách hóa Xanh", on: "2026-11-02", action_id: "a1", moves: [] }]}
      />,
    );
    expect(html).toContain('href="/receipt-split?tx=t1"');
    expect(html).not.toContain("tx=t3");
    expect(html).toContain("Đã chia theo hóa đơn");
    expect((html.match(/>Chia theo hóa đơn</g) ?? []).length).toBe(1);
  });
});
