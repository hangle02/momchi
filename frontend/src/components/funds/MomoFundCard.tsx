import { Link } from "react-router-dom";
import { formatShortDate } from "../../lib/format";
import {
  coverStyleVars,
  coverThemeFor,
  FUND_COVER_LIST,
} from "../../lib/fundCovers";
import type { FundCoverId } from "../../lib/fundCovers";
import { bufferSurplusLine } from "../../lib/fundView";
import { ruleText } from "../../lib/ruleSentence";
import type { Fund, FundStatus, InternalAdvance, Rule } from "../../lib/types";
import FundCoverArt, { MoMoMiniBadge } from "./FundCoverArt";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import StatusBadge from "../ui/StatusBadge";

interface MomoFundCardProps {
  fund: Fund;
  status: FundStatus | null;
  rule?: Rule;
  funds: Fund[];
  advances: InternalAdvance[];
  today: string;
  customCovers?: Record<string, string>;
  pickerOpen: boolean;
  onTogglePicker: () => void;
  onSelectCover: (coverId: FundCoverId) => void;
}

/** Thẻ Quỹ phong cách MoMo (ảnh bìa pastel minh họa, nhãn Chủ quỹ, logo MoMo + số dư, Đổi hình),
 *  giữ đủ thông tin Momchi: StatusBadge theo độ phủ, quy tắc chính, khóa Momchi, khoản ứng mở. */
export default function MomoFundCard({
  fund,
  status,
  rule,
  funds,
  advances,
  today,
  customCovers,
  pickerOpen,
  onTogglePicker,
  onSelectCover,
}: MomoFundCardProps) {
  const theme = coverThemeFor(fund, customCovers);
  const style = coverStyleVars(theme);
  const open = advances.filter((a) => a.from_fund === fund.id && a.repaid < a.amount);
  const ruleLine = rule ? ruleText(rule, { funds, advances, today }) : null;
  const surplus = bufferSurplusLine(fund);

  return (
    <div className="flex flex-col gap-2">
      <article
        style={style}
        className="relative flex min-h-[144px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 shadow-[0_2px_10px_rgba(43,33,38,0.05)] transition-transform duration-150 hover:-translate-y-0.5"
      >
        <FundCoverArt coverId={theme.id} />

        {/* Left soft fade so fund name, rule and balance stay crisp over the artwork */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-[68%]"
          style={{
            background: `linear-gradient(90deg, light-dark(${theme.bgFrom}, ${theme.darkFrom}) 36%, transparent 100%)`,
          }}
        />

        {/* Top row: Fund name + lock + rule (left) | StatusBadge + ★ Chủ quỹ (right) */}
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 pr-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                to={`/funds/${encodeURIComponent(fund.id)}`}
                className="text-base font-bold leading-6 tracking-tight text-current after:absolute after:inset-0 after:rounded-[20px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-text"
              >
                {fund.name}
              </Link>
              {fund.ai_locked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface/85 px-2 py-0.5 text-[11px] font-semibold text-ink">
                  <Icon name="lock" size={11} />
                  Khóa
                </span>
              )}
            </div>
            {ruleLine && (
              <p className="mt-0.5 line-clamp-1 text-xs font-medium opacity-85">{ruleLine}</p>
            )}
          </div>

          <div className="relative z-10 flex shrink-0 flex-col items-end gap-1">
            {status ? (
              <StatusBadge status={status} className="shadow-[0_1px_2px_rgba(0,0,0,0.08)]" />
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2b2126]/65 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-[2px]">
                <Icon name="star" size={11} className="fill-current" />
                Chủ quỹ
              </span>
            )}
          </div>
        </div>

        {/* Bottom row: MoMo badge + Balance (left) | Đổi hình pill (right) */}
        <div className="relative z-10 mt-5 flex items-end justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <MoMoMiniBadge size={20} />
            <Money amount={fund.balance} className="text-lg font-bold tracking-tight text-current" />
          </div>

          <button
            type="button"
            onClick={onTogglePicker}
            aria-expanded={pickerOpen}
            aria-label={`Đổi hình nền cho ${fund.name}`}
            title="Đổi hình"
            className="relative z-20 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface/95 text-ink shadow-[0_1px_3px_rgba(0,0,0,0.1)] ring-1 ring-black/10 transition-colors hover:bg-surface dark:ring-white/15"
          >
            <Icon name="image" size={16} />
          </button>
        </div>

        {/* Dự phòng vượt mức (nhận cả tiền thừa cuối ngày): phần dư vẫn rút được */}
        {surplus && (
          <p className="relative z-10 mt-2.5 rounded-xl bg-surface/88 px-2.5 py-1.5 text-xs font-medium text-ink backdrop-blur-[2px]">
            {surplus}
          </p>
        )}

        {/* Open internal advances (if any) */}
        {open.length > 0 && (
          <div className="relative z-10 mt-2.5 flex flex-col gap-1">
            {open.map((a) => (
              <p
                key={a.id}
                className="flex items-center gap-1.5 rounded-xl bg-surface/88 px-2.5 py-1.5 text-xs font-medium text-ink backdrop-blur-[2px]"
              >
                <Icon name="undo" size={13} className="shrink-0 text-muted" />
                <span className="truncate">
                  Đang cho ứng{a.reason ? ` (${a.reason})` : ""}: đã hoàn{" "}
                  <Money amount={a.repaid} format="short" />/
                  <Money amount={a.amount} format="short" /> · hạn {formatShortDate(a.repay_by)}
                </span>
              </p>
            ))}
          </div>
        )}
      </article>

      {/* Inline cover theme picker when user taps "Đổi hình" */}
      {pickerOpen && (
        <div
          role="region"
          aria-label={`Chọn hình nền cho ${fund.name}`}
          className="card flex flex-col gap-2.5 !p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Chọn hình nền cho {fund.name}</p>
            <button
              type="button"
              onClick={onTogglePicker}
              className="btn-text min-h-8 px-2 text-xs"
            >
              Xong
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {FUND_COVER_LIST.map((c) => {
              const active = c.id === theme.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCover(c.id)}
                  aria-pressed={active}
                  style={coverStyleVars(c)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-all ${
                    active ? "ring-2 ring-brand ring-offset-1" : "opacity-85 hover:opacity-100"
                  }`}
                >
                  {active && <Icon name="check" size={12} />}
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
