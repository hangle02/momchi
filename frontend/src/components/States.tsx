import type { ReactNode } from "react";
import Icon from "./icons";
import type { IconName } from "./icons";

/** Empty: the block keeps its frame; one sentence and (optionally) the next step. No picture. */
export function EmptyState({
  title = "Chưa có gì ở đây cả",
  message = "Khi có việc mới, Momchi sẽ báo bạn ngay nha.",
  icon,
  action,
}: {
  title?: string;
  message?: string;
  /** Optional outline glyph (no emoji). */
  icon?: IconName;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-1 rounded-xl border border-dashed border-control px-4 py-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ink">
        {icon && <Icon name={icon} size={16} className="text-muted" />}
        {title}
      </p>
      <p className="text-muted">{message}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Error, inside the block that failed: what failed, that the money is safe, and "Thử lại". */
export function ErrorState({
  title = "Ối, Momchi chưa tải được",
  message = "Có thể mạng đang chập chờn. Bạn thử lại giúp Momchi nhé, tiền trong các Quỹ vẫn an toàn.",
  onRetry,
  action,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-1 rounded-xl bg-coral-soft px-4 py-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-coral-text">
        <Icon name="alert" size={16} />
        {title}
      </p>
      <p className="text-ink">{message}</p>
      {(onRetry || action) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn btn-secondary">
              <Icon name="refresh" size={16} />
              Thử lại
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

/** Loading: a flat grey bar at the real size of the value it stands for (no shimmer). */
export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div aria-hidden className={`rounded-md bg-active ${className}`} />;
}

/** Skeleton for a list of cards (e.g. the fund grid). */
export function SkeletonCards({
  count = 3,
  label = "Momchi đang tải…",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card flex flex-col gap-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    </div>
  );
}
