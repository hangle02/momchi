import { describe, expect, it } from "vitest";
import { fundStatus } from "./types";

describe("fundStatus (design.md §5)", () => {
  it("phân loại theo độ phủ", () => {
    expect(fundStatus(1.2)).toBe("ok");
    expect(fundStatus(1)).toBe("ok");
    expect(fundStatus(0.8)).toBe("watch");
    expect(fundStatus(0.5)).toBe("tight");
  });
});
