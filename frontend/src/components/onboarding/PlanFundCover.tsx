import type { ReactNode } from "react";
import { coverFadeBackground, coverStyleVars, coverThemeFor } from "../../lib/fundCovers";
import { fillAmount, incomeSplit, monthlyAmount } from "../../lib/planDraft";
import type { Fund, Plan } from "../../lib/types";
import FundCoverArt, { MoMoMiniBadge } from "../funds/FundCoverArt";
import Icon from "../ui/icons";
import Money from "../ui/Money";

/** Số tiền mỗi tháng của một Quỹ trong kế hoạch (chỉ con số, không câu chữ). */
export function planAmount(plan: Plan, fund: Fund): { amount: number; label: string } | null {
  const monthly = monthlyAmount(plan, fund.id);
  const share = incomeSplit(plan)?.allocations[fund.id];
  const fill = fillAmount(plan, fund.id);
  // Quỹ hóa đơn: không chia %, mỗi lần tiền về bù cho đủ một tháng tiền nhà + hóa đơn.
  if (fill != null && !share) return { amount: fill, label: "/tháng" };
  if (monthly != null && share != null) return { amount: monthly, label: "/tháng" };
  if (fund.target) return { amount: fund.target, label: "mục tiêu" };
  return null;
}

/** Thẻ Quỹ ở màn Kế hoạch, cùng kiểu thẻ ở màn Quỹ (ảnh bìa pastel, logo MoMo + số tiền): tên Quỹ,
 *  một nhãn ngắn (VD "Chuyển ngay 1,8tr"), số tiền mỗi tháng, nút Sửa. Phần sửa nằm ngoài thẻ. */
export default function PlanFundCover({
  plan,
  fund,
  note,
  notePending,
  open,
  kept,
  onToggleOpen,
  onEditAmount,
  detailId,
  children,
}: {
  plan: Plan;
  fund: Fund;
  /** Nhãn ngắn trên thẻ; null = không có. */
  note: string | null;
  notePending?: boolean;
  open: boolean;
  kept?: boolean;
  onToggleOpen: () => void;
  /** Có thì số tiền mỗi tháng là nút: chạm để sửa ngay (mở phần Sửa với ô số tiền). */
  onEditAmount?: () => void;
  detailId: string;
  /** Phần "Sửa" (quy tắc, vì sao, đổi tên, xóa), hiện dưới thẻ khi mở. */
  children?: ReactNode;
}) {
  const theme = coverThemeFor(fund);
  const amt = planAmount(plan, fund);
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <article
        style={coverStyleVars(theme)}
        className="relative isolate flex min-h-[136px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 shadow-[0_2px_10px_rgba(43,33,38,0.05)] [transform:translateZ(0)]"
      >
        <FundCoverArt coverId={theme.id} />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-[68%]"
          style={{ background: coverFadeBackground(theme, "40%") }}
        />

        <div className="relative z-10 flex min-w-0 flex-col items-start gap-1.5 pr-16">
          <h3 className="flex items-center gap-1.5 text-base font-bold leading-6 tracking-tight">
            {fund.name}
            {kept && <Icon name="check" size={14} aria-label="Đã giữ" />}
          </h3>
          {notePending ? (
            <span aria-hidden className="h-5 w-24 rounded-full bg-surface/70" />
          ) : (
            note && (
              <span className="max-w-full truncate rounded-full bg-surface/85 px-2.5 py-0.5 text-xs font-semibold text-ink">
                {note}
              </span>
            )
          )}
        </div>

        <div className="relative z-10 mt-4 flex items-end justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5">
            <MoMoMiniBadge size={20} />
            {amt && onEditAmount ? (
              <button
                type="button"
                onClick={onEditAmount}
                aria-label={`Sửa số tiền mỗi tháng của ${fund.name}`}
                className="relative -mx-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 underline decoration-current/40 decoration-2 underline-offset-4 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-brand-text lg:min-h-9"
              >
                <span className="text-lg font-bold tracking-tight">
                  {amt.label === "/tháng" && "~"}
                  <Money amount={amt.amount} format="short" />
                </span>
                <span className="text-xs font-medium opacity-80">{amt.label}</span>
              </button>
            ) : amt ? (
              <>
                <span className="text-lg font-bold tracking-tight">
                  {amt.label === "/tháng" && "~"}
                  <Money amount={amt.amount} format="short" />
                </span>
                <span className="text-xs font-medium opacity-80">{amt.label}</span>
              </>
            ) : (
              <span className="text-sm font-semibold opacity-85">Góp dần</span>
            )}
          </p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={open ? `Xong, thu gọn ${fund.name}` : `Sửa ${fund.name}`}
            onClick={onToggleOpen}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-surface/95 px-3 text-sm font-semibold text-ink shadow-[0_1px_3px_rgba(0,0,0,0.1)] ring-1 ring-black/10 hover:bg-surface dark:ring-white/15"
          >
            {open ? "Xong" : "Sửa"}
            <Icon name="chevron-down" size={14} className={open ? "rotate-180" : ""} />
          </button>
        </div>
      </article>

      <div id={detailId} hidden={!open}>
        {open && <div className="card flex flex-col gap-3 !p-4">{children}</div>}
      </div>
    </div>
  );
}
