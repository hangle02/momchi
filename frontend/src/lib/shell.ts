import { useLocation } from "react-router-dom";
import { getCurrentUser } from "./format";
import { useUserState } from "./userState";

const ONBOARDING_PATHS = new Set(["/insights", "/plan", "/simulate"]);

/** Phone: ẩn bottom nav khi đang onboarding mà chưa duyệt kế hoạch. Các tab chưa dùng được khi
 *  chưa có kế hoạch, và nút chính của bước (Xem kế hoạch / Mô phỏng) được đáy màn hình một mình. */
export function useBottomNavHidden(): boolean {
  const { pathname } = useLocation();
  const { state } = useUserState(getCurrentUser());
  return ONBOARDING_PATHS.has(pathname) && !state?.plan_approved;
}
