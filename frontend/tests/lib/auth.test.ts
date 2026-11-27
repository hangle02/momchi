import { describe, expect, it, vi } from "vitest";
import {
  AUTH_KEY,
  clearAuth,
  getAuth,
  guardRedirect,
  homePath,
  isRealUser,
  onSignOut,
  setAuth,
  signOut,
  signupBody,
  startRedirect,
  usernameError,
  validateLogin,
  validateSignup,
  type ListableStorage,
  type SignupForm,
} from "../../src/lib/auth";
import type { AccountView, AuthResult } from "../../src/lib/types";

/** Storage giả có đủ length/key/removeItem như localStorage thật. */
function fakeStorage(initial: Record<string, string> = {}): ListableStorage & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
    get length() {
      return Object.keys(data).length;
    },
    key: (i) => Object.keys(data)[i] ?? null,
  };
}

const real: AccountView = {
  username: "lan",
  display_name: "Lan",
  kind: "real",
  persona: null,
  has_profile: true,
  user_id: "acct:lan",
};
const demo: AccountView = {
  username: "demo_binh",
  display_name: "Bình",
  kind: "demo",
  persona: "sinhvien",
  has_profile: true,
  user_id: "sinhvien",
};
const authReal: AuthResult = { token: "tok-1", account: real };

describe("auth storage", () => {
  it("set / get / clear", () => {
    const s = fakeStorage();
    expect(getAuth(s)).toBeNull();
    setAuth(authReal, s);
    expect(getAuth(s)).toEqual(authReal);
    clearAuth(s);
    expect(getAuth(s)).toBeNull();
    expect(s.data[AUTH_KEY]).toBeUndefined();
  });

  it("bỏ qua dữ liệu hỏng", () => {
    expect(getAuth(fakeStorage({ [AUTH_KEY]: "{không phải json" }))).toBeNull();
    expect(getAuth(fakeStorage({ [AUTH_KEY]: JSON.stringify({ token: "" }) }))).toBeNull();
  });

  it("isRealUser chỉ nhận acct:", () => {
    expect(isRealUser("acct:lan")).toBe(true);
    expect(isRealUser("sinhvien")).toBe(false);
    expect(isRealUser(null)).toBe(false);
  });

  it("homePath: tài khoản thật chưa có hồ sơ đi /start; demo mới đăng nhập vào onboarding", () => {
    expect(homePath({ ...real, has_profile: false })).toBe("/start");
    expect(homePath(real)).toBe("/home");
    expect(homePath(demo, true)).toBe("/insights");
    expect(homePath(demo)).toBe("/home");
  });

  it("startRedirect: /start hỏi lại máy chủ; đã có hồ sơ (trình duyệt khác) thì vào app", () => {
    expect(startRedirect({ ...real, has_profile: false })).toBeNull();
    expect(startRedirect(real)).toBe("/home");
    expect(startRedirect(demo)).toBe("/home");
  });

  it("guard: acct: không token về /, chưa có hồ sơ về /start, khách như cũ", () => {
    expect(guardRedirect(null, null)).toBe("/");
    expect(guardRedirect("acct:lan", null)).toBe("/");
    expect(guardRedirect("acct:lan", { token: "t", account: { ...real, user_id: "acct:khac" } })).toBe("/");
    expect(guardRedirect("acct:lan", { token: "t", account: { ...real, has_profile: false } })).toBe("/start");
    expect(guardRedirect("acct:lan", authReal)).toBeNull();
    expect(guardRedirect("sinhvien", null)).toBeNull();
  });
});

describe("signOut", () => {
  it("gọi logout, xóa đúng các khóa của người dùng, giữ khóa khác, về /", async () => {
    const local = fakeStorage({
      [AUTH_KEY]: JSON.stringify(authReal),
      "momchi:user": "acct:lan",
      "momchi:session": "s-1",
      "momchi:activity:acct:lan:s-1": "{}",
      "momchi:activity:acct:lan:s-2": "{}",
      "momchi:activity:sinhvien:s-1": "{}",
      "momchi:onboarding:acct:lan": "{}",
      "momchi:onboarding:vanphong": "{}",
    });
    const session = fakeStorage({ "momchi:plan-draft:acct:lan": "{}", "momchi:plan-draft:sinhvien": "{}" });
    const logout = vi.fn().mockResolvedValue(undefined);
    const go = vi.fn();
    const listener = vi.fn();
    const off = onSignOut(listener);
    await signOut({ logout, localStore: local, sessionStore: session, go });
    off();
    expect(logout).toHaveBeenCalledOnce();
    expect(Object.keys(local.data).sort()).toEqual([
      "momchi:activity:sinhvien:s-1",
      "momchi:onboarding:vanphong",
      "momchi:session",
    ]);
    expect(Object.keys(session.data)).toEqual(["momchi:plan-draft:sinhvien"]);
    expect(listener).toHaveBeenCalledOnce();
    expect(go).toHaveBeenCalledWith("/");
  });

  it("logout lỗi vẫn đăng xuất ở trình duyệt", async () => {
    const local = fakeStorage({ [AUTH_KEY]: JSON.stringify(authReal), "momchi:user": "acct:lan" });
    const go = vi.fn();
    await signOut({ logout: () => Promise.reject(new Error("API 401")), localStore: local, sessionStore: null, go });
    expect(local.data).toEqual({});
    expect(go).toHaveBeenCalledWith("/");
  });

  it("chưa đăng nhập thì không gọi logout", async () => {
    const local = fakeStorage({ "momchi:user": "vanphong", "momchi:onboarding:vanphong": "{}" });
    const logout = vi.fn();
    await signOut({ logout, localStore: local, sessionStore: null, go: () => {} });
    expect(logout).not.toHaveBeenCalled();
    expect(local.data).toEqual({});
  });
});

describe("kiểm tra form", () => {
  const ok: SignupForm = { display_name: "Lan", username: "Lan.Nguyen", password: "12345678", confirm: "12345678" };

  it("form đăng ký hợp lệ, body chuẩn hóa tên đăng nhập", () => {
    expect(validateSignup(ok)).toEqual({});
    expect(signupBody(ok)).toEqual({ username: "lan.nguyen", password: "12345678", display_name: "Lan" });
    expect(signupBody({ ...ok, display_name: "  " })).toEqual({ username: "lan.nguyen", password: "12345678" });
  });

  it("tên đăng nhập theo luật backend", () => {
    expect(usernameError("ab")).toContain("3 đến 24");
    expect(usernameError("a".repeat(25))).toContain("3 đến 24");
    expect(usernameError("lan nguyen")).toContain("chữ không dấu");
    expect(usernameError("lân")).toContain("chữ không dấu");
    expect(usernameError("demo_lan")).toContain("demo_");
    expect(usernameError("  LAN_01 ")).toBeNull();
    expect(usernameError("")).not.toBeNull();
  });

  it("mật khẩu 8–128 ký tự, nhập lại phải khớp, tên gọi ≤ 40", () => {
    expect(validateSignup({ ...ok, password: "1234567", confirm: "1234567" }).password).toContain("8");
    expect(validateSignup({ ...ok, password: "x".repeat(129), confirm: "x".repeat(129) }).password).toContain("128");
    expect(validateSignup({ ...ok, confirm: "12345679" }).confirm).toContain("chưa khớp");
    expect(validateSignup({ ...ok, confirm: "" }).confirm).toBeDefined();
    expect(validateSignup({ ...ok, display_name: "x".repeat(41) }).display_name).toContain("40");
  });

  it("đăng nhập chỉ cần có nhập (demo_ đăng nhập được)", () => {
    expect(validateLogin({ username: "demo_an", password: "momchi2026" })).toEqual({});
    const e = validateLogin({ username: " ", password: "" });
    expect(e.username).toBeDefined();
    expect(e.password).toBeDefined();
  });
});
