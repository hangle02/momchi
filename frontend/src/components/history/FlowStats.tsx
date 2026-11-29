import { useMemo, useState } from "react";
import FundMark from "../funds/FundMark";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { categoryLabel } from "../../lib/categories";
import { formatShortVND, spokenVND } from "../../lib/format";
import { axisTicks, barLabel, breakdown, monthLabel, monthlyTrend, shiftMonth } from "../../lib/history";
import type { BreakdownRow, FlowDirection, MonthBar } from "../../lib/history";
import type { Fund, Transaction } from "../../lib/types";

type GroupBy = "category" | "fund";

const DIRS: { id: FlowDirection; label: string }[] = [
  { id: "out", label: "Chi" },
  { id: "in", label: "Thu" },
];

const GROUPS: { id: GroupBy; label: string }[] = [
  { id: "category", label: "Theo danh mục" },
  { id: "fund", label: "Theo Quỹ" },
];

// Màu dữ liệu: cột nhạt = cả tháng, cột đậm = cùng kỳ, tháng đang chọn đậm nhất.
const BAR_TOTAL = "color-mix(in srgb, var(--color-brand) 16%, var(--color-surface))";
const BAR_SAME = "color-mix(in srgb, var(--color-brand) 38%, var(--color-surface))";
const BAR_PICKED = "var(--color-brand)";

const CHART_H = 160;

/** Biến động thu chi: cột 6 tháng (cả tháng + cùng kỳ), rồi từng danh mục / Quỹ so với tháng trước.
 *  Chỉ xem; bấm cột để chọn tháng, bấm dòng để lọc danh sách giao dịch bên dưới. */
export default function FlowStats({
  txs,
  funds,
  today,
  month,
  onMonth,
  onPick,
}: {
  txs: Transaction[];
  funds: Fund[];
  today: string;
  /** "YYYY-MM" đang chọn, hoặc "all". */
  month: string;
  onMonth: (month: string) => void;
  onPick: (dir: FlowDirection, by: GroupBy, key: string) => void;
}) {
  const [dir, setDir] = useState<FlowDirection>("out");
  const [by, setBy] = useState<GroupBy>("category");
  const bars = useMemo(() => monthlyTrend(txs, today, dir), [txs, today, dir]);
  const picked = month === "all" ? null : month;
  const rows = useMemo(
    () => (picked ? breakdown(txs, picked, today, dir, by) : []),
    [txs, picked, today, dir, by],
  );
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const diff = rows.reduce((s, r) => s + r.delta, 0);
  const isCurrent = picked === today.slice(0, 7);
  const verb = dir === "out" ? "đã chi" : "đã nhận";

  return (
    <section aria-labelledby="flow-title" className="card flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="flow-title" className="card-title">
          Biến động thu chi
        </h2>
        <Segmented options={DIRS} value={dir} onChange={setDir} label="Chiều tiền" />
      </div>

      {picked && (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted">
            {isCurrent ? "Tháng này" : monthLabel(picked)} {verb}
          </p>
          <Money amount={total} className="text-2xl font-semibold text-ink" />
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
            <Delta delta={diff} dir={dir} />
            <span>
              so với {isCurrent ? "cùng kỳ tháng trước" : monthLabel(shiftMonth(picked, -1)).toLowerCase()}
            </span>
          </p>
        </div>
      )}

      <BarChart bars={bars} picked={picked} dir={dir} onPick={onMonth} />

      {picked ? (
        <div className="flex flex-col">
          <div role="tablist" aria-label="Xem theo" className="grid grid-cols-2 border-b border-rule">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={by === g.id}
                onClick={() => setBy(g.id)}
                className={`-mb-px min-h-11 border-b-2 text-sm font-semibold transition-colors ${
                  by === g.id ? "border-brand text-brand-text" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">
              {monthLabel(picked)} chưa có khoản {dir === "out" ? "chi" : "thu"} nào.
            </p>
          ) : (
            <BreakdownList rows={rows} by={by} dir={dir} funds={funds} onPick={(k) => onPick(dir, by, k)} />
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">Bạn chọn một tháng trên biểu đồ để xem từng danh mục nha.</p>
      )}
    </section>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-full bg-raised p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-9 min-w-12 rounded-full px-3 text-sm font-semibold transition-colors ${
            value === o.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Cột đôi: nền nhạt là cả tháng, phần đậm là cùng kỳ (ngày 1 đến cùng ngày với hôm nay). */
export function BarChart({
  bars,
  picked,
  dir,
  onPick,
}: {
  bars: MonthBar[];
  picked: string | null;
  dir: FlowDirection;
  onPick: (month: string) => void;
}) {
  const ticks = axisTicks(Math.max(...bars.map((b) => b.total), 0));
  const top = ticks[ticks.length - 1] || 1;
  const pct = (v: number) => `${(v / top) * 100}%`;
  const word = dir === "out" ? "chi" : "nhận";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        {/* Trục dọc */}
        <div aria-hidden className="relative w-9 shrink-0" style={{ height: CHART_H }}>
          {ticks.map((t) => (
            <span
              key={t}
              className="tabular absolute right-0 translate-y-1/2 text-[11px] leading-none text-muted"
              style={{ bottom: pct(t) }}
            >
              {t === 0 ? "0" : formatShortVND(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* Lưới */}
          <div aria-hidden className="absolute inset-x-0 top-0" style={{ height: CHART_H }}>
            {ticks.map((t) => (
              <span
                key={t}
                className={`absolute inset-x-0 border-t ${t === 0 ? "border-control" : "border-rule"}`}
                style={{ bottom: pct(t) }}
              />
            ))}
          </div>
          <div role="group" aria-label="Sáu tháng gần nhất" className="relative grid grid-cols-6 gap-1.5 sm:gap-3">
            {bars.map((b) => {
              const on = b.month === picked;
              const label = barLabel(b.month, b.isCurrent);
              return (
                <button
                  key={b.month}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${monthLabel(b.month)}: ${word} ${spokenVND(b.total)}${
                    b.isCurrent ? "" : `, cùng kỳ ${spokenVND(b.samePeriod)}`
                  }`}
                  onClick={() => onPick(b.month)}
                  className="group flex min-w-0 flex-col items-stretch gap-2 rounded-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <span className="relative block" style={{ height: CHART_H }}>
                    <span
                      className="absolute inset-x-0 bottom-0 rounded-t-md transition-[height]"
                      style={{ height: pct(b.total), background: BAR_TOTAL }}
                    />
                    <span
                      className="absolute inset-x-0 bottom-0 rounded-t-md transition-[height,background-color] group-hover:opacity-90"
                      style={{ height: pct(b.samePeriod), background: on ? BAR_PICKED : BAR_SAME }}
                    />
                  </span>
                  <span
                    aria-hidden
                    className={`truncate text-center text-xs ${on ? "font-semibold text-brand-text" : "text-muted"}`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div aria-hidden className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: BAR_SAME }} />
          {dir === "out" ? "Chi" : "Thu"} cùng kỳ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: BAR_TOTAL }} />
          Cả tháng
        </span>
      </div>
    </div>
  );
}

/** Mũi tên + số tiền chênh. Chi tăng / thu giảm là màu lưu ý; ngược lại là màu an tâm. */
export function Delta({ delta, dir }: { delta: number; dir: FlowDirection }) {
  if (delta === 0) return <span className="text-xs text-muted">Không đổi</span>;
  const up = delta > 0;
  const good = dir === "out" ? !up : up;
  const tone = good ? "text-mint-text" : "text-coral-text";
  const bg = good ? "bg-mint-soft" : "bg-coral-soft";
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${tone}`}>
      <span className={`inline-flex size-4 items-center justify-center rounded ${bg}`} aria-hidden>
        <Icon name="arrow-right" size={12} className={up ? "-rotate-90" : "rotate-90"} />
      </span>
      <span className="sr-only">{up ? "Tăng" : "Giảm"}</span>
      <Money amount={Math.abs(delta)} />
    </span>
  );
}

export function BreakdownList({
  rows,
  by,
  dir,
  funds,
  onPick,
}: {
  rows: BreakdownRow[];
  by: GroupBy;
  dir: FlowDirection;
  funds: Pick<Fund, "id" | "name" | "type" | "categories">[];
  onPick: (key: string) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-rule">
      {rows.map((r) => {
        const fund = by === "fund" ? funds.find((f) => f.id === r.key) : undefined;
        const name =
          by === "category"
            ? categoryLabel(r.key)
            : r.key === "none"
              ? "Chưa gắn Quỹ"
              : (fund?.name ?? "Quỹ đã đóng");
        return (
          <li key={r.key}>
            <button
              type="button"
              onClick={() => onPick(r.key)}
              className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left hover:bg-raised"
            >
              {by === "category" ? <FundMark category={r.key} /> : <FundMark fund={fund ?? null} />}
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{name}</span>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <Money amount={r.amount} className="text-sm font-semibold text-ink" />
                <Delta delta={r.delta} dir={dir} />
              </span>
              <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
