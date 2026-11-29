import type { ReactNode } from "react";
import { formatShortDate } from "../../lib/format";
import { fundStatus } from "../../lib/types";
import type { Fund, FundStatus, InternalAdvance, Rule } from "../../lib/types";
import FundMark from "./FundMark";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import RuleSentence from "../rules/RuleSentence";
import StatusBadge from "../ui/StatusBadge";

interface FundCardProps {
  fund: Fund;
  /** Coverage by the real spending rhythm (design.md §5). Without it no status is shown. */
  coverage?: number;
  /** The fund's main rule (see `mainRuleFor`). */
  rule?: Rule;
  /** All advances; the card shows only the open ones taken from this fund. */
  advances?: InternalAdvance[];
  funds?: Fund[];
  today?: string;
  onClick?: () => void;
  /** Replaces the balance line (e.g. the plan: "~2,8tr/tháng" while the fund is still empty). */
  amountLabel?: ReactNode;
  /** Clamp rule sentence to 1 line on dense overview grids. */
  compactRule?: boolean;
  /** Extra content at the foot of the card (e.g. "Vì sao?", Giữ / Sửa / Xóa). */
  children?: ReactNode;
}

function statusOf(fund: Fund, coverage?: number): FundStatus | null {
  if (fund.type === "saving") return "ok"; // Sinh lời: the more the better
  return coverage == null ? null : fundStatus(coverage);
}

/** A fund card: its mark, name, balance, status, one rule sentence, open advances. */
export default function FundCard({
  fund,
  coverage,
  rule,
  advances = [],
  funds,
  today,
  onClick,
  amountLabel,
  compactRule = false,
  children,
}: FundCardProps) {
  const status = statusOf(fund, coverage);
  const open = advances.filter((a) => a.from_fund === fund.id && a.repaid < a.amount);

  return (
    <article
      className={`card relative flex w-full flex-col gap-3 text-left transition-colors ${
        onClick ? "hover:border-control" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <FundMark fund={fund} size={40} />
        <div className="min-w-0 flex-1">
          {onClick ? (
            // Stretched link: the ::after overlay makes the whole card clickable; the button's
            // accessible name stays the fund's name.
            <button
              type="button"
              onClick={onClick}
              className="text-left text-sm font-semibold leading-5 break-words text-ink after:absolute after:inset-0 after:rounded-[20px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-text"
            >
              {fund.name}
            </button>
          ) : (
            <p className="text-sm font-semibold leading-5 break-words text-ink">{fund.name}</p>
          )}
          <div className="mt-1">
            {amountLabel ?? <Money amount={fund.balance} className="text-xl font-semibold text-ink" />}
          </div>
        </div>
        {status && <StatusBadge status={status} />}
      </div>

      {fund.ai_locked && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
          <Icon name="lock" size={12} />
          Khóa với Momchi
        </p>
      )}

      {rule && (
        <RuleSentence
          rule={rule}
          funds={funds}
          advances={advances}
          today={today}
          className={compactRule ? "line-clamp-1 !text-xs !leading-5 text-muted" : "text-muted"}
        />
      )}

      {open.map((a) => (
        <p key={a.id} className="well flex items-start gap-2 text-xs font-medium text-ink">
          <Icon name="undo" size={14} className="mt-0.5 text-muted" />
          <span>
            Đang cho ứng{a.reason ? ` (${a.reason})` : ""}: đã hoàn{" "}
            <Money amount={a.repaid} format="short" />/<Money amount={a.amount} format="short" /> · hạn{" "}
            {formatShortDate(a.repay_by)}
          </span>
        </p>
      ))}

      {children}
    </article>
  );
}
