/** Thu dữ liệu trải nghiệm (docs/tracking-plan.md). Gom sự kiện rồi gửi theo lô tới POST /api/events.
 *
 * Backend tự ghi mọi request API; ở đây chỉ ghi những gì backend không thấy: xem màn nào, bao lâu,
 * mọi cú bấm vào nút/link (`ui_click`, đặt tên rõ bằng `data-track="..."`, tắt bằng
 * `data-track="off"`), khảo sát cuối, góp ý, lỗi hiện ra cho người dùng. Gửi lỗi thì bỏ, không bao giờ làm phiền
 * người dùng. Tên sự kiện phải có trong `CLIENT_EVENTS` của backend/app/tracking.py. */

import { getDemoSession } from "./session";

export type TrackEvent =
  | "screen_view"
  | "screen_time"
  | "persona_chosen"
  | "why_opened"
  | "survey_shown"
  | "survey_answered"
  | "survey_dismissed"
  | "feedback_sent"
  | "client_error"
  | "ui_click";

type Props = Record<string, string | number | boolean | null | undefined>;

interface Queued {
  event: TrackEvent;
  ts: string;
  props: Props;
}

const ANON_KEY = "momchi:anon";
const ANON_RE = /^[A-Za-z0-9_-]{8,64}$/; // khớp backend
const MAX_QUEUE = 20;
const FLUSH_MS = 10_000;
const BASE = import.meta.env.VITE_API_BASE ?? "";

let memoryAnon: string | null = null;
let queue: Queued[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Id ngẫu nhiên của trình duyệt: nối các lần quay lại của cùng một người. */
export function anonId(): string {
  try {
    const saved = localStorage.getItem(ANON_KEY);
    if (saved && ANON_RE.test(saved)) return saved;
    const id = newId();
    localStorage.setItem(ANON_KEY, id);
    return id;
  } catch {
    memoryAnon ??= newId();
    return memoryAnon;
  }
}

function currentUser(): string | null {
  try {
    return localStorage.getItem("momchi:user");
  } catch {
    return null;
  }
}

export function track(event: TrackEvent, props: Props = {}): void {
  queue.push({ event, ts: new Date().toISOString(), props });
  if (queue.length >= MAX_QUEUE) flush();
  else if (!timer && typeof setTimeout !== "undefined") timer = setTimeout(flush, FLUSH_MS);
}

/** Gửi ngay những gì đang chờ. `beacon`: lúc đóng tab, dùng sendBeacon (không bị hủy giữa chừng). */
export function flush(beacon = false): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (queue.length === 0) return;
  const body = JSON.stringify({
    anon_id: anonId(),
    session: getDemoSession(),
    user: currentUser(),
    events: queue,
  });
  queue = [];
  const url = `${BASE}/api/events`;
  try {
    if (beacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon(url, body);
      return;
    }
    void fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Session": getDemoSession() },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* bỏ qua: tracking không được làm hỏng app */
  }
}

// ---------- Màn hình ----------

let screen: { path: string; since: number; visibleMs: number; visibleFrom: number | null } | null = null;

function closeScreen(): void {
  if (!screen) return;
  const ms = screen.visibleMs + (screen.visibleFrom !== null ? Date.now() - screen.visibleFrom : 0);
  track("screen_time", { screen: screen.path, ms_visible: Math.round(ms) });
}

/** Gọi mỗi khi đổi route (đường dẫn không kèm query). */
export function trackScreen(path: string): void {
  if (screen?.path === path) return;
  const from = screen?.path ?? null;
  closeScreen();
  const visible = typeof document === "undefined" || document.visibilityState !== "hidden";
  screen = { path, since: Date.now(), visibleMs: 0, visibleFrom: visible ? Date.now() : null };
  track("screen_view", { screen: path, from });
}

// ---------- Click ----------

/** Phần tử bấm được. Ô nhập chữ không nằm trong danh sách: không bao giờ ghi nội dung người dùng gõ. */
const CLICKABLE =
  "[data-track], button, a[href], summary, label, [role=button], [role=tab], [role=switch], " +
  "[role=menuitem], [role=option], [role=checkbox], [role=radio], [role=link], " +
  "input[type=checkbox], input[type=radio], input[type=submit], input[type=button]";
const MAX_LABEL = 60;

/** Đủ dùng cho `clickInfo`: test truyền đối tượng giả vì vitest chạy không có DOM. */
export interface ClickTarget {
  tagName: string;
  textContent: string | null;
  getAttribute(name: string): string | null;
  closest(selector: string): ClickTarget | null;
}

function clean(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL);
}

/** Từ phần tử bị bấm, tìm nút gần nhất và tên của nó. `null`: không phải nút, hoặc `data-track="off"`. */
export function clickInfo(target: ClickTarget | null): Props | null {
  const el = target?.closest(CLICKABLE) ?? null;
  if (!el) return null;
  const tag = el.tagName.toLowerCase();
  const named = el.getAttribute("data-track");
  if (named === "off") return null;
  const type = el.getAttribute("type");
  const inputLabel = tag === "input" && (type === "submit" || type === "button") ? el.getAttribute("value") : null;
  const label =
    clean(named) ||
    clean(el.getAttribute("aria-label")) ||
    clean(inputLabel) ||
    clean(el.textContent) ||
    clean(el.getAttribute("title")) ||
    clean(el.getAttribute("name")) ||
    null;
  const href = tag === "a" ? el.getAttribute("href") : null;
  return {
    label,
    tag,
    role: el.getAttribute("role"),
    named: Boolean(named),
    // Chỉ đường dẫn nội bộ, bỏ query (có thể chứa session).
    href: href && href.startsWith("/") ? href.split(/[?#]/)[0] : href ? "external" : null,
  };
}

let installed = false;

/** Một lần khi app khởi động: đo thời gian thấy màn, gửi lô khi ẩn tab, ghi lỗi JS. */
export function installTracking(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  document.addEventListener("visibilitychange", () => {
    if (!screen) return;
    if (document.visibilityState === "hidden") {
      if (screen.visibleFrom !== null) screen.visibleMs += Date.now() - screen.visibleFrom;
      screen.visibleFrom = null;
      closeScreen();
      screen = { ...screen, visibleMs: 0 };
      flush(true);
    } else {
      screen.visibleFrom = Date.now();
    }
  });
  window.addEventListener("pagehide", () => flush(true));
  // Pha capture: vẫn thấy click dù component gọi stopPropagation.
  document.addEventListener(
    "click",
    (e) => {
      try {
        const info = clickInfo(e.target instanceof Element ? e.target : null);
        if (info) track("ui_click", { screen: screen?.path, ...info });
      } catch {
        /* bỏ qua: tracking không được làm hỏng app */
      }
    },
    { capture: true },
  );
  window.addEventListener("error", (e) => {
    track("client_error", { screen: screen?.path, message: String(e.message).slice(0, 200) });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const reason = e.reason instanceof Error ? e.reason.message : String(e.reason);
    track("client_error", { screen: screen?.path, message: reason.slice(0, 200) });
  });
}

/** Chỉ cho test. */
export function _resetTracking(): void {
  queue = [];
  screen = null;
  if (timer) clearTimeout(timer);
  timer = null;
}
