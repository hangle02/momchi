// Khung chat nổi (ChatBubble): khi nào hiện, và trạng thái mở / đóng giữ qua các màn.
import { useSyncExternalStore } from "react";

/** Các màn onboarding: chưa duyệt kế hoạch thì chưa hiện bong bóng (nút chính của bước ở đáy màn). */
const ONBOARDING_PATHS = new Set(["/insights", "/plan", "/simulate"]);
/** Màn không có khung ứng dụng (công khai / dev) hoặc đã là chat toàn màn hình. */
const NEVER_PATHS = new Set(["/", "/signup", "/con", "/qr-demo", "/start", "/chat", "/ui", "/ai-lab"]);

export interface BubbleContext {
  /** Đã chọn hồ sơ / đăng nhập. */
  loggedIn: boolean;
  /** Đã duyệt kế hoạch Quỹ. */
  planApproved: boolean;
}

function clean(pathname: string): string {
  const p = pathname.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

/** Bong bóng có hiện ở màn này không (mọi độ rộng). */
export function shouldShowBubble(pathname: string, ctx: BubbleContext): boolean {
  const p = clean(pathname);
  if (!ctx.loggedIn || NEVER_PATHS.has(p)) return false;
  if (ONBOARDING_PATHS.has(p) && !ctx.planApproved) return false;
  return true;
}

/** Điện thoại: luôn ẩn bong bóng (desktop vẫn hiện). Thanh điều hướng đáy đã có "Hỏi Momchi", còn
 *  nút tròn nổi đè lên số liệu ở góc phải (rà soát UI điện thoại 13/12/2026) và là thêm một nút
 *  hồng cạnh nút chính của màn. */
export function bubbleHiddenOnMobile(_pathname: string): boolean {
  return true;
}

// ---- Trạng thái mở / đóng: ở mức module để sống qua việc đổi route (mỗi route dựng lại khung). ----

let open = false;
const listeners = new Set<() => void>();

export function setBubbleOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

export function isBubbleOpen(): boolean {
  return open;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useBubbleOpen(): boolean {
  return useSyncExternalStore(subscribe, isBubbleOpen, () => false);
}
