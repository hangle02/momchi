import { describe, expect, it } from "vitest";
import { getDemoSession, type KeyValueStorage } from "../../src/lib/session";

function fakeStorage(initial: Record<string, string> = {}): KeyValueStorage {
  const data = { ...initial };
  return {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("getDemoSession (core-state)", () => {
  it("sinh một lần rồi dùng lại", () => {
    const s = fakeStorage();
    const id = getDemoSession(s);
    expect(id).toMatch(/^[A-Za-z0-9-]{1,64}$/);
    expect(getDemoSession(s)).toBe(id);
  });

  it("hai trình duyệt khác nhau có phiên khác nhau", () => {
    expect(getDemoSession(fakeStorage())).not.toBe(getDemoSession(fakeStorage()));
  });

  it("thay phiên sai định dạng", () => {
    const id = getDemoSession(fakeStorage({ "momchi:session": "a b#c" }));
    expect(id).not.toBe("a b#c");
  });

  it("không có storage vẫn trả phiên ổn định trong bộ nhớ", () => {
    expect(getDemoSession(null)).toBe(getDemoSession(null));
  });
});
