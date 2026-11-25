import { useMemo } from "react";
import { StartOnboarding } from "../components/FundGrid";
import FundMark from "../components/FundMark";
import Icon from "../components/icons";
import Money from "../components/Money";
import { ErrorState, SkeletonCards } from "../components/States";
import StatusBadge from "../components/StatusBadge";
import { effectiveRules, loadActivity } from "../lib/activity";
import { api } from "../lib/api";
import { coverageMap } from "../lib/coverage";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { toneForId } from "../lib/fundStyle";
import { walletFloatTarget } from "../lib/payments";
import { mainRuleFor, ruleText } from "../lib/ruleSentence";
import { fundStatus } from "../lib/types";
import type { Fund, FundStatus, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useUserState } from "../lib/userState";
import { Link } from "react-router-dom";

/** Danh sách Quỹ (design.md §4 Tab 2): Quỹ MoMo thật + ví + Quỹ nhóm đang tham gia. */
export default function Funds() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={4} label="Momchi đang mở các Quỹ…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!state.plan_approved || state.funds.length === 0) return <StartOnboarding />;
  return <FundList user={user} state={state} />;
}

function FundList({ user, state }: { user: string; state: UserState }) {
  const analysis = useAsync(() => api.analysis(user).catch(() => null), [user]);
  const rules = useMemo(() => effectiveRules(state.rules, loadActivity(user)), [state.rules, user]);
  const coverage = analysis.data ? coverageMap({ ...state, rules }, analysis.data) : {};
  const float = walletFloatTarget(rules);
  const total = state.funds.reduce((s, f) => s + f.balance, 0);
  const statusOf = (f: Fund): FundStatus | null =>
    f.type === "saving" ? "ok" : coverage[f.id] == null ? null : fundStatus(coverage[f.id]);
  const tight = state.funds.filter((f) => {
    const st = statusOf(f);
    return st === "tight" || st === "watch";
  }).length;

  const all = total + Math.max(0, state.wallet_balance);
  const shares = [
    { id: "vi", name: "Ví MoMo", amount: Math.max(0, state.wallet_balance) },
    ...state.funds.map((f) => ({ id: f.id, name: f.name, amount: Math.max(0, f.balance) })),
  ]
    .sort((a, b) => b.amount - a.amount)
    .map((x) => ({ ...x, pct: all > 0 ? Math.round((x.amount / all) * 100) : 0 }));

  return (
    <>
      <p className="-mt-3 text-sm text-muted">
        {state.funds.length} Quỹ · tổng <Money amount={total} format="short" />
        {analysis.data && (tight > 0 ? ` · ${tight} Quỹ cần để ý` : " · các Quỹ đều ổn")}
      </p>
      {/* Desktop: 12 cols of the 1120px canvas, gap 16 → list 8 cols (741px) + side 4 cols (363px). */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <section aria-labelledby="my-funds" className="card flex flex-col gap-1 lg:col-span-8">
          <h2 id="my-funds" className="card-title">
            Quỹ của bạn ({state.funds.length})
          </h2>
          <ul className="-mx-2 flex flex-col">
            <li className="flex min-h-16 items-center gap-3 border-b border-rule px-2 py-3">
              <FundMark tone={toneForId("vi")} size={40} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold leading-5 text-ink">Ví MoMo</span>
                <span className="truncate text-sm leading-5 text-muted">
                  {float > 0 ? (
                    <>
                      Ví đệm <Money amount={float} format="short" /> cho Grab, Shopee… tự trừ
                    </>
                  ) : (
                    "Chưa đặt ví đệm"
                  )}
                </span>
              </span>
              <Money amount={state.wallet_balance} className="text-base font-semibold text-ink" />
            </li>
            {state.funds.map((f) => {
              const rule = mainRuleFor(f.id, rules);
              const st = statusOf(f);
              return (
                <li key={f.id} className="border-b border-rule last:border-b-0">
                  <Link
                    to={`/funds/${encodeURIComponent(f.id)}`}
                    className="flex min-h-16 items-center gap-3 rounded-xl px-2 py-3 hover:bg-raised"
                  >
                    <FundMark fund={f} size={40} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-1.5 truncate text-sm font-semibold leading-5 text-ink">
                        {f.name}
                        {f.ai_locked && <Icon name="lock" size={12} className="shrink-0 text-muted" />}
                      </span>
                      <span className="truncate text-sm leading-5 text-muted">
                        {rule
                          ? ruleText(rule, { funds: state.funds, advances: state.advances, today: state.today })
                          : "Chưa có quy tắc riêng"}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <Money amount={f.balance} className="text-base font-semibold text-ink" />
                      {st && <StatusBadge status={st} />}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="flex flex-col gap-4 lg:col-span-4">
          <section aria-labelledby="group-funds" className="card flex flex-col gap-3">
            <h2 id="group-funds" className="card-title">
              Quỹ nhóm đang tham gia
            </h2>
            <p className="text-sm text-muted">
              Chưa có Quỹ nhóm nào. Khi cần tiền gấp, Momchi có thể giúp bạn tạo Quỹ nhóm tạm để gia
              đình, bạn bè cùng góp. Quỹ tự đóng khi đủ tiền.
            </p>
            <Link to="/rescue" className="btn btn-secondary self-start">
              <Icon name="lifebuoy" size={16} />
              Xem Cần tiền gấp
            </Link>
          </section>
          <section aria-labelledby="funds-share" className="card flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="funds-share" className="card-title">
                Tiền đang nằm ở đâu
              </h2>
              <Money amount={total + Math.max(0, state.wallet_balance)} format="short" className="text-sm text-muted" />
            </div>
            <ul className="flex flex-col gap-2.5">
              {shares.map((x, i) => (
                <li key={x.id} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate text-ink">{x.name}</span>
                    <span className="tabular shrink-0 text-muted">
                      {x.pct}%
                    </span>
                  </div>
                  <span aria-hidden className="h-0.5 rounded-full bg-active">
                    <span
                      className={`block h-full rounded-full ${i === 0 ? "bg-ink" : "bg-control"}`}
                      style={{ width: `${(x.amount / (shares[0]?.amount || 1)) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-5 text-muted">
              Mỗi Quỹ là một Quỹ MoMo thật: có số dư riêng, QR nhận tiền, dùng làm nguồn thanh toán.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
