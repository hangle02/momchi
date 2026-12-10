import type { ReactNode } from "react";
import { coverStyleVars, coverThemeFor } from "../../lib/fundCovers";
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
        className="relative flex min-h-[136px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 shadow-[0_2px_10px_rgba(43,33,38,0.05)]"
      >
        <FundCoverArt coverId={theme.id} />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-[68%]"
          style={{ background: `linear-gradient(90deg, light-dark(${theme.bgFrom}, ${theme.darkFrom}) 40%, transparent 100%)` }}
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
            {amt ? (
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
