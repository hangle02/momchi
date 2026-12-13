// Màn "Kế hoạch Quỹ": màn onboarding duy nhất. Momchi đề xuất Quỹ, một câu kết quả chạy thử tháng
// trước, thẻ Quỹ gọn (mở "Sửa" để chỉnh quy tắc / đổi tên / xóa), và duyệt một chạm "Dùng kế hoạch này".
// Chi tiết vẫn mở được: /insights (Momchi đọc được gì), /simulate (mô phỏng 30 ngày + chọn mức tự động).
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import PlanFundCover from "../components/onboarding/PlanFundCover";
import RestartConfirm from "../components/layout/RestartConfirm";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import Money from "../components/ui/Money";
import { useMoneyInput } from "../components/ui/useMoneyInput";
import {
  ApproveFailureNote,
  PrimaryButton,
  Section,
  StepHeader,
  StickyAction,
} from "../components/onboarding/Onboarding";
import IncomeChangeCard from "../components/plan/IncomeChangeCard";
import RuleFieldEditor from "../components/rules/RuleFieldEditor";
import RuleSentence from "../components/rules/RuleSentence";
import PlanProgress from "../components/plan/PlanProgress";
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
  monthlyAmount,
  monthlyEditKind,
  monthlyEditNote,
  newDraft,
  parseMoney,
  removalImpact,
  removeFund,
  renameFund,
  replaceRule,
  rulesForFund,
  saveDraft,
  setMonthlyAmount,
  unallocatedShare,
} from "../lib/planDraft";
import type { PlanDraft } from "../lib/planDraft";
import { RESTART_FAILED, restartAccount } from "../lib/restart";
import { categoryLabel } from "../lib/categories";
import { cardLine, confirmLine, movedOf, saveConfirm, splitPreviewLoader } from "../lib/splitPreview";
import type { SplitPreviewStatus } from "../lib/splitPreview";
import type { Fund, FundPlanItem, IncomeChoice, Plan, Rule, SimulationResult, SplitPreview } from "../lib/types";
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

  if (loading)
    return (
      <div className="flex flex-col gap-4">
        <PlanProgress />
        <SkeletonCards count={3} label="Momchi đang soạn kế hoạch Quỹ…" />
      </div>
    );
  if (error || !data) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  return (
    <PlanEditor user={user} initial={data.draft} today={data.today} approved={data.approved} wallet={data.wallet} />
  );
}

type RuleEdit = { index: number; field: string } | null;

/** Lập lại kế hoạch sau khi trả lời câu hỏi lương tăng (`last` = lựa chọn đang gửi / vừa lỗi). */
type IncomeRegen = { busy: boolean; error: unknown; last: IncomeChoice | null };
const INCOME_IDLE: IncomeRegen = { busy: false, error: null, last: null };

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
  const [amountEdit, setAmountEdit] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [openCards, setOpenCards] = useState<string[]>([]);
  const [goal, setGoal] = useState(initial.goal ?? "");
  const [goalOpen, setGoalOpen] = useState(false);
  const [generalOpen, setGeneralOpen] = useState(false);
  const [regen, setRegen] = useState<RegenState>(REGEN_IDLE);
  const [incomeRegen, setIncomeRegen] = useState<IncomeRegen>(INCOME_IDLE);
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
      setAmountEdit(null);
      setConfirmRemove(null);
      setRegen(quiet ? REGEN_IDLE : regenDone(g));
    } catch (e) {
      setRegen((prev) => regenFail(prev, e));
    }
  };

  /** Trả lời câu hỏi lương tăng: lập lại kế hoạch theo lựa chọn (backend lưu lựa chọn). Riêng với
   *  `regen` để không mở form mục tiêu; lỗi thì giữ lựa chọn để "Thử lại" gửi đúng nó. */
  const chooseIncome = async (c: IncomeChoice) => {
    const g = draft.goal ?? null;
    setIncomeRegen({ busy: true, error: null, last: c });
    try {
      const p = await api.plan(user, { goal: g, income_choice: c });
      update(newDraft(p, g));
      setRuleEdit(null);
      setRenaming(null);
      setAmountEdit(null);
      setConfirmRemove(null);
      setIncomeRegen(INCOME_IDLE);
    } catch (e) {
      setIncomeRegen({ busy: false, error: e, last: c });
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
  const leftover = unallocatedShare(plan);

  const canSimulate = plan.funds.length > 0 && !regen.busy && !incomeRegen.busy;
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
      setGoalOpen(false);
      setGeneralOpen(false);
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
    <p className="text-xs text-muted">Momchi luôn hỏi bạn trước khi làm.</p>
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

      {plan.income_change && !approved && (
        <IncomeChangeCard
          change={plan.income_change}
          choice={plan.income_choice}
          confirmed={plan.income_choice_confirmed ?? false}
          edited={draft.edited}
          busy={incomeRegen.busy || regen.busy}
          failed={incomeRegen.error != null}
          onChoose={(c) => void chooseIncome(c)}
          onRetry={() => incomeRegen.last && void chooseIncome(incomeRegen.last)}
        />
      )}

      <PlanLead
        plan={plan}
        sim={sim.loading ? undefined : sim.error ? null : sim.data}
        funds={funds}
        preview={approved ? null : split.preview}
        previewPending={!approved && splitPending}
        onSimulate={canSimulate ? simulate : undefined}
      />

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
        // 2 × 552 + 16 = 1120 trên desktop; một cột trên điện thoại (theo thứ tự kế hoạch).
        <ul className="grid items-start gap-3 lg:grid-cols-2 lg:gap-4">
          {plan.funds.map((item) => (
            <li key={item.fund.id} className="flex min-w-0">
              <PlanFundCard
                item={item}
                plan={plan}
                open={openCards.includes(item.fund.id)}
                kept={draft.kept.includes(item.fund.id)}
                renaming={renaming === item.fund.id}
                confirmingRemove={confirmRemove === item.fund.id}
                removable={canRemoveFund(item.fund, plan)}
                impact={removalImpact(plan, item.fund.id)}
                splitLine={cardLine(item.fund.id, split.preview)}
                splitPending={!approved && splitPending}
                rules={rulesForFund(plan, item.fund.id).map(ruleBlock)}
                monthly={monthlyEditKind(plan, item.fund.id) ? monthlyAmount(plan, item.fund.id) : null}
                monthlyNote={monthlyEditNote(plan, item.fund.id)}
                editingMonthly={amountEdit === item.fund.id}
                onMonthlyEdit={() => {
                  setAmountEdit(item.fund.id);
                  setRenaming(null);
                  setConfirmRemove(null);
                }}
                onMonthlySave={(amount) => {
                  const res = setMonthlyAmount(plan, item.fund.id, amount);
                  if ("error" in res) return res.error;
                  editPlan(res.plan);
                  setAmountEdit(null);
                  return null;
                }}
                onMonthlyCancel={() => setAmountEdit(null)}
                onToggleOpen={() => setOpenCards((o) => toggle(o, item.fund.id))}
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
                  setAmountEdit(null);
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
                  setAmountEdit(null);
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
          {regen.busy && <PlanProgress compact title="Momchi đang tính lại kế hoạch" />}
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

/** Đầu màn: 3 con số thay cho đoạn văn (thu nhập, tiền chia vào Quỹ ngay, chạy thử tháng trước),
 *  lời giải thích của Momchi thu vào "Vì sao chia vậy?". Số liệu chạy thử dùng đúng simLineParts
 *  (cùng con số với ResultCard ở /simulate). */
function PlanLead({
  plan,
  sim,
  funds,
  preview,
  previewPending,
  onSimulate,
}: {
  plan: Plan;
  /** undefined = đang chạy thử; null = không có kết quả. */
  sim: SimulationResult | null | undefined;
  funds: Fund[];
  preview: SplitPreview | null;
  previewPending: boolean;
  onSimulate?: () => void;
}) {
  const [why, setWhy] = useState(false);
  const line = sim ? simLineParts(sim, funds) : null;
  const moved = preview && preview.wallet_before > 0 ? movedOf(preview) : null;
  const allInterest = plan.funds.length > 0 && plan.funds.every((i) => i.fund.interest_on);
  const trial = line
    ? line.bills === "tiền nhà có lúc chưa đủ"
      ? "Tiền nhà có lúc thiếu"
      : line.tightDays > 0
        ? `${line.tightDays} ngày căng`
        : "Không ngày nào căng"
    : null;

  return (
    <section aria-label="Tóm tắt kế hoạch" className="card flex flex-col gap-3 !p-4">
      <ul className="grid grid-cols-3 gap-2">
        <Stat label="Thu nhập">
          {plan.expected_monthly_income > 0 ? (
            <>
              ~<Money amount={plan.expected_monthly_income} format="short" />
              <span className="text-xs font-medium text-muted">/tháng</span>
            </>
          ) : (
            "Chưa rõ"
          )}
        </Stat>
        <Stat label="Chia vào Quỹ ngay" pending={previewPending}>
          {moved ? <Money amount={moved.total} format="short" /> : "Góp dần"}
        </Stat>
        <Stat label="Thử tháng trước" pending={sim === undefined} onClick={onSimulate}>
          {trial ?? "Chưa thử"}
        </Stat>
      </ul>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {allInterest && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-mint-text">
            <Icon name="sprout" size={14} />
            Mọi Quỹ đều sinh lời
          </span>
        )}
        <button
          type="button"
          aria-expanded={why}
          aria-controls="plan-summary"
          onClick={() => setWhy((v) => !v)}
          className="btn-text inline-flex min-h-10 items-center gap-1 text-sm"
        >
          Vì sao chia vậy?
          <Icon name="chevron-down" size={16} className={why ? "rotate-180" : ""} />
        </button>
      </div>
      <div id="plan-summary" hidden={!why}>
        {why && (
          <div className="well flex items-start gap-2.5">
            <MomchiMark size={24} className="mt-0.5 shrink-0" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm leading-6 text-ink">{plan.summary}</p>
              <Link to="/insights" className="btn-text inline-flex min-h-10 items-center self-start text-sm">
                Xem Momchi đọc được gì
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({
  label,
  pending,
  onClick,
  children,
}: {
  label: string;
  pending?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="text-[11px] font-medium leading-4 text-muted">{label}</span>
      {pending ? (
        <span aria-hidden className="mt-1 h-5 w-14 rounded bg-active" />
      ) : (
        <span className="tabular text-sm font-semibold leading-5 text-ink sm:text-base">{children}</span>
      )}
    </>
  );
  const cls = "flex h-full min-h-16 w-full flex-col items-start justify-start gap-1 rounded-2xl bg-raised px-3 py-2.5 text-left";
  return (
    <li aria-busy={pending || undefined}>
      {onClick && !pending ? (
        <button type="button" onClick={onClick} className={`${cls} hover:bg-active`}>
          {body}
          <span className="mt-auto inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand-text">
            Chi tiết
            <Icon name="chevron-right" size={12} />
          </span>
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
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
  renaming: boolean;
  confirmingRemove: boolean;
  removable: boolean;
  impact: { categories: string[]; floatMovesTo: Fund | null };
  rules: ReactNode[];
  /** Số tiền ước tính mỗi tháng sửa được; null = Quỹ không có số để sửa (VD góp dần). */
  monthly: number | null;
  monthlyNote: string;
  editingMonthly: boolean;
  onMonthlyEdit: () => void;
  /** Trả câu lỗi hoặc null nếu đã lưu. */
  onMonthlySave: (amount: number) => string | null;
  onMonthlyCancel: () => void;
  onToggleOpen: () => void;
  onKeep: () => void;
  onRename: () => void;
  /** Trả câu lỗi hoặc null nếu đã lưu. */
  onRenameSave: (name: string) => string | null;
  onRenameCancel: () => void;
  onRemove: () => void;
  onRemoveConfirm: () => void;
  onRemoveCancel: () => void;
}

const action =
  "btn-text inline-flex min-h-11 items-center gap-1 px-2 text-sm disabled:cursor-not-allowed disabled:text-faint disabled:no-underline lg:min-h-9";

function PlanFundCard(p: PlanFundCardProps) {
  const { fund, reason } = p.item;
  const removable = p.removable;
  const blockedNote = !removable
    ? fund.type === "buffer"
      ? "Kế hoạch luôn giữ Quỹ Dự phòng."
      : "Cần ít nhất một Quỹ chi tiêu."
    : null;
  // Nhãn trên thẻ chỉ giữ phần ngắn ("Chuyển ngay 1,8tr"); câu giải thích nằm trong phần Sửa.
  const note = p.splitLine ? p.splitLine.split(" · ")[0] : null;

  return (
    <PlanFundCover
      plan={p.plan}
      fund={fund}
      note={note}
      notePending={p.splitPending}
      open={p.open}
      kept={p.kept}
      onToggleOpen={p.onToggleOpen}
      onEditAmount={
        p.monthly != null
          ? () => {
              if (!p.open) p.onToggleOpen();
              p.onMonthlyEdit();
            }
          : undefined
      }
      detailId={`fund-detail-${fund.id}`}
    >
      {p.monthly != null && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs font-semibold text-muted">Mỗi tháng vào Quỹ này</p>
            <button
              type="button"
              aria-expanded={p.editingMonthly}
              aria-label={`Sửa số tiền mỗi tháng của ${fund.name}`}
              onClick={p.editingMonthly ? p.onMonthlyCancel : p.onMonthlyEdit}
              className="tabular rounded-md bg-blush-100 px-1.5 py-0.5 text-sm font-semibold text-ink underline decoration-brand-text decoration-2 underline-offset-2 hover:bg-active focus-visible:outline-2 focus-visible:outline-brand-text"
            >
              ~<Money amount={p.monthly} format="short" />
            </button>
          </div>
          {p.editingMonthly && (
            <MonthlyForm
              fundId={fund.id}
              initial={p.monthly}
              note={p.monthlyNote}
              onSave={p.onMonthlySave}
              onCancel={p.onMonthlyCancel}
            />
          )}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold text-muted">Vì sao có Quỹ này</p>
        <p className="text-sm leading-6 text-ink">{reason}</p>
        {p.splitLine && p.splitLine.includes(" · ") && (
          <p className="text-xs text-muted">{p.splitLine}</p>
        )}
      </div>

      {p.rules.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-rule pt-3">
          <p className="text-xs font-semibold text-muted">Quy tắc · chạm số để sửa</p>
          {p.rules}
        </div>
      )}

      {/* Mọi Quỹ đều bật Sinh lời (nói một lần ở đầu màn); thẻ chỉ báo khi Quỹ này đã tắt. */}
      {!fund.interest_on && <p className="text-xs text-muted">Quỹ này đã tắt Sinh lời.</p>}

      {p.renaming && (
        <RenameForm fundId={fund.id} initialName={fund.name} onSave={p.onRenameSave} onCancel={p.onRenameCancel} />
      )}

      {p.confirmingRemove && (
        <div role="alert" className="well flex flex-col gap-2">
          <p className="text-sm text-ink">
            Bỏ <strong>{fund.name}</strong>? Quy tắc của Quỹ này bỏ theo, phần chia vào Quỹ ở lại ví.
          </p>
          {p.impact.categories.length > 0 && (
            <p className="text-sm text-ink">
              Chi về {p.impact.categories.map(categoryLabel).join(", ")} sẽ không được tự trừ đúng Quỹ nữa.
            </p>
          )}
          {p.impact.floatMovesTo && (
            <p className="text-sm text-ink">
              Tiền sẵn trong ví sẽ nạp lại từ <strong>{p.impact.floatMovesTo.name}</strong>.
            </p>
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={p.onRemoveConfirm} className="btn btn-secondary min-h-11 text-coral-text lg:min-h-9">
              Bỏ Quỹ này
            </button>
            <button type="button" onClick={p.onRemoveCancel} className={action}>
              Giữ lại
            </button>
          </div>
        </div>
      )}

      {!p.renaming && !p.confirmingRemove && (
        <div className="-mx-2 flex flex-wrap items-center border-t border-rule pt-2" role="group" aria-label={`Việc với ${fund.name}`}>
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
            title={blockedNote ?? undefined}
            className={action}
          >
            Xóa
          </button>
        </div>
      )}
      {blockedNote && !p.renaming && <p className="-mt-2 text-xs text-muted">{blockedNote}</p>}
    </PlanFundCover>
  );
}

/** Sửa số tiền mỗi tháng vào một Quỹ (đổi ra tỉ lệ chia trong `setMonthlyAmount`). */
function MonthlyForm({
  fundId,
  initial,
  note,
  onSave,
  onCancel,
}: {
  fundId: string;
  initial: number;
  note: string;
  onSave: (amount: number) => string | null;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(new Intl.NumberFormat("vi-VN").format(initial));
  const [error, setError] = useState<string | null>(null);
  const money = useMoneyInput((t) => {
    setValue(t);
    setError(null);
  });
  const id = `monthly-${fundId}`;
  return (
    <form
      className="well flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const n = parseMoney(value);
        setError(n == null ? "Bạn nhập số tiền giúp Momchi nha (VD 2.000.000 hoặc 2000k)." : onSave(n));
      }}
    >
      <label htmlFor={id} className="text-xs font-medium text-muted">
        Số tiền mỗi tháng (đồng)
      </label>
      <input
        id={id}
        autoFocus
        inputMode="numeric"
        value={value}
        onChange={money.onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        className="tabular min-h-11 rounded-xl border border-control bg-surface px-3 text-base text-ink sm:text-sm"
      />
      {money.hint}
      {error && (
        <p role="alert" className="text-xs font-medium text-coral-text">
          {error}
        </p>
      )}
      <p id={`${id}-note`} className="text-xs text-muted">
        {note}
      </p>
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
      <p className="text-xs text-muted">Muốn sửa số tiền thì chạm vào số gạch chân ở trên.</p>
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
