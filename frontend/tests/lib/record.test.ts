import { describe, expect, it } from "vitest";
import { EMPTY_RECORD, amountValue, buildManualTransaction, validateRecord } from "../../src/lib/record";

const spend = { ...EMPTY_RECORD, amount: "85.000", merchant: "  Cơm   tấm ", note: " trưa " };

describe("Ghi giao dịch: dựng body", () => {
  it("khoản chi, Momchi tự chọn Quỹ", () => {
    expect(buildManualTransaction(spend)).toEqual({
      direction: "out",
      amount: 85_000,
      merchant: "Cơm tấm",
      note: "trưa",
      fund_id: null,
      cash: false,
    });
  });

  it("khoản chi chọn tay Quỹ", () => {
    expect(buildManualTransaction({ ...spend, fund_id: "an-uong" }).fund_id).toBe("an-uong");
  });

  it("khoản chi tiền mặt giữ Quỹ để thống kê", () => {
    const b = buildManualTransaction({ ...spend, cash: true, fund_id: "an-uong" });
    expect(b.cash).toBe(true);
    expect(b.fund_id).toBe("an-uong");
  });

  it("khoản thu bỏ Quỹ, giữ cờ tiền mặt (tiền mặt nhận vào chỉ để theo dõi)", () => {
    const b = buildManualTransaction({
      ...EMPTY_RECORD,
      direction: "in",
      amount: "5.000.000",
      merchant: "Lương",
      fund_id: "an-uong",
      cash: true,
    });
    expect(b).toEqual({ direction: "in", amount: 5_000_000, merchant: "Lương", note: "", fund_id: null, cash: true });
  });
});

describe("Ghi giao dịch: kiểm tra", () => {
  it("hợp lệ", () => {
    expect(validateRecord(spend)).toEqual({});
  });

  it("số tiền trống / 0 / quá 1 tỷ", () => {
    expect(validateRecord({ ...spend, amount: "" }).amount).toBeDefined();
    expect(validateRecord({ ...spend, amount: "0" }).amount).toBeDefined();
    expect(validateRecord({ ...spend, amount: "1.000.000.000" }).amount).toBeUndefined();
    expect(validateRecord({ ...spend, amount: "1.000.000.001" }).amount).toContain("1.000.000.000");
  });

  it("chi cho / nhận từ bắt buộc, tối đa 60; ghi chú tối đa 120", () => {
    expect(validateRecord({ ...spend, merchant: " " }).merchant).toContain("chi cho");
    expect(validateRecord({ ...spend, direction: "in", merchant: "" }).merchant).toContain("nhận từ");
    expect(validateRecord({ ...spend, merchant: "x".repeat(61) }).merchant).toContain("60");
    expect(validateRecord({ ...spend, note: "x".repeat(121) }).note).toContain("120");
  });

  it("amountValue chỉ lấy chữ số", () => {
    expect(amountValue("1.500.000 đ")).toBe(1_500_000);
    expect(amountValue("abc")).toBeNull();
  });
});
