import { useMemo } from "react";
import { addDays, CERTAIN_INCOME, daysBetween, nextIncomeDate, weekdayOf } from "../lib/coverage";
import { formatShortDate } from "../lib/format";
import { fundTone, toneLine } from "../lib/fundStyle";
import type { Analysis, Fund, Proposal, Rule, UserState } from "../lib/types";
import FundMark from "./FundMark";
import Icon from "./icons";
import Money from "./Money";

/* "Lịch tiền tới ngày lương" (spec §6, the Tổng quan signature): every money event from today to
 * the next certain income + 2 days, read from the approved rules (bill_reserve due days,
 * restock_reserve next_date), the restock reminder's sale date and the analysis' upcoming income.
 * ≥768px: one shared day axis, each day a column; a day's events stack in its own column, so
 * labels never collide. Phone: a dated list. */

export type MoneyEventKind = "income" | "bill" | "restock" | "sale";

export interface MoneyEvent {
  date: string;
  kind: MoneyEventKind;
  name: string;
  /** null = no amount (a sale day). Income is positive, outgoings positive too (shown without sign). */
  amount: number | null;
  fundId: string | null;
  /** Income only: below CERTAIN_INCOME it is shown as "~" and "chưa chắc". */
  certain?: boolean;
  /** Short extra line, e.g. "sale 11/11". */
  note?: string;
}

export interface MoneyWindow {
  start: string;
  end: string;
  /** The next certain income (or the best guess when there is none). */
  income: string;
}

const MAX_DAYS = 35;
const WEEKDAY = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const KIND_ORDER: Record<MoneyEventKind, number> = { income: 0, bill: 1, restock: 2, sale: 3 };

export function weekdayLabel(iso: string): string {
  return WEEKDAY[weekdayOf(iso)];
}

function daysInMonth(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Today → next certain income + 2 days (capped at 35 days). */
export function moneyWindow(today: string, analysis: Analysis | null): MoneyWindow {
  const income = nextIncomeDate(analysis?.upcoming_income ?? [], today);
  const end = addDays(income, 2);
  return {
    start: today,
    end: daysBetween(today, end) > MAX_DAYS ? addDays(today, MAX_DAYS) : end,
    income,
  };
}

/** "Đồ dùng cá nhân (Watsons)" → "Watsons". */
function shortRestockName(name: string): string {
  return name.match(/\(([^)]+)\)\s*$/)?.[1] ?? name;
}

export function moneyEvents(
  state: Pick<UserState, "today" | "rules">,
  analysis: Analysis | null,
  proposals: Proposal[] = [],
  win: MoneyWindow = moneyWindow(state.today, analysis),
): MoneyEvent[] {
  const out: MoneyEvent[] = [];
  const inWin = (d: string) => d >= win.start && d <= win.end;
  const span = daysBetween(win.start, win.end);
  const sales = new Map<string, { date: string; name: string }>();
  for (const p of proposals) {
    if (p.kind !== "restock_reminder" || p.status !== "pending") continue;
    const s = p.payload.sale as { date?: unknown; name?: unknown } | null | undefined;
    if (s && typeof s.date === "string") {
      sales.set(String(p.payload.fund_id ?? ""), { date: s.date, name: String(s.name ?? "Ngày sale") });
    }
  }

  for (const r of state.rules as Rule[]) {
    if (r.type === "bill_reserve") {
      for (let i = 0; i <= span; i++) {
        const d = addDays(win.start, i);
        const due = Math.min(r.day_of_month, daysInMonth(d));
        if (Number(d.slice(8)) === due) {
          out.push({ date: d, kind: "bill", name: r.name, amount: r.amount, fundId: r.fund_id });
        }
      }
    } else if (r.type === "restock_reserve" && inWin(r.next_date)) {
      const sale = sales.get(r.fund_id);
      out.push({
        date: r.next_date,
        kind: "restock",
        name: shortRestockName(r.name),
        amount: r.expected_amount,
        fundId: r.fund_id,
        note: sale && sale.date > r.next_date ? `sale ${formatShortDate(sale.date)}` : undefined,
      });
    }
  }
  for (const [fundId, s] of sales) {
    if (inWin(s.date)) out.push({ date: s.date, kind: "sale", name: s.name, amount: null, fundId });
  }
  for (const inc of analysis?.upcoming_income ?? []) {
    if (inc.date <= win.start || !inWin(inc.date)) continue; // hôm nay coi như đã về
    out.push({
      date: inc.date,
      kind: "income",
      name: inc.source || "Tiền về",
      amount: inc.amount,
      fundId: null,
      certain: inc.certainty >= CERTAIN_INCOME,
    });
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );
}

/** Days drawn on the axis: every day for short windows, else today, event days and the last day. */
export function axisDays(win: MoneyWindow, events: MoneyEvent[]): string[] {
  const span = daysBetween(win.start, win.end);
  if (span <= 9) return Array.from({ length: span + 1 }, (_, i) => addDays(win.start, i));
  const set = new Set([win.start, win.income, ...events.map((e) => e.date)]);
  return [...set].filter((d) => d >= win.start && d <= win.end).sort().slice(0, 9);
}

function fundOf(funds: Fund[], id: string | null): Fund | undefined {
  return id ? funds.find((f) => f.id === id) : undefined;
}

function EventMark({ e, funds, size }: { e: MoneyEvent; funds: Fund[]; size: 24 | 32 }) {
  if (e.kind === "income") {
    return (
      <span
        aria-hidden
        className="inline-flex shrink-0 items-center justify-center bg-mint-soft text-mint-text"
        style={{ width: size, height: size, borderRadius: size >= 32 ? 10 : 8 }}
      >
        <Icon name="coins" size={size >= 32 ? 18 : 14} />
      </span>
    );
  }
  const f = fundOf(funds, e.fundId);
  return <FundMark fund={f ?? { id: e.fundId ?? "", type: "spending", categories: [] }} size={size} />;
}

function EventAmount({ e, className = "" }: { e: MoneyEvent; className?: string }) {
  if (e.amount == null) return <span className={`text-muted ${className}`}>Ngày sale</span>;
  if (e.kind === "income") {
    return (
      <span className={`tabular text-mint-text ${className}`}>
        {e.certain ? "+" : "~+"}
        <Money amount={e.amount} format="short" />
      </span>
    );
  }
  return (
    <span className={`tabular text-ink ${className}`}>
      {e.kind === "restock" ? "~" : ""}
      <Money amount={e.amount} format="short" />
    </span>
  );
}

function meta(e: MoneyEvent, funds: Fund[]): string {
  if (e.kind === "income") return e.certain ? "Tiền về chắc chắn" : "Có thể về, chưa chắc";
  const f = fundOf(funds, e.fundId);
  const base = e.kind === "sale" ? "Lịch sale tham khảo" : (f?.name ?? "Ví");
  return e.note ? `${base} · ${e.note}` : base;
}

function dotColour(day: MoneyEvent[], funds: Fund[]): string | null {
  const first = day[0];
  if (!first) return null;
  if (first.kind === "income") return "var(--color-mint-text)";
  const f = fundOf(funds, first.fundId);
  return toneLine(fundTone(f ?? { id: first.fundId ?? "", type: "spending", categories: [] }));
}

function Axis({
  win,
  events,
  funds,
  today,
}: {
  win: MoneyWindow;
  events: MoneyEvent[];
  funds: Fund[];
  today: string;
}) {
  const days = axisDays(win, events);
  const byDay = new Map<string, MoneyEvent[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  return (
    <div
      className="relative hidden md:grid"
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
    >
      {/* the shared axis line: from the first mark to the end of the strip */}
      <span aria-hidden className="absolute top-[29px] right-0 left-[5px] h-px bg-control" />
      {days.map((d) => {
        const list = byDay.get(d) ?? [];
        const isToday = d === today;
        const colour = dotColour(list, funds);
        return (
          <div key={d} className="flex min-w-0 flex-col gap-2 pr-3">
            <p className={`tabular text-xs leading-4 ${isToday ? "font-semibold text-ink" : "text-muted"}`}>
              {isToday ? "Hôm nay" : `${weekdayLabel(d)} ${formatShortDate(d)}`}
            </p>
            <span aria-hidden className="relative flex h-3 items-center">
              {isToday ? (
                <span className="size-3 rounded-full bg-ink" />
              ) : colour ? (
                <span className="size-3 rounded-full border-2 border-surface" style={{ background: colour }} />
              ) : (
                <span className="ml-[3px] h-2 w-px bg-control" />
              )}
            </span>
            <ul className="flex flex-col gap-2">
              {list.map((e, i) => (
                <li key={i} className="flex min-w-0 items-start gap-2" title={`${e.name} · ${meta(e, funds)}`}>
                  <EventMark e={e} funds={funds} size={24} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-xs leading-4 text-muted">
                      {e.kind === "income" ? "Tiền về" : e.name}
                    </span>
                    <EventAmount e={e} className="text-sm font-semibold leading-5" />
                    {e.note && <span className="truncate text-xs leading-4 text-muted">{e.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function DatedList({ events, funds }: { events: MoneyEvent[]; funds: Fund[] }) {
  return (
    <ol className="flex flex-col md:hidden">
      {events.map((e, i) => (
        <li key={i} className="flex min-h-14 items-center gap-3 border-b border-rule py-2 last:border-b-0">
          <span className="tabular flex w-10 shrink-0 flex-col">
            <span className="text-sm font-semibold leading-5 text-ink">{formatShortDate(e.date)}</span>
            <span className="text-xs leading-4 text-muted">{weekdayLabel(e.date)}</span>
          </span>
          <EventMark e={e} funds={funds} size={32} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium leading-5 text-ink">{e.name}</span>
            <span className="truncate text-xs leading-4 text-muted">{meta(e, funds)}</span>
          </span>
          <EventAmount e={e} className="shrink-0 text-sm font-semibold" />
        </li>
      ))}
    </ol>
  );
}

export default function MoneyCalendar({
  state,
  analysis,
  proposals = [],
}: {
  state: UserState;
  analysis: Analysis | null;
  proposals?: Proposal[];
}) {
  const win = useMemo(() => moneyWindow(state.today, analysis), [state.today, analysis]);
  const events = useMemo(
    () => moneyEvents(state, analysis, proposals, win),
    [state, analysis, proposals, win],
  );
  const left = daysBetween(state.today, win.income);
  const outgoing = events.filter((e) => e.kind === "bill" || e.kind === "restock");
  const due = outgoing.reduce((s, e) => s + (e.amount ?? 0), 0);

  return (
    <section aria-labelledby="money-calendar" className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="money-calendar" className="card-title">
          Lịch tiền tới ngày lương
        </h2>
        <p className="tabular text-sm text-muted">
          {left > 0 ? `Còn ${left} ngày tới ${formatShortDate(win.income)}` : `Tiền về ${formatShortDate(win.income)}`}
        </p>
      </div>
      {events.length === 0 ? (
        <p className="text-sm text-muted">
          Từ nay tới {formatShortDate(win.end)} chưa có khoản nào cần lo trước, Momchi vẫn để mắt giúp bạn.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {outgoing.length > 0 ? (
              <>
                {outgoing.length} khoản cần trả, tổng{" "}
                <Money amount={due} format="short" className="font-medium text-ink" />
                {outgoing.every((e) => e.date > win.income) ? ", đều sau ngày tiền về." : "."}
              </>
            ) : (
              "Chưa có hóa đơn nào tới hạn trong những ngày này."
            )}
          </p>
          <Axis win={win} events={events} funds={state.funds} today={state.today} />
          <DatedList events={events} funds={state.funds} />
        </>
      )}
    </section>
  );
}
