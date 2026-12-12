import { useId, useMemo, useState } from "react";
import { daysBetween } from "../../lib/coverage";
import { api } from "../../lib/api";
import { formatShortDate, getCurrentUser } from "../../lib/format";
import { setUserState } from "../../lib/userState";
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
 * Lịch cả tháng (MoneyCalendar) vẫn còn, gập sau nút "Xem lịch tháng".
 * `compact` (mặc định): dưới lg chỉ hiện 2 khoản gần nhất + nút "Xem thêm" mở khoản thứ 3 và nút lịch;
 * từ lg luôn hiện đủ 3. Chỉ dùng class (hidden / lg:), không cần matchMedia nên chạy được khi SSR. */
const ROWS = 3;
const COMPACT_ROWS = 2;

export default function UpcomingMoney({
  state,
  analysis,
  proposals = [],
  compact = true,
}: {
  state: UserState;
  analysis: Analysis | null;
  proposals?: Proposal[];
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  // Xóa khoản dự định (chat ghi giúp): chỉ là lời nhắc, không có tiền nào di chuyển.
  const cancelPlanned = (plannedId: string) => {
    const user = getCurrentUser();
    if (!user) return;
    api.cancelPlanned(user, plannedId).then(
      (next) => setUserState(user, next),
      () => {}, // lỗi mạng: khoản vẫn hiện, bấm lại được
    );
  };
  const calendarId = useId();
  const moreId = useId();
  const win = useMemo(() => moneyWindow(state.today, analysis), [state.today, analysis]);
  const next = useMemo(
    () =>
      moneyEvents(state, analysis, proposals, win)
        .filter((e) => e.date >= state.today)
        .slice(0, ROWS),
    [state, analysis, proposals, win],
  );
  const left = daysBetween(state.today, win.income);
  const head = compact ? next.slice(0, COMPACT_ROWS) : next;
  const tail = compact ? next.slice(COMPACT_ROWS) : [];
  const row = (e: (typeof next)[number], i: number) => (
    <DataRow
      key={`${e.date}-${e.kind}-${e.name}-${i}`}
      mark={<EventMark e={e} funds={state.funds} />}
      title={e.name}
      sub={`${weekdayLabel(e.date)}, ${formatShortDate(e.date)}`}
      right={<EventAmount e={e} />}
    />
  );
  // Nút lịch tháng: dưới lg chỉ hiện khi không có gì để "Xem thêm" hoặc đã mở; từ lg luôn hiện.
  const calendarShown = tail.length === 0 || more;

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
          <div className="-my-2.5">
            <ul aria-label="Khoản tiền sắp tới" className="divide-y divide-rule">
              {head.map(row)}
            </ul>
            {tail.length > 0 && (
              <ul
                id={moreId}
                aria-label="Khoản tiền sắp tới, tiếp theo"
                className={`border-t border-rule ${more ? "" : "hidden lg:block"}`}
              >
                {tail.map((e, i) => row(e, i + COMPACT_ROWS))}
              </ul>
            )}
          </div>
        )}
        {tail.length > 0 && !more && (
          <button
            type="button"
            aria-expanded={false}
            aria-controls={moreId}
            onClick={() => setMore(true)}
            className="btn-text inline-flex min-h-11 items-center self-start text-sm lg:hidden"
          >
            Xem thêm
          </button>
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={calendarId}
          onClick={() => setOpen((v) => !v)}
          className={`btn-text min-h-11 items-center gap-1 self-start text-sm lg:inline-flex lg:min-h-9 ${
            calendarShown ? "inline-flex" : "hidden"
          }`}
        >
          {open ? "Ẩn lịch tháng" : "Xem lịch tháng"}
          <Icon name="chevron-down" size={16} className={open ? "rotate-180" : ""} />
        </button>
      </Section>
      <div id={calendarId} hidden={!open}>
        {open && (
          <MoneyCalendar
            state={state}
            analysis={analysis}
            proposals={proposals}
            onCancelPlanned={cancelPlanned}
          />
        )}
      </div>
    </>
  );
}
