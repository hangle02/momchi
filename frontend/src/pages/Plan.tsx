// Màn "Kế hoạch Quỹ" (design.md §7A bước 3): sửa / xóa / giữ từng Quỹ, thêm mục tiêu.
import { useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import FundCard from "../components/funds/FundCard";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import Money from "../components/ui/Money";
import { PrimaryButton, Section, StepHeader, StickyAction } from "../components/onboarding/Onboarding";
import RuleFieldEditor from "../components/rules/RuleFieldEditor";
import RuleSentence from "../components/rules/RuleSentence";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { friendlyError } from "../lib/errors";
import { goalInputFor, REGEN_IDLE, regenDone, regenFail, regenStart, retryGoal } from "../lib/planRegen";
import type { RegenState } from "../lib/planRegen";
import { getCurrentUser } from "../lib/format";
import {
  canRemoveFund,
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
  splitSegments,
  unallocatedShare,
} from "../lib/planDraft";
import { formatShortVND } from "../lib/format";
import { fundTone, toneLine } from "../lib/fundStyle";
import type { PlanDraft } from "../lib/planDraft";
import { categoryLabel } from "../lib/categories";
import type { Fund, FundPlanItem, Plan, Rule } from "../lib/types";
import { useAsync } from "../lib/useAsync";

interface Loaded {
  draft: PlanDraft;
  today?: string;
}

async function loadPlan(user: string): Promise<Loaded> {
  const [draft, today] = await Promise.all([
    loadDraft(user) ?? api.plan(user).then((p) => newDraft(p)),
    api
      .state(user)
      .then((s) => s.today)
      .catch(() => undefined),
  ]);
  return { draft, today };
}

export default function PlanPage() {
  const user = getCurrentUser() ?? "";
  const { data, error, loading, reload } = useAsync(() => loadPlan(user), [user]);

  if (loading) return <SkeletonCards count={4} label="Momchi đang soạn kế hoạch Quỹ…" />;
  if (error || !data) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  return <PlanEditor user={user} initial={data.draft} today={data.today} />;
}

type RuleEdit = { index: number; field: string } | null;

function PlanEditor({ user, initial, today }: { user: string; initial: PlanDraft; today?: string }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<PlanDraft>(initial);
  const [ruleEdit, setRuleEdit] = useState<RuleEdit>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [openWhy, setOpenWhy] = useState<string[]>([]);
  const [goal, setGoal] = useState(initial.goal ?? "");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [regen, setRegen] = useState<RegenState>(REGEN_IDLE);

  const plan = draft.plan;
  const funds = plan.funds.map((f) => f.fund);

  const update = (next: PlanDraft) => {
    setDraft(next);
    saveDraft(user, next);
  };
  const editPlan = (p: Plan) => update({ ...draft, plan: p, edited: true });

  const regenerate = async (g: string | null) => {
    setRegen(regenStart(g));
    try {
      const p = await api.plan(user, { goal: g });
      update(newDraft(p, g));
      setGoal(goalInputFor(g));
      setRuleEdit(null);
      setRenaming(null);
      setConfirmRemove(null);
      setRegen(regenDone(g));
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
    const fid = active?.field.startsWith("allocations.")
      ? active.field.slice("allocations.".length)
      : null;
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

  return (
    <div className="flex flex-col gap-4">
      <StepHeader
        step={2}
        action={
          <PrimaryButton disabled={!canSimulate} onClick={simulate}>
            Mô phỏng
            <Icon name="arrow-right" size={16} />
          </PrimaryButton>
        }
      />

      {/* Lead: Momchi's summary (left) and the goal input (right) in one card; 1fr + 1px + 380. */}
      <section className="card grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-0">
        <div className="flex items-start gap-3 lg:pr-6">
          <MomchiMark size={24} className="mt-0.5" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="sr-only">Momchi nói:</p>
            <p
              id="plan-summary"
              className={`text-sm leading-6 text-ink ${summaryOpen ? "" : "line-clamp-3 lg:line-clamp-none"}`}
            >
              {plan.summary}
              {plan.expected_monthly_income > 0 && splitSegments(plan).segments.length === 0 && (
                <>
                  {" "}
                  (Thu nhập dự kiến ~<Money amount={plan.expected_monthly_income} format="short" />
                  /tháng.)
                </>
              )}
            </p>
            {/* Phone: lời tóm tắt dài 7–8 dòng đẩy thẻ Quỹ đầu tiên xuống dưới màn hình; giữ 3 dòng. */}
            {!summaryOpen && (
              <button
                type="button"
                aria-expanded={false}
                aria-controls="plan-summary"
                onClick={() => setSummaryOpen(true)}
                className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm lg:hidden"
              >
                Đọc thêm
                <Icon name="chevron-down" size={16} />
              </button>
            )}
            <SplitBar plan={plan} />
          </div>
        </div>
        <form
          onSubmit={submitGoal}
          className="flex flex-col gap-2 border-t border-rule pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6"
        >
          <label htmlFor="plan-goal" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Icon name="flag" size={16} className="text-muted" />
            Bạn có mục tiêu nào không?
          </label>
          <div className="flex gap-2">
            <input
              id="plan-goal"
              value={goal}
              maxLength={120}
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
      </section>

      {regen.error != null && (
        <ErrorState
          {...friendlyError(regen.error)}
          title="Momchi chưa tính lại được kế hoạch"
          onRetry={() => void regenerate(retryGoal(regen))}
        />
      )}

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
                kept={draft.kept.includes(item.fund.id)}
                whyOpen={openWhy.includes(item.fund.id)}
                renaming={renaming === item.fund.id}
                confirmingRemove={confirmRemove === item.fund.id}
                removable={canRemoveFund(item.fund, plan)}
                impact={removalImpact(plan, item.fund.id)}
                rules={rulesForFund(plan, item.fund.id).map(ruleBlock)}
                onToggleWhy={() =>
                  setOpenWhy((o) =>
                    o.includes(item.fund.id)
                      ? o.filter((x) => x !== item.fund.id)
                      : [...o, item.fund.id],
                  )
                }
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

      {general.length > 0 && (
        <Section title="Quy tắc chung">
          <div className="flex flex-col gap-2">{general.map(ruleBlock)}</div>
          {incomeSplit(plan) && leftover > 0 && (
            <p className="text-xs text-muted">Còn {Math.round(leftover * 100)}% ở lại ví.</p>
          )}
        </Section>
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

      <StickyAction>
        <PrimaryButton disabled={!canSimulate} onClick={simulate} className="w-full">
          Mô phỏng
        </PrimaryButton>
      </StickyAction>
    </div>
  );
}

interface PlanFundCardProps {
  item: FundPlanItem;
  plan: Plan;
  kept: boolean;
  whyOpen: boolean;
  renaming: boolean;
  confirmingRemove: boolean;
  removable: boolean;
  impact: { categories: string[]; floatMovesTo: Fund | null };
  rules: ReactNode[];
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

  return (
    <FundCard fund={fund} amountLabel={amountLine(p.plan, fund)}>
      {p.rules.length > 0 && <div className="flex flex-col gap-1">{p.rules}</div>}

      {fund.interest_on && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-mint-text">
          <Icon name="sprout" size={14} />
          {fund.type === "saving" ? "Bật Sinh lời" : "Sinh lời trong lúc chờ đến ngày dùng"}
        </p>
      )}

      <p
        id={whyId}
        className={`text-sm leading-6 text-muted ${p.whyOpen ? "" : "line-clamp-2"}`}
      >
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
              Tiền lẻ trong ví sẽ được nạp lại từ <strong>{p.impact.floatMovesTo.name}</strong> thay cho Quỹ này.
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

      {/* Footer: "Vì sao?" on the left, Giữ / Sửa / Xóa as text actions on the right. */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 border-t border-rule pt-2">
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
              Sửa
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

/** Thu nhập mỗi tháng chia vào từng Quỹ: một thanh, mỗi Quỹ một đoạn theo màu của Quỹ. */
function SplitBar({ plan }: { plan: Plan }) {
  const split = splitSegments(plan);
  const { segments, income } = split;
  if (segments.length === 0) return null;
  // Phần lẻ do làm tròn nghìn (dưới 1%) không phải tiền "ở lại ví" thật: không vẽ.
  const wallet = split.wallet >= income * 0.01 ? split.wallet : 0;
  const pct = (n: number) => `${(n / income) * 100}%`;
  const short = (name: string) => name.replace(/^Quỹ\s+/, "");
  return (
    <figure className="mt-2 flex flex-col gap-2">
      <figcaption className="text-sm text-ink">
        <span className="font-semibold">~{formatShortVND(income)}</span>
        <span className="text-muted">/tháng chia vào {segments.length} Quỹ</span>
      </figcaption>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {segments.map((s) => (
          <span key={s.fund.id} style={{ width: pct(s.amount), background: toneLine(fundTone(s.fund)) }} />
        ))}
        {wallet > 0 && <span className="bg-control" style={{ width: pct(wallet) }} />}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {segments.map((s) => (
          <li key={s.fund.id} className="inline-flex items-center gap-1.5 text-ink">
            <span aria-hidden className="size-2 rounded-full" style={{ background: toneLine(fundTone(s.fund)) }} />
            {short(s.fund.name)}
            <span className="tabular text-muted">{formatShortVND(s.amount)}</span>
          </li>
        ))}
        {wallet > 0 && (
          <li className="inline-flex items-center gap-1.5 text-ink">
            <span aria-hidden className="size-2 rounded-full bg-control" />
            Ở lại ví
            <span className="tabular text-muted">{formatShortVND(wallet)}</span>
          </li>
        )}
      </ul>
    </figure>
  );
}
