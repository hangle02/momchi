import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import Icon from "../ui/icons";
import type { ApproveFailure } from "../../lib/errors";
import { useBottomNavHidden } from "../../lib/shell";

const STEPS = ["Momchi hiểu bạn", "Kế hoạch", "Mô phỏng", "Duyệt"];

/** Title row of the onboarding screens. With `step` it draws the old text stepper (spec §6:
 *  "1 Momchi hiểu bạn · 2 Kế hoạch · 3 Mô phỏng · 4 Duyệt", current step in ink 600, others muted).
 *  Without it, `start` sits on the left (a screen title, or a "Về kế hoạch" link on the detail
 *  screens). `action` sits at the right of the row on desktop (the screen's primary). */
export function StepHeader({
  step,
  start,
  action,
}: {
  step?: 1 | 2 | 3 | 4;
  start?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {step ? (
        <nav aria-label="Các bước lập kế hoạch">
          <p className="sr-only">
            Bước {step}/{STEPS.length}: {STEPS[step - 1]}
          </p>
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm">
            {STEPS.map((s, i) => {
              const current = i + 1 === step;
              return (
                <li
                  key={s}
                  aria-current={current ? "step" : undefined}
                  className="flex items-center gap-2"
                >
                  {i > 0 && (
                    <span aria-hidden className="text-faint">
                      ·
                    </span>
                  )}
                  <span className={current ? "font-semibold text-ink" : "text-muted"}>
                    <span className="tabular">{i + 1}</span> {s}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : (
        <div className="min-w-0">{start}</div>
      )}
      {action && <div className="hidden lg:flex">{action}</div>}
    </div>
  );
}

/** Text link back to the plan, for the optional detail screens (/insights, /simulate). */
export function BackToPlan() {
  return (
    <Link to="/plan" className="btn-text inline-flex min-h-11 items-center gap-1 text-sm lg:min-h-9">
      <Icon name="chevron-right" size={16} className="rotate-180" />
      Về kế hoạch
    </Link>
  );
}

/** Why approving the plan failed, with the way out (422: the details; 409: Tổng quan / start over).
 *  Same pieces as ApproveStep's failure block. */
export function ApproveFailureNote({
  failure,
  busy = false,
  onGoHome,
  onReset,
  resetLabel = "Đặt lại demo",
}: {
  failure: ApproveFailure;
  busy?: boolean;
  onGoHome?: () => void;
  onReset?: () => void;
  resetLabel?: string;
}) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-xl bg-coral-soft px-4 py-3">
      <p className="flex items-start gap-2 text-sm font-medium text-coral-text">
        <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
        {failure.message}
      </p>
      {failure.kind === "invalid" && failure.details.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-ink">
          {failure.details.slice(0, 5).map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
      {failure.kind === "already_approved" && (onGoHome || onReset) && (
        <div className="flex flex-wrap gap-2">
          {onGoHome && (
            <button type="button" onClick={onGoHome} className="btn btn-secondary self-start">
              Xem Tổng quan
            </button>
          )}
          {onReset && (
            <button type="button" onClick={onReset} disabled={busy} className="btn btn-secondary self-start">
              {resetLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** A titled card on the onboarding screens (and a few others). `icon` is kept for callers but
 *  no longer drawn: section titles carry no pictures. */
export function Section({
  title,
  aside,
  sub,
  children,
  className = "",
}: {
  title: string;
  /** @deprecated not drawn (no emoji / decoration on titles). */
  icon?: string;
  aside?: ReactNode;
  /** One muted sentence under the title. */
  sub?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card flex min-w-0 flex-col gap-3 ${className}`}>
      <div className="flex flex-col gap-0.5">
        <div className="flex min-h-6 items-center justify-between gap-3">
          <h2 className="card-title">{title}</h2>
          {aside}
        </div>
        {sub && <p className="text-sm text-muted">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

/** One muted line when a block has no data. */
export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

/** The screen's one primary action (magenta pill). */
export function PrimaryButton({
  children,
  onClick,
  disabled,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={`btn btn-primary ${className}`}>
      {children}
    </button>
  );
}

/** Phone only: keeps the screen's primary in reach, pinned just above the bottom nav. The nav's
 *  height (its raised rescue button, a wrapped label) is measured so the bar always clears it. */
export function StickyAction({ children }: { children: ReactNode }) {
  const navHidden = useBottomNavHidden();
  const [bottom, setBottom] = useState(0);
  const [lift, setLift] = useState(12);
  useEffect(() => {
    const nav = navHidden
      ? null
      : document.querySelector<HTMLElement>('nav[aria-label="Điều hướng chính"].fixed');
    // Không có bottom nav (onboarding chưa duyệt): dính sát đáy màn hình.
    if (!nav) {
      setBottom(0);
      return;
    }
    const measure = () => {
      const r = nav.getBoundingClientRect();
      if (r.height === 0) return;
      let top = r.top;
      nav.querySelectorAll("*").forEach((el) => {
        top = Math.min(top, el.getBoundingClientRect().top);
      });
      setBottom(Math.round(window.innerHeight - r.top));
      setLift(Math.round(r.top - top) + 8);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(nav);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [navHidden]);
  return (
    <div
      className="sticky z-10 -mx-4 border-t border-line bg-ground px-4 pt-3 lg:hidden"
      style={{
        bottom,
        paddingBottom: bottom > 0 ? Math.max(12, lift) : "max(12px, env(safe-area-inset-bottom))",
      }}
    >
      {children}
    </div>
  );
}

/** A data row: optional mark (FundMark / MomchiMark), a title with a muted second line, and a
 *  right-aligned figure. Two-line rows sit on a ~56px pitch. */
export function DataRow({
  mark,
  title,
  sub,
  right,
}: {
  mark?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      {mark}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{title}</p>
        {sub && <p className="truncate text-xs text-muted">{sub}</p>}
      </div>
      {right != null && <div className="shrink-0 text-right text-sm font-semibold text-ink">{right}</div>}
    </li>
  );
}

/** A list capped at `cap` rows with a "Xem tất cả (n)" text action that opens the rest. */
export function CappedList({
  items,
  cap = 5,
  more = "Xem tất cả",
  label,
  className = "divide-y divide-rule",
}: {
  items: ReactNode[];
  cap?: number;
  more?: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, cap);
  return (
    <div className="flex flex-col">
      <ul aria-label={label} className={`-my-2.5 ${className}`}>
        {shown}
      </ul>
      {items.length > cap && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="btn-text mt-3 inline-flex min-h-11 items-center gap-1 self-start text-sm lg:min-h-9"
        >
          {open ? "Thu gọn" : `${more} (${items.length})`}
          <Icon name="chevron-down" size={16} className={open ? "rotate-180" : ""} />
        </button>
      )}
    </div>
  );
}
