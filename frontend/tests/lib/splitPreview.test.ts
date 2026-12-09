import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cardLine,
  clearConfirm,
  confirmLine,
  peekConfirm,
  saveConfirm,
  shortMoney,
  splitPreviewLoader,
  summaryLine,
} from "../../src/lib/splitPreview";
import type { SplitPreviewStatus } from "../../src/lib/splitPreview";
import type { Plan, SplitPreview } from "../../src/lib/types";

// Số đo thật của tài khoản 15tr lương ngày 10, nhà 3tr ngày 5, ví 12tr, hôm nay 8/12.
const PREVIEW: SplitPreview = {
  wallet_before: 12_000_000,
  moves: {
    nha: 0,
    an_uong: 2_842_000,
    di_chuyen: 738_000,
    vui_choi: 1_041_000,
    du_phong: 3_820_000,
    sinh_loi: 3_357_000,
  },
  wallet_after: 202_000,
  notes: { nha: "Tiền nhà 5/1 sẽ lấy từ khoản về ngày 10/12.", an_uong: "Đủ chi tới 10/12." },
};

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("shortMoney", () => {
  it("rounds like the rest of the app", () => {
    expect(shortMoney(11_798_000)).toBe("11,8tr");
    expect(shortMoney(12_000_000)).toBe("12tr");
    expect(shortMoney(11_960_000)).toBe("12tr");
    expect(shortMoney(202_000)).toBe("202k");
    expect(shortMoney(201_600)).toBe("202k");
    expect(shortMoney(500)).toBe("500đ");
    expect(shortMoney(0)).toBe("0đ");
  });
});

describe("summaryLine", () => {
  it("counts only funds that receive money", () => {
    expect(summaryLine(PREVIEW)).toBe(
      "Bạn đang có 12tr. Duyệt xong, Momchi chuyển 11,8tr vào 5 Quỹ, để 202k trong ví.",
    );
  });

  it("drops the wallet clause when nothing stays in the wallet", () => {
    expect(summaryLine({ ...PREVIEW, wallet_after: 0 })).toBe(
      "Bạn đang có 12tr. Duyệt xong, Momchi chuyển 11,8tr vào 5 Quỹ.",
    );
  });

  it("shows nothing when the wallet is empty or there is no preview", () => {
    expect(summaryLine(null)).toBeNull();
    expect(summaryLine({ wallet_before: 0, moves: { a: 0 }, wallet_after: 0, notes: {} })).toBeNull();
  });

  it("says the money stays in the wallet when nothing moves", () => {
    const zero: SplitPreview = { wallet_before: 500_000, moves: { a: 0, b: 0 }, wallet_after: 500_000, notes: {} };
    expect(summaryLine(zero)).toBe(
      "Bạn đang có 500k. Duyệt xong, tiền vẫn ở ví, các Quỹ góp dần từ lần có tiền về.",
    );
  });

  it("always adds up to the money the user has (moves + wallet = wallet_before)", () => {
    const p: SplitPreview = { wallet_before: 1_000_000, moves: { a: 600_000, b: 0 }, wallet_after: 400_000, notes: {} };
    expect(summaryLine(p)).toBe("Bạn đang có 1tr. Duyệt xong, Momchi chuyển 600k vào 1 Quỹ, để 400k trong ví.");
  });
});

describe("cardLine", () => {
  it("shows the amount moved now, with the note after it when there is one", () => {
    expect(cardLine("du_phong", PREVIEW)).toBe("Chuyển ngay 3,8tr");
    expect(cardLine("an_uong", PREVIEW)).toBe("Chuyển ngay 2,8tr · Đủ chi tới 10/12.");
  });

  it("uses the note when the fund gets nothing now", () => {
    expect(cardLine("nha", PREVIEW)).toBe("Tiền nhà 5/1 sẽ lấy từ khoản về ngày 10/12.");
  });

  it("falls back to the generic line without a note", () => {
    expect(cardLine("x", { ...PREVIEW, moves: { x: 0 } })).toBe("Góp từ lần có tiền về");
    expect(cardLine("x", { ...PREVIEW, moves: { x: 0 }, notes: { x: "  " } })).toBe("Góp từ lần có tiền về");
  });

  it("shows nothing for an unknown fund, no preview or an empty wallet", () => {
    expect(cardLine("moi", PREVIEW)).toBeNull();
    expect(cardLine("nha", null)).toBeNull();
    expect(cardLine("nha", { ...PREVIEW, wallet_before: 0 })).toBeNull();
  });
});

describe("confirmLine", () => {
  const after = {
    funds: Object.entries(PREVIEW.moves).map(([id, balance]) => ({ id, balance })),
    wallet_balance: 202_000,
  };

  it("sums what landed in the funds after approval", () => {
    expect(confirmLine(null, after)).toBe("Đã chuyển 11,8tr từ ví vào các Quỹ. 202k để lại trong ví.");
  });

  it("subtracts balances that were already there", () => {
    const before = { funds: [{ id: "du_phong", balance: 3_820_000 }], wallet_balance: 8_000_000 };
    expect(confirmLine(before, after)).toBe("Đã chuyển 8tr từ ví vào các Quỹ. 202k để lại trong ví.");
  });

  it("omits the wallet sentence at 0 and returns null when nothing moved", () => {
    expect(confirmLine(null, { ...after, wallet_balance: 0 })).toBe("Đã chuyển 11,8tr từ ví vào các Quỹ.");
    expect(confirmLine(null, { funds: [{ id: "a", balance: 0 }], wallet_balance: 0 })).toBeNull();
  });
});

describe("confirm storage", () => {
  it("keeps the line until cleared, per user", () => {
    const s = memory();
    saveConfirm("an", "Đã chuyển 1tr vào 1 Quỹ.", s);
    expect(peekConfirm("binh", s)).toBeNull();
    expect(peekConfirm("an", s)).toBe("Đã chuyển 1tr vào 1 Quỹ.");
    clearConfirm("an", s);
    expect(peekConfirm("an", s)).toBeNull();
  });

  it("saving null removes an old line", () => {
    const s = memory();
    saveConfirm("an", "cũ", s);
    saveConfirm("an", null, s);
    expect(peekConfirm("an", s)).toBeNull();
  });
});

describe("splitPreviewLoader", () => {
  const plan = (id: string) => ({ funds: [{ fund: { id } }], rules: [] }) as unknown as Plan;
  const preview = (n: number): SplitPreview => ({ wallet_before: n, moves: { a: n }, wallet_after: 0, notes: {} });
  const flush = () => Promise.resolve().then(() => Promise.resolve());

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(fetch: (p: Plan) => Promise<SplitPreview>) {
    const seen: SplitPreviewStatus[] = [];
    const f = vi.fn(fetch);
    const loader = splitPreviewLoader(f, (s) => seen.push(s), 300);
    return { loader, fetch: f, seen, last: () => seen[seen.length - 1] };
  }

  it("debounces: several quick edits make one call with the latest plan", async () => {
    const t = setup(async (p) => preview(p.funds.length * 1000));
    t.loader.request(plan("a"));
    vi.advanceTimersByTime(100);
    t.loader.request(plan("b"));
    vi.advanceTimersByTime(100);
    t.loader.request(plan("c"));
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.last()).toEqual({ preview: null, loading: true });
    vi.advanceTimersByTime(300);
    expect(t.fetch).toHaveBeenCalledTimes(1);
    expect(t.fetch.mock.calls[0][0].funds[0].fund.id).toBe("c");
    await flush();
    expect(t.last()).toEqual({ preview: preview(1000), loading: false });
  });

  it("ignores a slow old response that comes back after a newer one", async () => {
    const resolvers: Record<string, (p: SplitPreview) => void> = {};
    const t = setup((p) => new Promise((res) => (resolvers[p.funds[0].fund.id] = res)));
    t.loader.request(plan("old"));
    vi.advanceTimersByTime(300);
    t.loader.request(plan("new"));
    vi.advanceTimersByTime(300);
    resolvers.new(preview(2));
    await flush();
    resolvers.old(preview(1));
    await flush();
    expect(t.last()).toEqual({ preview: preview(2), loading: false });
  });

  it("keeps the previous numbers while reloading", async () => {
    const t = setup(async () => preview(5));
    t.loader.request(plan("a"));
    vi.advanceTimersByTime(300);
    await flush();
    t.loader.request(plan("b"));
    expect(t.last()).toEqual({ preview: preview(5), loading: true });
  });

  it("hides the preview on error", async () => {
    const t = setup(async () => preview(5));
    t.loader.request(plan("a"));
    vi.advanceTimersByTime(300);
    await flush();
    t.fetch.mockImplementationOnce(() => Promise.reject(new Error("500")));
    t.loader.request(plan("b"));
    vi.advanceTimersByTime(300);
    await flush();
    expect(t.last()).toEqual({ preview: null, loading: false });
  });

  it("does not call the API when disabled or the plan has no fund", () => {
    const t = setup(async () => preview(5));
    t.loader.request(null);
    t.loader.request({ funds: [], rules: [] } as unknown as Plan);
    vi.advanceTimersByTime(1000);
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.last()).toEqual({ preview: null, loading: false });
  });

  it("cancel drops a pending call and a late answer", async () => {
    let resolve: (p: SplitPreview) => void = () => {};
    const t = setup(() => new Promise((res) => (resolve = res)));
    t.loader.request(plan("a"));
    t.loader.cancel();
    vi.advanceTimersByTime(300);
    expect(t.fetch).not.toHaveBeenCalled();
    t.loader.request(plan("a"));
    vi.advanceTimersByTime(300);
    t.loader.cancel();
    resolve(preview(9));
    await flush();
    expect(t.last()).toEqual({ preview: null, loading: true });
  });
});
