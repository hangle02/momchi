import { describe, expect, it } from "vitest";
import {
  goalInputFor,
  REGEN_IDLE,
  regenDone,
  regenFail,
  regenStart,
  retryGoal,
} from "../../src/lib/planRegen";

describe("tạo lại kế hoạch: Thử lại đúng thao tác vừa làm", () => {
  it("'Về kế hoạch gốc' thất bại thì thử lại là về kế hoạch gốc (goal = null), dù ô mục tiêu còn chữ", () => {
    const failed = regenFail(regenStart(null), new Error("API 500"));
    expect(failed.error).toBeInstanceOf(Error);
    expect(failed.busy).toBe(false);
    expect(retryGoal(failed)).toBeNull();
  });

  it("gửi mục tiêu thất bại thì thử lại với đúng mục tiêu đó", () => {
    const failed = regenFail(regenStart("Đà Lạt"), new Error("mạng"));
    expect(retryGoal(failed)).toBe("Đà Lạt");
  });

  it("thử lại lần nữa vẫn giữ thao tác (thất bại liên tiếp)", () => {
    const first = regenFail(regenStart("Đà Lạt"), new Error("1"));
    const again = regenFail(regenStart(retryGoal(first)), new Error("2"));
    expect(retryGoal(again)).toBe("Đà Lạt");
  });

  it("thành công thì có ghi chú và xóa lỗi", () => {
    expect(regenDone("Đà Lạt").note).toContain("Đà Lạt");
    expect(regenDone(null).note).toContain("kế hoạch gốc");
    expect(regenDone(null).error).toBeNull();
    expect(REGEN_IDLE.busy).toBe(false);
  });

  it("ô mục tiêu khớp draft.goal sau khi tạo lại", () => {
    expect(goalInputFor("Đà Lạt")).toBe("Đà Lạt");
    expect(goalInputFor(null)).toBe("");
  });
});
