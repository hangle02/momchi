// Màn "Mô phỏng 30 ngày" (chi tiết, mở từ /plan) + bước duyệt kế hoạch có chọn mức tự động.
import { useMemo, useState } from "react";
import type { DayTone } from "../lib/simulation";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ApproveStep from "../components/onboarding/ApproveStep";
import RestartConfirm from "../components/layout/RestartConfirm";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import Money from "../components/ui/Money";
import { BackToPlan, StepHeader } from "../components/onboarding/Onboarding";
import StatusBadge from "../components/ui/StatusBadge";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { isRealUser } from "../lib/auth";
import { approveFailure, friendlyError } from "../lib/errors";
import type { ApproveFailure } from "../lib/errors";
import { formatShortDate, formatShortVND, formatVND, getCurrentUser } from "../lib/format";
import { buildAutonomy, clearApproved } from "../lib/onboarding";
import { RESTART_FAILED, restartAccount } from "../lib/restart";
import { toneForId, toneLine, toneStyle } from "../lib/fundStyle";
import { clearDraft, incomeSplit, loadDraft, newDraft, saveDraft } from "../lib/planDraft";
import { confirmLine, saveConfirm } from "../lib/splitPreview";
import {
  chartRows,
  dayTones,
  defaultActive,
  EVENT_META,
  eventRows,
  groupByDate,
  joinVi,
  MAX_SERIES,
  notableRows,
  seriesList,
  seriesStats,
  summarize,
  toggleSeries,
} from "../lib/simulation";
import type { EventRow, Series } from "../lib/simulation";
import type { AutonomyLevel, Fund, Plan, SimulationResult } from "../lib/types";
import { WALLET_ID } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { setUserState } from "../lib/userState";
import { clearActivity } from "../lib/activity";

async function loadSim(user: string): Promise<{ plan: Plan; sim: SimulationResult }> {
  let draft = loadDraft(user);
  if (!draft) {
    draft = newDraft(await api.plan(user));
    saveDraft(user, draft);
  }
  const sim = await api.simulate(user, { plan: draft.plan });
  return { plan: draft.plan, sim };
}

export default function Simulate() {
  const user = getCurrentUser() ?? "";
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => loadSim(user), [user]);
  const [approving, setApproving] = useState(false);
  const [failure, setFailure] = useState<ApproveFailure | null>(null);
  const [askRestart, setAskRestart] = useState(false);
  const [restartBusy, setRestartBusy] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);

  if (loading) return <SkeletonCards count={3} label="Momchi đang chạy thử kế hoạch…" />;
  if (error || !data)
    return (
      <div className="flex flex-col gap-3">
        <ErrorState {...friendlyError(error)} onRetry={reload} />
        <button
          type="button"
          onClick={() => navigate("/plan")}
          className="btn-text min-h-11 self-start text-sm"
        >
          Về kế hoạch
        </button>
      </div>
    );

  const funds = data.plan.funds.map((f) => f.fund);

  const approve = async (level: AutonomyLevel, autoRouting: boolean) => {
    setApproving(true);
    setFailure(null);
    try {
      const state = await api.approvePlan(user, {
        plan: data.plan,
        autonomy: buildAutonomy(level, autoRouting),
      });
      setUserState(user, state); // header + /home thấy ngay các Quỹ vừa tạo
      saveConfirm(user, confirmLine(null, state)); // Tổng quan nói một lần tiền đã đi đâu
      clearDraft(user);
      navigate("/home");
    } catch (e) {
      setApproving(false);
      setFailure(approveFailure(e, { real: isRealUser(user) }));
    }
  };

  const resetDemo = async () => {
    setApproving(true);
    setFailure(null);
    try {
      setUserState(user, await api.reset(user));
      clearActivity(user);
      clearDraft(user);
      clearApproved(user);
      navigate("/plan");
    } catch {
      setApproving(false);
      setFailure({ kind: "other", message: "Momchi chưa đặt lại được demo. Bạn thử lại giúp Momchi nha." });
    }
  };

  // Tài khoản thật: "Bắt đầu lại" xóa sổ thật nên phải xác nhận 2 bước như AccountBar, rồi về /start.
  const restartReal = async () => {
    setRestartBusy(true);
    setRestartError(null);
    try {
      await restartAccount(user);
      navigate("/start");
    } catch {
      setRestartBusy(false);
      setRestartError(RESTART_FAILED);
    }
  };

  const real = isRealUser(user);

  const back = (
    <button
      type="button"
      onClick={() => navigate("/plan")}
      className="btn-text inline-flex min-h-11 items-center gap-1.5 self-start text-sm"
    >
      Sửa lại kế hoạch
    </button>
  );

  const allocations = incomeSplit(data.plan)?.allocations;

  return (
    <div className="flex flex-col gap-4">
      <StepHeader start={<BackToPlan />} />
      {data.sim.days.length === 0 ? (
        <EmptyState
          icon="trend"
          title="Chưa có gì để mô phỏng"
          message="Tháng trước chưa có giao dịch nào, nên Momchi chưa chạy thử được kế hoạch."
        />
      ) : (
        <>
          <ResultCard sim={data.sim} funds={funds} />
          {/* 7 + 5 of 12 columns; the chart card stretches to the event list's height. */}
          <div className="grid gap-4 lg:grid-cols-12">
            <BalanceChart sim={data.sim} funds={funds} />
            <EventList sim={data.sim} funds={funds} allocations={allocations} />
          </div>
        </>
      )}
      <ApproveStep
        busy={approving}
        failure={failure}
        onApprove={(l, r) => void approve(l, r)}
        onBackToPlan={() => navigate("/plan")}
        onGoHome={() => navigate("/home")}
        onReset={() => (real ? setAskRestart(true) : void resetDemo())}
        resetLabel={real ? "Bắt đầu lại" : "Đặt lại demo"}
        footer={back}
      />
      {real && askRestart && (
        <RestartConfirm
          busy={restartBusy}
          error={restartError}
          onConfirm={() => void restartReal()}
          onCancel={() => setAskRestart(false)}
        />
      )}
    </div>
  );
}

function ResultCard({ sim, funds }: { sim: SimulationResult; funds: Fund[] }) {
  const s = summarize(sim, funds);
  const where = s.setAsideFunds.length ? ` vào ${joinVi(s.setAsideFunds)}` : "";
  // Câu kết luận mở bằng điều chắc chắn nhất (tiền nhà), rồi mới tới tiền để riêng và ngày căng.
  // Không viết "để riêng được 0": nói thẳng là chưa để riêng được.
  const bills = s.hasBills
    ? s.billsAlwaysOk
      ? "Tiền nhà luôn đủ trước hạn"
      : "Tiền nhà có lúc chưa đủ trước hạn"
    : null;
  const tight =
    s.tightDays === 0
      ? " Không ngày nào tiền bị căng."
      : ` Có ${s.tightDays} ngày tiền căng, Momchi sẽ báo trước.`;

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="sim-result">
      <div className="flex flex-col gap-1">
        <h2 id="sim-result" className="card-title">
          Nếu áp dụng từ tháng trước
        </h2>
        <p className="max-w-[760px] text-base leading-6 text-ink">
          {bills ? `${bills}, ` : ""}
          {s.setAside > 0 ? (
            <>
              {bills ? "bạn" : "Bạn"} để riêng được{" "}
              <Money amount={s.setAside} format="short" className="font-semibold" />
              {where}.
            </>
          ) : (
            <>{bills ? "nhưng" : "Tháng đó"} chưa để riêng được vào Dự phòng.</>
          )}
          {tight}
        </p>
      </div>

      {/* One divided strip: three figures (a divided list on phones). */}
      <dl className="grid divide-y divide-rule rounded-xl bg-raised sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Figure
          label="Tiền nhà & hóa đơn"
          sub={s.hasBills ? (s.billsAlwaysOk ? "Đủ trước mọi hạn trả" : "Có hạn trả bị thiếu") : "Kế hoạch chưa có Quỹ Nhà"}
        >
          {!s.hasBills ? (
            <span className="text-muted">—</span>
          ) : s.billsAlwaysOk ? (
            <span className="inline-flex items-center gap-1.5 text-mint-text">
              <Icon name="check" size={20} />
              Luôn đủ
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-text">
              <Icon name="alert" size={20} />
              Có lúc thiếu
            </span>
          )}
        </Figure>
        <Figure label="Đã để riêng" sub={s.setAsideFunds.length ? joinVi(s.setAsideFunds) : "trong 30 ngày"}>
          {s.setAside > 0 ? (
            <Money amount={s.setAside} format="short" />
          ) : (
            <span className="text-base font-medium text-muted">Chưa có</span>
          )}
        </Figure>
        <Figure
          label="Ngày tiền căng"
          sub={
            s.tightDays === 0
              ? "Không Quỹ nào bị thiếu"
              : `Quỹ thiếu ${s.lowCount} lần · ví âm ${s.shortfallDays} ngày`
          }
        >
          <span className={`tabular ${s.tightDays > 0 ? "text-amber-text" : ""}`}>
            {s.tightDays}
            <span className="ml-1 text-base font-normal text-muted">/ {sim.days.length} ngày</span>
          </span>
        </Figure>
      </dl>

      <DayStrip sim={sim} />

      <p className="text-sm text-muted">
        Tổng cuối kỳ <Money amount={s.planEnd} className="font-medium text-ink" />
        {s.interest > 0 ? (
          <>
            {" "}
            (thêm <Money amount={s.interest} /> lãi Sinh lời)
          </>
        ) : (
          ", như cách chi hiện tại"
        )}
        .
      </p>
    </section>
  );
}

const TONE_CLASS: Record<DayTone, string> = {
  ok: "bg-mint/30",
  low: "bg-amber",
  short: "bg-coral-text",
};

/** 30 ô = 30 ngày: nhìn là thấy ngày nào căng, khỏi đọc. */
function DayStrip({ sim }: { sim: SimulationResult }) {
  const tones = dayTones(sim);
  if (tones.length === 0) return null;
  const has = (t: DayTone) => tones.includes(t);
  return (
    <figure className="flex flex-col gap-2">
      <ol
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${tones.length}, minmax(0, 1fr))` }}
        aria-label="Từng ngày trong kỳ mô phỏng"
      >
        {tones.map((t, i) => (
          <li
            key={sim.days[i]}
            title={`${formatShortDate(sim.days[i])}: ${DAY_LABEL[t]}`}
            aria-label={`${formatShortDate(sim.days[i])}: ${DAY_LABEL[t]}`}
            className={`h-6 rounded-sm ${TONE_CLASS[t]}`}
          />
        ))}
      </ol>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="tabular">{formatShortDate(sim.days[0])}</span>
        <span className="flex flex-1 flex-wrap justify-center gap-x-4 gap-y-1">
          <Swatch tone="ok" />
          {has("low") && <Swatch tone="low" />}
          {has("short") && <Swatch tone="short" />}
        </span>
        <span className="tabular">{formatShortDate(sim.days[sim.days.length - 1])}</span>
      </figcaption>
    </figure>
  );
}

const DAY_LABEL: Record<DayTone, string> = { ok: "êm", low: "Quỹ thiếu", short: "ví âm" };

function Swatch({ tone }: { tone: DayTone }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={`size-2.5 rounded-sm ${TONE_CLASS[tone]}`} />
      {tone === "ok" ? "Ngày êm" : tone === "low" ? "Quỹ thiếu" : "Ví âm"}
    </span>
  );
}

function Figure({ label, sub, children }: { label: string; sub: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-4">
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <p className="mt-0.5 text-xs text-muted sm:hidden">{sub}</p>
      </div>
      <dd className="shrink-0 text-xl font-semibold text-ink sm:text-2xl">{children}</dd>
      <p className="hidden text-xs text-muted sm:block">{sub}</p>
    </div>
  );
}

function BalanceChart({ sim, funds }: { sim: SimulationResult; funds: Fund[] }) {
  const series = useMemo(() => seriesList(sim, funds), [sim, funds]);
  const rows = useMemo(() => chartRows(sim), [sim]);
  const [active, setActive] = useState<string[]>(() => defaultActive(series));
  const shown = series.filter((s) => active.includes(s.id));
  const full = active.length >= MAX_SERIES;

  return (
    <section className="card flex min-w-0 flex-col gap-3 lg:col-span-7">
      {/* Recharts measures tick text in an off-screen span at left:0; keep it out of the page. */}
      <style>{"#recharts_measurement_span{visibility:hidden}"}</style>
      <h2 className="card-title">Số dư từng Quỹ theo ngày</h2>
      <ul className="flex flex-wrap gap-2" aria-label="Chú thích biểu đồ">
        {series.map((s) => {
          const on = active.includes(s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => setActive((a) => toggleSeries(a, s.id))}
                className={`flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-8 ${
                  on ? "border-transparent" : "border-control text-muted"
                }`}
                style={on ? toneStyle(s.tone) : undefined}
              >
                <LegendSwatch s={s} on={on} />
                {s.name.replace(/^Quỹ\s+/, "")}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="h-56 min-h-56 w-full flex-1 sm:h-64" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis
              dataKey="day"
              tickFormatter={formatShortDate}
              tick={{ fontSize: 12, fill: "var(--color-muted)" }}
              axisLine={{ stroke: "var(--color-control)" }}
              tickLine={false}
              minTickGap={32}
            />
            <YAxis
              tickFormatter={(v: number) => formatShortVND(v)}
              tick={{ fontSize: 12, fill: "var(--color-muted)" }}
              axisLine={false}
              tickLine={false}
              tickCount={5}
              width={48}
            />
            <Tooltip
              contentStyle={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-line)",
                borderRadius: 12,
                color: "var(--color-ink)",
                fontSize: 12,
              }}
              labelStyle={{ color: "var(--color-ink)" }}
              labelFormatter={(d: string) => `Ngày ${formatShortDate(d)}`}
              formatter={(v: number, key: string) => [
                formatVND(v),
                series.find((s) => s.id === key)?.name ?? key,
              ]}
            />
            {shown.map((s) => (
              <Line
                key={s.id}
                type="linear"
                dataKey={s.id}
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="text-sm">
        <summary className="btn-text inline-flex min-h-11 cursor-pointer items-center text-sm lg:min-h-9">
          Xem dạng bảng
        </summary>
        <table className="tabular mt-2 w-full text-left text-sm">
          <caption className="sr-only">Số dư đầu kỳ, thấp nhất và cuối kỳ của từng Quỹ</caption>
          <thead>
            <tr className="text-muted">
              <th className="py-1.5 font-normal">Quỹ</th>
              <th className="py-1.5 text-right font-normal">Đầu kỳ</th>
              <th className="py-1.5 text-right font-normal">Thấp nhất</th>
              <th className="py-1.5 text-right font-normal">Cuối kỳ</th>
            </tr>
          </thead>
          <tbody>
            {series.map((s) => {
              const st = seriesStats(sim.balances[s.id] ?? []);
              return (
                <tr key={s.id} className="border-t border-rule text-ink">
                  <th scope="row" className="py-1.5 font-medium">
                    <span className="flex items-center gap-2">
                      <FundMark tone={s.tone} size={24} />
                      {s.name}
                    </span>
                  </th>
                  <td className="py-1.5 text-right">
                    <Money amount={st.start} format="short" />
                  </td>
                  <td className="py-1.5 text-right">
                    <Money amount={st.min} format="short" />
                  </td>
                  <td className="py-1.5 text-right">
                    <Money amount={st.end} format="short" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function LegendSwatch({ s, on }: { s: Series; on: boolean }) {
  return (
    <svg aria-hidden width="16" height="8" className={on ? "" : "opacity-50"}>
      <line
        x1="1"
        y1="4"
        x2="15"
        y2="4"
        stroke={s.color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={s.dashed ? "3 3" : undefined}
      />
    </svg>
  );
}

const CAP = 8;

function EventList({
  sim,
  funds,
  allocations,
}: {
  sim: SimulationResult;
  funds: Fund[];
  allocations?: Record<string, number>;
}) {
  const [showAll, setShowAll] = useState(false);
  const [openSplit, setOpenSplit] = useState<string[]>([]);
  const all = useMemo(() => eventRows(sim, funds, allocations), [sim, funds, allocations]);
  const visible = showAll ? all : notableRows(all, CAP);
  const groups = groupByDate(visible);
  const fundOf = (id: string) => funds.find((f) => f.id === id);
  const nameOf = (id: string) => (id === WALLET_ID ? "Ví MoMo" : (fundOf(id)?.name ?? id));
  const markFor = (r: EventRow) =>
    r.kind === "income" ? (
      <FundMark tone={{ ...toneForId(WALLET_ID), glyph: "coins" }} size={32} />
    ) : r.fundId === WALLET_ID || !fundOf(r.fundId) ? (
      <FundMark tone={{ ...toneForId(WALLET_ID), glyph: EVENT_META[r.kind]?.glyph ?? "wallet" }} size={32} />
    ) : (
      <FundMark fund={fundOf(r.fundId)} size={32} />
    );

  const title = (r: EventRow) => {
    if (r.kind === "income") {
      const n = r.split?.length ?? 0;
      return (
        <>
          Tiền về <Money amount={r.amount} format="short" />
          {r.split ? (n > 0 ? ` · chia vào ${n} Quỹ` : " · chia vào các Quỹ") : ""}
        </>
      );
    }
    if (r.kind === "payment")
      return fundOf(r.fundId)?.type === "bills"
        ? "Trả hóa đơn"
        : `${EVENT_META.payment.label} · ${nameOf(r.fundId)}`;
    if (r.kind === "low_balance")
      return `${nameOf(r.fundId)} không đủ${r.count && r.count > 1 ? ` ${r.count} lần` : ""}`;
    if (r.kind === "shortfall" && r.count && r.count > 1) return `Ví bị âm ${r.count} ngày`;
    if (r.kind === "sweep_leftover")
      return `Cất tiền thừa vào ${nameOf(r.fundId)}${r.count && r.count > 1 ? ` · ${r.count} lần` : ""}`;
    return EVENT_META[r.kind]?.label ?? r.kind;
  };

  const note = (r: EventRow) => {
    if (!r.count || r.count < 2) return r.note;
    const span = `Từ ${formatShortDate(r.date)} đến ${formatShortDate(r.until ?? r.date)}`;
    if (r.kind === "sweep_leftover") return `${span}, cộng lại ${formatShortVND(r.amount)}`;
    return r.kind === "shortfall"
      ? `${span}, thiếu nhiều nhất ${formatShortVND(r.amount)}.`
      : `${span}, thiếu nhiều nhất ${formatShortVND(r.amount)}; ví trả phần còn lại.`;
  };

  return (
    <section className="card flex min-w-0 flex-col gap-3 lg:col-span-5">
      <h2 className="card-title">Chuyện gì đã xảy ra</h2>
      {groups.length === 0 ? (
        <p className="text-sm text-muted">Tháng đó không có sự kiện nào đáng chú ý. Mọi thứ đều êm ru!</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {groups.map((g) => (
            <li key={g.date}>
              <h3 className="tabular text-xs font-medium text-muted">{formatShortDate(g.date)}</h3>
              <ul className="divide-y divide-rule">
                {g.events.map((r) => {
                  const open = openSplit.includes(r.key);
                  const canOpen = (r.split?.length ?? 0) > 0;
                  const body = (
                    <>
                      {markFor(r)}
                      <span className="min-w-0 flex-1 text-left">
                        <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                          <span className="line-clamp-2">{title(r)}</span>
                          {canOpen && (
                            <Icon
                              name="chevron-down"
                              size={16}
                              className={`text-muted ${open ? "rotate-180" : ""}`}
                            />
                          )}
                        </span>
                        <span className={`block text-xs text-muted ${r.count && r.count > 1 ? "" : "truncate"}`}>
                          {note(r)}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <Money
                          amount={r.amount}
                          format="short"
                          signed={r.kind === "income"}
                          className={`text-sm font-semibold ${r.kind === "income" ? "text-mint-text" : "text-ink"}`}
                        />
                        {r.kind === "low_balance" && <StatusBadge status="watch" />}
                        {r.kind === "shortfall" && <StatusBadge status="tight" />}
                      </span>
                    </>
                  );
                  return (
                    <li key={r.key} className="py-1">
                      {canOpen ? (
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() =>
                            setOpenSplit((o) => (open ? o.filter((k) => k !== r.key) : [...o, r.key]))
                          }
                          className="flex min-h-12 w-full items-center gap-3 rounded-xl py-1.5 hover:bg-raised"
                        >
                          {body}
                        </button>
                      ) : (
                        <div className="flex min-h-12 items-center gap-3 py-1.5">{body}</div>
                      )}
                      {open && r.split && (
                        <ul className="well mb-1 ml-11 flex flex-col gap-1.5 py-2.5">
                          {r.split.map((x) => (
                            <li key={x.fundId} className="flex items-center gap-2 text-sm">
                              <span
                                aria-hidden
                                className="size-2 shrink-0 rounded-full"
                                style={{ background: toneLine(toneForId(x.fundId, funds)) }}
                              />
                              <span className="min-w-0 flex-1 truncate text-ink">{nameOf(x.fundId)}</span>
                              <Money amount={x.amount} format="short" className="text-ink" />
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {all.length > visible.length || showAll ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="btn-text mt-auto inline-flex min-h-11 items-center gap-1 self-start text-sm lg:min-h-9"
        >
          {showAll ? "Chỉ xem việc đáng chú ý" : `Xem cả ${all.length} sự kiện`}
          <Icon name="chevron-down" size={16} className={showAll ? "rotate-180" : ""} />
        </button>
      ) : null}
    </section>
  );
}
