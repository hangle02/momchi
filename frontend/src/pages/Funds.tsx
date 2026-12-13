import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { StartOnboarding } from "../components/funds/FundGrid";
import FundMark from "../components/funds/FundMark";
import FundsDonut from "../components/funds/FundsDonut";
import GroupFundCard from "../components/funds/GroupFundCard";
import { FamilyFundRow } from "../components/family/FamilyEntry";
import Icon from "../components/ui/icons";
import MomoFundCard from "../components/funds/MomoFundCard";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { effectiveRules, loadActivity, saveActivity } from "../lib/activity";
import { api } from "../lib/api";
import { cashSummary } from "../lib/cash";
import { coverageMap } from "../lib/coverage";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { sortFundsList } from "../lib/fundCovers";
import type { FundCoverId, FundSortMode } from "../lib/fundCovers";
import { toneForId } from "../lib/fundStyle";
import { fundStatus } from "../lib/types";
import type { Fund, FundStatus, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useUserState } from "../lib/userState";

const SORT_OPTIONS: { id: FundSortMode; label: string }[] = [
  { id: "default", label: "Mặc định" },
  { id: "balance_desc", label: "Số dư cao → thấp" },
  { id: "attention_first", label: "Cần để ý trước" },
];

const NEW_FUND_PRESETS = [
  { label: "Quỹ Du lịch", prompt: "Mình muốn tạo thêm Quỹ Du lịch" },
  { label: "Quỹ Học tập", prompt: "Mình muốn tạo thêm Quỹ Học tập" },
  { label: "Quỹ Mua sắm", prompt: "Mình muốn tạo thêm Quỹ Mua sắm" },
];

/** Danh sách Quỹ (design.md §4 Tab 2): giao diện Quỹ phong cách MoMo + ví đệm + Quỹ nhóm. */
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
  const cash = useAsync(() => api.transactions(user).catch(() => []), [user]);
  const [act, setAct] = useState(() => loadActivity(user));
  const [panel, setPanel] = useState<"manage" | "create" | null>(null);
  const [sortMode, setSortMode] = useState<FundSortMode>("default");
  const [pickerFundId, setPickerFundId] = useState<string | null>(null);

  const rules = useMemo(() => effectiveRules(state.rules, act), [state.rules, act]);
  const coverage = analysis.data
    ? coverageMap({ ...state, rules }, analysis.data, cash.data ?? [])
    : {};
  const total = state.funds.reduce((s, f) => s + f.balance, 0);
  const groups = (state.group_funds ?? []).filter((g) => g.status === "active");

  const statusOf = (f: Fund): FundStatus | null =>
    f.type === "saving" ? "ok" : coverage[f.id] == null ? null : fundStatus(coverage[f.id]);

  const sortedFunds = useMemo(
    () => sortFundsList(state.funds, sortMode, statusOf),
    [state.funds, sortMode, coverage],
  );

  const selectCover = (fundId: string, coverId: FundCoverId) => {
    const cur = loadActivity(user);
    const next = {
      ...cur,
      fundCovers: { ...(cur.fundCovers ?? {}), [fundId]: coverId },
    };
    saveActivity(user, next);
    setAct(next);
  };

  const all = total + Math.max(0, state.wallet_balance);
  const shares = [
    { id: "vi", name: "Ví MoMo", amount: Math.max(0, state.wallet_balance) },
    ...state.funds.map((f) => ({ id: f.id, name: f.name, amount: Math.max(0, f.balance) })),
  ]
    .sort((a, b) => b.amount - a.amount)
    .map((x) => ({ ...x, pct: all > 0 ? Math.round((x.amount / all) * 100) : 0 }));

  return (
    <div className="flex flex-col gap-4">
      <p className="-mt-3 text-sm text-muted">
        {state.funds.length} Quỹ · tổng <Money amount={total} format="short" />
      </p>

      {/* Desktop: 12 cols of the 1120px canvas, gap 16 → list 8 cols + side 4 cols */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <section aria-labelledby="my-funds" className="flex flex-col gap-2.5 lg:col-span-8">
          {/* Header row: "Danh sách quỹ" + pill [Quản lý | Tạo quỹ] */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="my-funds" className="text-base font-bold text-ink sm:text-lg">
              Danh sách quỹ
            </h2>

            <div
              role="group"
              aria-label="Thao tác danh sách quỹ"
              className="inline-flex items-center rounded-full border border-control bg-surface p-0.5 shadow-[0_1px_2px_rgba(43,33,38,0.04)]"
            >
              <button
                type="button"
                aria-expanded={panel === "manage"}
                onClick={() => setPanel((p) => (p === "manage" ? null : "manage"))}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                  panel === "manage" ? "bg-active text-ink" : "text-ink hover:bg-raised"
                }`}
              >
                <Icon name="sliders" size={14} />
                Quản lý
              </button>
              <span aria-hidden className="h-4 w-px bg-line" />
              <button
                type="button"
                aria-expanded={panel === "create"}
                onClick={() => setPanel((p) => (p === "create" ? null : "create"))}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                  panel === "create" ? "bg-active text-ink" : "text-ink hover:bg-raised"
                }`}
              >
                <Icon name="plus-circle" size={14} />
                Tạo quỹ
              </button>
            </div>
          </div>

          {/* Inline Quản lý panel */}
          {panel === "manage" && (
            <div className="card flex flex-col gap-3 !p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">Sắp xếp</p>
                <Link
                  to="/permissions"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text hover:underline"
                >
                  <Icon name="lock" size={12} />
                  Khóa Quỹ & Quyền
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {SORT_OPTIONS.map((opt) => {
                  const active = sortMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSortMode(opt.id)}
                      className={`inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? "border-brand bg-blush-100 text-brand-text"
                          : "border-control bg-surface text-ink hover:bg-raised"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Inline Tạo quỹ panel */}
          {panel === "create" && (
            <div className="card flex flex-col gap-3 !p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-ink">Chọn mẫu hoặc nhờ Momchi tạo Quỹ mới</p>
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  aria-label="Đóng"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised"
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {NEW_FUND_PRESETS.map((preset) => (
                  <Link
                    key={preset.label}
                    to="/chat"
                    state={{ draft: preset.prompt }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-control bg-raised px-3 text-xs font-semibold text-ink hover:border-brand"
                  >
                    <Icon name="plus" size={12} />
                    {preset.label}
                  </Link>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to="/chat"
                  state={{ draft: "Mình muốn tạo thêm một Quỹ mới" }}
                  className="btn btn-primary min-h-9 text-xs"
                >
                  <Icon name="chat" size={14} />
                  Hỏi Momchi
                </Link>
                <Link to="/plan" className="btn btn-secondary min-h-9 text-xs">
                  Kế hoạch Quỹ
                </Link>
              </div>
            </div>
          )}

          {/* Ví MoMo + Tiền mặt xếp 1 hàng 2 cột cho gọn, thấy lưới Quỹ sớm hơn */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1 rounded-[16px] border border-line bg-surface px-3.5 py-2.5 shadow-[0_1px_4px_rgba(43,33,38,0.03)]">
              <div className="flex items-center gap-2">
                <FundMark tone={toneForId("vi")} size={24} />
                <span className="min-w-0 truncate text-xs font-semibold text-muted">Ví MoMo</span>
              </div>
              <Money amount={state.wallet_balance} className="text-base font-bold text-ink" />
            </div>

            <Link
              to="/cash"
              className="flex flex-col gap-1 rounded-[16px] border border-line bg-surface px-3.5 py-2.5 shadow-[0_1px_4px_rgba(43,33,38,0.03)] hover:border-control"
            >
              <div className="flex items-center gap-2">
                <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-mint-soft text-mint-text">
                  <Icon name="cash" size={14} />
                </span>
                <span className="min-w-0 truncate text-xs font-semibold text-muted">Tiền mặt</span>
              </div>
              {cash.data && cashSummary(cash.data).tracked ? (
                cashSummary(cash.data).balance < 0 ? (
                  <span className="text-sm font-semibold text-amber-text">Đếm lại</span>
                ) : (
                  <Money amount={cashSummary(cash.data).balance} className="text-base font-bold text-ink" />
                )
              ) : (
                <span className="text-sm font-semibold text-brand-text">Bắt đầu</span>
              )}
            </Link>
          </div>

          {/* Nhà Mình: tiền các con đang giữ, mở trang gia đình */}
          <FamilyFundRow user={user} />

          {/* Quy tắc: lối vào rõ ràng */}
          <Link
            to="/rules"
            className="flex items-center gap-2.5 rounded-[16px] border border-line bg-surface px-3.5 py-2.5 shadow-[0_1px_4px_rgba(43,33,38,0.03)] hover:border-control"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/10 text-brand-text">
              <Icon name="sliders" size={16} />
            </span>
            <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
              <span className="truncate text-sm font-bold text-ink">Quy tắc tự động</span>
              <span className="shrink-0 text-xs text-muted">{state.rules.length} quy tắc</span>
            </span>
            <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />
          </Link>

          {/* MoMo-style illustrated fund banner cards (compact, 2-column grid on sm+) */}
          <ul className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2">
            {sortedFunds.map((f) => (
              <li key={f.id}>
                <MomoFundCard
                  fund={f}
                  status={statusOf(f)}
                  funds={state.funds}
                  advances={state.advances}
                  today={state.today}
                  customCovers={act.fundCovers}
                  pickerOpen={pickerFundId === f.id}
                  onTogglePicker={() => setPickerFundId((cur) => (cur === f.id ? null : f.id))}
                  onSelectCover={(coverId) => selectCover(f.id, coverId)}
                />
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-4 lg:col-span-4">
          <section aria-labelledby="group-funds" className="card flex flex-col gap-3">
            <h2 id="group-funds" className="card-title">
              Quỹ nhóm đang tham gia
            </h2>
            {groups.length > 0 ? (
              <>
                {groups.map((g) => (
                  <GroupFundCard key={g.id} user={user} group={g} />
                ))}
                <p className="text-xs text-muted">
                  Tiền người thân góp nằm riêng ở đây, rút về ví thì mới thành tiền của bạn.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-muted">
                  Chưa có Quỹ nhóm. Tạo Quỹ nhóm tạm ở Cần tiền gấp khi cần người thân góp.
                </p>
                <Link to="/rescue" className="btn btn-secondary self-start">
                  <Icon name="siren" size={16} />
                  Cần tiền gấp
                </Link>
              </>
            )}
          </section>

          <section aria-labelledby="funds-share" className="card flex flex-col gap-3">
            <h2 id="funds-share" className="card-title">
              Tiền đang nằm ở đâu
            </h2>
            <FundsDonut
              shares={shares}
              total={total + Math.max(0, state.wallet_balance)}
              funds={state.funds}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
