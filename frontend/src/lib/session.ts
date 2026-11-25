/** Phiên demo (spec core-state): mỗi trình duyệt một UUID, gửi qua header X-Demo-Session. */

const SESSION_KEY = "momchi:session";

/** Chỉ cần lưu/đọc chuỗi; tách ra để test không cần localStorage thật. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SESSION_RE = /^[A-Za-z0-9-]{1,64}$/; // khớp backend app/state.py

let memorySession: string | null = null; // private mode / không có localStorage

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Lấy phiên hiện tại; chưa có (hoặc sai định dạng) thì sinh mới và lưu lại. */
export function getDemoSession(storage: KeyValueStorage | null = browserStorage()): string {
  try {
    const saved = storage?.getItem(SESSION_KEY);
    if (saved && SESSION_RE.test(saved)) return saved;
    const id = newId();
    storage?.setItem(SESSION_KEY, id);
    if (storage) return id;
  } catch {
    /* storage lỗi — dùng phiên trong bộ nhớ */
  }
  memorySession ??= newId();
  return memorySession;
}
