import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, isExpiredSession, request } from "../../src/lib/api";
import { AUTH_KEY } from "../../src/lib/auth";
import type { AuthResult } from "../../src/lib/types";

function memoryStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
    get length() {
      return Object.keys(data).length;
    },
    key: (i: number) => Object.keys(data)[i] ?? null,
  };
}

const auth: AuthResult = {
  token: "tok-abc",
  account: {
    username: "lan",
    display_name: "Lan",
    kind: "real",
    persona: null,
    has_profile: true,
    user_id: "acct:lan",
  },
};

function okResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status });
}

let replace: ReturnType<typeof vi.fn>;

beforeEach(() => {
  replace = vi.fn();
  vi.stubGlobal("window", { location: { replace } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function headersOf(fetchMock: ReturnType<typeof vi.fn>): Record<string, string> {
  return (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
}

describe("api.request", () => {
  it("có token thì gắn Authorization: Bearer", async () => {
    vi.stubGlobal("localStorage", memoryStorage({ [AUTH_KEY]: JSON.stringify(auth) }));
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ ok: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    await request("/users/acct%3Alan/state");
    expect(headersOf(fetchMock).Authorization).toBe("Bearer tok-abc");
    expect(headersOf(fetchMock)["X-Demo-Session"]).toBeTruthy();
  });

  it("không có token thì không gắn", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ ok: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    await request("/users/sinhvien/state");
    expect(headersOf(fetchMock).Authorization).toBeUndefined();
  });

  it("401 trên /users/acct: thì xóa đăng nhập và về /?expired=1", async () => {
    const store = memoryStorage({ [AUTH_KEY]: JSON.stringify(auth), "momchi:user": "acct:lan" });
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"hết"}', { status: 401 })));
    await expect(api.state("acct:lan")).rejects.toThrow("API 401");
    expect(store.data[AUTH_KEY]).toBeUndefined();
    expect(store.data["momchi:user"]).toBeUndefined();
    expect(replace).toHaveBeenCalledWith("/?expired=1");
  });

  it("401 khi đăng nhập sai không đá về trang hết phiên", async () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"sai"}', { status: 401 })));
    await expect(api.login({ username: "lan", password: "x" })).rejects.toThrow("API 401");
    expect(replace).not.toHaveBeenCalled();
  });

  it("204 (đăng xuất) không đọc JSON", async () => {
    vi.stubGlobal("localStorage", memoryStorage({ [AUTH_KEY]: JSON.stringify(auth) }));
    const fetchMock = vi.fn().mockResolvedValue(okResponse(null, 204));
    vi.stubGlobal("fetch", fetchMock);
    await expect(api.logout()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/logout");
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
  });

  it("recordTransaction gọi POST /users/acct%3Alan/transactions", async () => {
    vi.stubGlobal("localStorage", memoryStorage({ [AUTH_KEY]: JSON.stringify(auth) }));
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ status: "applied" }));
    vi.stubGlobal("fetch", fetchMock);
    await api.recordTransaction("acct:lan", { direction: "in", amount: 5_000_000, merchant: "Lương" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/users/acct%3Alan/transactions");
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      direction: "in",
      amount: 5_000_000,
      merchant: "Lương",
    });
  });

  it("isExpiredSession", () => {
    expect(isExpiredSession("/users/acct%3Alan/state", 401)).toBe(true);
    expect(isExpiredSession("/auth/me", 401)).toBe(true);
    expect(isExpiredSession("/auth/me/profile", 401)).toBe(true);
    expect(isExpiredSession("/users/acct%3Alan/state", 403)).toBe(false);
    expect(isExpiredSession("/users/sinhvien/state", 401)).toBe(false);
    expect(isExpiredSession("/auth/login", 401)).toBe(false);
  });
});
