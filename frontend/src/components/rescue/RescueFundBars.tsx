import { fundTone, toneLine } from "../../lib/fundStyle";
import { formatShortDate } from "../../lib/format";
import type { FundTakeRow } from "../../lib/rescue";
import FundMark from "../funds/FundMark";
import Money from "../ui/Money";

/** Phương án Cần tiền gấp dạng thanh: mỗi Quỹ một thanh dài theo số dư trước khi lấy, phần bị lấy
 *  tô đậm màu của Quỹ, phần còn lại nhạt; dưới thanh là "còn …" và hạn hoàn nếu là khoản ứng.
 *  Đọc một lượt là biết tiền đi từ đâu, Quỹ còn bao nhiêu (thay cho đoạn chữ dài). */
export default function RescueFundBars({ rows }: { rows: FundTakeRow[] }) {
  if (rows.length === 0) return null;
  return (
    <ul aria-label="Lấy từ các Quỹ" className="flex flex-col gap-4">
      {rows.map((r) => {
        const hue = toneLine(fundTone(r.fund));
        const takePct = r.before > 0 ? (r.take / r.before) * 100 : 0;
        return (
          <li key={r.fundId} className="flex items-start gap-3">
            <FundMark fund={r.fund} size={32} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-medium text-ink">{r.name}</span>
                <span className="shrink-0 text-sm font-semibold text-ink">
                  −<Money amount={r.take} format="short" />
                </span>
              </div>
              <div
                role="img"
                aria-label={`${r.name}: có ${r.before} đồng, lấy ${r.take} đồng, còn ${r.after} đồng`}
                className="flex h-2.5 w-full overflow-hidden rounded-full bg-raised"
              >
                <span className="h-full" style={{ width: `${100 - takePct}%`, backgroundColor: hue, opacity: 0.3 }} />
                <span className="h-full" style={{ width: `${takePct}%`, backgroundColor: hue }} />
              </div>
              <p className="text-xs text-muted">
                Còn <Money amount={r.after} format="short" className="font-semibold text-ink" />
                {" / "}
                <Money amount={r.before} format="short" />
                {r.repayBy ? (
                  <>
                    {" · "}Momchi tự hoàn trước{" "}
                    <span className="tabular font-semibold text-ink">{formatShortDate(r.repayBy)}</span>
                  </>
                ) : null}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
