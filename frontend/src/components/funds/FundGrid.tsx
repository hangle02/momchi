import { Link, useNavigate } from "react-router-dom";
import { mainRuleFor } from "../../lib/ruleSentence";
import { fundStatus } from "../../lib/types";
import type { NeedInfo } from "../../lib/coverage";
import type { Fund, InternalAdvance, Rule } from "../../lib/types";
import FundCard from "./FundCard";

interface FundGridProps {
  funds: Fund[];
  rules: Rule[];
  advances: InternalAdvance[];
  coverage: Record<string, number>;
  today: string;
  /** Chỉ hiện n Quỹ (Tổng quan: 4; trang Quỹ hiện hết), chọn bằng `pickFunds`. */
  limit?: number;
  /** Ẩn câu quy tắc, chỉ còn tên, số tiền, nhãn trạng thái (Tổng quan). */
  hideRule?: boolean;
  /** Need per fund (see FundCard `need`). */
  needs?: Record<string, NeedInfo & { balance: number }>;
}

/** Quỹ cần để mắt: đang cho ứng chưa hoàn đủ, hoặc độ phủ dưới 100% ("Cần lưu ý" / "Cần vun vén";
 *  Sinh lời không có nhãn thiếu). */
export function needsAttention(f: Fund, advances: InternalAdvance[], coverage: Record<string, number>): boolean {
  if (advances.some((a) => a.from_fund === f.id && a.repaid < a.amount)) return true;
  const c = coverage[f.id];
  return f.type !== "saving" && c != null && fundStatus(c) !== "ok";
}

/** Quỹ hiện khi giới hạn `limit` thẻ: Quỹ cần để mắt luôn hiện (dù vượt `limit`), chỗ còn lại lấy
 *  theo thứ tự kế hoạch; vẫn hiện theo thứ tự kế hoạch. */
export function pickFunds(
  funds: Fund[],
  advances: InternalAdvance[],
  coverage: Record<string, number>,
  limit?: number,
): Fund[] {
  if (limit == null || funds.length <= limit) return funds;
  const keep = new Set(funds.filter((f) => needsAttention(f, advances, coverage)).map((f) => f.id));
  for (const f of funds) {
    if (keep.size >= limit) break;
    keep.add(f.id);
  }
  return funds.filter((f) => keep.has(f.id));
}

/** Lưới thẻ Quỹ: 1 cột trên điện thoại, 2 từ 640px. Ở cột trái 741px của Tổng quan, 3 thẻ một hàng
 *  chỉ còn 236px: FundCard xếp dấu Quỹ + tên + nhãn trạng thái trên một dòng nên tên vỡ thành 4 dòng;
 *  2 thẻ (362px) giữ tên trên một dòng. Chạm thẻ để xem chi tiết. */
export default function FundGrid({ funds, rules, advances, coverage, today, limit, hideRule = false, needs }: FundGridProps) {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {pickFunds(funds, advances, coverage, limit).map((f) => (
        <FundCard
          key={f.id}
          fund={f}
          coverage={coverage[f.id]}
          need={needs?.[f.id]}
          rule={hideRule ? undefined : mainRuleFor(f.id, rules)}
          advances={advances}
          funds={funds}
          today={today}
          compactRule
          onClick={() => navigate(`/funds/${encodeURIComponent(f.id)}`)}
        />
      ))}
    </div>
  );
}

const STEPS: [string, string][] = [
  ["Momchi hiểu bạn", "Đọc lịch sử thanh toán: tiền về, khoản cố định, nhịp chi"],
  ["Kế hoạch Quỹ", "Gợi ý các Quỹ và quy tắc, bạn giữ, sửa hoặc bỏ"],
  ["Mô phỏng 30 ngày", "Xem trước tiền trong từng Quỹ chạy ra sao"],
  ["Duyệt", "Bạn duyệt xong, Momchi mới bắt đầu chia tiền"],
];

/** Chưa duyệt kế hoạch (chưa có Quỹ): một thẻ mời bắt đầu onboarding ở /insights. */
export function StartOnboarding({ className = "max-w-[640px]" }: { className?: string }) {
  return (
    <section aria-labelledby="no-plan" className={`card flex flex-col items-start gap-3 ${className}`}>
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <h2 id="no-plan" className="card-title">
          Bạn chưa có kế hoạch Quỹ
        </h2>
        <Link to="/insights" className="btn btn-primary">
          Bắt đầu: Momchi hiểu bạn
        </Link>
      </div>
      <p className="text-sm text-muted">
        Bốn bước ngắn, bạn duyệt xong thì Momchi mới bắt đầu chia tiền và giữ luật giúp bạn.
      </p>
      <ol className="flex w-full flex-col">
        {STEPS.map(([title, detail], i) => (
          <li key={title} className="flex min-h-11 items-center gap-3 border-b border-rule py-1.5 last:border-b-0">
            <span
              className={`tabular flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                i === 0 ? "bg-ink text-surface" : "bg-active text-muted"
              }`}
            >
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={`text-sm leading-5 ${i === 0 ? "font-semibold text-ink" : "font-medium text-ink"}`}>
                {title}
              </span>
              <span className="text-sm leading-5 text-muted">{detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
