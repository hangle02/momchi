/** Khi nào hiện khảo sát cuối (docs/tracking-plan.md mục 5): đã duyệt kế hoạch, và đã quay lại app
 * (lần mở thứ 2) hoặc đã dùng ≥ 10 phút. Trả lời rồi thì thôi; "Để sau" thì hỏi lại sau 1 ngày. */

import type { KeyValueStorage } from "./session";

const FIRST_KEY = "momchi:first-seen";
const VISITS_KEY = "momchi:visits";
const VISIT_FLAG = "momchi:visit-counted";
const FINAL_KEY = "momchi:survey-final";

export const MIN_USE_MS = 10 * 60_000;
export const SNOOZE_MS = 24 * 60 * 60_000;

function local(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function tab(): KeyValueStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Đếm lần mở app (mỗi tab một lần) và ghi lúc thấy lần đầu. Gọi khi vào Tổng quan. */
export function noteVisit(now = Date.now(), store = local(), session = tab()): void {
  if (!store) return;
  if (!store.getItem(FIRST_KEY)) store.setItem(FIRST_KEY, String(now));
  if (session?.getItem(VISIT_FLAG)) return;
  session?.setItem(VISIT_FLAG, "1");
  store.setItem(VISITS_KEY, String(Number(store.getItem(VISITS_KEY) ?? "0") + 1));
}

export function shouldShowFinal(now = Date.now(), store = local()): boolean {
  if (!store) return false;
  const status = store.getItem(FINAL_KEY);
  if (status === "done") return false;
  if (status?.startsWith("later:") && now - Number(status.slice(6)) < SNOOZE_MS) return false;
  const visits = Number(store.getItem(VISITS_KEY) ?? "0");
  const first = Number(store.getItem(FIRST_KEY) ?? String(now));
  return visits >= 2 || now - first >= MIN_USE_MS;
}

export function markFinal(result: "done" | "later", now = Date.now(), store = local()): void {
  store?.setItem(FINAL_KEY, result === "done" ? "done" : `later:${now}`);
}
