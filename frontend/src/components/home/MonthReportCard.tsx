import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { apiDetailLines } from "../../lib/errors";
import { formatShortVND } from "../../lib/format";
import {
  barPct,
  fundLine,
  momchiLine,
  reportMonths,
  reportTitle,
  STATUS_TEXT,
  suggestionLine,
} from "../../lib/monthReport";
import type { MonthFund } from "../../lib/types";
import { useAsync } from "../../lib/useAsync";
import { Skeleton } from "../ui/States";

const STATUS_CLASS: Record<MonthFund["status"], string> = {
  over: "bg-coral-soft text-coral-text",
  ok: "bg-mint-soft text-mint-text",
  under: "bg-raised text-muted",
};
const BAR_CLASS: Record<MonthFund["status"], string> = {
  over: "bg-coral",
  ok: "bg-mint",
  under: "bg-muted/50",
};

/** Tổng kết tháng (Tổng quan): kế hoạch Quỹ có giữ được không, Momchi đã làm gì, đề xuất chỉnh %. */
export default function MonthReportCard({ user, today }: { user: string; today: string }) {
  const months = reportMonths(today);
  const [month, setMonth] = useState(months[0].month);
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

  return (
    <section aria-labelledby="month-report" className="card flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="month-report" className="card-title">
          {r ? reportTitle(r) : "Tổng kết tháng"}
        </h2>
        <div className="flex gap-1" role="group" aria-label="Chọn tháng">
          {months.map((m) => (
            <button
              key={m.month}
              type="button"
              aria-pressed={month === m.month}
              onClick={() => setMonth(m.month)}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold ${
                month === m.month ? "bg-ink text-surface" : "bg-raised text-ink"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {!r && data.loading && <Skeleton className="h-24 w-full" />}
      {!r && !data.loading && <p className="text-sm text-muted">Momchi chưa tổng kết được tháng này.</p>}

      {r && (
        <>
          <p className="text-sm text-muted">
            Tiền về <strong className="tabular font-semibold text-mint-text">+{formatShortVND(r.income)}</strong> · Đã
            chi <strong className="tabular font-semibold text-ink">{formatShortVND(r.spent)}</strong> ·{" "}
            {r.fixed_count} khoản cố định <span className="tabular">{formatShortVND(r.fixed_total)}</span>
          </p>

          {r.funds.length > 0 && (
            <ul className="flex flex-col gap-2.5" aria-label="Các Quỹ so với kế hoạch">
              {r.funds.map((f) => (
                <li key={f.fund_id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-ink">{f.name}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLASS[f.status]}`}>
                      {STATUS_TEXT[f.status]}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
                    <div className={`h-full rounded-full ${BAR_CLASS[f.status]}`} style={{ width: `${barPct(f)}%` }} />
                  </div>
                  <span className="tabular text-xs text-muted">{fundLine(f)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">So với kế hoạch Quỹ hiện tại, theo tiền về thật trong tháng.</p>

          <div className="well flex flex-col gap-1">
            <p className="text-sm text-ink">
              {momchiLine(r) ?? "Tháng này Momchi chưa làm việc gì thay bạn. Kế hoạch chạy càng lâu, phần này càng đầy."}
            </p>
            {r.saved > 0 && (
              <p className="text-sm text-mint-text">
                Để dành thêm <strong className="tabular font-semibold">{formatShortVND(r.saved)}</strong> vào Quỹ Dự
                phòng, Mục tiêu.
              </p>
            )}
          </div>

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
