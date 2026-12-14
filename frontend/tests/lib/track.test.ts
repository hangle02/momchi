import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetTracking, anonId, clickInfo, flush, track, trackScreen, type ClickTarget } from "../../src/lib/track";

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

function fakeEl(tag: string, attrs: Record<string, string> = {}, text = "", parent: ClickTarget | null = null): ClickTarget {
  const el: ClickTarget = {
    tagName: tag.toUpperCase(),
    textContent: text,
    getAttribute: (n) => (n in attrs ? attrs[n] : null),
    closest: (sel) => {
      const clickable = sel.split(",").map((s) => s.trim());
      const matches = clickable.some((s) => {
        if (s === tag) return true;
        if (s === "a[href]") return tag === "a" && "href" in attrs;
        if (s === "[data-track]") return "data-track" in attrs;
        const role = s.match(/^\[role=(\w+)\]$/);
        if (role) return attrs.role === role[1];
        const inp = s.match(/^input\[type=(\w+)\]$/);
        if (inp) return tag === "input" && attrs.type === inp[1];
        return false;
      });
      return matches ? el : parent ? parent.closest(sel) : null;
    },
  };
  return el;
}

describe("clickInfo", () => {
  it("lấy chữ trên nút, gom khoảng trắng, kể cả khi bấm vào phần tử con", () => {
    const btn = fakeEl("button", {}, "  Duyệt\n   kế hoạch ");
    const span = fakeEl("span", {}, "Duyệt", btn);
    expect(clickInfo(span)).toMatchObject({ label: "Duyệt kế hoạch", tag: "button", named: false });
  });

  it("ưu tiên data-track, rồi aria-label", () => {
    expect(clickInfo(fakeEl("button", { "data-track": "rescue_open", "aria-label": "x" }, "Cần tiền gấp")))
      .toMatchObject({ label: "rescue_open", named: true });
    expect(clickInfo(fakeEl("button", { "aria-label": "Đóng" }, ""))).toMatchObject({ label: "Đóng" });
  });

  it('bỏ qua data-track="off" và phần tử không bấm được', () => {
    expect(clickInfo(fakeEl("button", { "data-track": "off" }, "Bí mật"))).toBeNull();
    expect(clickInfo(fakeEl("div", {}, "khoảng trống"))).toBeNull();
    expect(clickInfo(fakeEl("input", { type: "text" }, ""))).toBeNull();
    expect(clickInfo(null)).toBeNull();
  });

  it("link nội bộ chỉ giữ đường dẫn, link ngoài ghi external", () => {
    expect(clickInfo(fakeEl("a", { href: "/home?as=vanphong&session=abc" }, "Trang chủ")))
      .toMatchObject({ href: "/home" });
    expect(clickInfo(fakeEl("a", { href: "https://example.com" }, "Xem"))).toMatchObject({ href: "external" });
  });

  it("cắt nhãn dài còn 60 ký tự", () => {
    const info = clickInfo(fakeEl("button", {}, "a".repeat(200)));
    expect(String(info?.label)).toHaveLength(60);
  });
});
