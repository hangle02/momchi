// Bước cuối onboarding (design.md §7A bước 5): mức tự động + công tắc trừ đúng Quỹ, rồi Duyệt kế hoạch.
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { AUTONOMY_OPTIONS, DEFAULT_LEVEL, routingOffNote } from "../../lib/onboarding";
import type { ApproveFailure } from "../../lib/errors";
import type { AutonomyLevel } from "../../lib/types";
import Icon from "../ui/icons";
import { PrimaryButton, Section } from "./Onboarding";

interface ApproveStepProps {
  busy?: boolean;
  failure?: ApproveFailure | null;
  onApprove: (level: AutonomyLevel, autoRouting: boolean) => void;
  /** 422: quay lại sửa kế hoạch. */
  onBackToPlan?: () => void;
  /** 409: kế hoạch đã duyệt rồi, đi tới Tổng quan. */
  onGoHome?: () => void;
  /** 409: đặt lại demo để lập kế hoạch mới. */
  onReset?: () => void;
  /** Nhãn nút `onReset` (tài khoản thật: "Bắt đầu lại"). */
  resetLabel?: string;
  /** Secondary action at the left of the footer (e.g. "Sửa lại kế hoạch"). */
  footer?: ReactNode;
}

const linkBtn = "btn btn-secondary self-start";

const ROUTE_EXAMPLES: [string, string][] = [
  ["GrabFood", "Quỹ Ăn uống"],
  ["GrabBike", "Quỹ Di chuyển"],
];

export default function ApproveStep({
  busy = false,
  failure,
  onApprove,
  onBackToPlan,
  onGoHome,
  onReset,
  resetLabel = "Đặt lại demo",
  footer,
}: ApproveStepProps) {
  const [level, setLevel] = useState<AutonomyLevel>(DEFAULT_LEVEL);
  const [routing, setRouting] = useState(true);
  const name = useId();
  const switchLabel = useId();
  const switchDesc = useId();

  return (
    <Section
      title="Bước cuối: Momchi được làm gì?"
      sub="Đổi lại được bất cứ lúc nào ở mục Quyền."
    >
      <fieldset className="min-w-0">
        <legend className="sr-only">Mức tự động</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {AUTONOMY_OPTIONS.map((o) => {
            const checked = o.level === level;
            return (
              <label
                key={o.level}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                  checked ? "border-transparent bg-active" : "border-line hover:border-control"
                }`}
              >
                <input
                  type="radio"
                  name={name}
                  value={o.level}
                  checked={checked}
                  onChange={() => setLevel(o.level)}
                  className="mt-0.5 size-4 shrink-0 accent-ink"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-ink">
                    {o.title}
                    {o.level === DEFAULT_LEVEL && (
                      <span className="ml-1 text-xs font-medium text-muted">(mặc định)</span>
                    )}
                  </span>
                  <span className="text-sm text-muted">{o.desc}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="well flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p id={switchLabel} className="text-sm font-semibold text-ink">
            Cho Momchi tự trừ đúng Quỹ khi bạn thanh toán?
          </p>
          <ul id={switchDesc} className="mt-2 flex flex-col gap-1.5" aria-label="Ví dụ">
            {ROUTE_EXAMPLES.map(([from, to]) => (
              <li key={from} className="flex items-center gap-2 text-sm">
                <span className="rounded-lg bg-surface px-2 py-0.5 font-medium text-ink">{from}</span>
                <Icon name="arrow-right" size={14} className="text-muted" />
                <span className="text-ink">{to}</span>
              </li>
            ))}
            <li className="sr-only">Chỉ chuyển giữa các Quỹ của bạn, hoàn tác được.</li>
          </ul>
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted" aria-live="polite">
            {routing ? (
              <>
                <Icon name="check" size={12} className="text-mint-text" />
                Đang bật
              </>
            ) : (
              routingOffNote(level)
            )}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={routing}
          aria-labelledby={switchLabel}
          aria-describedby={switchDesc}
          onClick={() => setRouting((r) => !r)}
          className="relative flex min-h-11 min-w-12 shrink-0 items-center"
        >
          <span
            aria-hidden
            className={`h-6 w-11 rounded-full transition-colors ${routing ? "bg-mint-text" : "bg-control"}`}
          />
          <span
            aria-hidden
            className={`absolute size-5 rounded-full bg-white shadow-sm transition-[left] ${
              routing ? "left-[22px]" : "left-0.5"
            }`}
          />
          <span className="sr-only">{routing ? "Đang bật" : "Đang tắt"}</span>
        </button>
      </div>

      <p className="flex items-start gap-2 text-sm text-muted">
        <Icon name="lock" size={16} className="mt-0.5" />
        <span>
          Momchi không bao giờ tự chi ra ngoài, ứng từ Quỹ Nhà, tạo hay đóng Quỹ, nhắn người khác hay vay.
        </span>
      </p>

      {failure && (
        <div role="alert" className="flex flex-col gap-2 rounded-xl bg-coral-soft px-4 py-3">
          <p className="flex items-start gap-2 text-sm font-medium text-coral-text">
            <Icon name="alert" size={16} className="mt-0.5" />
            {failure.message}
          </p>
          {failure.kind === "invalid" && failure.details.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-ink">
              {failure.details.slice(0, 5).map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
          {failure.kind === "invalid" && onBackToPlan && (
            <button type="button" onClick={onBackToPlan} className={linkBtn}>
              Sửa lại kế hoạch
            </button>
          )}
          {failure.kind === "already_approved" && (
            <div className="flex flex-wrap gap-2">
              {onGoHome && (
                <button type="button" onClick={onGoHome} className={linkBtn}>
                  Xem Tổng quan
                </button>
              )}
              {onReset && (
                <button type="button" onClick={onReset} disabled={busy} className={linkBtn}>
                  {resetLabel}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 border-t border-rule pt-4 sm:flex-row sm:items-center sm:justify-between">
        {footer ?? <span />}
        <PrimaryButton
          disabled={busy}
          onClick={() => onApprove(level, routing)}
          className="w-full sm:w-auto"
        >
          {busy ? "Momchi đang lưu…" : "Duyệt kế hoạch"}
        </PrimaryButton>
      </div>
    </Section>
  );
}
