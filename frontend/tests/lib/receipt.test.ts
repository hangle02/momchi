import { describe, expect, it } from "vitest";
import { fitWithin } from "../../src/lib/receipt";

describe("fitWithin", () => {
  it("thu nhỏ theo cạnh dài, giữ tỉ lệ", () => {
    expect(fitWithin(3024, 4032)).toEqual({ w: 960, h: 1280 });
    expect(fitWithin(4000, 1000)).toEqual({ w: 1280, h: 320 });
  });
  it("ảnh nhỏ giữ nguyên", () => {
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
});
