import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ActionLogList from "../components/home/ActionLogList";
import FundGrid, { StartOnboarding, pickFunds } from "../components/funds/FundGrid";
import FundMark from "../components/funds/FundMark";
import FamilyHomeCard from "../components/family/FamilyHomeCard";
import HomeProposals from "../components/home/HomeProposals";
import Icon from "../components/ui/icons";
import Money from "../components/ui/Money";
import UpcomingMoney from "../components/home/UpcomingMoney";
import { ErrorState, Skeleton, SkeletonCards } from "../components/ui/States";
import {
  addRecords,
  inlineProposalIds,
  loadActivity,
  mergeActions,
  mergeProposals,
  pendingProposals,
  saveActivity,
} from "../lib/activity";
import { api } from "../lib/api";
import { coverageMap, fundCoverageInfo, safeUntil } from "../lib/coverage";
import type { NeedInfo } from "../lib/coverage";
import { friendlyError } from "../lib/errors";
import { formatShortDate, getCurrentUser, spokenVND } from "../lib/format";
import { toneForId } from "../lib/fundStyle";
import { loadHomeData } from "../lib/homeData";
import { monthCompare } from "../lib/monthCompare";
import type { MonthCompare } from "../lib/monthCompare";
import { walletFloatTarget } from "../lib/payments";
import type { ActionLog, Analysis, Proposal, Transaction, UserState } from "../lib/types";
import { nowOn } from "../lib/savingLock";
import { clearConfirm, peekConfirm } from "../lib/splitPreview";
import { singleUndo, todayActions, todaySummary } from "../lib/todayActivity";
import { useAsync } from "../lib/useAsync";
import { setUserState, useUserState } from "../lib/userState";

/* Tổng quan (spec §6, plan.md P0). Question: "Mình ổn không?", trả lời trong 3 giây.
 * Desktop grid (canvas content 1120px, 12 cols, gap 16):
 *   column = (1120 − 11 × 16) / 12 = 78.67 · left 8 cols = 8 × 78.67 + 7 × 16 = 741.3
 *   right 4 cols = 4 × 78.67 + 3 × 16 = 362.7 · 741.3 + 16 + 362.7 = 1120.
 * Left: số dư + "An tâm đến" + 1 dòng so với tháng trước (chạm → /month) → việc Momchi làm hôm nay
 * → (Lời dặn, tối đa 1 thẻ, nếu có) → Sắp tới (3 khoản; lịch tháng gập sau 1 nút) → Quỹ.
 * Right: Lời dặn (khi không có gì chờ) → Nhà Mình → Nhật ký. Below 1024px the columns stack.
 * Phím tắt, Tổng kết tháng (nay ở /month) và lối Thanh toán (đã có ở thanh dưới) không nằm ở đây. */
const LOG_ROWS = 3;
const HOME_FUNDS = 4;
const GRID = "grid grid-cols-1 items-start gap-4 lg:grid-cols-12";
const LEFT = "flex min-w-0 flex-col gap-4 lg:col-span-8";
const RIGHT = "flex min-w-0 flex-col gap-4 lg:col-span-4";


export default function Home() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={3} label="Momchi đang mở các Quỹ…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!state.plan_approved || state.funds.length === 0) {
    return (
      <>
        <div className={GRID}>
          <div className={LEFT}>
            <StartOnboarding className="" />
          </div>
          <div className={RIGHT}>
            <PayShortcut />
          </div>
        </div>
      </>
    );
  }
  return <HomeApproved user={user} state={state} />;
}

/** 32px answer figure with "đ" as a smaller grey suffix. */
function BigMoney({ amount }: { amount: number }) {
  const n = new Intl.NumberFormat("vi-VN").format(Math.round(amount));
  const spoken = spokenVND(amount);
  return (
    <p aria-label={spoken} className="tabular text-[32px] leading-10 font-semibold text-ink">
      <span aria-hidden>
        {n}
        <span className="ml-1 text-xl font-medium text-muted">đ</span>
      </span>
      <span className="sr-only">{spoken}</span>
    </p>
  );
}

function SafeLine({ state, analysis }: { state: UserState; analysis: Analysis }) {
  const s = safeUntil(state, analysis);
  if (s.untilIncome) {
    return (
      <p className="flex items-center gap-1.5 text-sm font-medium text-mint-text">
        <Icon name="check" size={16} className="shrink-0" />
        {s.nextIncomeCertain
          ? `An tâm đến ngày ${formatShortDate(s.nextIncome)}, lúc có tiền về.`
          : `An tâm đến ngày ${formatShortDate(s.nextIncome)}, nếu khoản thu dự kiến về đúng hẹn.`}
      </p>
    );
  }
  if (!s.date) {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <p className="flex items-center gap-1.5 font-medium text-coral-text">
          <Icon name="heart" size={16} className="shrink-0" />
          Quỹ chi tiêu hôm nay đang cần vun vén.
        </p>
        <p className="text-muted">
          Tới {formatShortDate(s.nextIncome)} còn thiếu khoảng <Money amount={s.missing} format="short" />
          . Momchi có cách ở{" "}
          <Link to="/rescue" className="font-semibold text-brand-text underline">
            Cần tiền gấp
          </Link>
          , bạn xem thử?
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="flex items-center gap-1.5 font-medium text-amber-text">
        <Icon name="alert" size={16} className="shrink-0" />
        An tâm đến ngày {formatShortDate(s.date)}.
      </p>
      <p className="text-muted">
        Tới lần có tiền chắc chắn tiếp theo ({formatShortDate(s.nextIncome)}) còn thiếu khoảng{" "}
        <Money amount={s.missing} format="short" />.
        {s.uncertainBefore > 0 && (
          <>
            {" "}
            Trước đó có thể về thêm ~<Money amount={s.uncertainBefore} format="short" /> từ các
            khoản chưa chắc chắn.
          </>
        )}
      </p>
    </div>
  );
}

/** Một dòng so với tháng trước; chạm để mở Nhìn lại tháng. Chi ít hơn thì khen, nhiều hơn chỉ nói.
 * Chưa có gì đáng so (c = null) thì vẫn giữ lối vào Nhìn lại tháng bằng một dòng trung tính. */
export function MonthCompareLine({ c }: { c: MonthCompare | null }) {
  if (!c) {
    return (
      <Link to="/month" className="flex min-h-11 items-center gap-1.5 text-sm text-muted">
        <span className="min-w-0 flex-1">Nhìn lại tháng</span>
        <Icon name="chevron-right" size={16} className="shrink-0" />
      </Link>
    );
  }
  const less = c.pct < 0;
  return (
    <Link
      to="/month"
      className={`flex min-h-11 items-center gap-1.5 text-sm ${less ? "font-medium text-mint-text" : "text-ink"}`}
    >
      {less && <Icon name="check" size={16} className="shrink-0" />}
      <span className="min-w-0 flex-1">
        {less
          ? `${c.label} ${c.currentLabel} ít hơn ${c.previousLabel} ${Math.abs(c.pct)}%.`
          : `${c.label} ${c.currentLabel} nhiều hơn ${c.previousLabel} ${c.pct}%.`}
      </span>
      <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />
    </Link>
  );
}

function HomeApproved({ user, state }: { user: string; state: UserState }) {
  const [act, setAct] = useState(() => loadActivity(user));
  // "Đã chuyển 11,8tr vào 5 Quỹ…": /plan để lại câu này lúc vừa duyệt; hiện một lần rồi bỏ.
  const [splitDone] = useState(() => peekConfirm(user));
  useEffect(() => {
    if (splitDone) clearConfirm(user);
  }, [user, splitDone]);
  // Câu kết quả của thẻ hỏi Quỹ trong khối Lời dặn (giữ ở đây, xem proposalsOnTop).
  const [proposalNote, setProposalNote] = useState("");
  const extra = useAsync(() => loadHomeData(user), [user]);
  // Dòng so với tháng trước cần danh mục: lịch sử hồ sơ chỉ có danh mục khi tải với labeled=1
  // (từ khóa + kết quả đã cache, không gọi LLM mới). Lỗi thì coi như không có gì để so.
  const labeled = useAsync(
    () => api.transactions(user, { labeled: true }).catch(() => [] as Transaction[]),
    [user],
  );
  const refreshAct = () => setAct(loadActivity(user));
  // Sau khi duyệt / bỏ qua Lời dặn hoặc hoàn tác: số dư đã đổi ở backend → tải lại state,
  // giao dịch và Nhật ký.
  const refreshAll = () => {
    refreshAct();
    api.state(user).then(
      (s) => setUserState(user, s),
      () => {
        /* giữ số cũ; lần tải sau sẽ cập nhật */
      },
    );
    extra.reload();
  };

  // Quy tắc buổi sáng (ví đệm, hạn mức ngày, nhắc đồ dùng) chạy một lần mỗi ngày demo.
  useEffect(() => {
    if (loadActivity(user).tickedOn === state.today) return;
    let alive = true;
    api.tick(user, { phase: "morning" }).then(
      (res) => {
        const next = addRecords(loadActivity(user), res.actions, res.proposals);
        saveActivity(user, { ...next, tickedOn: state.today });
        if (!alive) return;
        setUserState(user, res.state);
        refreshAct();
      },
      () => {
        // Engine chưa sẵn sàng: không chặn màn hình, không thử lại liên tục trong ngày.
        saveActivity(user, { ...loadActivity(user), tickedOn: state.today });
      },
    );
    return () => {
      alive = false;
    };
  }, [user, state.today]);

  // Mọi con số trên Tổng quan (ví đệm, độ phủ, "an tâm đến ngày") tính theo quy tắc ĐÃ DUYỆT
  // trong state.rules. Câu quy tắc người dùng sửa ở Chi tiết Quỹ mới lưu cục bộ, chưa áp dụng.
  const rules = state.rules;
  const view = state;
  const analysis = extra.data?.analysis ?? null;
  const history = extra.data?.transactions ?? [];
  const coverage = analysis ? coverageMap(view, analysis, history) : {};
  const needs: Record<string, NeedInfo & { balance: number }> = {};
  if (analysis) {
    for (const f of view.funds) {
      const c = fundCoverageInfo(view, analysis, f.id, history);
      if (c) needs[f.id] = { ...c.info, balance: c.balance };
    }
  }
  const compare = useMemo(
    () => (labeled.data ? monthCompare(labeled.data, state.today) : null),
    [labeled.data, state.today],
  );
  const txIds = useMemo(
    () => new Set((extra.data?.transactions ?? []).map((t) => t.id)),
    [extra.data],
  );
  // Chỉ ẩn Lời dặn đang hiện ngay trong thẻ kết quả (thẻ hỏi Quỹ 1 chạm). Lời dặn `transfer`
  // (thanh toán chờ duyệt / thất bại) phải nằm trong danh sách Lời dặn.
  const hidden = inlineProposalIds([]);
  const allProposals = mergeProposals(extra.data?.proposals ?? [], act, txIds).filter(
    (p) => !hidden.has(p.id),
  );
  const pending = allProposals.filter((p) => p.status === "pending");
  const actions = mergeActions(extra.data?.actions ?? [], act);
  const totalFunds = state.funds.reduce((s, f) => s + f.balance, 0);
  const hiddenFunds =
    state.funds.length - pickFunds(state.funds, state.advances, coverage, HOME_FUNDS).length;
  const float = walletFloatTarget(rules);

  const sideLoading = extra.loading && !extra.data;
  // Có Lời dặn chờ thì đưa lên trên Sắp tới (cột trái, ngay dưới số dư); không thì để cột phải
  // (trên điện thoại ẩn câu "không có Lời dặn" cho gọn). Vừa duyệt thẻ hỏi Quỹ cuối cùng thì
  // giữ khối ở chỗ cũ, vẫn hiện trên điện thoại, để câu kết quả ("Lần sau … cũng tính vào đây")
  // không biến mất.
  const proposalsOnTop = !sideLoading && !extra.error && (pending.length > 0 || proposalNote !== "");
  const proposalsBlock = sideLoading ? (
    <SkeletonCards count={1} />
  ) : extra.error ? (
    <ErrorState {...friendlyError(extra.error)} onRetry={extra.reload} />
  ) : (
    <HomeProposals
      user={user}
      proposals={pendingProposals(allProposals, 1)}
      total={pending.length}
      funds={state.funds}
      advances={state.advances}
      today={state.today}
      onDecided={refreshAll}
      note={proposalNote}
      onNote={setProposalNote}
    />
  );

  return (
    <>
      <div className={GRID}>
        <div className={LEFT}>
          <section
            aria-labelledby="total"
            className="flex flex-col gap-3 rounded-[24px] border border-[#f2d4e1] bg-gradient-to-br from-[#fff7fa] via-surface to-[#fff0f6] p-5 dark:border-[#3c2430] dark:from-[#261820] dark:via-surface dark:to-[#21151b]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="total" className="text-xs font-semibold tracking-wide text-muted uppercase">
                Tổng tiền trong các Quỹ
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/90 px-2.5 py-1 text-xs text-muted ring-1 ring-line">
                <FundMark tone={toneForId("vi")} size={24} className="!size-4 !rounded-md" />
                <span>
                  Ví <Money amount={state.wallet_balance} format="short" className="font-semibold text-ink" />
                  {float > 0 && (
                    <>
                      {" · "}giữ sẵn <Money amount={float} format="short" />
                    </>
                  )}
                </span>
              </span>
            </div>

            <BigMoney amount={totalFunds} />

            {analysis ? (
              <SafeLine state={view} analysis={analysis} />
            ) : extra.loading ? (
              <Skeleton className="h-5 w-2/3" />
            ) : null}

            {labeled.data && <MonthCompareLine c={compare} />}
          </section>

          {splitDone && (
            <p
              role="status"
              className="flex items-center gap-3 rounded-2xl border border-mint/30 bg-mint-soft px-4 py-3 text-sm text-ink"
            >
              <Icon name="check" size={18} className="shrink-0 text-mint-text" />
              {splitDone}
            </p>
          )}

          <TodayBanner user={user} today={state.today} actions={actions} onUndone={refreshAll} />

          {proposalsOnTop && proposalsBlock}

          {sideLoading ? (
            <div className="card flex flex-col gap-3" aria-hidden>
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <UpcomingMoney state={view} analysis={analysis} proposals={pending as Proposal[]} />
          )}

          <section aria-labelledby="funds-grid" className="flex flex-col gap-3">
            <div className="flex min-h-10 items-center justify-between gap-3">
              <h2 id="funds-grid" className="card-title">
                Các Quỹ của bạn
              </h2>
              <Link to="/funds" className="btn-text inline-flex items-center text-sm">
                {hiddenFunds > 0 ? `Xem tất cả (${state.funds.length})` : "Xem tất cả"}
              </Link>
            </div>
            <FundGrid
              funds={state.funds}
              rules={rules}
              advances={state.advances}
              coverage={coverage}
              needs={needs}
              today={state.today}
              limit={HOME_FUNDS}
              hideRule
            />
          </section>
        </div>

        <div className={RIGHT}>
          {!proposalsOnTop &&
            (sideLoading || extra.error || pending.length > 0 ? (
              proposalsBlock
            ) : (
              <div className="hidden lg:block">{proposalsBlock}</div>
            ))}

          <FamilyHomeCard user={user} />

          <section aria-labelledby="home-log" className="card flex flex-col gap-2">
            <div className="flex min-h-10 items-center justify-between gap-3">
              <h2 id="home-log" className="card-title">
                Momchi đã làm gì
              </h2>
              {actions.length > LOG_ROWS && (
                <Link to="/permissions" className="btn-text inline-flex items-center text-sm">
                  Xem tất cả ({actions.length})
                </Link>
              )}
            </div>
            {sideLoading ? (
              <div className="flex flex-col gap-3" aria-hidden>
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <ActionLogList
                user={user}
                actions={actions.slice(0, LOG_ROWS)}
                funds={state.funds}
                transactions={extra.data?.transactions}
                today={state.today}
                onUndone={refreshAll}
                onChanged={refreshAct}
              />
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** "Hôm nay Momchi đã chia 10tr vào 5 Quỹ · Hoàn tác": cho người dùng thấy Momchi đang làm việc. */
function TodayBanner({
  user,
  today,
  actions,
  onUndone,
}: {
  user: string;
  today: string;
  actions: ActionLog[];
  onUndone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = todayActions(actions, today);
  const text = todaySummary(done);
  if (!text) return null;
  const one = singleUndo(done, nowOn(today));
  const undo = async () => {
    if (!one) return;
    setBusy(true);
    setError(null);
    try {
      await api.undoAction(user, one.id);
      onUndone();
    } catch {
      setError("Momchi chưa hoàn tác được, bạn thử lại trong Nhật ký nha.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      aria-label="Việc Momchi đã làm hôm nay"
      className="flex items-center gap-3 rounded-2xl border border-mint/30 bg-mint-soft px-4 py-3"
    >
      <Icon name="check" size={18} className="shrink-0 text-mint-text" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        {text}
        {error && <span className="block text-xs text-coral-text">{error}</span>}
      </p>
      {one ? (
        <button
          type="button"
          disabled={busy}
          onClick={undo}
          className="btn-text shrink-0 text-sm"
        >
          Hoàn tác
        </button>
      ) : (
        <a href="#home-log" className="btn-text shrink-0 text-sm">
          Xem lại
        </a>
      )}
    </section>
  );
}

/** Lối vào Thanh toán (quét QR / nhập số tiền), chỉ hiện khi chưa có kế hoạch. */
function PayShortcut() {
  return (
    <section aria-labelledby="home-pay" className="card flex flex-col gap-3 !p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="home-pay" className="text-sm font-semibold text-ink">
            Vừa trả tiền?
          </h2>
        </div>
        <Link to="/pay" className="btn btn-secondary min-h-9 shrink-0 px-3.5 text-xs">
          <Icon name="qr" size={14} />
          Thanh toán
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        <Link to="/pay?mode=income" className="btn-text inline-flex min-h-11 items-center gap-1.5 text-sm">
          <Icon name="plus-circle" size={16} />
          Có tiền về? Ghi tiền vào
        </Link>
        <Link to="/history" className="btn-text inline-flex min-h-11 items-center text-sm">
          Xem lịch sử
        </Link>
      </div>
    </section>
  );
}
