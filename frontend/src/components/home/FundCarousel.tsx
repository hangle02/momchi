import { Link } from "react-router-dom";
import type { NeedInfo } from "../../lib/coverage";
import { coverStyleVars, coverThemeFor } from "../../lib/fundCovers";
import { formatShortDate } from "../../lib/format";
import { fundStatus } from "../../lib/types";
import type { Fund, FundStatus } from "../../lib/types";
import FundCoverArt, { MoMoMiniBadge } from "../funds/FundCoverArt";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { STATUS_META } from "../ui/StatusBadge";

/* Điện thoại: các Quỹ xếp ngang, cuộn bằng ngón tay (snap). Mỗi thẻ là bản thu nhỏ của thẻ Quỹ ở
 * màn Quỹ (MomoFundCard): cùng ảnh bìa pastel (kể cả hình người dùng đã đổi), tên đậm, logo MoMo +
 * số dư; hình thu vào góc trên phải cho khỏi đè chữ (thẻ hẹp); thay nút Đổi hình bằng một dòng trạng thái ngắn. Cả thẻ dẫn tới /funds/:id, thẻ cuối
 * "Xem tất cả" dẫn tới /funds. Desktop dùng FundGrid. */

function statusOf(fund: Fund, coverage?: number): FundStatus | null {
  if (fund.type === "saving") return "ok"; // Sinh lời: càng nhiều càng tốt
  return coverage == null ? null : fundStatus(coverage);
}

/** Một dòng trạng thái ngắn: "Đủ đến 5/11" khi ổn (theo nhịp chi), nhãn trạng thái khi cần để mắt. */
export function fundStatusLine(
  fund: Fund,
  coverage?: number,
  need?: NeedInfo,
): { status: FundStatus; text: string } | null {
  const status = statusOf(fund, coverage);
  if (!status) return null;
  if (status !== "ok") return { status, text: STATUS_META[status].label };
  if (fund.type === "saving" || !need) return { status, text: STATUS_META.ok.label };
  switch (need.basis) {
    case "rhythm":
      return { status, text: need.until ? `Đủ đến ${formatShortDate(need.until)}` : "Đủ dùng" };
    case "bills":
      return { status, text: "Đủ cho hóa đơn" };
    case "restock":
      return { status, text: "Đủ cho đợt mua" };
    case "target":
      return { status, text: "Đang đúng kế hoạch" };
    default:
      return { status, text: STATUS_META.ok.label };
  }
}

const TEXT: Record<FundStatus, string> = {
  ok: "text-mint-text",
  watch: "text-amber-text",
  tight: "text-coral-text",
};

/** Một thẻ Quỹ kiểu màn Quỹ (ảnh bìa pastel, tên đậm, logo MoMo + số dư, dòng trạng thái ngắn).
 *  Dùng cho dải ngang trên điện thoại và lưới 2 cột của Tổng quan trên máy tính. */
export function FundTile({
  fund,
  coverage,
  need,
  customCovers,
}: {
  fund: Fund;
  coverage?: number;
  need?: NeedInfo;
  customCovers?: Record<string, string>;
}) {
  const line = fundStatusLine(fund, coverage, need);
  const theme = coverThemeFor(fund, customCovers);
  return (
    <Link
      to={`/funds/${encodeURIComponent(fund.id)}`}
      style={coverStyleVars(theme)}
      className="relative isolate flex h-full min-h-[132px] flex-col justify-between gap-3 overflow-hidden rounded-[20px] border p-4 shadow-[0_2px_10px_rgba(43,33,38,0.05)] [transform:translateZ(0)] transition-transform duration-150 hover:-translate-y-0.5"
    >
      <FundCoverArt coverId={theme.id} className="top-0 right-0 h-[62%] w-[44%] lg:h-[70%] lg:w-[40%]" />
      <span className="relative z-10 flex max-w-[60%] flex-col items-start gap-1.5">
        <span className="line-clamp-2 text-base leading-6 font-bold tracking-tight break-words">{fund.name}</span>
        {line && (
          <span
            className={`inline-flex items-center gap-1 rounded-full bg-surface/90 px-2 py-0.5 text-xs leading-4 font-semibold ${TEXT[line.status]}`}
          >
            <Icon name={STATUS_META[line.status].icon} size={11} />
            {line.text}
          </span>
        )}
      </span>
      <span className="relative z-10 flex items-center gap-1.5">
        <MoMoMiniBadge size={20} />
        <Money amount={fund.balance} className="text-lg font-bold tracking-tight" />
      </span>
    </Link>
  );
}

export default function FundCarousel({
  funds,
  coverage,
  needs,
  customCovers,
  className = "",
}: {
  funds: Fund[];
  coverage: Record<string, number>;
  needs?: Record<string, NeedInfo & { balance: number }>;
  /** Hình bìa người dùng đã chọn ở màn Quỹ (activity.fundCovers). */
  customCovers?: Record<string, string>;
  className?: string;
}) {
  return (
    <ul
      aria-label="Các Quỹ"
      className={`-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {funds.map((f) => (
        <li key={f.id} className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start">
          <FundTile fund={f} coverage={coverage[f.id]} need={needs?.[f.id]} customCovers={customCovers} />
        </li>
      ))}
      <li className="w-28 shrink-0 snap-start">
        <Link
          to="/funds"
          className="flex h-full min-h-[132px] flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-control bg-surface p-3 text-sm font-semibold text-brand-text hover:bg-raised"
        >
          Xem tất cả
          <Icon name="arrow-right" size={16} />
        </Link>
      </li>
    </ul>
  );
}
