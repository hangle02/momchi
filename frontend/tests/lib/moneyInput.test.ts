import { describe, expect, it } from "vitest";
import { readMoneyInput } from "../../src/lib/moneyInput";

describe("readMoneyInput", () => {
  it("số thường: định dạng ngăn nghìn, không báo lỗi", () => {
    expect(readMoneyInput("1500000")).toEqual({ text: "1.500.000", rejected: false });
    expect(readMoneyInput("1.500.000 đ")).toEqual({ text: "1.500.000", rejected: false });
    expect(readMoneyInput("")).toEqual({ text: "", rejected: false });
  });

  it('"k" ở cuối là nghìn', () => {
    expect(readMoneyInput("50k")).toEqual({ text: "50.000", rejected: false });
    expect(readMoneyInput("15 K")).toEqual({ text: "15.000", rejected: false });
  });

  it("gõ chữ thì báo, giữ phần số", () => {
    expect(readMoneyInput("abc")).toEqual({ text: "", rejected: true });
    expect(readMoneyInput("12a")).toEqual({ text: "12", rejected: true });
    expect(readMoneyInput("k")).toEqual({ text: "", rejected: true });
    expect(readMoneyInput("1tr")).toEqual({ text: "1", rejected: true });
  });
});
