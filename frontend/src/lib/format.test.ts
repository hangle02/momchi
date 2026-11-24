import { describe, expect, it } from "vitest";
import { formatShortVND, formatVND } from "./format";

describe("formatVND", () => {
  it("định dạng kiểu Việt Nam", () => {
    expect(formatVND(280000)).toBe("280.000 đ");
  });
});

describe("formatShortVND", () => {
  it("rút gọn triệu và nghìn", () => {
    expect(formatShortVND(2_800_000)).toBe("2,8tr");
    expect(formatShortVND(3_000_000)).toBe("3tr");
    expect(formatShortVND(280_000)).toBe("280k");
    expect(formatShortVND(-50_000)).toBe("-50k");
  });
});
