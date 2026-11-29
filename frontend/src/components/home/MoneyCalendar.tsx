import { useMemo, useState } from "react";
import { addDays, CERTAIN_INCOME, daysBetween, nextIncomeDate, weekdayOf } from "../../lib/coverage";
import { formatShortDate, formatShortVND } from "../../lib/format";
import { fundTone, toneLine, toneStyle } from "../../lib/fundStyle";
import type { Analysis, Fund, Proposal, Rule, UserState } from "../../lib/types";
import FundMark from "../funds/FundMark";
import Icon from "../ui/icons";
import Money from "../ui/Money";

/* "Lịch tiền tới ngày lương" (design.md §4, spec §6):
 * Lịch 7 cột (T2–CN) hiển thị các khoản tiền về, hóa đơn, chu kỳ mua đồ dùng và ngày sale
 * từ hôm nay tới lần tiền về chắc chắn tiếp theo (+2 ngày). Chạm vào một ngày để xem chi tiết. */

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
const DETAIL_LIMIT = 4;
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

/** Danh sách các tháng ("YYYY-MM") nằm trong cửa sổ [win.start, win.end]. */
export function monthsInWindow(win: MoneyWindow): string[] {
  const out: string[] = [];
  const startMonth = win.start.slice(0, 7);
  const endMonth = win.end.slice(0, 7);
  let [y, m] = startMonth.split("-").map(Number);
  while (true) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    out.push(ym);
    if (ym >= endMonth || out.length >= 4) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Ma trận ngày cho một tháng ("YYYY-MM"), bắt đầu từ Thứ 2 (T2). */
export function calendarGridDays(monthIso: string): string[] {
  const first = `${monthIso}-01`;
  const leading = weekdayOf(first);
  const totalDays = daysInMonth(first);
  const cells = Math.ceil((leading + totalDays) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => addDays(first, i - leading));
}

function monthLabel(monthIso: string): string {
  const [y, m] = monthIso.split("-");
  return `Tháng ${Number(m)}/${y}`;
}

function fundOf(funds: Fund[], id: string | null): Fund | undefined {
  return id ? funds.find((f) => f.id === id) : undefined;
}

function eventColour(e: MoneyEvent, funds: Fund[]): string {
  if (e.kind === "income") return "var(--color-mint-text)";
  if (e.kind === "sale") return "var(--color-amber-text)";
  const f = fundOf(funds, e.fundId);
  return toneLine(fundTone(f ?? { id: e.fundId ?? "", type: "spending", categories: [] }));
}

function EventMark({ e, funds }: { e: MoneyEvent; funds: Fund[] }) {
  if (e.kind === "income") {
    return (
      <span
        aria-hidden
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-mint-soft text-mint-text"
      >
        <Icon name="coins" size={17} />
      </span>
    );
  }
  const f = fundOf(funds, e.fundId);
  return <FundMark fund={f ?? { id: e.fundId ?? "", type: "spending", categories: [] }} size={32} />;
}

function EventAmount({ e, className = "" }: { e: MoneyEvent; className?: string }) {
  if (e.amount == null) {
    return (
      <span className={`rounded-full bg-amber-soft px-2 py-0.5 text-xs font-semibold text-amber-text ${className}`}>
        Ngày sale
      </span>
    );
  }
  if (e.kind === "income") {
    return (
      <span className={`tabular font-semibold text-mint-text ${className}`}>
        {e.certain ? "+" : "~+"}
        <Money amount={e.amount} format="short" />
      </span>
    );
  }
  return (
    <span className={`tabular font-semibold text-ink ${className}`}>
      {e.kind === "restock" ? "~" : "-"}
      <Money amount={e.amount} format="short" />
    </span>
  );
}

function eventMeta(e: MoneyEvent, funds: Fund[]): string {
  if (e.kind === "income") return e.certain ? "Tiền về chắc chắn" : "Có thể về, chưa chắc";
  const f = fundOf(funds, e.fundId);
  return e.kind === "sale" ? "Lịch sale tham khảo" : (f?.name ?? "Ví MoMo");
}

function cellPillText(e: MoneyEvent): string {
  if (e.kind === "income") {
    return `${e.certain ? "+" : "~+"}${formatShortVND(e.amount ?? 0)}`;
  }
  if (e.kind === "sale") return e.name;
  return e.name;
}

function cellPillClassAndStyle(e: MoneyEvent, funds: Fund[]) {
  if (e.kind === "income") {
    return { className: "bg-mint-soft text-mint-text", style: undefined };
  }
  if (e.kind === "sale") {
    return { className: "bg-amber-soft text-amber-text", style: undefined };
  }
  const f = fundOf(funds, e.fundId);
  const tone = fundTone(f ?? { id: e.fundId ?? "", type: "spending", categories: [] });
  return { className: "", style: toneStyle(tone) };
}

const AGENDA_LIMIT = 5;

/** "Hôm nay", "Ngày mai", "T5 5/11 · còn 3 ngày". */
export function agendaDayLabel(iso: string, today: string): { day: string; rel: string } {
  const n = daysBetween(today, iso);
  const day = `${weekdayLabel(iso)} ${formatShortDate(iso)}`;
  return { day, rel: n <= 0 ? "Hôm nay" : n === 1 ? "Ngày mai" : `còn ${n} ngày` };
}

/** Phone agenda: definite events (bills, restock, sale, certain income) as dated rows; the
 *  uncertain incomes (many small repeats, e.g. tutoring) folded into ONE summary row. */
export function splitAgenda(events: MoneyEvent[]): {
  rows: MoneyEvent[];
  maybe: { total: number; count: number; sources: string[] };
} {
  const rows = events.filter((e) => !(e.kind === "income" && !e.certain));
  const unsure = events.filter((e) => e.kind === "income" && !e.certain);
  return {
    rows,
    maybe: {
      total: unsure.reduce((s, e) => s + (e.amount ?? 0), 0),
      count: unsure.length,
      sources: [...new Set(unsure.map((e) => e.name))],
    },
  };
}

function PhoneAgenda({
  events,
  win,
  today,
  funds,
}: {
  events: MoneyEvent[];
  win: MoneyWindow;
  today: string;
  funds: Fund[];
}) {
  const [all, setAll] = useState(false);
  const { rows, maybe } = splitAgenda(events);
  const shown = all ? rows : rows.slice(0, AGENDA_LIMIT);
  const span = Math.max(1, daysBetween(win.start, win.income));
  const pos = (d: string) => `${Math.min(100, Math.max(0, (daysBetween(win.start, d) / span) * 100))}%`;
  const marks = rows.filter((e) => e.date <= win.income);

  return (
    <div className="flex flex-col gap-3 sm:hidden">
      {/* Thanh thời gian: hôm nay → ngày tiền về, mỗi khoản là một vạch đúng vị trí ngày. */}
      <div aria-hidden className="flex flex-col gap-1.5 pt-1">
        <div className="relative h-2 rounded-full bg-active">
          {marks.map((e, i) => (
            <span
              key={i}
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface"
              style={{ left: pos(e.date), background: eventColour(e, funds) }}
            />
          ))}
          <span className="absolute top-1/2 left-0 size-3.5 -translate-y-1/2 rounded-full bg-ink ring-2 ring-surface" />
          <span
            className="absolute top-1/2 size-3.5 -translate-x-full -translate-y-1/2 rounded-full bg-mint ring-2 ring-surface"
            style={{ left: "100%" }}
          />
        </div>
        <div className="tabular flex justify-between text-xs text-muted">
          <span>Hôm nay {formatShortDate(win.start)}</span>
          <span className="font-medium text-mint-text">Tiền về {formatShortDate(win.income)}</span>
        </div>
      </div>

      {rows.length === 0 && maybe.count === 0 ? (
        <p className="text-sm text-muted">Không có khoản thu chi nào tới ngày tiền về.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule">
          {shown.map((e, i) => {
            const d = agendaDayLabel(e.date, today);
            return (
              <li key={`${e.date}-${e.kind}-${e.name}-${i}`} className="flex min-h-14 items-center gap-3 py-2">
                <EventMark e={e} funds={funds} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-ink">{e.name}</span>
                  <span className="tabular truncate text-xs text-muted">
                    {d.day} · <span className={d.rel === "Hôm nay" || d.rel === "Ngày mai" ? "font-medium text-ink" : ""}>{d.rel}</span>
                    {e.note ? ` · ${e.note}` : ""}
                  </span>
                </div>
                <EventAmount e={e} className="shrink-0 text-sm" />
              </li>
            );
          })}
          {maybe.count > 0 && (all || rows.length <= AGENDA_LIMIT) && (
            <li className="flex min-h-14 items-center gap-3 py-2">
              <span
                aria-hidden
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-mint-soft text-mint-text"
              >
                <Icon name="coins" size={17} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium text-ink">Có thể về thêm, chưa chắc</span>
                <span className="truncate text-xs text-muted">
                  {maybe.count} lần · {maybe.sources.join(", ")}
                </span>
              </div>
              <span className="tabular shrink-0 text-sm font-semibold text-mint-text">
                ~+<Money amount={maybe.total} format="short" />
              </span>
            </li>
          )}
        </ul>
      )}

      {rows.length > AGENDA_LIMIT && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm"
        >
          {all ? "Thu gọn" : `Xem cả ${rows.length + (maybe.count > 0 ? 1 : 0)} mục`}
          <Icon name="chevron-down" size={16} className={all ? "rotate-180" : ""} />
        </button>
      )}
    </div>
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
  const funds = state.funds;
  const win = useMemo(() => moneyWindow(state.today, analysis), [state.today, analysis]);
  const events = useMemo(
    () => moneyEvents(state, analysis, proposals, win),
    [state, analysis, proposals, win],
  );
  const months = useMemo(() => monthsInWindow(win), [win]);
  const [monthIdx, setMonthIdx] = useState(0);
  const activeMonth = months[Math.min(monthIdx, months.length - 1)] ?? win.start.slice(0, 7);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showAllDetails, setShowAllDetails] = useState(false);

  const byDay = useMemo(() => {
    const map = new Map<string, MoneyEvent[]>();
    for (const e of events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [events]);

  const gridDays = useMemo(() => calendarGridDays(activeMonth), [activeMonth]);
  const left = daysBetween(state.today, win.income);
  const outgoing = events.filter((e) => e.kind === "bill" || e.kind === "restock");
  const due = outgoing.reduce((s, e) => s + (e.amount ?? 0), 0);
  const incomingTotal = events
    .filter((e) => e.kind === "income")
    .reduce((s, e) => s + (e.amount ?? 0), 0);
  const certainIn = events
    .filter((e) => e.kind === "income" && e.certain)
    .reduce((s, e) => s + (e.amount ?? 0), 0);

  const monthEvents = useMemo(
    () => events.filter((e) => e.date.startsWith(activeMonth)),
    [events, activeMonth],
  );
  const detailEvents = selectedDate ? (byDay.get(selectedDate) ?? []) : monthEvents;
  const visibleDetails =
    selectedDate || showAllDetails ? detailEvents : detailEvents.slice(0, DETAIL_LIMIT);

  return (
    <section aria-labelledby="money-calendar" className="card flex flex-col gap-3.5">
      {/* Tiêu đề + đếm ngược tới ngày lương */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="money-calendar" className="card-title">
          Lịch tiền tới ngày lương
        </h2>
        <span className="tabular inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1 text-xs font-semibold text-ink">
          <Icon name="calendar" size={13} className="text-muted" />
          {left > 0
            ? `Còn ${left} ngày tới ${formatShortDate(win.income)}`
            : `Tiền về ${formatShortDate(win.income)}`}
        </span>
      </div>

      {/* Tóm tắt ngắn + điều hướng tháng */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <p className="text-muted">
          {outgoing.length > 0 ? (
            <>
              <strong className="font-semibold text-ink">{outgoing.length}</strong> khoản trả ·{" "}
              <Money amount={due} format="short" className="font-semibold text-ink" />
            </>
          ) : (
            "Không có hóa đơn sắp tới"
          )}
          {incomingTotal > 0 && (
            <>
              {" · "}
              <span className="tabular font-semibold text-mint-text">
                {certainIn === incomingTotal ? "+" : "~+"}
                <Money amount={incomingTotal} format="short" />
              </span>
              <span className="text-muted"> sẽ về</span>
            </>
          )}
        </p>

        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            disabled={monthIdx <= 0}
            onClick={() => {
              setMonthIdx((i) => Math.max(0, i - 1));
              setSelectedDate(null);
            }}
            aria-label="Tháng trước"
            className="flex size-8 items-center justify-center rounded-full border border-control bg-surface text-ink hover:bg-raised disabled:opacity-40"
          >
            <Icon name="chevron-right" size={14} className="rotate-180" />
          </button>
          <span className="min-w-[96px] text-center text-xs font-bold text-ink">
            {monthLabel(activeMonth)}
          </span>
          <button
            type="button"
            disabled={monthIdx >= months.length - 1}
            onClick={() => {
              setMonthIdx((i) => Math.min(months.length - 1, i + 1));
              setSelectedDate(null);
            }}
            aria-label="Tháng sau"
            className="flex size-8 items-center justify-center rounded-full border border-control bg-surface text-ink hover:bg-raised disabled:opacity-40"
          >
            <Icon name="chevron-right" size={14} />
          </button>
        </div>
      </div>

      {/* Điện thoại: thanh thời gian + danh sách sắp tới (lưới 7 cột quá chật, chỉ còn chấm 1,5px). */}
      <PhoneAgenda events={events} win={win} today={state.today} funds={funds} />

      {/* Lưới lịch 7 cột T2 -> CN (từ 640px) */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface sm:block">
        <div className="grid grid-cols-7 border-b border-line bg-raised/70">
          {WEEKDAY.map((day) => (
            <div
              key={day}
              className="py-1.5 text-center text-[11px] font-semibold text-muted"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {gridDays.map((iso, idx) => {
            const inMonth = iso.startsWith(activeMonth);
            const inWin = iso >= win.start && iso <= win.end;
            const isToday = iso === state.today;
            const isIncomeDay = iso === win.income;
            const isSelected = selectedDate === iso;
            const dayEvents = byDay.get(iso) ?? [];
            const dayNum = Number(iso.slice(8));
            const isLastCol = (idx + 1) % 7 === 0;
            const isLastRow = idx >= gridDays.length - 7;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate((cur) => (cur === iso ? null : iso))}
                aria-pressed={isSelected}
                aria-label={`Ngày ${formatShortDate(iso)}${dayEvents.length > 0 ? `, ${dayEvents.length} sự kiện` : ""}`}
                className={`relative flex min-h-[54px] flex-col gap-1 p-1 text-left transition-colors sm:min-h-[80px] sm:p-1.5 ${
                  !isLastCol ? "border-r border-rule" : ""
                } ${!isLastRow ? "border-b border-rule" : ""} ${
                  isSelected
                    ? "bg-blush-50 ring-2 ring-inset ring-brand"
                    : isIncomeDay
                      ? "bg-mint-soft/45 hover:bg-mint-soft/70"
                      : inWin && inMonth
                        ? "bg-surface hover:bg-raised/70"
                        : "bg-raised/40"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`tabular inline-flex size-5 items-center justify-center rounded-full text-[11px] font-semibold sm:size-6 sm:text-xs ${
                      isToday
                        ? "bg-ink text-surface"
                        : isIncomeDay
                          ? "bg-mint text-white"
                          : inMonth && inWin
                            ? "text-ink"
                            : "text-faint"
                    }`}
                  >
                    {dayNum}
                  </span>
                </div>

                {/* Desktop / tablet: hiện chip sự kiện ngay trong ô ngày */}
                {dayEvents.length > 0 && (
                  <>
                    <div className="hidden flex-col gap-0.5 sm:flex">
                      {dayEvents.slice(0, 2).map((e, i) => {
                        const pill = cellPillClassAndStyle(e, funds);
                        return (
                          <span
                            key={i}
                            title={`${e.name}${e.amount != null ? ` · ${formatShortVND(e.amount)}` : ""}`}
                            style={pill.style}
                            className={`truncate rounded-md px-1 py-0.5 text-[10px] leading-3.5 font-semibold ${pill.className}`}
                          >
                            {cellPillText(e)}
                          </span>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <span className="px-0.5 text-[10px] font-medium text-muted">
                          +{dayEvents.length - 2} nữa
                        </span>
                      )}
                    </div>

                    {/* Mobile: hiện chấm màu nhỏ trong ô để không vỡ chữ */}
                    <div className="mt-auto flex flex-wrap gap-1 px-0.5 pb-0.5 sm:hidden">
                      {dayEvents.slice(0, 3).map((e, i) => (
                        <span
                          key={i}
                          className="size-1.5 rounded-full"
                          style={{ background: eventColour(e, funds) }}
                        />
                      ))}
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chi tiết: trên desktop chỉ hiện khi bấm vào 1 ngày (tránh lặp chữ); trên phone hiện danh sách rút gọn */}
      <div className={`well flex-col gap-2 ${selectedDate ? "hidden sm:flex" : "hidden"}`}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">
            {selectedDate
              ? `Ngày ${formatShortDate(selectedDate)} (${weekdayLabel(selectedDate)})`
              : `${monthLabel(activeMonth)} (${detailEvents.length})`}
          </p>
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="text-xs font-semibold text-brand-text hover:underline"
            >
              Đóng
            </button>
          )}
        </div>

        {detailEvents.length === 0 ? (
          <p className="text-xs text-muted">
            {selectedDate
              ? "Không có khoản thu chi vào ngày này."
              : `Chưa có sự kiện nào trong ${monthLabel(activeMonth)}.`}
          </p>
        ) : (
          <>
            <ul className="flex flex-col">
              {visibleDetails.map((e, i) => (
                <li
                  key={`${e.date}-${e.kind}-${e.name}-${i}`}
                  className="flex min-h-12 items-center gap-2.5 border-b border-line/70 py-1.5 last:border-b-0"
                >
                  <span className="tabular w-11 shrink-0 text-xs font-semibold text-muted">
                    {formatShortDate(e.date)}
                  </span>
                  <EventMark e={e} funds={funds} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-ink">{e.name}</span>
                      {e.kind === "income" && !e.certain && (
                        <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                          Chưa chắc
                        </span>
                      )}
                      {e.note && (
                        <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-medium text-amber-text">
                          {e.note}
                        </span>
                      )}
                    </div>
                    <span className="truncate text-xs text-muted">{eventMeta(e, funds)}</span>
                  </div>
                  <EventAmount e={e} className="shrink-0 text-sm" />
                </li>
              ))}
            </ul>

            {!selectedDate && detailEvents.length > DETAIL_LIMIT && (
              <button
                type="button"
                onClick={() => setShowAllDetails((v) => !v)}
                className="btn-text self-start !min-h-8 text-xs"
              >
                {showAllDetails
                  ? "Thu gọn"
                  : `Xem thêm ${detailEvents.length - DETAIL_LIMIT} sự kiện`}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
