import { describe, expect, it } from "vitest";
import { EMPTY_FORM } from "../../src/components/onboarding/CreateProfile";
import {
  MAX_AGE_MS,
  clearStartDraft,
  loadStartDraft,
  saveStartDraft,
} from "../../src/lib/startDraft";

function mem() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("startDraft", () => {
  const form = { ...EMPTY_FORM, monthly_income: "12.000.000", daily_spend: "150.000" };

  it("lưu rồi đọc lại nguyên form và câu trả lời", () => {
    const s = mem();
    saveStartDraft("acct:an", form, { q1: "a" } as never, 1000, s);
    const d = loadStartDraft("acct:an", 2000, s);
    expect(d?.form.monthly_income).toBe("12.000.000");
    expect(d?.form.daily_spend).toBe("150.000");
    expect(d?.answers).toEqual({ q1: "a" });
  });

  it("mỗi tài khoản một nháp", () => {
    const s = mem();
    saveStartDraft("acct:an", form, {}, 1000, s);
    expect(loadStartDraft("acct:binh", 1000, s)).toBeNull();
  });

  it("nháp quá 7 ngày thì bỏ và xóa khỏi bộ nhớ", () => {
    const s = mem();
    saveStartDraft("acct:an", form, {}, 0, s);
    expect(loadStartDraft("acct:an", MAX_AGE_MS + 1, s)).toBeNull();
    expect(s.m.size).toBe(0);
  });

  it("dữ liệu hỏng thì coi như không có nháp", () => {
    const s = mem();
    s.setItem("momchi:start-draft:acct:an", "{not json");
    expect(loadStartDraft("acct:an", 0, s)).toBeNull();
    s.setItem("momchi:start-draft:acct:an", JSON.stringify({ form: { a: 1 }, saved_at: 0 }));
    expect(loadStartDraft("acct:an", 0, s)).toBeNull();
  });

  it("xóa nháp sau khi gửi hồ sơ", () => {
    const s = mem();
    saveStartDraft("acct:an", form, {}, 0, s);
    clearStartDraft("acct:an", s);
    expect(loadStartDraft("acct:an", 0, s)).toBeNull();
  });

  it("không có bộ nhớ (private mode) thì không lỗi", () => {
    expect(() => saveStartDraft("acct:an", form, {}, 0, null)).not.toThrow();
    expect(loadStartDraft("acct:an", 0, null)).toBeNull();
  });
});
