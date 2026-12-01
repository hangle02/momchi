import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { apiDetailLines } from "../../lib/errors";
import { formatShortVND } from "../../lib/format";
import { monthLabel } from "../../lib/history";
import {
  bullet,
  effectLines,
  fixedLine,
  momchiLine,
  reportMonths,
  statusTag,
  suggestionLine,
} from "../../lib/monthReport";
import type { Fund, MonthFund } from "../../lib/types";
import FundMark from "../funds/FundMark";
import { useAsync } from "../../lib/useAsync";
import Icon from "../ui/icons";
import { Skeleton } from "../ui/States";

const TAG_CLASS: Record<MonthFund["status"], string> = {
  over: "text-coral-text",
  ok: "text-mint-text",
  under: "text-muted",
  saving: "text-brand-text",
};
// Phần trong kế hoạch: xanh (đúng / còn dư), hồng nhạt (đang để dành); phần vượt luôn đỏ, nối sau vạch.
const BAR_CLASS: Record<MonthFund["status"], string> = {
  over: "bg-mint",
  ok: "bg-mint",
  under: "bg-mint/60",
  saving: "bg-brand/50",
};

/** Tổng kết tháng (Tổng quan): một câu kết luận, mỗi Quỹ một câu theo nhịp chi, kế hoạch giúp được gì,
 *  và đề xuất chỉnh % thành Lời dặn. Số liệu do backend tính, không AI. */
export default function MonthReportCard({ user, today, funds }: { user: string; today: string; funds: Fund[] }) {
  const months = reportMonths(today);
  const [idx, setIdx] = useState(months.length - 2); // tháng trước (đã trọn)
  const month = months[idx];
  const data = useAsync(() => api.monthReport(user, month), [user, month]);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const r = data.data;

  const send = async (fundId: string, pct: number) => {
    setBusy(fundId);
    setError(null);
    try {
      await api.applyMonthSuggestion(user, fundId, pct, month);
      setSent((s) => ({ ...s, [fundId]: true }));
    } catch (err) {
      setError(apiDetailLines(err)[0] ?? "Momchi chưa gửi được, bạn thử lại sau nha.");
    } finally {
      setBusy(null);
    }
  };

  const effect = r ? effectLines(r) : [];
  const did = r ? momchiLine(r) : null;
  const fixed = r ? fixedLine(r) : null;

  return (
    <section aria-labelledby="month-report" className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="month-report" className="card-title">
          Tổng kết tháng
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={idx <= 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            aria-label="Tháng trước"
            className="flex size-8 items-center justify-center rounded-full border border-control bg-surface text-ink hover:bg-raised disabled:opacity-40"
          >
            <Icon name="chevron-right" size={14} className="rotate-180" />
          </button>
          <span className="min-w-[96px] text-center text-xs font-bold text-ink" aria-live="polite">
            {monthLabel(month)}
          </span>
          <button
            type="button"
            disabled={idx >= months.length - 1}
            onClick={() => setIdx((i) => Math.min(months.length - 1, i + 1))}
            aria-label="Tháng sau"
            className="flex size-8 items-center justify-center rounded-full border border-control bg-surface text-ink hover:bg-raised disabled:opacity-40"
          >
            <Icon name="chevron-right" size={14} />
          </button>
        </div>
      </div>

      {!r && data.loading && <Skeleton className="h-24 w-full" />}
      {!r && !data.loading && <p className="text-sm text-muted">Momchi chưa tổng kết được tháng này.</p>}

      {r && (
        <>
          <div className="flex flex-col gap-1.5">
            <p className="text-base leading-7 font-medium text-ink">{r.headline}</p>
            <p className="tabular text-xs text-muted">
              Tiền về +{formatShortVND(r.income)} · Đã chi {formatShortVND(r.spent)}
            </p>
          </div>

          {r.funds.length > 0 && (
            <ul className="flex flex-col divide-y divide-line/70" aria-label="Từng Quỹ chi tiêu">
              {r.funds.map((f) => {
                const fund = funds.find((x) => x.id === f.fund_id);
                const b = bullet(f);
                return (
                  <li key={f.fund_id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    {fund && <FundMark fund={fund} size={32} className="mt-0.5 shrink-0" />}
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-ink">{f.name.replace(/^Quỹ /, "")}</span>
                        <span className={`shrink-0 text-xs font-semibold ${TAG_CLASS[f.status]}`}>{statusTag(f)}</span>
                      </div>
                      <div
                        className="relative h-2 rounded-full bg-raised"
                        role="img"
                        aria-label={`Đã chi ${formatShortVND(f.spent)} trên kế hoạch ${formatShortVND(f.budget)}`}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 rounded-full ${BAR_CLASS[f.status]}`}
                          style={{ width: `${b.fill}%` }}
                        />
                        {b.over > 0 && b.mark != null && (
                          <div
                            className="absolute inset-y-0 rounded-r-full bg-coral"
                            style={{ left: `${b.mark}%`, width: `${b.over}%` }}
                          />
                        )}
                        {b.mark != null && b.mark < 100 && (
                          <div
                            className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-ink/50"
                            style={{ left: `calc(${b.mark}% - 1px)` }}
                          />
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 text-xs leading-5 text-muted">{f.note ?? ""}</span>
                        <span className="tabular shrink-0 text-xs text-muted">
                          <span className="font-semibold text-ink">{formatShortVND(f.spent)}</span> /{" "}
                          {formatShortVND(f.budget)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {fixed && <p className="text-xs text-muted">{fixed}</p>}

          {(effect.length > 0 || did) && (
            <div className="well flex flex-col gap-1.5">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Icon name="sparkle" size={15} className="text-brand-text" />
                Nhờ kế hoạch Quỹ
              </p>
              {effect.map((line) => (
                <p key={line} className="text-sm text-ink">
                  {line}
                </p>
              ))}
              {did && <p className="text-sm text-ink">{did}</p>}
              {r.saved > 0 && (
                <p className="text-sm text-mint-text">Momchi đã chuyển {formatShortVND(r.saved)} vào Quỹ để dành.</p>
              )}
            </div>
          )}

          {r.suggestions.map((s) => (
            <div key={s.fund_id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <p className="text-sm text-ink">{suggestionLine(s)}</p>
              {sent[s.fund_id] ? (
                <p className="text-sm text-mint-text">
                  Đã gửi vào{" "}
                  <Link to="/actions" className="font-semibold underline">
                    Lời dặn
                  </Link>
                  , bạn duyệt là áp dụng.
                </p>
              ) : (
                <button
                  type="button"
                  disabled={busy === s.fund_id}
                  onClick={() => send(s.fund_id, s.suggested_pct)}
                  className="btn btn-secondary min-h-11 self-start text-sm"
                >
                  Gửi thành Lời dặn
                </button>
              )}
            </div>
          ))}
          {error && (
            <p role="alert" className="text-sm text-coral-text">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
