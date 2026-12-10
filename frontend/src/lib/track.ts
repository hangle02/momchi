/** Thu dữ liệu trải nghiệm (docs/tracking-plan.md). Gom sự kiện rồi gửi theo lô tới POST /api/events.
 *
 * Backend tự ghi mọi request API; ở đây chỉ ghi những gì backend không thấy: xem màn nào, bao lâu,
 * khảo sát cuối, góp ý, lỗi hiện ra cho người dùng. Gửi lỗi thì bỏ, không bao giờ làm phiền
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
  | "client_error";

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
