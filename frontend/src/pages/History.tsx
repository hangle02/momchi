import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import FlowStats from "../components/history/FlowStats";
import Icon from "../components/ui/icons";
import Money from "../components/ui/Money";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { FIELD, FIELD_LABEL } from "../components/ui/fields";
import { api } from "../lib/api";
import { categoryLabel } from "../lib/categories";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import {
  availableMonths,
  dayHeading,
  filterHistory,
  groupByDay,
  monthLabel,
  shiftMonth,
} from "../lib/history";
import type { DayGroup, HistoryFilter } from "../lib/history";
import { txLabel } from "../lib/payments";
import { splitPath, splitStatus } from "../lib/receiptSplit";
import type { Fund, ReceiptSplitRecord, Transaction } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useUserState } from "../lib/userState";

const PAGE = 30;

const DIRECTIONS: { id: HistoryFilter["direction"]; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "out", label: "Chi" },
  { id: "in", label: "Thu" },
];

/** Lịch sử giao dịch: chỉ xem. Lọc theo tháng, chiều, Quỹ, tên cửa hàng. */
export default function History() {
  const user = getCurrentUser()!;
  const { state } = useUserState(user);
  const txs = useAsync(() => api.transactions(user, { labeled: true }), [user]);
  if (!txs.data && txs.loading) return <SkeletonCards count={3} label="Momchi đang mở lịch sử…" />;
  if (!txs.data) return <ErrorState {...friendlyError(txs.error)} onRetry={txs.reload} />;
  // Hôm nay của người dùng (demo: đồng hồ demo; tài khoản thật: ngày VN). Chưa có state thì lấy ngày giao dịch mới nhất.
  const today = state?.today ?? txs.data.reduce((m, t) => (t.date > m ? t.date : m), "");
  return <HistoryScreen txs={txs.data} funds={state?.funds ?? []} today={today} splits={state ? (state.receipt_splits ?? []) : undefined} />;
}

function HistoryScreen({
  txs,
  funds,
  today,
  splits,
}: {
  txs: Transaction[];
  funds: Fund[];
  today: string;
  splits?: ReceiptSplitRecord[];
}) {
  const months = useMemo(() => {
    const m = availableMonths(txs);
    const cur = today.slice(0, 7);
    return cur && !m.includes(cur) ? [cur, ...m] : m;
  }, [txs, today]);
  const [filter, setFilter] = useState<HistoryFilter>({
    month: defaultMonth(txs, today, months),
    direction: "all",
    fundId: "all",
    category: "all",
    q: "",
  });
  const listRef = useRef<HTMLElement>(null);
  const [limit, setLimit] = useState(PAGE);
  const set = <K extends keyof HistoryFilter>(k: K, v: HistoryFilter[K]) => {
    setFilter((f) => ({ ...f, [k]: v }));
    setLimit(PAGE);
  };

  // Bấm một dòng danh mục / Quỹ ở thống kê: lọc danh sách theo đúng dòng đó rồi cuộn xuống.
  const pick = (dir: "out" | "in", by: "category" | "fund", key: string) => {
    setFilter((f) => ({
      ...f,
      direction: dir,
      category: by === "category" ? key : "all",
      fundId: by === "fund" ? key : "all",
      q: "",
    }));
    setLimit(PAGE);
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const shown = useMemo(() => filterHistory(txs, filter), [txs, filter]);
  const days = groupByDay(shown.slice(0, limit));

  if (txs.length === 0) {
    return (
      <EmptyState
        icon="receipt"
        title="Bạn chưa có giao dịch nào"
        message="Bạn ghi khoản chi hoặc khoản thu đầu tiên, Momchi sẽ xếp chúng vào đây."
        action={
          <Link to="/home" className="btn btn-primary">
            Ghi giao dịch
          </Link>
        }
      />
    );
  }

  return (
    <>
      {today && (
        <FlowStats
          txs={txs}
          funds={funds}
          today={today}
          month={filter.month}
          onMonth={(m) => set("month", m)}
          onPick={pick}
        />
      )}

      <section ref={listRef} aria-label="Bộ lọc" className="flex scroll-mt-4 flex-col gap-3">
        <h2 className="card-title">Giao dịch</h2>
        <div role="group" aria-label="Loại giao dịch" className="grid grid-cols-3 gap-1 rounded-full bg-raised p-1">
          {DIRECTIONS.map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={filter.direction === d.id}
              onClick={() => set("direction", d.id)}
              className={`min-h-11 rounded-full text-sm font-semibold transition-colors lg:min-h-9 ${
                filter.direction === d.id ? "bg-surface text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className={FIELD_LABEL}>
            Tháng
            <select value={filter.month} onChange={(e) => set("month", e.target.value)} className={FIELD}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
              <option value="all">{monthLabel("all")}</option>
            </select>
          </label>
          <label className={FIELD_LABEL}>
            Quỹ
            <select value={filter.fundId} onChange={(e) => set("fundId", e.target.value)} className={FIELD}>
              <option value="all">Tất cả Quỹ</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
              <option value="none">Chưa gắn Quỹ</option>
            </select>
          </label>
          <label className={FIELD_LABEL}>
            Tìm theo tên cửa hàng
            <input
              type="search"
              value={filter.q}
              onChange={(e) => set("q", e.target.value)}
              placeholder="VD: Grab, phở"
              autoComplete="off"
              className={FIELD}
            />
          </label>
        </div>
        {filter.category !== "all" && (
          <button
            type="button"
            onClick={() => set("category", "all")}
            aria-label={`Bỏ lọc danh mục ${categoryLabel(filter.category)}`}
            className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-full bg-raised px-3 text-sm font-medium text-ink hover:bg-active"
          >
            Danh mục: {categoryLabel(filter.category)}
            <Icon name="close" size={14} className="text-muted" />
          </button>
        )}
      </section>

      {shown.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="Chưa có giao dịch nào khớp bộ lọc"
          message="Bạn đổi tháng hoặc bỏ bớt bộ lọc thử nha."
        />
      ) : (
        <section aria-label="Danh sách giao dịch" className="card flex flex-col gap-1">
          <HistoryList days={days} funds={funds} splits={splits} />
          {shown.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="btn-text min-h-11 self-start text-sm">
              Xem thêm {Math.min(PAGE, shown.length - limit)} khoản
            </button>
          )}
        </section>
      )}
    </>
  );
}

/** Tháng mở sẵn: tháng này nếu đã có khoản chi, chưa có (VD đầu tháng) thì tháng trước để biểu đồ có gì để xem. */
function defaultMonth(txs: Transaction[], today: string, months: string[]): string {
  if (!today) return months[0] ?? "all";
  const cur = today.slice(0, 7);
  const spent = txs.some((t) => t.direction === "out" && t.date.startsWith(cur) && t.date <= today);
  return spent ? cur : shiftMonth(cur, -1);
}

/** Danh sách đã nhóm theo ngày (tách ra để test render tĩnh). */
export function HistoryList({
  days,
  funds,
  splits,
}: {
  days: DayGroup[];
  funds: Pick<Fund, "id" | "name">[];
  /** Khoản đã chia theo hóa đơn (UserState.receipt_splits); không truyền thì không hiện lối vào chia. */
  splits?: ReceiptSplitRecord[] | null;
}) {
  return (
    <>
      {days.map((d) => (
        <div key={d.date} className="flex flex-col">
          <h2 className="tabular pt-3 pb-1 text-xs font-semibold text-muted">{dayHeading(d.date)}</h2>
          <ul className="flex flex-col divide-y divide-rule">
            {d.items.map((t) => (
              <li key={t.id}>
                <HistoryRow tx={t} funds={funds} />
                {splits !== undefined && <SplitLine tx={t} splits={splits} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

function HistoryRow({ tx, funds }: { tx: Transaction; funds: Pick<Fund, "id" | "name">[] }) {
  const fundName = tx.fund_id ? (funds.find((f) => f.id === tx.fund_id)?.name ?? "Quỹ đã đóng") : null;
  const meta = [
    tx.direction === "in" ? "Nhận vào" : categoryLabel(tx.category),
    fundName,
    tx.channel === "cash" ? "Tiền mặt" : null,
    tx.is_recurring ? "Định kỳ" : null,
  ].filter((x): x is string => !!x);
  const incoming = tx.direction === "in";
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium leading-5 text-ink">{txLabel(tx)}</span>
        <span className="truncate text-xs leading-5 text-muted">{meta.join(" · ")}</span>
      </span>
      <span className={`shrink-0 text-sm font-semibold ${incoming ? "text-mint-text" : "text-ink"}`}>
        <span aria-hidden>{incoming ? "+" : "-"}</span>
        <Money amount={tx.amount} />
      </span>
      {tx.fund_id && <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />}
    </>
  );
  const cls = "flex min-h-14 items-center gap-3 py-2";
  return tx.fund_id ? (
    <Link to={`/funds/${encodeURIComponent(tx.fund_id)}`} className={`${cls} hover:bg-raised`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Dưới khoản chi qua MoMo ≥ 50k: nút chữ "Chia theo hóa đơn", hoặc dòng mờ khi đã chia. */
function SplitLine({ tx, splits }: { tx: Transaction; splits: ReceiptSplitRecord[] | null }) {
  const status = splitStatus(tx, splits);
  if (status === "split") {
    return <p className="-mt-1 pb-2 text-xs text-muted">Đã chia theo hóa đơn</p>;
  }
  if (status === "can") {
    return (
      <Link
        to={splitPath(tx.id)}
        aria-label={`Chia theo hóa đơn: ${txLabel(tx)}`}
        className="btn-text -mt-1 mb-1 inline-flex min-h-9 items-center text-xs"
      >
        Chia theo hóa đơn
      </Link>
    );
  }
  return null;
}
