// Màn "Kế hoạch Quỹ": màn onboarding duy nhất. Momchi đề xuất Quỹ, một câu kết quả chạy thử tháng
// trước, thẻ Quỹ gọn (mở "Sửa" để chỉnh quy tắc / đổi tên / xóa), và duyệt một chạm "Dùng kế hoạch này".
// Chi tiết vẫn mở được: /insights (Momchi đọc được gì), /simulate (mô phỏng 30 ngày + chọn mức tự động).
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import FundCard from "../components/funds/FundCard";
import RestartConfirm from "../components/layout/RestartConfirm";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import Money from "../components/ui/Money";
import {
  ApproveFailureNote,
  PrimaryButton,
  Section,
  StepHeader,
  StickyAction,
} from "../components/onboarding/Onboarding";
import RuleFieldEditor from "../components/rules/RuleFieldEditor";
import RuleSentence from "../components/rules/RuleSentence";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { clearActivity } from "../lib/activity";
import { api } from "../lib/api";
import { isRealUser } from "../lib/auth";
import { approveFailure, friendlyError } from "../lib/errors";
import type { ApproveFailure } from "../lib/errors";
import { clearApproved, oneTapApproval, simLineParts } from "../lib/onboarding";
import { goalInputFor, REGEN_IDLE, regenDone, regenFail, regenStart, retryGoal } from "../lib/planRegen";
import type { RegenState } from "../lib/planRegen";
import { getCurrentUser } from "../lib/format";
import {
  canRemoveFund,
  clearDraft,
  generalRules,
  incomeSplit,
  loadDraft,
  MAX_FUND_NAME,
  fillAmount,
  monthlyAmount,
  newDraft,
  removalImpact,
  removeFund,
  renameFund,
  replaceRule,
  rulesForFund,
  saveDraft,
  unallocatedShare,
} from "../lib/planDraft";
import type { PlanDraft } from "../lib/planDraft";
import { RESTART_FAILED, restartAccount } from "../lib/restart";
import { categoryLabel } from "../lib/categories";
import { cardLine, confirmLine, saveConfirm, splitPreviewLoader, summaryLine } from "../lib/splitPreview";
import type { SplitPreviewStatus } from "../lib/splitPreview";
import type { Fund, FundPlanItem, Plan, Rule, SimulationResult } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { setUserState } from "../lib/userState";

interface Loaded {
  draft: PlanDraft;
  today?: string;
  /** Kế hoạch đã duyệt (đã có Quỹ): /plan chỉ để xem, không còn nút "Dùng kế hoạch này". */
  approved: boolean;
  /** Tiền đang có trong ví (null = chưa biết). 0 thì không xem trước chia tiền, khỏi giữ chỗ rồi co lại. */
  wallet: number | null;
}

async function loadPlan(user: string): Promise<Loaded> {
  const [draft, state] = await Promise.all([
    loadDraft(user) ?? api.plan(user).then((p) => newDraft(p)),
    api.state(user).catch(() => null),
  ]);
  return {
    draft,
    today: state?.today,
    approved: state?.plan_approved ?? false,
    wallet: state ? state.wallet_balance : null,
  };
}

export default function PlanPage() {
  const user = getCurrentUser() ?? "";
  const { data, error, loading, reload } = useAsync(() => loadPlan(user), [user]);

  if (loading) return <SkeletonCards count={4} label="Momchi đang soạn kế hoạch Quỹ…" />;
  if (error || !data) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  return (
    <PlanEditor user={user} initial={data.draft} today={data.today} approved={data.approved} wallet={data.wallet} />
  );
}

type RuleEdit = { index: number; field: string } | null;

/** Xem trước tiền trong ví chia vào Quỹ nào khi duyệt (POST /plan/split-preview), xem splitPreviewLoader. */
function useSplitPreview(user: string, plan: Plan, planKey: string, enabled: boolean): SplitPreviewStatus {
  const [status, setStatus] = useState<SplitPreviewStatus>({ preview: null, loading: enabled });
  const loader = useMemo(() => splitPreviewLoader((p) => api.splitPreview(user, p), setStatus), [user]);
  useEffect(() => {
    loader.request(enabled ? plan : null);
    return loader.cancel;
    // planKey thay cho plan: chỉ tải lại khi nội dung kế hoạch đổi.
  }, [loader, planKey, enabled]);
  return status;
}

/** Chạy thử kế hoạch trên tháng trước. null = chưa có gì để chạy thử (không Quỹ / không ngày nào). */
async function dryRun(user: string, plan: Plan): Promise<SimulationResult | null> {
  if (plan.funds.length === 0) return null;
  return api.simulate(user, { plan });
}

function PlanEditor({
  user,
  initial,
  today,
  approved,
  wallet,
}: {
  user: string;
  initial: PlanDraft;
  today?: string;
  approved: boolean;
  wallet: number | null;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<PlanDraft>(initial);
  const [ruleEdit, setRuleEdit] = useState<RuleEdit>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [openWhy, setOpenWhy] = useState<string[]>([]);
  const [openCards, setOpenCards] = useState<string[]>([]);
  const [goal, setGoal] = useState(initial.goal ?? "");
  const [goalOpen, setGoalOpen] = useState(false);
  const [generalOpen, setGeneralOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [regen, setRegen] = useState<RegenState>(REGEN_IDLE);
  const [approving, setApproving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [failure, setFailure] = useState<ApproveFailure | null>(null);
  const [askRestart, setAskRestart] = useState(false);
  const [restartBusy, setRestartBusy] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  // Lỗi duyệt hiện dưới tiêu đề; trên điện thoại nút chính ở đáy nên đưa lỗi vào tầm mắt.
  const failureRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!failure) return;
    const el = failureRef.current;
    el?.scrollIntoView?.({ block: "nearest" });
    el?.focus?.({ preventScroll: true });
  }, [failure]);

  const plan = draft.plan;
  const funds = plan.funds.map((f) => f.fund);
  const planKey = JSON.stringify(plan);
  const sim = useAsync(() => dryRun(user, plan), [user, planKey]);
  const real = isRealUser(user);
  const split = useSplitPreview(user, plan, planKey, !approved && wallet !== 0);
  const splitPending = split.loading && !split.preview;

  const update = (next: PlanDraft) => {
    setDraft(next);
    saveDraft(user, next);
  };
  const editPlan = (p: Plan) => update({ ...draft, plan: p, edited: true });

  /** `quiet`: sau khi đặt lại demo, không hiện câu "Đã về kế hoạch gốc" (không mở form mục tiêu). */
  const regenerate = async (g: string | null, quiet = false) => {
    setRegen(regenStart(g));
    try {
      const p = await api.plan(user, { goal: g });
      update(newDraft(p, g));
      setGoal(goalInputFor(g));
      setRuleEdit(null);
      setRenaming(null);
      setConfirmRemove(null);
      setRegen(quiet ? REGEN_IDLE : regenDone(g));
    } catch (e) {
      setRegen((prev) => regenFail(prev, e));
    }
  };

  const submitGoal = (e: FormEvent) => {
    e.preventDefault();
    const g = goal.trim();
    if (g) void regenerate(g);
  };

  const saveRule = (index: number, rule: Rule) => {
    editPlan(replaceRule(plan, index, rule));
    setRuleEdit(null);
  };

  const ruleBlock = ({ rule, index }: { rule: Rule; index: number }) => {
    const active = ruleEdit?.index === index ? ruleEdit : null;
    const fid = active?.field.startsWith("allocations.") ? active.field.slice("allocations.".length) : null;
    return (
      <div key={index} className="flex flex-col gap-2">
        <RuleSentence
          rule={rule}
          funds={funds}
          today={today}
          onEdit={(field) => setRuleEdit({ index, field })}
        />
        {active && (
          <RuleFieldEditor
            key={active.field}
            rule={rule}
            field={active.field}
            fundName={fid ? funds.find((f) => f.id === fid)?.name : undefined}
            onSave={(r) => saveRule(index, r)}
            onCancel={() => setRuleEdit(null)}
          />
        )}
      </div>
    );
  };

  const general = generalRules(plan);
  const pairOrder = desktopOrder(plan);
  const leftover = unallocatedShare(plan);

  const canSimulate = plan.funds.length > 0 && !regen.busy;
  const simulate = () => {
    saveDraft(user, draft);
    navigate("/simulate");
  };

  // Duyệt một chạm: như ApproveStep ở /simulate với mức mặc định "Hỏi trước" và bật trừ đúng Quỹ.
  const approve = async () => {
    setApproving(true);
    setFailure(null);
    try {
      const state = await api.approvePlan(user, oneTapApproval(plan));
      setUserState(user, state); // header + /home thấy ngay các Quỹ vừa tạo
      saveConfirm(user, confirmLine(null, state)); // Tổng quan nói một lần tiền đã đi đâu
      clearDraft(user);
      navigate("/home");
    } catch (e) {
      setApproving(false);
      const f = approveFailure(e, { real });
      // Câu chung của approveFailure nhắc nút "Duyệt kế hoạch" (ở /simulate); ở đây nói trung tính.
      setFailure(f.kind === "other" ? { ...f, message: "Momchi chưa lưu được kế hoạch. Bạn thử lại giúp Momchi nha." } : f);
    }
  };

  // 409 ở bản demo: đặt lại rồi xin Momchi kế hoạch mới ngay tại màn này.
  const resetDemo = async () => {
    setResetting(true);
    setFailure(null);
    try {
      setUserState(user, await api.reset(user));
      clearActivity(user);
      clearDraft(user);
      clearApproved(user);
      setOpenCards([]);
      setOpenWhy([]);
      setGoalOpen(false);
      setGeneralOpen(false);
      setSummaryOpen(false);
      await regenerate(null, true);
      setResetting(false);
    } catch {
      setResetting(false);
      setFailure({
        kind: "other",
        message: "Momchi chưa đặt lại được demo. Bạn thử lại giúp Momchi nha.",
      });
    }
  };

  // Tài khoản thật: "Bắt đầu lại" xóa sổ thật nên phải xác nhận 2 bước, rồi về /start.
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

  const canApprove = canSimulate && !approving && !resetting;
  const approveLabel = approving ? "Đang tạo Quỹ…" : "Dùng kế hoạch này";
  const askNote = (
    <p className="text-xs text-muted">Momchi sẽ hỏi bạn trước khi làm. Đổi được trong Quyền của Momchi.</p>
  );
  // Bước xác nhận "Bắt đầu lại" có nút hồng riêng: lúc đó ẩn nút chính để màn chỉ có một nút hồng.
  const showPrimary = !approved && !(real && askRestart);
  // Lỗi duyệt (và bước xác nhận "Bắt đầu lại") vẽ một lần, ngay dưới hàng tiêu đề, ở mọi bề rộng.
  const failureNote = (failure || (real && askRestart) || resetting) && (
    <div ref={failureRef} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      {resetting && (
        <p role="status" className="text-sm text-muted">
          Momchi đang đặt lại demo…
        </p>
      )}
      {failure && (
        <ApproveFailureNote
          failure={failure}
          busy={approving || resetting}
          onGoHome={() => navigate("/home")}
          onReset={() => (real ? setAskRestart(true) : void resetDemo())}
          resetLabel={real ? "Bắt đầu lại" : "Đặt lại demo"}
        />
      )}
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

  // Form mục tiêu tự mở khi đang tính lại / có kết quả / đang gõ; lúc đó không thu lại được.
  const goalForced =
    (regen.busy && !resetting) || regen.note != null || regen.error != null || goal.trim() !== "";
  const goalShown = goalOpen || goalForced;

  return (
    <div className="flex flex-col gap-4">
      <StepHeader
        start={
          <h2 className="text-xl font-semibold text-ink">
            {approved ? (
              "Kế hoạch Quỹ của bạn"
            ) : plan.funds.length > 0 ? (
              <>
                Momchi đề xuất <span className="tabular">{plan.funds.length}</span> Quỹ cho bạn
              </>
            ) : (
              "Kế hoạch Quỹ của bạn"
            )}
          </h2>
        }
        action={
          showPrimary && (
            <div className="flex flex-col items-end gap-1">
              <PrimaryButton disabled={!canApprove} onClick={() => void approve()}>
                {approveLabel}
              </PrimaryButton>
              {askNote}
            </div>
          )
        }
      />

      {approved && (
        <div role="note" className="well flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-ink">Bạn đã dùng kế hoạch rồi, các Quỹ đang chạy. Đây là bản Momchi đề xuất lại để bạn xem.</p>
          <Link to="/home" className="btn-text inline-flex min-h-11 shrink-0 items-center gap-1 self-start text-sm lg:min-h-9">
            Về Tổng quan
            <Icon name="chevron-right" size={16} />
          </Link>
        </div>
      )}

      {failureNote}

      {plan.funds.length > 0 && plan.funds.every((i) => i.fund.interest_on) && (
        <p className="flex items-center gap-1.5 text-sm text-mint-text">
          <Icon name="sprout" size={16} />
          Mọi Quỹ đều bật Sinh lời: tiền nằm ở Quỹ nào cũng có lãi.
        </p>
      )}

      {/* Lead: Momchi's summary (2 lines, "Đọc thêm") + one result line from the dry run. */}
      <section className="card flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <MomchiMark size={24} className="mt-0.5" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="sr-only">Momchi nói:</p>
            <p
              id="plan-summary"
              className={`text-sm leading-6 text-ink ${summaryOpen ? "" : "line-clamp-2"}`}
            >
              {plan.summary}
            </p>
            <div className="flex flex-wrap items-center gap-x-4">
              <button
                type="button"
                aria-expanded={summaryOpen}
                aria-controls="plan-summary"
                onClick={() => setSummaryOpen((v) => !v)}
                className="btn-text inline-flex min-h-11 items-center gap-1 text-sm lg:min-h-9"
              >
                {summaryOpen ? "Thu gọn" : "Đọc thêm"}
                <Icon name="chevron-down" size={16} className={summaryOpen ? "rotate-180" : ""} />
              </button>
              <Link to="/insights" className="btn-text inline-flex min-h-11 items-center text-sm lg:min-h-9">
                Xem Momchi đọc được gì
              </Link>
            </div>
          </div>
        </div>
        <SimLine
          loading={sim.loading}
          result={sim.error ? null : sim.data}
          funds={funds}
          onOpen={canSimulate ? simulate : undefined}
        />
        {!approved && <SplitSummary pending={splitPending} stale={split.loading} line={summaryLine(split.preview)} />}
      </section>

      {plan.funds.length === 0 ? (
        <EmptyState
          icon="funds"
          title="Kế hoạch chưa có Quỹ nào"
          message="Bạn đã bỏ hết các Quỹ. Về kế hoạch gốc để Momchi đề xuất lại nha."
          action={
            <button type="button" onClick={() => void regenerate(null)} className="btn btn-secondary">
              Về kế hoạch gốc
            </button>
          }
        />
      ) : (
        // 2 × 552 + 16 = 1120 on desktop; one column below 1024 (plan order). On desktop the
        // cards are paired by how much they hold so the two cards of a row end on one edge.
        <ul className="grid gap-4 lg:grid-cols-2">
          {plan.funds.map((item) => (
            <li
              key={item.fund.id}
              className="flex min-w-0 lg:order-(--o)"
              style={{ "--o": pairOrder.get(item.fund.id) ?? 0 } as CSSProperties}
            >
              <PlanFundCard
                item={item}
                plan={plan}
                open={openCards.includes(item.fund.id)}
                kept={draft.kept.includes(item.fund.id)}
                whyOpen={openWhy.includes(item.fund.id)}
                renaming={renaming === item.fund.id}
                confirmingRemove={confirmRemove === item.fund.id}
                removable={canRemoveFund(item.fund, plan)}
                impact={removalImpact(plan, item.fund.id)}
                splitLine={cardLine(item.fund.id, split.preview)}
                splitPending={!approved && splitPending}
                rules={rulesForFund(plan, item.fund.id).map(ruleBlock)}
                onToggleOpen={() => setOpenCards((o) => toggle(o, item.fund.id))}
                onToggleWhy={() => setOpenWhy((o) => toggle(o, item.fund.id))}
                onKeep={() =>
                  update({
                    ...draft,
                    kept: draft.kept.includes(item.fund.id)
                      ? draft.kept.filter((x) => x !== item.fund.id)
                      : [...draft.kept, item.fund.id],
                  })
                }
                onRename={() => {
                  setRenaming(item.fund.id);
                  setConfirmRemove(null);
                }}
                onRenameSave={(name) => {
                  const res = renameFund(plan, item.fund.id, name);
                  if ("error" in res) return res.error;
                  editPlan(res);
                  setRenaming(null);
                  return null;
                }}
                onRenameCancel={() => setRenaming(null)}
                onRemove={() => {
                  setConfirmRemove(item.fund.id);
                  setRenaming(null);
                }}
                onRemoveConfirm={() => {
                  setRuleEdit(null);
                  setConfirmRemove(null);
                  update({
                    ...draft,
                    plan: removeFund(plan, item.fund.id),
                    kept: draft.kept.filter((x) => x !== item.fund.id),
                    edited: true,
                  });
                }}
                onRemoveCancel={() => setConfirmRemove(null)}
              />
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        aria-expanded={goalShown}
        aria-controls="plan-goal-form"
        disabled={goalForced}
        onClick={() => setGoalOpen((v) => !v)}
        className="btn-text inline-flex min-h-11 items-center gap-1.5 self-start text-sm"
      >
        <Icon name="flag" size={16} />
        {goalShown ? "Ẩn mục tiêu" : "Thêm mục tiêu"}
      </button>
      {goalShown && (
        <form id="plan-goal-form" onSubmit={submitGoal} className="card flex flex-col gap-2">
          <label htmlFor="plan-goal" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Icon name="flag" size={16} className="text-muted" />
            Bạn có mục tiêu nào không?
          </label>
          <div className="flex gap-2">
            <input
              id="plan-goal"
              value={goal}
              maxLength={120}
              autoFocus={goalOpen}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Mình muốn để dành đi Đà Lạt"
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-control bg-surface px-3 text-base text-ink placeholder:text-faint sm:text-sm lg:min-h-10"
            />
            <button
              type="submit"
              disabled={regen.busy || !goal.trim()}
              className="btn btn-secondary min-h-11 shrink-0 lg:min-h-10"
            >
              {regen.busy ? "Đang tính…" : "Gửi"}
            </button>
          </div>
          {regen.busy && (
            <p role="status" className="text-xs text-muted">
              Momchi đang tính lại kế hoạch…
            </p>
          )}
          {regen.note && (
            <p role="status" className="flex items-start gap-1.5 text-xs font-medium text-mint-text">
              <Icon name="check" size={12} className="mt-0.5" />
              {regen.note}
            </p>
          )}
        </form>
      )}

      {regen.error != null && (
        <ErrorState
          {...friendlyError(regen.error)}
          title="Momchi chưa tính lại được kế hoạch"
          onRetry={() => void regenerate(retryGoal(regen))}
        />
      )}

      {general.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={generalOpen}
            aria-controls="plan-general"
            onClick={() => setGeneralOpen((v) => !v)}
            className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm"
          >
            {generalOpen ? "Ẩn quy tắc chung" : "Xem quy tắc chung"}
            <Icon name="chevron-down" size={16} className={generalOpen ? "rotate-180" : ""} />
          </button>
          <div id="plan-general" hidden={!generalOpen}>
            {generalOpen && (
              <Section title="Quy tắc chung">
                <div className="flex flex-col gap-2">{general.map(ruleBlock)}</div>
                {incomeSplit(plan) && leftover > 0 && (
                  <p className="text-xs text-muted">Còn {Math.round(leftover * 100)}% ở lại ví.</p>
                )}
              </Section>
            )}
          </div>
        </div>
      )}

      {draft.edited && (
        <button
          type="button"
          onClick={() => void regenerate(null)}
          disabled={regen.busy}
          className="btn-text inline-flex min-h-11 items-center gap-1.5 self-start text-sm"
        >
          <Icon name="refresh" size={16} />
          Về kế hoạch gốc của Momchi
        </button>
      )}

      {showPrimary && (
        <StickyAction>
          <div className="flex flex-col gap-2">
            <PrimaryButton disabled={!canApprove} onClick={() => void approve()} className="w-full">
              {approveLabel}
            </PrimaryButton>
            <div className="text-center">{askNote}</div>
          </div>
        </StickyAction>
      )}
    </div>
  );
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/** Một câu kết quả chạy thử tháng trước, dùng đúng các con số của ResultCard ở /simulate. Quy tắc chỉ
 *  chuyển tiền giữa các Quỹ nên không bao giờ nói "dư thêm": chỉ nói tiền nhà đủ không, để riêng được
 *  bao nhiêu, mấy ngày căng. */
function SimLine({
  loading,
  result,
  funds,
  onOpen,
}: {
  loading: boolean;
  result: SimulationResult | null;
  funds: Fund[];
  onOpen?: () => void;
}) {
  if (loading)
    return (
      <div className="border-t border-rule pt-3" aria-busy="true">
        <span className="sr-only">Momchi đang chạy thử kế hoạch…</span>
        <div aria-hidden className="h-4 w-3/4 rounded bg-raised" />
      </div>
    );
  const line = simLineParts(result, funds);
  if (!line) return null;
  const aside =
    line.setAside > 0 ? (
      <>
        để riêng được <Money amount={line.setAside} format="short" className="font-semibold" />
      </>
    ) : (
      "chưa để riêng được vào Dự phòng"
    );
  return (
    <div className="flex flex-col gap-1 border-t border-rule pt-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <p className="text-sm leading-6 text-ink">
        Tháng trước mà dùng kế hoạch này: {line.bills && `${line.bills} ${line.joiner} `}
        {aside}.{line.tightDays > 0 && ` Có ${line.tightDays} ngày tiền căng, Momchi sẽ báo trước.`}
      </p>
      {onOpen && (
        <button
          type="button"
          onClick={onOpen}
          className="btn-text inline-flex min-h-11 shrink-0 items-center gap-1 self-start text-sm lg:min-h-9"
        >
          Xem mô phỏng 30 ngày
          <Icon name="chevron-right" size={16} />
        </button>
      )}
    </div>
  );
}

/** "Bạn đang có 12tr. Duyệt xong, Momchi chuyển 11,8tr vào 5 Quỹ, để 202k trong ví." */
function SplitSummary({ pending, stale, line }: { pending: boolean; stale: boolean; line: string | null }) {
  if (pending)
    return (
      <div className="border-t border-rule pt-3" aria-busy="true">
        <span className="sr-only">Momchi đang tính tiền trong ví sẽ chia thế nào…</span>
        <div aria-hidden className="h-4 w-2/3 rounded bg-raised" />
      </div>
    );
  if (!line) return null;
  return (
    // Đang tính lại sau khi sửa: giữ câu cũ nguyên vẹn nhưng làm mờ, để số không lệch nhau.
    <p
      aria-busy={stale || undefined}
      className={`flex items-start gap-1.5 border-t border-rule pt-3 text-sm leading-6 text-ink transition-opacity ${stale ? "opacity-50" : ""}`}
    >
      <Icon name="funds" size={16} className="mt-1 shrink-0 text-muted" />
      {line}
    </p>
  );
}

interface PlanFundCardProps {
  item: FundPlanItem;
  /** "Chuyển ngay 2,8tr" / lý do / "Góp từ lần có tiền về" (xem trước lúc duyệt); null = không hiện. */
  splitLine: string | null;
  /** Lần xem trước đầu tiên đang tải: giữ chỗ để thẻ không nhảy. */
  splitPending: boolean;
  plan: Plan;
  /** Thẻ đang mở phần "Sửa" (mặc định gọn: tên, số tiền, một dòng lý do). */
  open: boolean;
  kept: boolean;
  whyOpen: boolean;
  renaming: boolean;
  confirmingRemove: boolean;
  removable: boolean;
  impact: { categories: string[]; floatMovesTo: Fund | null };
  rules: ReactNode[];
  onToggleOpen: () => void;
  onToggleWhy: () => void;
  onKeep: () => void;
  onRename: () => void;
  /** Trả câu lỗi hoặc null nếu đã lưu. */
  onRenameSave: (name: string) => string | null;
  onRenameCancel: () => void;
  onRemove: () => void;
  onRemoveConfirm: () => void;
  onRemoveCancel: () => void;
}

/** Desktop order of the fund cards: sort by how much each card holds (its rule sentences), pair
 *  neighbours, and keep the pairs in plan order of their first fund. */
function desktopOrder(plan: Plan): Map<string, number> {
  const weight = (id: string) =>
    rulesForFund(plan, id).reduce((n, { rule }) => n + 1 + JSON.stringify(rule).length / 400, 0);
  const ids = plan.funds.map((f) => f.fund.id);
  const sorted = [...ids].sort((a, b) => weight(b) - weight(a) || ids.indexOf(a) - ids.indexOf(b));
  const pairs: string[][] = [];
  for (let i = 0; i < sorted.length; i += 2) pairs.push(sorted.slice(i, i + 2));
  pairs.sort((a, b) => Math.min(...a.map((x) => ids.indexOf(x))) - Math.min(...b.map((x) => ids.indexOf(x))));
  const out = new Map<string, number>();
  pairs.flat().forEach((id, i) => out.set(id, i));
  return out;
}

function amountLine(plan: Plan, fund: Fund) {
  const monthly = monthlyAmount(plan, fund.id);
  const share = incomeSplit(plan)?.allocations[fund.id];
  const fill = fillAmount(plan, fund.id);
  if (fill != null && !share) {
    // Quỹ hóa đơn: không chia %, mỗi khoản tiền về chỉ bù cho đủ một tháng tiền nhà + hóa đơn.
    return (
      <p className="flex flex-wrap items-baseline gap-x-1.5 text-ink">
        <span className="text-xl font-semibold">
          ~<Money amount={fill} format="short" />
        </span>
        <span className="text-sm text-muted">/tháng · bù cho đủ mỗi lần tiền về</span>
      </p>
    );
  }
  if (monthly != null && share != null) {
    return (
      <p className="flex flex-wrap items-baseline gap-x-1.5 text-ink">
        <span className="text-xl font-semibold">
          ~<Money amount={monthly} format="short" />
        </span>
        <span className="text-sm text-muted">
          {/* % của cả thu nhập (tỉ lệ chia tính trên phần còn lại sau khi bù Quỹ Nhà). */}
          /tháng · khoảng{" "}
          <span className="tabular">
            {Math.max(1, Math.round((monthly / plan.expected_monthly_income) * 100))}%
          </span>{" "}
          thu nhập
        </span>
      </p>
    );
  }
  if (fund.target) {
    return (
      <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm text-muted">
        Mục tiêu <Money amount={fund.target} format="short" className="text-xl font-semibold text-ink" />
      </p>
    );
  }
  return <p className="text-sm text-muted">Chưa có khoản chia hằng tháng</p>;
}

const action =
  "btn-text inline-flex min-h-11 items-center gap-1 px-2 text-sm disabled:cursor-not-allowed disabled:text-faint disabled:no-underline lg:min-h-9";

function PlanFundCard(p: PlanFundCardProps) {
  const { fund, reason } = p.item;
  const whyId = `why-${fund.id}`;
  const removable = p.removable;
  const blockedNote = !removable
    ? fund.type === "buffer"
      ? "Kế hoạch luôn giữ Quỹ Dự phòng."
      : "Cần ít nhất một Quỹ chi tiêu."
    : null;

  const detailId = `fund-detail-${fund.id}`;

  return (
    <FundCard fund={fund} amountLabel={amountLine(p.plan, fund)}>
      {!p.open && p.splitPending && <div aria-hidden className="h-4 w-1/3 rounded bg-raised" />}
      {!p.open && !p.splitPending && p.splitLine && (
        <p className="text-xs font-medium text-muted">{p.splitLine}</p>
      )}
      {!p.open && <p className="line-clamp-2 text-sm leading-6 text-muted">{reason}</p>}

      <div id={detailId} hidden={!p.open} className={p.open ? "flex flex-col gap-3" : undefined}>
        {p.open && (
          <>
            {p.rules.length > 0 && <div className="flex flex-col gap-1">{p.rules}</div>}

            {/* Mọi Quỹ đều bật Sinh lời (nói một lần ở đầu màn); thẻ chỉ báo khi Quỹ này đã tắt. */}
            {!fund.interest_on && <p className="text-xs text-muted">Quỹ này đã tắt Sinh lời.</p>}

            <p id={whyId} className={`text-sm leading-6 text-muted ${p.whyOpen ? "" : "line-clamp-2"}`}>
              {reason}
            </p>

            {p.renaming && (
              <RenameForm
                fundId={fund.id}
                initialName={fund.name}
                onSave={p.onRenameSave}
                onCancel={p.onRenameCancel}
              />
            )}

            {p.confirmingRemove && (
              <div role="alert" className="well flex flex-col gap-2">
                <p className="text-sm text-ink">
                  Bỏ <strong>{fund.name}</strong> khỏi kế hoạch? Các quy tắc của Quỹ này cũng bỏ theo, phần
                  chia vào Quỹ sẽ ở lại ví.
                </p>
                {p.impact.categories.length > 0 && (
                  <p className="text-sm text-ink">
                    Các khoản chi về {p.impact.categories.map(categoryLabel).join(", ")} sẽ không còn được
                    Momchi tự trừ đúng Quỹ nữa.
                  </p>
                )}
                {p.impact.floatMovesTo && (
                  <p className="text-sm text-ink">
                    Tiền sẵn trong ví sẽ được nạp lại từ <strong>{p.impact.floatMovesTo.name}</strong> thay cho
                    Quỹ này.
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={p.onRemoveConfirm}
                    className="btn btn-secondary min-h-11 text-coral-text lg:min-h-9"
                  >
                    Bỏ Quỹ này
                  </button>
                  <button type="button" onClick={p.onRemoveCancel} className={action}>
                    Giữ lại
                  </button>
                </div>
              </div>
            )}

            {/* Footer: "Vì sao?" on the left, Giữ / Đổi tên / Xóa as text actions on the right. */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-rule pt-2">
              <button
                type="button"
                aria-expanded={p.whyOpen}
                aria-controls={whyId}
                onClick={p.onToggleWhy}
                className={`${action} -ml-2`}
              >
                {p.whyOpen ? "Thu gọn" : "Vì sao?"}
                <Icon name="chevron-down" size={16} className={p.whyOpen ? "rotate-180" : ""} />
              </button>
              {!p.renaming && !p.confirmingRemove && (
                <div className="-mr-2 flex items-center" role="group" aria-label={`Việc với ${fund.name}`}>
                  <button
                    type="button"
                    aria-pressed={p.kept}
                    onClick={p.onKeep}
                    className={`${action} ${p.kept ? "text-mint-text" : ""}`}
                  >
                    {p.kept && <Icon name="check" size={16} />}
                    {p.kept ? "Đã giữ" : "Giữ"}
                  </button>
                  <button type="button" onClick={p.onRename} className={action}>
                    Đổi tên
                  </button>
                  <button
                    type="button"
                    onClick={p.onRemove}
                    disabled={!removable}
                    title={
                      removable
                        ? undefined
                        : fund.type === "buffer"
                          ? "Kế hoạch luôn có Quỹ Dự phòng"
                          : "Kế hoạch cần ít nhất một Quỹ chi tiêu"
                    }
                    className={action}
                  >
                    Xóa
                  </button>
                </div>
              )}
            </div>
            {blockedNote && !p.renaming && <p className="-mt-2 text-xs text-muted">{blockedNote}</p>}
          </>
        )}
      </div>

      <div className={`flex items-center ${p.open ? "" : "mt-auto border-t border-rule pt-2"}`}>
        <button
          type="button"
          aria-expanded={p.open}
          aria-controls={detailId}
          aria-label={p.open ? `Xong, thu gọn ${fund.name}` : `Sửa ${fund.name}`}
          onClick={p.onToggleOpen}
          className={`${action} -ml-2`}
        >
          {p.open ? "Xong" : "Sửa"}
          <Icon name="chevron-down" size={16} className={p.open ? "rotate-180" : ""} />
        </button>
      </div>
    </FundCard>
  );
}

/** Mỗi lần mở form là một lần mount mới nên ô nhập luôn bắt đầu từ tên Quỹ hiện tại. */
function RenameForm({
  fundId,
  initialName,
  onSave,
  onCancel,
}: {
  fundId: string;
  initialName: string;
  onSave: (name: string) => string | null;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="well flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(onSave(name));
      }}
    >
      <label htmlFor={`name-${fundId}`} className="text-xs font-medium text-muted">
        Tên Quỹ
      </label>
      <input
        id={`name-${fundId}`}
        autoFocus
        value={name}
        maxLength={MAX_FUND_NAME + 10}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        className="min-h-11 rounded-xl border border-control bg-surface px-3 text-base text-ink sm:text-sm"
      />
      {error && (
        <p role="alert" className="text-xs font-medium text-coral-text">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">Muốn sửa số liệu thì chạm vào phần gạch chân của quy tắc.</p>
      <div className="flex items-center gap-2">
        <button type="submit" className="btn btn-secondary min-h-11 lg:min-h-9">
          Lưu
        </button>
        <button type="button" onClick={onCancel} className={action}>
          Thôi
        </button>
      </div>
    </form>
  );
}
