import { describe, expect, it, vi } from "vitest";
import {
  DEMO_PAYMENTS,
  approveWithFund,
  effectiveFundId,
  fundSources,
  fundTransactions,
  matchKeyFor,
  prettyMatch,
  spendingCandidates,
  timingInfo,
  txLabel,
  walletFloatTarget,
  walletPart,
} from "../../src/lib/payments";
import type { Fund, RoutingDecision, Transaction } from "../../src/lib/types";

function decision(over: Partial<RoutingDecision>): RoutingDecision {
  return {
    tx_id: "t",
    category: "an_uong",
    sources: [],
    confidence: 1,
    needs_confirmation: false,
    note: "",
    timing: "refill_after",
    topup_before: 0,
    refill_after: 0,
    shortfall: 0,
    ...over,
  };
}

function tx(over: Partial<Transaction>): Transaction {
  return {
    id: "t1",
    date: "2026-11-02",
    amount: 85_000,
    direction: "out",
    merchant: "Grab",
    raw_desc: "GrabFood - đơn đồ ăn",
    channel: "linked",
    category: "an_uong",
    is_recurring: false,
    is_unexpected: false,
    fund_id: null,
    ...over,
  };
}

function fund(id: string, over: Partial<Fund> = {}): Fund {
  return {
    id,
    name: `Quỹ ${id}`,
    emoji: "🍜",
    type: "spending",
    balance: 0,
    interest_on: false,
    categories: [],
    ai_locked: false,
    ...over,
  };
}

describe("khoản thử thanh toán (design.md §7F)", () => {
  it("đủ 4 nút với đúng kênh và số tiền", () => {
    expect(DEMO_PAYMENTS.map((p) => [p.label, p.body.amount, p.body.channel])).toEqual([
      ["GrabFood 85k", 85_000, "linked"],
      ["GrabBike 45k", 45_000, "linked"],
      ["GrabMart 156k", 156_000, "linked"],
      ["QR Phở 60k", 60_000, "confirm"],
    ]);
  });

  it("câu theo timing; nạp tức thì là tính năng đề xuất MoMo", () => {
    expect(timingInfo(decision({ timing: "pay_from_fund" })).title).toBe("Trả thẳng từ Quỹ");
    expect(timingInfo(decision({ timing: "refill_after" })).proposed).toBe(false);
    const t = timingInfo(decision({ timing: "topup_before" }));
    expect(t.proposed).toBe(true);
    expect(t.detail).toContain("đề xuất MoMo");
  });

  it("tách phần Quỹ và phần ví", () => {
    const d = decision({ sources: [["chi-tieu", 30_000], ["vi", 15_000]] });
    expect(fundSources(d)).toEqual([["chi-tieu", 30_000]]);
    expect(walletPart(d)).toBe(15_000);
  });
});

describe("nhãn và từ khóa", () => {
  it("từ khóa cụ thể, không dùng từ chung / 'Quét QR'", () => {
    expect(matchKeyFor({ merchant: "Grab", raw_desc: "GrabMart - đơn tạp hóa" })).toBe("GrabMart");
    expect(matchKeyFor({ merchant: "Phở Thìn", raw_desc: "Quét QR - Phở Thìn" })).toBe("Phở Thìn");
    expect(matchKeyFor({ merchant: "Grab", raw_desc: "Grab - đơn" })).toBe("Grab");
    expect(txLabel({ merchant: "Phở Thìn", raw_desc: "Quét QR - Phở Thìn" })).toBe("Phở Thìn");
    expect(txLabel({ merchant: "Grab", raw_desc: "GrabBike - chuyến xe" })).toBe("GrabBike");
    expect(prettyMatch("grabmart", "GrabMart")).toBe("GrabMart");
    expect(prettyMatch("phở thìn quét qr", "Phở Thìn")).toBe("phở thìn quét qr");
  });
});

describe("giao dịch của Quỹ", () => {
  const f = fund("an-uong", { categories: ["an_uong"] });
  const txs = [
    tx({ id: "old", date: "2026-10-01" }),
    tx({ id: "routed", date: "2026-11-02", fund_id: "an-uong" }),
    tx({ id: "moved", date: "2026-11-02", fund_id: "an-uong" }),
    tx({ id: "other", category: "di_chuyen" }),
    tx({ id: "in", direction: "in", category: "an_uong" }),
    tx({ id: "taught", date: "2026-11-01", fund_id: "vui-choi" }),
  ];

  it("đã trừ vào Quỹ + lịch sử cùng danh mục, áp Đổi Quỹ, mới nhất trước", () => {
    const relabels = { moved: "vui-choi", taught: "an-uong" };
    const out = fundTransactions(txs, f, relabels);
    expect(out.map((x) => [x.tx.id, x.routed, x.relabeled])).toEqual([
      ["routed", true, false],
      ["taught", true, true],
      ["old", false, false],
    ]);
    expect(effectiveFundId(txs[2], relabels)).toBe("vui-choi");
  });

  it("ứng viên: Quỹ chi tiêu chưa khóa, Quỹ ưu tiên trước", () => {
    const funds = [
      fund("a"),
      fund("b"),
      fund("locked", { ai_locked: true }),
      fund("nha", { type: "bills" }),
      fund("dp", { type: "buffer" }),
    ];
    expect(spendingCandidates(funds, ["b", "nha"]).map((x) => x.id)).toEqual(["b", "a"]);
  });

  it("mức ví đệm", () => {
    expect(walletFloatTarget([])).toBe(0);
    expect(
      walletFloatTarget([{ type: "wallet_float", target: 200_000, top_up_from: "a", instant_topup: true }]),
    ).toBe(200_000);
  });
});

describe("approveWithFund (chọn Quỹ cho Lời dặn hỏi Quỹ)", () => {
  const prop = { id: "p1", status: "approved" } as never;

  it("gửi fund_id + remember tới approve rồi tải lại state", async () => {
    const order: string[] = [];
    const approve = vi.fn(async () => {
      order.push("approve");
      return prop;
    });
    const refresh = vi.fn(async () => {
      order.push("refresh");
      return null;
    });
    const res = await approveWithFund("p1", { fund_id: "an-uong", remember: true }, { approve, refresh });
    expect(res.ok).toBe(true);
    expect(approve).toHaveBeenCalledWith("p1", { fund_id: "an-uong", remember: true });
    expect(order).toEqual(["approve", "refresh"]);
  });

  it("409/422: hiện lý do của backend, không tải lại state", async () => {
    const err = new Error(`API 409: ${JSON.stringify({ detail: "Quỹ Ăn uống chỉ còn 30k, chưa đủ." })}`);
    const refresh = vi.fn(async () => null);
    const res = await approveWithFund(
      "p1",
      { fund_id: "an-uong", remember: false },
      { approve: async () => Promise.reject(err), refresh },
    );
    expect(res).toEqual({ ok: false, message: "Quỹ Ăn uống chỉ còn 30k, chưa đủ." });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("lỗi mạng: câu thử lại, nói tiền chưa chuyển", async () => {
    const res = await approveWithFund(
      "p1",
      { fund_id: "an-uong" },
      { approve: async () => Promise.reject(new Error("Failed to fetch")), refresh: async () => null },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain("Tiền chưa chuyển");
  });
});
