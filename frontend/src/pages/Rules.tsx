import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { StartOnboarding } from "../components/funds/FundGrid";
import FundMark from "../components/funds/FundMark";
import RuleFieldEditor from "../components/rules/RuleFieldEditor";
import RuleSentence from "../components/rules/RuleSentence";
import Icon from "../components/ui/icons";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { effectiveRules, loadActivity, saveActivity } from "../lib/activity";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { ruleFundId } from "../lib/ruleSentence";
import type { Rule, UserState } from "../lib/types";
import { useUserState } from "../lib/userState";

const SAVED_NOTE =
  "Đã lưu câu mới trên máy này. Momchi chưa gửi quy tắc đã sửa lên máy chủ, nên các lượt chạy quy tắc vẫn theo bản đã duyệt.";

/** Quy tắc: mọi quy tắc tự động của các Quỹ ở một chỗ, sửa được như trong Chi tiết Quỹ. */
export default function Rules() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={3} label="Momchi đang mở các quy tắc…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!state.plan_approved || state.funds.length === 0) return <StartOnboarding />;
  return <RulesView user={user} state={state} />;
}

interface Entry {
  rule: Rule;
  index: number;
}

export function RulesView({ user, state }: { user: string; state: UserState }) {
  const [act, setAct] = useState(() => loadActivity(user));
  const [editing, setEditing] = useState<{ index: number; field: string } | null>(null);
  const [ruleNote, setRuleNote] = useState<string | null>(null);

  const rules = useMemo(() => effectiveRules(state.rules, act), [state.rules, act]);
  const fundIds = useMemo(() => new Set(state.funds.map((f) => f.id)), [state.funds]);

  // Mỗi quy tắc nằm đúng một chỗ: dưới Quỹ nó tác động, hoặc ở "Quy tắc chung" (chia tiền khi có
  // lương trải qua nhiều Quỹ, hoặc quy tắc không gắn Quỹ nào còn tồn tại).
  const { general, byFund } = useMemo(() => {
    const general: Entry[] = [];
    const byFund = new Map<string, Entry[]>();
    rules.forEach((rule, index) => {
      const fid = ruleFundId(rule);
      if (fid && fundIds.has(fid)) {
        const list = byFund.get(fid) ?? [];
        list.push({ rule, index });
        byFund.set(fid, list);
      } else {
        general.push({ rule, index });
      }
    });
    return { general, byFund };
  }, [rules, fundIds]);

  const isEdited = (index: number) => {
    const e = act.ruleEdits[String(index)];
    return !!e && e.type === state.rules[index]?.type;
  };
  const fundName = (fid: string) => state.funds.find((f) => f.id === fid)?.name;

  const saveRule = (index: number, rule: Rule) => {
    const cur = loadActivity(user);
    const nextAct = { ...cur, ruleEdits: { ...cur.ruleEdits, [String(index)]: rule } };
    saveActivity(user, nextAct);
    setAct(nextAct);
    setEditing(null);
    setRuleNote(SAVED_NOTE);
  };

  const renderRules = (entries: Entry[], locked: boolean) => (
    <ul className="flex flex-col">
      {entries.map(({ rule, index }) => (
        <li key={index} className="flex flex-col gap-2 border-b border-rule py-2 last:border-b-0">
          <RuleSentence
            rule={rule}
            funds={state.funds}
            advances={state.advances}
            today={state.today}
            onEdit={locked ? undefined : (field) => setEditing({ index, field })}
          />
          {isEdited(index) && (
            <p className="flex items-start gap-1.5 text-xs font-medium text-amber-text">
              <Icon name="alert" size={12} className="mt-0.5 shrink-0" />
              Chưa áp dụng: câu này mới lưu trên máy bạn, Momchi vẫn chạy theo quy tắc đã duyệt.
            </p>
          )}
          {editing?.index === index && (
            <RuleFieldEditor
              rule={rule}
              field={editing.field}
              fundName={
                editing.field.startsWith("allocations.")
                  ? fundName(editing.field.slice("allocations.".length))
                  : undefined
              }
              onSave={(r) => saveRule(index, r)}
              onCancel={() => setEditing(null)}
            />
          )}
        </li>
      ))}
    </ul>
  );

  const fundsWithRules = state.funds.filter((f) => (byFund.get(f.id)?.length ?? 0) > 0);
  const hasAny = general.length > 0 || fundsWithRules.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="rules-intro" className="card flex flex-col gap-3">
        <h2 id="rules-intro" className="card-title">
          Momchi tự làm giúp bạn
        </h2>
        <p className="text-sm text-muted">
          Quy tắc là những việc Momchi tự làm giúp bạn mỗi ngày: chia tiền khi có lương, giữ hạn mức
          tiêu, cất tiền thừa. Chạm vào phần gạch chân để sửa số.
        </p>
        <Link
          to="/chat"
          state={{ draft: "Mình muốn thêm một quy tắc: " }}
          className="btn btn-secondary self-start"
        >
          <Icon name="chat" size={16} />
          Nhờ Momchi thêm quy tắc
        </Link>
      </section>

      {ruleNote && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-mint-soft px-3 py-2.5 text-sm text-mint-text">
          <Icon name="check" size={16} className="mt-0.5 shrink-0" />
          {ruleNote}
        </p>
      )}

      {!hasAny ? (
        <EmptyState
          icon="sliders"
          title="Chưa có quy tắc nào"
          message="Khi bạn duyệt kế hoạch hoặc nhờ Momchi thêm, các quy tắc sẽ hiện ở đây."
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {general.length > 0 && (
            <section aria-labelledby="rules-general" className="card flex flex-col gap-2">
              <h2 id="rules-general" className="card-title">
                Quy tắc chung
              </h2>
              {renderRules(general, false)}
            </section>
          )}
          {fundsWithRules.map((f) => (
            <section key={f.id} aria-labelledby={`rules-${f.id}`} className="card flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <FundMark fund={f} size={24} />
                <h2 id={`rules-${f.id}`} className="card-title min-w-0 flex-1 truncate">
                  {f.name}
                </h2>
                <Link to={`/funds/${encodeURIComponent(f.id)}`} className="btn-text shrink-0 text-sm">
                  Mở Quỹ
                </Link>
              </div>
              {renderRules(byFund.get(f.id) ?? [], f.ai_locked)}
              {f.ai_locked && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                  <Icon name="lock" size={12} />
                  Khóa với Momchi: quy tắc của Quỹ này không sửa ở đây.
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
