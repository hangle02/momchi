import { describe, expect, it } from "vitest";
import {
  canSplitTx,
  capWarnings,
  draftFromPreview,
  eligibleFunds,
  groupDraft,
  groupLine,
  isSplit,
  mismatchNote,
  moveLines,
  plannedMoves,
  reassign,
  scaleItems,
  splitPath,
  splitRequest,
  splitStatus,
  summaryLines,
  tooFarOff,
  totalMatches,
  txHeadline,
} from "../../src/lib/receiptSplit";
import type { DraftItem } from "../../src/lib/receiptSplit";
import type { Fund, ReceiptItem, Transaction } from "../../src/lib/types";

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

const anUong = fund("an-uong", "Quỹ Ăn uống", { categories: ["an_uong"] });
const doDung = fund("do-dung", "Quỹ Đồ dùng", { categories: ["cham_soc_ca_nhan"], balance: 80_000 });
const muaSam = fund("mua-sam", "Quỹ Mua sắm", { categories: ["mua_sam"] });
const duPhong = fund("du-phong", "Quỹ Dự phòng", { type: "buffer" });
const khoa = fund("khoa", "Quỹ Du lịch", { type: "goal", saving_lock: { until: "2027-01-01" } });
const aiKhoa = fund("ai-khoa", "Quỹ Riêng", { ai_locked: true });
const funds = [anUong, doDung, muaSam, duPhong, khoa, aiKhoa];

const tx = (over: Partial<Transaction> = {}): Transaction => ({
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
  ...over,
});

const items: ReceiptItem[] = [
  { name: "Rau củ", amount: 100_000, category: "an_uong" },
  { name: "Thịt heo", amount: 200_000, category: "an_uong" },
  { name: "Dầu gội", amount: 128_000, category: "cham_soc_ca_nhan" },
  { name: "Nước rửa chén", amount: 58_000, category: "mua_sam" },
];

const draft: DraftItem[] = [
  { ...items[0], fund_id: "an-uong" },
  { ...items[1], fund_id: "an-uong" },
  { ...items[2], fund_id: "do-dung" },
  { ...items[3], fund_id: "mua-sam" },
];

describe("canSplitTx / splitStatus", () => {
  it("khoản chi qua MoMo ≥ 50k, đã trừ Quỹ, chưa chia thì chia được", () => {
    expect(canSplitTx(tx())).toBe(true);
    expect(splitStatus(tx(), [])).toBe("can");
  });
  it("tiền mặt, khoản thu, dưới 50k thì không", () => {
    expect(canSplitTx(tx({ channel: "cash" }))).toBe(false);
    expect(canSplitTx(tx({ direction: "in" }))).toBe(false);
    expect(canSplitTx(tx({ amount: 49_999 }))).toBe(false);
    expect(canSplitTx(tx({ amount: 50_000 }))).toBe(true);
    expect(splitStatus(tx({ amount: 20_000 }), [])).toBeNull();
  });
  it("khoản chưa trừ Quỹ nào (lịch sử trước kế hoạch, ví trả hết) thì không hiện: backend từ chối", () => {
    expect(canSplitTx(tx({ fund_id: null }))).toBe(false);
    expect(splitStatus(tx({ fund_id: null }), [])).toBeNull();
  });
  it("đã chia thì báo split, không chia lại", () => {
    const splits = [{ tx_id: "t1", merchant: "WinMart", on: "2026-11-02", action_id: "a1", moves: [] }];
    expect(isSplit("t1", splits)).toBe(true);
    expect(isSplit("t2", splits)).toBe(false);
    expect(canSplitTx(tx(), splits)).toBe(false);
    expect(splitStatus(tx(), splits)).toBe("split");
    expect(splitStatus(tx({ id: "t2" }), splits)).toBe("can");
  });
});

describe("đường dẫn và tiêu đề", () => {
  it("splitPath có tx hoặc không", () => {
    expect(splitPath("t 1")).toBe("/receipt-split?tx=t%201");
    expect(splitPath(null)).toBe("/receipt-split");
  });
  it("txHeadline", () => {
    expect(txHeadline(tx())).toBe("Khoản WinMart 486k ngày 2/11");
  });
});

describe("eligibleFunds", () => {
  it("bỏ Dự phòng, Quỹ khóa để dành, Quỹ Momchi không được đụng", () => {
    expect(eligibleFunds(funds, "2026-11-02").map((f) => f.id)).toEqual(["an-uong", "do-dung", "mua-sam"]);
  });
  it("Quỹ Mục tiêu / Tiết kiệm không nhận món (backend: không dùng để chi tiêu)", () => {
    const goal = fund("goal", "Quỹ Mua laptop", { type: "goal" });
    const saving = fund("saving", "Quỹ Tiết kiệm", { type: "saving" });
    const bills = fund("bills", "Quỹ Hóa đơn", { type: "bills" });
    expect(eligibleFunds([goal, saving, bills, anUong]).map((f) => f.id)).toEqual(["bills", "an-uong"]);
    expect(eligibleFunds(funds, "2027-02-01").map((f) => f.id)).not.toContain("khoa");
  });
  it("Quỹ đã trả luôn giữ được món, kể cả khi không phải Quỹ chi tiêu", () => {
    const goal = fund("goal", "Quỹ Mua laptop", { type: "goal" });
    expect(eligibleFunds([goal, anUong], undefined, "goal").map((f) => f.id)).toEqual(["goal", "an-uong"]);
  });
});

describe("scaleItems", () => {
  it("co về đúng tổng đã trả, số nguyên", () => {
    const out = scaleItems(items, 480_000);
    expect(out.reduce((s, i) => s + i.amount, 0)).toBe(480_000);
    expect(out.every((i) => Number.isInteger(i.amount))).toBe(true);
    expect(out[1].amount).toBeGreaterThan(out[0].amount);
  });
  it("chia phần dư không lệch 1đ", () => {
    const out = scaleItems([{ amount: 1 }, { amount: 1 }, { amount: 1 }], 100);
    expect(out.map((i) => i.amount)).toEqual([34, 33, 33]);
  });
  it("món co về 0đ thì bỏ, tổng vẫn đúng (backend không nhận món 0đ)", () => {
    const out = scaleItems(
      [{ name: "a", amount: 1_000_000 }, { name: "b", amount: 1_000_000 }, { name: "c", amount: 1 }],
      3,
    );
    expect(out.every((i) => i.amount > 0)).toBe(true);
    expect(out.reduce((s, i) => s + i.amount, 0)).toBe(3);
    expect(out.map((i) => i.name)).not.toContain("c");
  });
  it("tooFarOff: lệch quá 20% thì nhờ chụp lại", () => {
    expect(tooFarOff(items, 486_000)).toBe(false);
    expect(tooFarOff(items, 420_000)).toBe(false);
    expect(tooFarOff(items, 100_000)).toBe(true);
  });
  it("đã khớp hoặc tổng 0 thì giữ nguyên", () => {
    expect(scaleItems(items, 486_000)).toBe(items);
    expect(scaleItems([{ amount: 0 }], 100)).toEqual([{ amount: 0 }]);
  });
  it("totalMatches theo sai số 1.000đ", () => {
    expect(totalMatches(items, 486_000)).toBe(true);
    expect(totalMatches(items, 487_000)).toBe(true);
    expect(totalMatches(items, 487_001)).toBe(false);
  });
});

describe("mismatchNote", () => {
  it("chỉ hiện khi hóa đơn khác số đã trả", () => {
    expect(mismatchNote(486_000, 486_000)).toBeNull();
    expect(mismatchNote(null, 486_000)).toBeNull();
    expect(mismatchNote(495_000, 486_000)).toBe(
      "Hóa đơn ghi 495k, khoản đã trả 486k. Momchi chỉnh số tiền từng món cho khớp 486k.",
    );
  });
});

describe("bản nháp và nhóm", () => {
  it("draftFromPreview theo nhóm gợi ý, món lạc về Quỹ đã trả", () => {
    const d = draftFromPreview(
      items,
      { groups: [{ fund_id: "an-uong", amount: 300_000, item_indexes: [0, 1] }, { fund_id: "do-dung", amount: 128_000, item_indexes: [2] }], paid_from: "an-uong" },
      "mua-sam",
    );
    expect(d.map((i) => i.fund_id)).toEqual(["an-uong", "an-uong", "do-dung", "an-uong"]);
  });
  it("nhóm chưa có Quỹ (fund_id null) hoặc thiếu item_indexes thì món về Quỹ đã trả, không lỗi", () => {
    const d = draftFromPreview(
      items,
      {
        groups: [
          { fund_id: null, amount: 58_000, item_indexes: [3] },
          { fund_id: "do-dung", amount: 128_000 } as unknown as { fund_id: string; amount: number; item_indexes: number[] },
        ],
        paid_from: "an-uong",
      },
      "mua-sam",
    );
    expect(d.map((i) => i.fund_id)).toEqual(["an-uong", "an-uong", "an-uong", "an-uong"]);
  });
  it("không có Quỹ đã trả (tiền mặt) thì về fallback", () => {
    const d = draftFromPreview(items, { groups: [], paid_from: null }, "mua-sam");
    expect(d.every((i) => i.fund_id === "mua-sam")).toBe(true);
  });
  it("groupDraft: Quỹ nhiều tiền trước, dòng tóm tắt", () => {
    const g = groupDraft(draft, funds);
    expect(g.map((x) => x.fund_id)).toEqual(["an-uong", "do-dung", "mua-sam"]);
    expect(groupLine(g[0])).toBe("Quỹ Ăn uống · 300k · 2 món");
    expect(g.reduce((s, x) => s + x.amount, 0)).toBe(486_000);
  });
  it("reassign chuyển một món, nhóm lại đúng, không sửa bản cũ", () => {
    const d2 = reassign(draft, 3, "an-uong");
    expect(draft[3].fund_id).toBe("mua-sam");
    const g = groupDraft(d2, funds);
    expect(g.map((x) => x.fund_id)).toEqual(["an-uong", "do-dung"]);
    expect(groupLine(g[0])).toBe("Quỹ Ăn uống · 358k · 3 món");
  });
});

describe("plannedMoves / câu tóm tắt", () => {
  it("Quỹ khác trả lại Quỹ đã trả, chặn theo số dư; tổng tiền không đổi", () => {
    const { moves, capped } = plannedMoves(draft, "an-uong", funds);
    expect(moves).toEqual([
      { from_fund: "do-dung", to_fund: "an-uong", amount: 80_000 },
      { from_fund: "mua-sam", to_fund: "an-uong", amount: 58_000 },
    ]);
    expect(capped).toEqual([{ fund_id: "do-dung", wanted: 128_000, moved: 80_000 }]);
    // Bảo toàn tiền: áp các khoản trả lại thì tổng số dư không đổi.
    const after = funds.map((f) => ({
      ...f,
      balance: f.balance - moves.filter((m) => m.from_fund === f.id).reduce((s, m) => s + m.amount, 0)
        + moves.filter((m) => m.to_fund === f.id).reduce((s, m) => s + m.amount, 0),
    }));
    const sum = (xs: Fund[]) => xs.reduce((s, f) => s + f.balance, 0);
    expect(sum(after)).toBe(sum(funds));
    expect(after.every((f) => f.balance >= 0)).toBe(true);
  });
  it("câu trả lại và cảnh báo chặn số dư", () => {
    const { moves, capped } = plannedMoves(draft, "an-uong", funds);
    expect(moveLines(moves, funds)).toEqual([
      "Quỹ Đồ dùng trả lại 80k cho Quỹ Ăn uống.",
      "Quỹ Mua sắm trả lại 58k cho Quỹ Ăn uống.",
    ]);
    expect(capWarnings(capped, funds)).toEqual(["Quỹ Đồ dùng chỉ còn 80k, Momchi chuyển 80k."]);
    expect(capWarnings([{ fund_id: "do-dung", moved: 0 }], funds)[0]).toMatch(/hết tiền/);
  });
  it("cả hóa đơn ở Quỹ đã trả thì không chuyển gì", () => {
    const all = draft.map((d) => ({ ...d, fund_id: "an-uong" }));
    expect(plannedMoves(all, "an-uong", funds).moves).toEqual([]);
    expect(summaryLines(all, "an-uong", funds)).toEqual(["Cả hóa đơn thuộc Quỹ Ăn uống, không cần chuyển tiền."]);
  });
  it("tiền mặt: không chuyển tiền, chỉ ghi theo Quỹ", () => {
    expect(plannedMoves(draft, null, funds).moves).toEqual([]);
    expect(summaryLines(draft, null, funds)).toEqual([
      "Ghi 300k tiền mặt vào Quỹ Ăn uống.",
      "Ghi 128k tiền mặt vào Quỹ Đồ dùng.",
      "Ghi 58k tiền mặt vào Quỹ Mua sắm.",
    ]);
  });
});

describe("splitRequest", () => {
  it("có tx: gửi tx_id + merchant + món kèm Quỹ và danh mục", () => {
    expect(splitRequest(draft.slice(0, 1), "t1", "WinMart")).toEqual({
      tx_id: "t1",
      merchant: "WinMart",
      items: [{ name: "Rau củ", amount: 100_000, fund_id: "an-uong", category: "an_uong" }],
    });
  });
  it("giữ danh mục từng món (khoản tiền mặt lấy danh mục chiếm nhiều tiền nhất)", () => {
    const body = splitRequest(draft, null, null);
    expect(body.items.map((i) => i.category)).toEqual(["an_uong", "an_uong", "cham_soc_ca_nhan", "mua_sam"]);
  });
  it("tiền mặt: không có tx_id", () => {
    const body = splitRequest(draft, null, null);
    expect(body).not.toHaveProperty("tx_id");
    expect(body).not.toHaveProperty("merchant");
    expect(body.items.reduce((s, i) => s + i.amount, 0)).toBe(486_000);
  });
});
