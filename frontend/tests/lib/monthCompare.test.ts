import { describe, expect, it } from "vitest";
import { compareRanges, monthCompare } from "../../src/lib/monthCompare";
import type { Transaction } from "../../src/lib/types";

let n = 0;
function tx(date: string, amount: number, category: string | null, extra: Partial<Transaction> = {}): Transaction {
  n += 1;
  return {
    id: `t${n}`,
    date,
    amount,
    direction: "out",
    merchant: "X",
    raw_desc: "X",
    channel: "wallet",
    category,
    is_recurring: false,
    is_unexpected: false,
    fund_id: null,
    ...extra,
  } as Transaction;
}

describe("monthCompare", () => {
  it("trước ngày 10: so hai tháng trọn trước đó", () => {
    const r = monthCompare(
      [tx("2026-09-05", 1_000_000, "an_uong"), tx("2026-10-20", 800_000, "an_uong"), tx("2026-11-01", 5_000_000, "an_uong")],
      "2026-11-09",
    );
    expect(r).toMatchObject({
      mode: "full",
      category: "an_uong",
      label: "Ăn uống",
      current: 800_000,
      previous: 1_000_000,
      pct: -20,
      currentLabel: "tháng 10",
      previousLabel: "tháng 9",
    });
  });

  it("từ ngày 10: so cùng kỳ tháng trước", () => {
    const txs = [
      tx("2026-10-03", 500_000, "mua_sam"),
      tx("2026-10-12", 9_000_000, "mua_sam"), // sau ngày 10 của tháng trước: không tính
      tx("2026-11-04", 600_000, "mua_sam"),
    ];
    const r = monthCompare(txs, "2026-11-10");
    expect(r).toMatchObject({
      mode: "mtd",
      current: 600_000,
      previous: 500_000,
      pct: 20,
      currentLabel: "tháng này",
      previousLabel: "cùng kỳ tháng trước",
    });
  });

  it("qua năm: tháng 1 so tháng 12 và tháng 11 năm trước", () => {
    const r = monthCompare([tx("2025-11-10", 400_000, "giai_tri"), tx("2025-12-10", 200_000, "giai_tri")], "2026-01-05");
    expect(r).toMatchObject({ currentLabel: "tháng 12", previousLabel: "tháng 11", pct: -50 });
  });

  it("cuối tháng: kỳ trước dừng ở ngày cuối của tháng trước", () => {
    const txs = [
      tx("2026-02-28", 300_000, "an_uong"),
      tx("2026-03-01", 1_000_000, "an_uong"), // thuộc tháng này
      tx("2026-03-31", 100_000, "an_uong"),
    ];
    const r = monthCompare(txs, "2026-03-31");
    expect(r).toMatchObject({ mode: "mtd", previous: 300_000, current: 1_100_000 });
    // Kỳ trước kẹp về ngày cuối tháng 2 (không phải "2026-02-31").
    expect(compareRanges("2026-03-31")?.prev).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(compareRanges("2028-03-30")?.prev).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(compareRanges("2026-05-31")?.prev).toEqual({ from: "2026-04-01", to: "2026-04-30" });
    expect(compareRanges("2026-05-15")?.prev).toEqual({ from: "2026-04-01", to: "2026-04-15" });
  });

  it("giao dịch thô từ API (chưa gán danh mục) thì không so được: Tổng quan phải tải labeled=1", () => {
    const raw = [tx("2026-09-05", 1_000_000, null), tx("2026-10-05", 300_000, null)];
    expect(monthCompare(raw, "2026-11-02")).toBeNull();
    const labeled = raw.map((t) => ({ ...t, category: "giai_tri" }) as Transaction);
    expect(monthCompare(labeled, "2026-11-02")?.pct).toBe(-70);
  });

  it("bỏ khoản định kỳ, bất thường, tiền vào và danh mục không linh hoạt", () => {
    const txs = [
      tx("2026-09-05", 1_000_000, "an_uong"),
      tx("2026-10-05", 1_000_000, "an_uong"),
      tx("2026-10-06", 5_000_000, "an_uong", { is_recurring: true }),
      tx("2026-10-07", 5_000_000, "an_uong", { is_unexpected: true }),
      tx("2026-10-08", 5_000_000, "an_uong", { direction: "in" }),
      tx("2026-09-05", 1_000_000, "hoa_don"),
      tx("2026-10-05", 3_000_000, "hoa_don"),
      tx("2026-09-05", 1_000_000, "nha_o"),
      tx("2026-10-05", 3_000_000, "nha_o"),
      tx("2026-09-05", 1_000_000, null),
      tx("2026-10-05", 3_000_000, null),
    ];
    expect(monthCompare(txs, "2026-11-02")).toBeNull();
  });

  it("tháng trước dưới 200k thì không so", () => {
    const txs = [tx("2026-09-05", 199_000, "di_chuyen"), tx("2026-10-05", 900_000, "di_chuyen")];
    expect(monthCompare(txs, "2026-11-02")).toBeNull();
    const ok = [tx("2026-09-05", 200_000, "di_chuyen"), tx("2026-10-05", 300_000, "di_chuyen")];
    expect(monthCompare(ok, "2026-11-02")?.pct).toBe(50);
  });

  it("đổi dưới 5% thì không có dòng", () => {
    const txs = [tx("2026-09-05", 1_000_000, "an_uong"), tx("2026-10-05", 1_040_000, "an_uong")];
    expect(monthCompare(txs, "2026-11-02")).toBeNull();
  });

  it("chọn danh mục đổi nhiều nhất; hòa thì lấy danh mục lớn hơn", () => {
    const txs = [
      tx("2026-09-05", 1_000_000, "an_uong"),
      tx("2026-10-05", 1_100_000, "an_uong"), // +10
      tx("2026-09-05", 500_000, "mua_sam"),
      tx("2026-10-05", 200_000, "mua_sam"), // -60
      tx("2026-09-05", 300_000, "giai_tri"),
      tx("2026-10-05", 400_000, "giai_tri"), // +33
    ];
    expect(monthCompare(txs, "2026-11-02")?.category).toBe("mua_sam");
    const tie = [
      tx("2026-09-05", 400_000, "giai_tri"),
      tx("2026-10-05", 200_000, "giai_tri"), // -50
      tx("2026-09-05", 800_000, "an_uong"),
      tx("2026-10-05", 1_200_000, "an_uong"), // +50, lớn hơn
    ];
    expect(monthCompare(tie, "2026-11-02")?.category).toBe("an_uong");
  });

  it("tháng này chưa chi gì ở danh mục đó thì bỏ qua", () => {
    expect(monthCompare([tx("2026-09-05", 1_000_000, "an_uong")], "2026-11-02")).toBeNull();
  });

  it("không có giao dịch → null", () => {
    expect(monthCompare([], "2026-11-02")).toBeNull();
  });
});
