import { describe, expect, it } from "vitest";
import { formatShortDate, formatShortVND, formatVND, signedApprox, spokenVND } from "../../src/lib/format";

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

describe("spokenVND", () => {
  it("đọc được bằng screen reader", () => {
    expect(spokenVND(280_000)).toBe("280 nghìn đồng");
    expect(spokenVND(2_800_000)).toBe("2 triệu 800 nghìn đồng");
    expect(spokenVND(1_500)).toBe("1 nghìn 500 đồng");
    expect(spokenVND(0)).toBe("0 đồng");
    expect(spokenVND(-45_000)).toBe("âm 45 nghìn đồng");
  });
});

describe("formatShortDate", () => {
  it("ngày/tháng", () => {
    expect(formatShortDate("2026-11-07")).toBe("7/11");
    expect(formatShortDate("2026-12-19")).toBe("19/12");
  });
});

describe("signedApprox", () => {
  it("ước lượng: dấu, khoảng trắng, ~, số tiền", () => {
    expect(signedApprox(600_000, false, "in")).toBe("+ ~600k");
    expect(signedApprox(600_000, false, "out")).toBe("- ~600k");
  });
  it("chắc chắn: dấu dính số, không có ~", () => {
    expect(signedApprox(15_000_000, true, "in")).toBe("+15tr");
    expect(signedApprox(4_500_000, true, "out")).toBe("-4,5tr");
  });
});
