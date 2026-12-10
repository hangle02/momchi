import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetTracking, anonId, flush, track, trackScreen } from "../../src/lib/track";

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
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
let storage: ReturnType<typeof memoryStorage>;

function sentBodies(): { anon_id: string; user: string | null; events: { event: string; props: Record<string, unknown> }[] }[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

beforeEach(() => {
  storage = memoryStorage({ "momchi:user": "vanphong", "momchi:session": "sess-1" });
  vi.stubGlobal("localStorage", storage);
  fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
  _resetTracking();
});

afterEach(() => {
  _resetTracking();
  vi.unstubAllGlobals();
});

describe("track", () => {
  it("giữ một anon_id cố định cho trình duyệt", () => {
    const a = anonId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(anonId()).toBe(a);
    expect(storage.data["momchi:anon"]).toBe(a);
  });

  it("gom sự kiện rồi gửi một lô kèm người dùng và phiên", () => {
    track("screen_view", { screen: "/home" });
    track("feedback_sent", { rating: 5 });
    expect(fetchMock).not.toHaveBeenCalled();
    flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/events");
    expect((init as RequestInit).headers).toMatchObject({ "X-Demo-Session": "sess-1" });
    const body = sentBodies()[0];
    expect(body.user).toBe("vanphong");
    expect(body.events.map((e) => e.event)).toEqual(["screen_view", "feedback_sent"]);
  });

  it("tự gửi khi đủ 20 sự kiện", () => {
    for (let i = 0; i < 20; i++) track("screen_view", { screen: `/s${i}` });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("không gửi gì khi hàng đợi trống", () => {
    flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gửi lỗi thì bỏ qua, không ném", () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    track("screen_view", { screen: "/home" });
    expect(() => flush()).not.toThrow();
  });

  it("đổi màn: ghi thời gian màn cũ rồi screen_view màn mới, cùng màn thì bỏ", () => {
    trackScreen("/home");
    trackScreen("/home");
    trackScreen("/funds");
    flush();
    const events = sentBodies()[0].events;
    expect(events.map((e) => e.event)).toEqual(["screen_view", "screen_time", "screen_view"]);
    expect(events[1].props).toMatchObject({ screen: "/home" });
    expect(events[2].props).toEqual({ screen: "/funds", from: "/home" });
  });
});
