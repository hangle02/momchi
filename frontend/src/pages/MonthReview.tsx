import MonthReportCard from "../components/home/MonthReportCard";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { useUserState } from "../lib/userState";

/* Nhìn lại tháng: Tổng kết tháng tách khỏi Tổng quan (plan.md P0). Mở từ dòng "so với tháng trước"
 * trên Tổng quan. */
export default function MonthReview() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={2} label="Momchi đang xem lại tháng…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  return <MonthReportCard user={user} today={state.today} funds={state.funds} />;
}
