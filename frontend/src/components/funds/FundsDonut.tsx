import { useState } from "react";
import { toneForId, tonePastel } from "../../lib/fundStyle";
import type { Fund } from "../../lib/types";
import Money from "../ui/Money";

export interface ShareItem {
  id: string;
  name: string;
  amount: number;
  pct: number;
}

const SIZE = 160;
const CENTER = SIZE / 2;
const RADIUS = 60;
const STROKE = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Biểu đồ vòng tròn "Tiền đang nằm ở đâu": nhẹ, không kéo Recharts, dùng bảng màu pastel dịu theo theme. */
export default function FundsDonut({
  shares,
  total,
  funds,
}: {
  shares: ShareItem[];
  total: number;
  funds: Fund[];
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = shares.find((x) => x.id === activeId) ?? null;

  const nonZero = shares.filter((x) => x.amount > 0);
  let offset = 0;
  const segments = nonZero.map((item) => {
    const ratio = total > 0 ? item.amount / total : 0;
    const rawLen = ratio * CIRCUMFERENCE;
    const gap = nonZero.length > 1 ? Math.min(3, rawLen * 0.25) : 0;
    const dashLen = Math.max(0.5, rawLen - gap);
    const dashOffset = -offset;
    offset += rawLen;
    return {
      ...item,
      color: tonePastel(toneForId(item.id, funds)),
      dashArray: `${dashLen} ${CIRCUMFERENCE - dashLen}`,
      dashOffset,
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="relative mx-auto flex size-[160px] items-center justify-center">
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label="Biểu đồ vòng tròn phân bổ tiền theo từng Quỹ"
          className="overflow-visible"
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="var(--color-active)"
            strokeWidth={STROKE}
          />
          <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
            {segments.map((seg) => {
              const isFocused = activeId === seg.id;
              const dimmed = activeId !== null && !isFocused;
              return (
                <circle
                  key={seg.id}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isFocused ? STROKE + 4 : STROKE}
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="butt"
                  opacity={dimmed ? 0.35 : 1}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setActiveId(seg.id)}
                  onMouseLeave={() => setActiveId(null)}
                  onClick={() => setActiveId((cur) => (cur === seg.id ? null : seg.id))}
                />
              );
            })}
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-6 flex flex-col items-center justify-center text-center">
          {active ? (
            <>
              <span className="max-w-[92px] truncate text-[11px] font-medium text-muted">
                {active.name}
              </span>
              <Money amount={active.amount} format="short" className="text-base font-bold text-ink" />
              <span className="tabular text-[11px] font-semibold text-muted">{active.pct}%</span>
            </>
          ) : (
            <>
              <span className="text-[11px] font-medium text-muted">Tổng cộng</span>
              <Money amount={total} format="short" className="text-lg font-bold text-ink" />
            </>
          )}
        </div>
      </div>

      <ul className="flex flex-col gap-1.5">
        {shares.map((x) => {
          const color = tonePastel(toneForId(x.id, funds));
          const isFocused = activeId === x.id;
          return (
            <li key={x.id}>
              <button
                type="button"
                onMouseEnter={() => setActiveId(x.id)}
                onMouseLeave={() => setActiveId(null)}
                onFocus={() => setActiveId(x.id)}
                onBlur={() => setActiveId(null)}
                onClick={() => setActiveId((cur) => (cur === x.id ? null : x.id))}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1 text-left text-sm transition-colors ${
                  isFocused ? "bg-raised" : "hover:bg-raised/60"
                }`}
              >
                <span
                  aria-hidden
                  className="size-3 shrink-0 rounded-full ring-1 ring-black/8 dark:ring-white/15"
                  style={{ background: color }}
                />
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{x.name}</span>
                <Money amount={x.amount} format="short" className="text-xs font-medium text-muted" />
                <span className="tabular w-9 shrink-0 text-right text-xs font-semibold text-ink">
                  {x.pct}%
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
