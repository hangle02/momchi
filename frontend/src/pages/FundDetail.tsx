import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { StartOnboarding } from "../components/funds/FundGrid";
import FundCoverArt, { MoMoMiniBadge } from "../components/funds/FundCoverArt";
import FundPicker from "../components/funds/FundPicker";
import SavingLockCard from "../components/funds/SavingLockCard";
import Money from "../components/ui/Money";
import RuleFieldEditor from "../components/rules/RuleFieldEditor";
import RuleSentence from "../components/rules/RuleSentence";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import { EmptyState, ErrorState, Skeleton, SkeletonCards } from "../components/ui/States";
import StatusBadge from "../components/ui/StatusBadge";
import { effectiveRules, loadActivity, saveActivity } from "../lib/activity";
import { api } from "../lib/api";
import { fundCoverageInfo, NO_NEED_COVERAGE } from "../lib/coverage";
import { categoryLabel } from "../lib/categories";
import { friendlyError } from "../lib/errors";
import { formatShortDate, formatShortVND, getCurrentUser, spokenVND } from "../lib/format";
import { coverStyleVars, coverThemeFor } from "../lib/fundCovers";
import { CATEGORY_GLYPH, fundTone, toneLine } from "../lib/fundStyle";
import { bufferSurplusLine, needBreakdown, openAdvances, rulesOfFund, statusSentence } from "../lib/fundView";
import type { NeedRow } from "../lib/fundView";
import { fundTransactions, matchKeyFor, spendingCandidates, txLabel } from "../lib/payments";
import type { Category, Fund, Rule, UserState } from "../lib/types";
import { fundStatus } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useUserState } from "../lib/userState";

const TX_PAGE = 15;

/** Chi tiết Quỹ (design.md §4): số dư, trạng thái, quy tắc sửa được, giao dịch + Đổi Quỹ, khoản ứng. */
export default function FundDetail() {
  const user = getCurrentUser()!;
  const { id = "" } = useParams();
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={3} label="Momchi đang mở Quỹ…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!state.plan_approved || state.funds.length === 0) return <StartOnboarding />;
  const fund = state.funds.find((f) => f.id === id);
  if (!fund) {
    return (
      <EmptyState
        icon="funds"
        title="Momchi không tìm thấy Quỹ này"
        message="Có thể Quỹ đã bị xóa khi bạn đặt lại hoặc bắt đầu lại. Bạn xem lại danh sách Quỹ nha."
        action={
          <Link to="/funds" className="btn btn-primary">
            Về danh sách Quỹ
          </Link>
        }
      />
    );
  }
  return <Detail key={fund.id} user={user} state={state} fund={fund} />;
}

function Detail({ user, state, fund }: { user: string; state: UserState; fund: Fund }) {
  const [act, setAct] = useState(() => loadActivity(user));
  const [editing, setEditing] = useState<{ index: number; field: string } | null>(null);
  const [ruleNote, setRuleNote] = useState<string | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [txNote, setTxNote] = useState<string | null>(null);
  const [limit, setLimit] = useState(TX_PAGE);
  const data = useAsync(
    () =>
      Promise.all([
        api.analysis(user).catch(() => null),
        api.transactions(user).catch(() => []),
      ]),
    [user],
  );

  const rules = useMemo(() => effectiveRules(state.rules, act), [state.rules, act]);
  const analysis = data.data?.[0] ?? null;
  const txs = useMemo(
    () => fundTransactions(data.data?.[1] ?? [], fund, act.relabels),
    [data.data, fund, act.relabels],
  );
  // Độ phủ tính theo quy tắc ĐÃ DUYỆT (state.rules). Câu người dùng sửa chỉ lưu cục bộ nên chỉ
  // hiển thị kèm nhãn "chưa áp dụng", không đổi các con số.
  const cov = analysis ? fundCoverageInfo(state, analysis, fund.id, data.data?.[1] ?? []) : null;
  const info = cov?.info ?? null;
  const coverage = fund.type === "saving" ? NO_NEED_COVERAGE : (cov?.coverage ?? null);
  const status = coverage == null ? null : fundStatus(coverage);
  const surplusLine = bufferSurplusLine(fund);
  const sweepsHere = rules.some(
    (r) => (r.type === "sweep_leftover" || r.type === "sweep_surplus") && r.to_fund === fund.id,
  );
  const fundRules = rulesOfFund(rules, fund.id);
  const isEdited = (index: number) => {
    const e = act.ruleEdits[String(index)];
    return !!e && e.type === state.rules[index]?.type;
  };
  const advances = openAdvances(state.advances, fund.id, state.today);
  const candidates = spendingCandidates(state.funds);
  const fundName = (fid: string) => state.funds.find((f) => f.id === fid)?.name;

  const saveRule = (index: number, rule: Rule) => {
    const cur = loadActivity(user);
    const nextAct = { ...cur, ruleEdits: { ...cur.ruleEdits, [String(index)]: rule } };
    saveActivity(user, nextAct);
    setAct(nextAct);
    setEditing(null);
    setRuleNote(
      "Đã lưu câu mới trên máy này. Momchi chưa gửi quy tắc đã sửa lên máy chủ, nên các lượt chạy quy tắc vẫn theo bản đã duyệt.",
    );
  };

  const tone = fundTone(fund);
  const cover = coverThemeFor(fund, act.fundCovers);
  const needText =
    info && info.need > 0
      ? info.basis === "rhythm" && info.until
        ? `Nhu cầu theo nhịp chi thật, tới trước lần có tiền về ${formatShortDate(info.until)}`
        : info.basis === "restock" && info.until
          ? `Cho đợt mua dự kiến ~${formatShortDate(info.until)}`
          : info.basis === "bills"
            ? "Cho các hóa đơn của Quỹ"
            : info.basis === "target"
              ? "Mục tiêu của Quỹ"
              : ""
      : "";

  return (
    <>
      <p className="-mt-3 flex items-center gap-1.5 text-sm text-muted">
        <Link to="/funds" className="inline-flex min-h-11 items-center gap-1 font-medium text-brand-text">
          <Icon name="chevron-right" size={16} className="rotate-180" />
          Các Quỹ
        </Link>
        <span aria-hidden>/</span>
        <span className="truncate text-ink">{fund.name}</span>
      </p>

      <section
        aria-labelledby="fund-name"
        style={coverStyleVars(cover)}
        className="relative grid grid-cols-1 gap-4 overflow-hidden rounded-[20px] border p-5 md:grid-cols-2 md:gap-8"
      >
        <FundCoverArt coverId={cover.id} />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-[65%]"
          style={{
            background: `linear-gradient(90deg, light-dark(${cover.bgFrom}, ${cover.darkFrom}) 35%, transparent 100%)`,
          }}
        />
        <div className="relative z-10 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <FundMark fund={fund} size={40} />
            <h2 id="fund-name" className="min-w-0 text-xl font-bold text-current">
              {fund.name}
            </h2>
            {status && <StatusBadge status={status} />}
          </div>
          <div className="flex items-center gap-2.5">
            <MoMoMiniBadge size={22} />
            <BigMoney amount={fund.balance} />
          </div>
        </div>
        <div className="relative z-10 flex flex-col gap-2 rounded-2xl bg-surface/85 p-3.5 text-ink backdrop-blur-[2px] md:self-center">
          {info ? (
            <p className="text-sm font-medium text-ink">{statusSentence(fund, coverage ?? 0, info)}</p>
          ) : data.loading ? (
            <Skeleton className="h-5 w-3/4" />
          ) : null}
          {fund.categories.length > 0 && (
            <ul aria-label="Danh mục được trừ tự động" className="flex flex-wrap gap-1.5">
              {fund.categories.map((c) => (
                <li
                  key={c}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-raised px-2.5 text-xs font-medium text-ink"
                >
                  <Icon name={CATEGORY_GLYPH[c as Category] ?? "box"} size={14} className="text-muted" />
                  {categoryLabel(c)}
                </li>
              ))}
            </ul>
          )}
          {surplusLine && <p className="text-sm font-medium text-mint-text">{surplusLine}</p>}
          {fund.type === "buffer" && (
            <p className="text-xs leading-5 text-muted">
              {surplusLine
                ? 'Khi bạn bấm "Cần tiền gấp" cho việc cần, Momchi lấy phần dư trước.'
                : `Quỹ Dự phòng chỉ dùng qua "Cần tiền gấp", cho việc cần.${sweepsHere ? " Tiền thừa cũng được cất vào đây." : ""}`}
            </p>
          )}
          {fund.interest_on && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-mint-text">
              <Icon name="sprout" size={14} />
              Đang bật Sinh lời
            </p>
          )}
          {fund.saving_lock && fund.saving_lock.until > state.today && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
              <Icon name="lock" size={14} />
              Khóa để dành tới {formatShortDate(fund.saving_lock.until)}: tiền chỉ vào, không ra.
            </p>
          )}
          {fund.ai_locked && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Icon name="lock" size={14} />
              Khóa với Momchi: Momchi không chạm vào Quỹ này.
            </p>
          )}
          <Link
            to={`/transfer?from=${encodeURIComponent(fund.id)}`}
            className="btn-text inline-flex items-center gap-1.5 self-start text-sm"
          >
            <Icon name="swap" size={16} />
            Chuyển tiền
          </Link>
        </div>
      </section>

      {/* Desktop: 12 cols of the 1120px canvas, gap 16 → left 8 cols (741px) + right 4 cols (363px). */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <SavingLockCard user={user} state={state} fund={fund} />
          <section aria-labelledby="fund-rules" className="card flex flex-col gap-2">
            <h2 id="fund-rules" className="card-title">
              Quy tắc của Quỹ
            </h2>
            {fundRules.length === 0 ? (
              <p className="text-sm text-muted">Quỹ này chưa có quy tắc riêng.</p>
            ) : (
              <ul className="flex flex-col">
                {fundRules.map(({ rule, index }) => (
                  <li key={index} className="flex flex-col gap-2 border-b border-rule py-2 last:border-b-0">
                    <RuleSentence
                      rule={rule}
                      funds={state.funds}
                      advances={state.advances}
                      today={state.today}
                      onEdit={fund.ai_locked ? undefined : (field) => setEditing({ index, field })}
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
            )}
            {!fund.ai_locked && fundRules.length > 0 && (
              <p className="text-xs text-muted">Chạm vào phần gạch chân để sửa.</p>
            )}
            <Link to="/rules" className="btn-text self-start text-sm">
              Xem mọi quy tắc
            </Link>
            {ruleNote && (
              <p role="status" className="flex items-start gap-2 rounded-xl bg-mint-soft px-3 py-2.5 text-sm text-mint-text">
                <Icon name="check" size={16} className="mt-0.5 shrink-0" />
                {ruleNote}
              </p>
            )}
          </section>

          <section aria-labelledby="fund-tx" className="card flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="fund-tx" className="card-title">
                Giao dịch
              </h2>
              {txs.length > 0 && <span className="tabular text-sm text-muted">{txs.length} khoản</span>}
            </div>
            {txNote && (
              <p role="status" className="flex items-start gap-2 rounded-xl bg-mint-soft px-3 py-2.5 text-sm text-mint-text">
                <Icon name="check" size={16} className="mt-0.5 shrink-0" />
                {txNote}
              </p>
            )}
            {data.loading && !data.data ? (
              <div className="flex flex-col gap-3" aria-hidden>
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : txs.length === 0 ? (
              <p className="text-sm text-muted">Chưa có khoản chi nào thuộc Quỹ này.</p>
            ) : (
              <ul className="flex flex-col">
                {txs.slice(0, limit).map(({ tx, routed, relabeled }) => (
                  <li key={tx.id} className="flex flex-col border-b border-rule last:border-b-0">
                    <div className="flex min-h-14 items-center gap-3 py-2">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium leading-5 text-ink">{txLabel(tx)}</span>
                        <span className="truncate text-xs leading-5 text-muted">
                          <span className="tabular">{formatShortDate(tx.date)}</span>
                          {" · "}
                          {routed
                            ? `Momchi trừ vào Quỹ${relabeled ? " · bạn đã đổi" : ""}`
                            : "Theo danh mục, trước khi có Quỹ"}
                        </span>
                      </span>
                      <Money amount={-tx.amount} format="short" className="text-sm font-semibold text-ink" />
                      <span className="flex w-[4.5rem] shrink-0 justify-end">
                        {routed && !fund.ai_locked && (
                          <button
                            type="button"
                            onClick={() => setChanging(changing === tx.id ? null : tx.id)}
                            aria-expanded={changing === tx.id}
                            className="btn-text min-h-11 text-sm"
                          >
                            Đổi Quỹ
                          </button>
                        )}
                      </span>
                    </div>
                    {changing === tx.id && (
                      <div className="pb-3">
                        <FundPicker
                          user={user}
                          txId={tx.id}
                          label={txLabel(tx)}
                          amount={tx.amount}
                          current={fund.id}
                          candidates={candidates}
                          matchKey={matchKeyFor(tx)}
                          question={`${txLabel(tx)} ${formatShortDate(tx.date)} nên tính vào Quỹ nào?`}
                          onDone={(_, msg) => {
                            setTxNote(msg);
                            setChanging(null);
                            setAct(loadActivity(user));
                          }}
                          onCancel={() => setChanging(null)}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {txs.length > limit && (
              <button
                type="button"
                onClick={() => setLimit((l) => l + TX_PAGE)}
                className="btn-text self-start text-sm"
              >
                Xem thêm {Math.min(TX_PAGE, txs.length - limit)} khoản
              </button>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
          <section aria-labelledby="fund-cover" className="card flex flex-col gap-3">
            <h2 id="fund-cover" className="card-title">
              Đủ cho việc sắp tới chưa
            </h2>
            {!info ? (
              data.loading ? (
                <Skeleton className="h-10 w-full" />
              ) : (
                <p className="text-sm text-muted">Momchi chưa tính được nhu cầu của Quỹ này.</p>
              )
            ) : info.need > 0 && fund.type !== "saving" ? (
              <CoverageBar
                balance={cov?.balance ?? fund.balance}
                need={info.need}
                colour={toneLine(tone)}
                note={
                  cov && cov.balance > fund.balance
                    ? [needText, `Đã tính cả ${formatShortVND(cov.balance - fund.balance)} sẽ chia vào từ khoản tiền về hôm nay`]
                        .filter(Boolean)
                        .join(". ")
                    : needText
                }
                rows={analysis ? needBreakdown(fund, state.rules, analysis, state.today, info) : []}
              />
            ) : (
              <p className="text-sm text-muted">{statusSentence(fund, coverage ?? 0, info)}</p>
            )}
          </section>

          <section aria-labelledby="fund-adv" className="card flex flex-col gap-3">
            <h2 id="fund-adv" className="card-title">
              Khoản ứng đang mở
            </h2>
            {advances.length === 0 ? (
              <p className="text-sm text-muted">
                Chưa có khoản ứng nào từ Quỹ này.
              </p>
            ) : (
              <>
                <ul className="flex flex-col gap-4">
                  {advances.map((v) => (
                    <li key={v.advance.id} className="flex flex-col gap-1.5 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate font-medium text-ink">
                          {v.advance.reason || "Khoản ứng"}
                        </span>
                        <span
                          className={`tabular shrink-0 text-xs font-medium ${
                            v.daysLeft <= 3 ? "text-amber-text" : "text-muted"
                          }`}
                        >
                          {v.dueText}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Đã hoàn"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(v.progress * 100)}
                        className="h-2 overflow-hidden rounded-full bg-active"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.round(v.progress * 100)}%`, background: toneLine(tone) }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-muted">
                        <span>
                          Đã hoàn <Money amount={v.advance.repaid} format="short" />
                        </span>
                        <span>
                          Còn <Money amount={v.left} format="short" className="font-medium text-ink" /> /{" "}
                          <Money amount={v.advance.amount} format="short" /> · hạn{" "}
                          <span className="tabular">{formatShortDate(v.advance.repay_by)}</span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted">Có tiền về, Momchi hoàn khoản có hạn gần nhất trước.</p>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** Need vs balance at the true ratio: the track is max(balance, need), the fill is the balance,
 *  a tick marks the need; both ends labelled. */
function CoverageBar({
  balance,
  need,
  colour,
  note,
  rows,
}: {
  balance: number;
  need: number;
  colour: string;
  note: string;
  rows: NeedRow[];
}) {
  const have = Math.max(0, balance);
  const scale = Math.max(have, need);
  const fill = scale > 0 ? (have / scale) * 100 : 0;
  const tick = scale > 0 ? (need / scale) * 100 : 100;
  const pct = need > 0 ? Math.round((have / need) * 100) : 100;
  return (
    <div className="flex flex-col gap-2">
      <p className="tabular text-sm text-ink">
        <span className="text-xl font-semibold">{pct}%</span>
        <span className="text-muted"> nhu cầu</span>
      </p>
      <div
        role="progressbar"
        aria-label="Số dư so với nhu cầu"
        aria-valuemin={0}
        aria-valuemax={need}
        aria-valuenow={Math.min(have, need)}
        className="relative h-2 rounded-full bg-active"
      >
        <div className="h-full rounded-full" style={{ width: `${fill}%`, background: colour }} />
        {tick < 100 && (
          <span aria-hidden className="absolute -top-1 h-4 w-0.5 rounded-full bg-ink" style={{ left: `${tick}%` }} />
        )}
      </div>
      <div className="flex justify-between gap-3 text-xs text-muted">
        <span>
          Có <Money amount={have} format="short" className="font-medium text-ink" />
        </span>
        <span>
          Cần <Money amount={need} format="short" className="font-medium text-ink" />
        </span>
      </div>
      {note && <p className="text-xs leading-5 text-muted">{note}.</p>}
      {rows.length > 0 && (
        <dl className="well mt-1 flex flex-col !py-2">
          {rows.slice(0, 5).map((r, i) => (
            <div key={i} className="flex min-h-8 items-center justify-between gap-3 text-sm">
              <dt className="min-w-0">
                <span className="block truncate text-ink">{r.label}</span>
                {r.detail && <span className="tabular block text-xs leading-4 text-muted">{r.detail}</span>}
              </dt>
              <dd>
                <Money amount={r.amount} format="short" className="font-medium text-ink" />
              </dd>
            </div>
          ))}
          {rows.length > 1 && (
            <div className="mt-1 flex min-h-8 items-center justify-between gap-3 border-t border-line pt-1 text-sm">
              <dt className="font-medium text-ink">Cần tất cả</dt>
              <dd>
                <Money amount={need} format="short" className="font-semibold text-ink" />
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

/** 32px balance with "đ" as a smaller suffix matching the card ink. */
function BigMoney({ amount }: { amount: number }) {
  const n = new Intl.NumberFormat("vi-VN").format(Math.round(amount));
  const spoken = spokenVND(amount);
  return (
    <p aria-label={spoken} className="tabular text-[32px] leading-10 font-semibold text-current">
      <span aria-hidden>
        {n}
        <span className="ml-1 text-xl font-medium opacity-75">đ</span>
      </span>
      <span className="sr-only">{spoken}</span>
    </p>
  );
}
