// Kế hoạch Quỹ dạng bảng tổng quan cho AI Lab: mỗi khoản tiền về đi đâu (bù trước → chia %),
// thẻ từng Quỹ, lịch giữ tiền hóa đơn / đồ dùng, và mọi quy tắc bằng câu dễ hiểu.
import type { ReactNode } from "react";
import { toneForId, tonePastel } from "../../lib/fundStyle";
import { formatShortDate, formatShortVND } from "../../lib/format";
import type {
  BillReserve,
  Fund,
  FundType,
  OnIncomeSplit,
  Plan,
  RestockReserve,
} from "../../lib/types";
import FundMark from "../funds/FundMark";
import RuleSentence from "../rules/RuleSentence";
import Money from "../ui/Money";

const TYPE_LABEL: Record<FundType, string> = {
  spending: "Chi tiêu",
  bills: "Hóa đơn",
  goal: "Mục tiêu",
  saving: "Tiết kiệm",
  buffer: "Dự phòng",
};

export interface SplitView {
  /** Bù trước, theo thứ tự ưu tiên (Quỹ hóa đơn luôn có; Quỹ chi tiêu khi thu nhập không đều). */
  fill: { fund: Fund; floor: number }[];
  /** Phần còn lại chia %, theo thứ tự Quỹ trong kế hoạch. */
  shares: { fund: Fund; pct: number }[];
}

/** Gom quy tắc chia tiền của kế hoạch thành dữ liệu để vẽ (thuần, có test). */
export function splitView(plan: Plan): SplitView {
  const split = plan.rules.find((r): r is OnIncomeSplit => r.type === "on_income_split");
  const funds = plan.funds.map((f) => f.fund);
  const byId = new Map(funds.map((f) => [f.id, f]));
  if (!split) return { fill: [], shares: [] };
  const fill = Object.entries(split.fill_to ?? {})
    .filter(([id, floor]) => byId.has(id) && floor > 0)
    .map(([id, floor]) => ({ fund: byId.get(id)!, floor }));
  const shares = funds
    .filter((f) => (split.allocations[f.id] ?? 0) > 0)
    .map((f) => ({ fund: f, pct: Math.round(split.allocations[f.id] * 100) }));
  return { fill, shares };
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-raised px-2.5 py-0.5 text-xs font-medium text-ink">
      {children}
    </span>
  );
}

export default function PlanBoard({ plan }: { plan: Plan }) {
  const funds = plan.funds.map((f) => f.fund);
  const { fill, shares } = splitView(plan);
  const pctOf = new Map(shares.map((s) => [s.fund.id, s.pct]));
  const floorOf = new Map(fill.map((s) => [s.fund.id, s.floor]));
  const bills = plan.rules
    .filter((r): r is BillReserve => r.type === "bill_reserve")
    .sort((a, b) => a.day_of_month - b.day_of_month);
  const restocks = plan.rules
    .filter((r): r is RestockReserve => r.type === "restock_reserve")
    .sort((a, b) => a.next_date.localeCompare(b.next_date));
  const billTotal = bills.reduce((s, b) => s + b.amount, 0);
  const color = (id: string) => tonePastel(toneForId(id, funds));

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-ink">Kế hoạch Quỹ</h2>
          <Chip>
            Thu nhập dự kiến <Money amount={plan.expected_monthly_income} format="short" />
            /tháng
          </Chip>
          {fill.some((f) => f.fund.type !== "bills") && <Chip>Thu nhập không đều</Chip>}
        </div>
        <p className="text-sm leading-relaxed text-muted">{plan.summary}</p>
      </header>

      {shares.length > 0 && (
        <div className="rounded-xl bg-raised/60 p-3 sm:p-4" data-testid="split">
          <p className="text-sm font-semibold text-ink">Mỗi khoản tiền về</p>
          {fill.length > 0 && (
            <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" aria-label="Bù trước theo thứ tự">
              {fill.map((s, i) => (
                <li key={s.fund.id} className="flex items-center gap-1.5">
                  {i > 0 && <span className="text-muted" aria-hidden>→</span>}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pl-1 pr-2.5">
                    <FundMark fund={s.fund} size={24} />
                    <span className="font-medium text-ink">{i + 1}. {s.fund.name.replace(/^Quỹ /, "")}</span>
                    <span className="text-muted">đủ <Money amount={s.floor} format="short" /></span>
                  </span>
                </li>
              ))}
              <li className="flex items-center gap-1.5">
                <span className="text-muted" aria-hidden>→</span>
                <span className="rounded-full border border-dashed border-control px-2.5 py-1 font-medium text-ink">
                  phần còn lại chia %
                </span>
              </li>
            </ol>
          )}
          <div className="mt-3 flex h-7 overflow-hidden rounded-lg" role="img" aria-label="Tỷ lệ chia vào từng Quỹ">
            {shares.map((s) => (
              <div
                key={s.fund.id}
                className="flex items-center justify-center border-r-2 border-surface text-[11px] font-semibold text-ink last:border-r-0"
                style={{ width: `${s.pct}%`, background: color(s.fund.id) }}
              >
                {s.pct >= 8 ? `${s.pct}%` : ""}
              </div>
            ))}
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
            {shares.map((s) => (
              <li key={s.fund.id} className="flex min-w-0 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: color(s.fund.id) }} />
                <span className="truncate text-muted">{s.fund.name.replace(/^Quỹ /, "")}</span>
                <span className="tabular ml-auto font-semibold text-ink">{s.pct}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {plan.funds.map(({ fund, reason }) => (
          <li key={fund.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <div className="flex items-center gap-3">
              <FundMark fund={fund} size={40} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{fund.name}</p>
                <p className="text-xs text-muted">{TYPE_LABEL[fund.type]}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pctOf.has(fund.id) && <Chip>Nhận {pctOf.get(fund.id)}%</Chip>}
              {floorOf.has(fund.id) && (
                <Chip>
                  Bù trước tới <Money amount={floorOf.get(fund.id)!} format="short" />
                </Chip>
              )}
              {fund.target ? (
                <Chip>
                  Mục tiêu <Money amount={fund.target} format="short" />
                </Chip>
              ) : null}
            </div>
            <p className="text-sm leading-relaxed text-muted">{reason}</p>
          </li>
        ))}
      </ul>

      {(bills.length > 0 || restocks.length > 0) && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {bills.length > 0 && (
            <div className="rounded-xl border border-line p-3">
              <p className="text-sm font-semibold text-ink">
                Hóa đơn giữ trước · <Money amount={billTotal} format="short" />
                /tháng
              </p>
              <ul className="mt-2 flex flex-col">
                {bills.map((b, i) => (
                  <li key={i} className="flex items-center gap-3 border-t border-rule py-1.5 text-sm first:border-t-0">
                    <span className="tabular w-16 shrink-0 text-xs text-muted">Ngày {b.day_of_month}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{b.name}</span>
                    <Money amount={b.amount} format="short" className="font-semibold text-ink" />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {restocks.length > 0 && (
            <div className="rounded-xl border border-line p-3">
              <p className="text-sm font-semibold text-ink">Đồ dùng sắp mua</p>
              <ul className="mt-2 flex flex-col">
                {restocks.map((r, i) => (
                  <li key={i} className="flex items-center gap-3 border-t border-rule py-1.5 text-sm first:border-t-0">
                    <span className="tabular w-16 shrink-0 text-xs text-muted">~{formatShortDate(r.next_date)}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">
                      {r.name}
                      <span className="text-muted"> · {r.interval_days} ngày/lần</span>
                    </span>
                    <span className="tabular whitespace-nowrap font-semibold text-ink">
                      {formatShortVND(r.expected_amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">
          Tất cả quy tắc tự động ({plan.rules.length})
        </summary>
        <div className="mt-2 flex flex-col divide-y divide-rule">
          {plan.rules.map((r, i) => (
            <RuleSentence key={i} rule={r} funds={funds} className="py-1.5" />
          ))}
        </div>
      </details>
    </section>
  );
}
