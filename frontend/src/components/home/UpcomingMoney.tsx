import { useId, useMemo, useState } from "react";
import { daysBetween } from "../../lib/coverage";
import { formatShortDate } from "../../lib/format";
import type { Analysis, Proposal, UserState } from "../../lib/types";
import { DataRow, Section } from "../onboarding/Onboarding";
import Icon from "../ui/icons";
import MoneyCalendar, {
  EventAmount,
  EventMark,
  moneyEvents,
  moneyWindow,
  weekdayLabel,
} from "./MoneyCalendar";

/* "Sắp tới" (plan.md P0, Tổng quan): 3 khoản tiền sắp về / sắp trả, mỗi khoản một dòng.
 * Lịch cả tháng (MoneyCalendar) vẫn còn, gập sau nút "Xem lịch tháng". */
const ROWS = 3;

export default function UpcomingMoney({
  state,
  analysis,
  proposals = [],
}: {
  state: UserState;
  analysis: Analysis | null;
  proposals?: Proposal[];
}) {
  const [open, setOpen] = useState(false);
  const calendarId = useId();
  const win = useMemo(() => moneyWindow(state.today, analysis), [state.today, analysis]);
  const next = useMemo(
    () =>
      moneyEvents(state, analysis, proposals, win)
        .filter((e) => e.date >= state.today)
        .slice(0, ROWS),
    [state, analysis, proposals, win],
  );
  const left = daysBetween(state.today, win.income);

  return (
    <>
      <Section
        title="Sắp tới"
        aside={
          analysis ? (
            <span className="tabular inline-flex shrink-0 items-center gap-1.5 rounded-full bg-raised px-3 py-1 text-xs font-semibold text-muted">
              <Icon name="calendar" size={13} />
              {left > 0
                ? `Còn ${left} ngày tới ${formatShortDate(win.income)}`
                : `Tiền về ${formatShortDate(win.income)}`}
            </span>
          ) : undefined
        }
      >
        {next.length === 0 ? (
          <p className="text-sm text-muted">Chưa có khoản nào sắp tới.</p>
        ) : (
          <ul aria-label="Khoản tiền sắp tới" className="-my-2.5 divide-y divide-rule">
            {next.map((e, i) => (
              <DataRow
                key={`${e.date}-${e.kind}-${e.name}-${i}`}
                mark={<EventMark e={e} funds={state.funds} />}
                title={e.name}
                sub={`${weekdayLabel(e.date)}, ${formatShortDate(e.date)}`}
                right={<EventAmount e={e} />}
              />
            ))}
          </ul>
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={calendarId}
          onClick={() => setOpen((v) => !v)}
          className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm lg:min-h-9"
        >
          {open ? "Ẩn lịch tháng" : "Xem lịch tháng"}
          <Icon name="chevron-down" size={16} className={open ? "rotate-180" : ""} />
        </button>
      </Section>
      <div id={calendarId} hidden={!open}>
        {open && <MoneyCalendar state={state} analysis={analysis} proposals={proposals} />}
      </div>
    </>
  );
}
