import { describe, expect, it } from "vitest";
import { MIN_USE_MS, SNOOZE_MS, markFinal, noteVisit, shouldShowFinal } from "../../src/lib/survey";

function memoryStorage() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

const T0 = 1_800_000_000_000;

describe("khảo sát cuối", () => {
  it("lần mở đầu, mới dùng: chưa hỏi", () => {
    const store = memoryStorage();
    noteVisit(T0, store, memoryStorage());
    expect(shouldShowFinal(T0 + 60_000, store)).toBe(false);
  });

  it("dùng đủ 10 phút thì hỏi", () => {
    const store = memoryStorage();
    noteVisit(T0, store, memoryStorage());
    expect(shouldShowFinal(T0 + MIN_USE_MS, store)).toBe(true);
  });

  it("mở lại ở tab khác (lần mở thứ 2) thì hỏi; cùng tab không đếm lại", () => {
    const store = memoryStorage();
    const tab1 = memoryStorage();
    noteVisit(T0, store, tab1);
    noteVisit(T0 + 1000, store, tab1);
    expect(shouldShowFinal(T0 + 2000, store)).toBe(false);
    noteVisit(T0 + 3000, store, memoryStorage());
    expect(shouldShowFinal(T0 + 4000, store)).toBe(true);
  });

  it("trả lời rồi thì không hỏi nữa", () => {
    const store = memoryStorage();
    noteVisit(T0, store, memoryStorage());
    markFinal("done", T0 + MIN_USE_MS, store);
    expect(shouldShowFinal(T0 + 10 * SNOOZE_MS, store)).toBe(false);
  });

  it("Để sau: hỏi lại sau 1 ngày", () => {
    const store = memoryStorage();
    noteVisit(T0, store, memoryStorage());
    markFinal("later", T0 + MIN_USE_MS, store);
    expect(shouldShowFinal(T0 + MIN_USE_MS + 1000, store)).toBe(false);
    expect(shouldShowFinal(T0 + MIN_USE_MS + SNOOZE_MS, store)).toBe(true);
  });

  it("không có localStorage: không hỏi", () => {
    expect(shouldShowFinal(T0, null)).toBe(false);
  });
});
