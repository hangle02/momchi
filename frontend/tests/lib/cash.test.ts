import { describe, expect, it } from "vitest";
import { cashSummary } from "../../src/lib/cash";
import type { Transaction } from "../../src/lib/types";

const tx = (id: string, direction: "in" | "out", amount: number, channel: Transaction["channel"] = "cash", date = "2026-11-02") =>
  ({ id, date, amount, direction, merchant: id, raw_desc: id, channel }) as Transaction;

describe("cashSummary", () => {
  it("chỉ tính kênh tiền mặt: nhận vào − đã chi", () => {
    const s = cashSummary([
      tx("atm", "in", 500_000),
      tx("xoi", "out", 20_000),
      tx("grab", "out", 85_000, "linked"),
      tx("luong", "in", 15_000_000, "transfer"),
      tx("com", "out", 35_000, "cash", "2026-11-03"),
    ]);
    expect(s).toMatchObject({ balance: 445_000, received: 500_000, spent: 55_000, tracked: true });
    expect(s.recent.map((t) => t.id)).toEqual(["com", "xoi", "atm"]);
  });
  it("chưa ghi gì: số dư 0, chưa theo dõi", () => {
    expect(cashSummary([tx("grab", "out", 85_000, "linked")])).toMatchObject({ balance: 0, tracked: false });
  });
});

import { ADJUST_MERCHANT, cashByDay, cashSpendByCategory, countAdjustment } from "../../src/lib/cash";

describe("đếm lại tiền mặt", () => {
  it("thừa thì ghi nhận vào, thiếu thì ghi chi ra, khớp thì không ghi", () => {
    expect(countAdjustment(470_000, 500_000)).toEqual({ direction: "in", amount: 30_000 });
    expect(countAdjustment(470_000, 400_000)).toEqual({ direction: "out", amount: 70_000 });
    expect(countAdjustment(470_000, 470_000)).toBeNull();
  });
});

describe("chi tiền mặt theo danh mục", () => {
  const t = (id: string, amount: number, category: string | null, merchant = id, date = "2026-11-02") =>
    ({ id, date, amount, direction: "out", merchant, raw_desc: merchant, channel: "cash", category }) as Transaction;
  it("cộng theo danh mục trong tháng, bỏ khoản điều chỉnh", () => {
    const r = cashSpendByCategory(
      [
        t("a", 30_000, "an_uong"),
        t("b", 20_000, "an_uong"),
        t("c", 60_000, "di_chuyen"),
        t("d", 70_000, "khac", ADJUST_MERCHANT),
        t("e", 99_000, "an_uong", "e", "2026-10-30"),
      ],
      "2026-11",
    );
    expect(r).toEqual({
      total: 110_000,
      rows: [
        { category: "di_chuyen", amount: 60_000 },
        { category: "an_uong", amount: 50_000 },
      ],
    });
  });
  it("nhóm theo ngày, mới nhất trước", () => {
    const g = cashByDay([t("a", 1, null, "a", "2026-11-01"), t("b", 1, null, "b", "2026-11-02"), t("c", 1, null, "c", "2026-11-02")]);
    expect(g.map((d) => [d.date, d.items.map((x) => x.id)])).toEqual([
      ["2026-11-02", ["c", "b"]],
      ["2026-11-01", ["a"]],
    ]);
  });
});
