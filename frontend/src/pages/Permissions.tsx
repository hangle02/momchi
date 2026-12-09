// Màn "Quyền của Momchi" (design.md §7G, spec rescue-chat-permissions R4).
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import ActionLogList from "../components/home/ActionLogList";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import MomchiBubble from "../components/ui/MomchiBubble";
import Money from "../components/ui/Money";
import ProposalList from "../components/rules/ProposalList";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { isRealUser } from "../lib/auth";
import {
  ACTION_ROWS,
  FLOAT_CHOICES,
  LEVELS,
  MAX_AUTO_CHOICES,
  NEVER_AUTO_TEXT,
  SNOOZE_CHOICES,
  applyPreset,
  customCount,
  isDirty,
  levelOf,
  maxAutoLabel,
  presetDesc,
  routingOn,
  sanitized,
  walletFloatAsk,
  withLevel,
  withRouting,
} from "../lib/autonomyView";
import { AUTONOMY_OPTIONS, routingOffNote } from "../lib/onboarding";
import { decisionFailure, friendlyError } from "../lib/errors";
import { formatShortVND, getCurrentUser } from "../lib/format";
import { toneForId } from "../lib/fundStyle";
import { walletFloatTarget } from "../lib/payments";
import { stripEmoji } from "../lib/proposalView";
import type {
  ActionLog,
  AutonomyLevel,
  AutonomySettings,
  ChatMessage,
  Proposal,
  UserState,
} from "../lib/types";
import { WALLET_ID } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, setUserState, useUserState } from "../lib/userState";

interface PermissionsData {
  proposals: Proposal[];
  actions: ActionLog[];
}

// GET /autonomy trước: backend tạo Lời dặn "Nâng mức tự động" mới nếu đủ điều kiện.
async function loadPermissions(user: string): Promise<PermissionsData> {
  await api.autonomy(user);
  const [proposals, actions] = await Promise.all([api.proposals(user, "pending"), api.actionsLog(user)]);
  return { proposals, actions };
}

export default function Permissions() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  const data = useAsync(() => loadPermissions(user), [user]);
  if ((!state && loading) || (data.loading && !data.data)) {
    return <SkeletonCards count={3} label="Momchi đang mở phần Quyền…" />;
  }
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!data.data) return <ErrorState {...friendlyError(data.error)} onRetry={data.reload} />;
  return <PermissionsView user={user} state={state} data={data.data} reload={data.reload} />;
}

/** Câu nhắc chỗ bật / tạm dừng Momchi: khách và demo ở nhóm "Bản demo" (DemoBar), tài khoản thật ở
 *  nhóm "Sổ của bạn" (AccountBar). */
export function pauseHint(paused: boolean, real: boolean): string {
  const where = real ? "phần Sổ của bạn" : "phần Bản demo";
  return paused
    ? `Momchi đang tạm dừng (chỉ gợi ý). Bật lại ở ${where}.`
    : `Momchi đang hoạt động. Tạm dừng ở ${where}.`;
}

export function PermissionsView({
  user,
  state,
  data,
  reload,
  initialTuningOpen = false,
  initialNeverOpen = false,
}: {
  user: string;
  state: UserState;
  data: PermissionsData;
  reload: () => void;
  /** Mở sẵn "Tùy chỉnh từng việc" (mặc định đóng; dùng cho test). */
  initialTuningOpen?: boolean;
  /** Mở sẵn danh sách "Xem chi tiết" của phần không bao giờ tự làm (mặc định đóng). */
  initialNeverOpen?: boolean;
}) {
  const saved = state.autonomy;
  const [draft, setDraft] = useState<AutonomySettings | null>(null);
  const [tuningOpen, setTuningOpen] = useState(initialTuningOpen);
  const [neverOpen, setNeverOpen] = useState(initialNeverOpen);
  const presetName = useId();
  const switchLabel = useId();
  const switchDesc = useId();
  const tuningId = useId();
  const neverId = useId();
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const raise = data.proposals.filter((p) => p.kind === "raise_autonomy");

  // `paused` đổi ở nút trên header, không sửa ở đây: luôn lấy theo state mới nhất.
  const current: AutonomySettings = {
    ...(draft ?? saved),
    paused: saved.paused,
  };
  const dirty = draft != null && isDirty(current, saved);
  const edit = (next: AutonomySettings) => {
    setDraft(next);
    setSaveMsg(null);
  };

  const save = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      await api.updateAutonomy(user, sanitized(current));
      await refreshState(user);
      setDraft(null);
      setSaveMsg({ ok: true, text: "Momchi đã lưu quyền của bạn rồi nha." });
    } catch (e) {
      setSaveMsg({
        ok: false,
        text: decisionFailure(e, "Momchi chưa lưu được, bạn thử lại giúp Momchi nha.").message,
      });
    } finally {
      setSaving(false);
    }
  };

  const custom = customCount(current);
  const routing = routingOn(current);

  // Bố cục cài đặt (spec §6, sheet "settings-two-column"): mỗi phần một hàng, cột nhãn 360 + panel
  // (#f7f0f3, bo 16, không viền), các phần cách nhau bằng đường kẻ 1px. Dưới 1280: nhãn nằm trên panel.
  return (
    <div className="flex flex-col">
      <p
        role="status"
        className={`inline-flex items-center gap-2 self-start rounded-full px-3.5 py-1.5 text-xs font-semibold ${
          saved.paused ? "bg-amber-soft text-amber-text" : "bg-mint-soft text-mint-text"
        }`}
      >
        <Icon name={saved.paused ? "pause" : "check"} size={14} />
        {pauseHint(saved.paused, isRealUser(user))}
      </p>

      {raise.length > 0 && (
        <SettingsRow title="Momchi hỏi bạn" desc="Momchi chỉ hỏi, không tự nâng mức.">
          <ProposalList
            user={user}
            state={state}
            proposals={raise}
            onDecided={() => {
              setDraft(null);
              reload();
            }}
            onStale={reload}
          />
        </SettingsRow>
      )}

      <SettingsRow title="Momchi được làm gì" desc="Chọn một mức, đổi lại lúc nào cũng được.">
        <fieldset className="grid gap-2">
          <legend className="sr-only">Mức tự động</legend>
          {AUTONOMY_OPTIONS.map((o) => {
            const checked = o.level === current.default_level;
            return (
              <label
                key={o.level}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                  checked ? "border-transparent bg-active" : "border-line bg-surface hover:border-control"
                }`}
              >
                <input
                  type="radio"
                  name={presetName}
                  value={o.level}
                  checked={checked}
                  onChange={() => edit(applyPreset(current, o.level))}
                  className="mt-0.5 size-4 shrink-0 accent-ink"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-ink">{o.title}</span>
                  <span className="text-sm text-muted">{presetDesc(o.level, current.max_auto_amount)}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
          <div className="min-w-0">
            <p id={switchLabel} className="text-sm font-semibold text-ink">
              Tự trừ đúng Quỹ khi thanh toán
            </p>
            {!routing && (
              <p id={switchDesc} className="mt-1 text-xs text-muted" aria-live="polite">
                {routingOffNote(current.default_level)}
              </p>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={routing}
            aria-labelledby={switchLabel}
            aria-describedby={routing ? undefined : switchDesc}
            onClick={() => edit(withRouting(current, !routing))}
            className="relative flex min-h-11 min-w-12 shrink-0 items-center"
          >
            <span
              aria-hidden
              className={`h-6 w-11 rounded-full transition-colors ${routing ? "bg-mint-text" : "bg-control"}`}
            />
            <span
              aria-hidden
              className={`absolute size-5 rounded-full bg-white shadow-sm transition-[left] ${
                routing ? "left-[22px]" : "left-0.5"
              }`}
            />
            <span className="sr-only">{routing ? "Đang bật" : "Đang tắt"}</span>
          </button>
        </div>

        {custom > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            Bạn đang đặt riêng {custom} việc.
            <button
              type="button"
              onClick={() => edit(applyPreset(current, current.default_level))}
              className="min-h-11 font-medium text-ink underline-offset-4 hover:underline"
            >
              Về mặc định
            </button>
          </p>
        )}

        <div className="mt-3">
          <button
            type="button"
            aria-expanded={tuningOpen}
            aria-controls={tuningOpen ? tuningId : undefined}
            onClick={() => setTuningOpen((o) => !o)}
            className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink underline-offset-4 hover:underline"
          >
            Tùy chỉnh từng việc
            <Icon name="chevron-right" size={16} className={`transition-transform ${tuningOpen ? "rotate-90" : ""}`} />
          </button>
          {tuningOpen && (
            <div id={tuningId} className="pt-2">
              <ul className="flex flex-col">
                {ACTION_ROWS.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-col gap-2 border-b border-line py-3 first:pt-0 md:flex-row md:items-center md:justify-between md:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{r.label}</p>
                      <p className="text-xs text-muted">{r.hint}</p>
                    </div>
                    <LevelPicker
                      name={r.label}
                      value={levelOf(current, r.id)}
                      onChange={(lv) => edit(withLevel(current, r.id, lv))}
                    />
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2 pt-4">
                <p className="text-sm font-medium text-ink">Hạn mức mỗi lần tự động</p>
                <Chips
                  label="Hạn mức mỗi lần tự động"
                  options={uniqueSorted([...MAX_AUTO_CHOICES, current.max_auto_amount])}
                  value={current.max_auto_amount}
                  money
                  text={(n) => formatShortVND(n)}
                  onChange={(n) => edit({ ...current, max_auto_amount: n })}
                />
                <p className="text-xs text-muted">
                  {maxAutoLabel(current.max_auto_amount)}. Vượt mức này, Momchi hỏi bạn trước.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-4">
                <p className="text-sm font-medium text-ink">Bỏ qua thì không hỏi lại trong</p>
                <Chips
                  label="Số ngày không hỏi lại"
                  options={uniqueSorted([...SNOOZE_CHOICES, current.snooze_days])}
                  value={current.snooze_days}
                  text={(n) => `${n} ngày`}
                  onChange={(n) => edit({ ...current, snooze_days: n })}
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          {saveMsg && (
            <p
              role={saveMsg.ok ? "status" : "alert"}
              className={`flex flex-1 items-start gap-1.5 text-sm font-medium ${
                saveMsg.ok ? "text-mint-text" : "text-amber-text"
              }`}
            >
              <Icon name={saveMsg.ok ? "check" : "alert"} size={16} className="mt-0.5" />
              {saveMsg.text}
            </p>
          )}
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={save}
            className={`btn min-h-11 ${dirty ? "btn-primary" : "btn-secondary"}`}
          >
            {saving ? "Đang lưu…" : dirty ? "Lưu quyền" : "Chưa có gì thay đổi"}
          </button>
        </div>
      </SettingsRow>

      <SettingsRow title="Momchi không bao giờ tự làm" desc="Ở mọi mức, kể cả “Tự làm việc nhỏ, báo sau”.">
        <p className="flex items-start gap-2 text-sm text-ink">
          <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-muted" />
          <span>Momchi không bao giờ tự chi tiền ra ngoài, tạo hay đóng Quỹ, nhắn tin cho người khác hay vay tiền.</span>
        </p>
        <button
          type="button"
          aria-expanded={neverOpen}
          aria-controls={neverOpen ? neverId : undefined}
          onClick={() => setNeverOpen((o) => !o)}
          className="mt-1 flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink underline-offset-4 hover:underline"
        >
          Xem chi tiết
          <Icon name="chevron-right" size={16} className={`transition-transform ${neverOpen ? "rotate-90" : ""}`} />
        </button>
        {neverOpen && (
          <ul id={neverId} className="flex flex-col">
            {NEVER_AUTO_TEXT.map((t) => (
              <li
                key={t}
                className="flex min-h-11 items-center gap-3 border-b border-line text-sm text-ink last:border-b-0"
              >
                <Icon name="lock" size={16} className="text-muted" />
                {t}
              </li>
            ))}
          </ul>
        )}
      </SettingsRow>

      <LockedFunds user={user} state={state} />
      <WalletFloat user={user} state={state} />

      <SettingsRow
        title="Momchi đã làm gì"
        desc="Việc Momchi đã làm cho bạn. Mỗi việc hoàn tác được trong 24 giờ."
      >
        <ActionLogList
          user={user}
          actions={data.actions.map((a) => ({
            ...a,
            description: stripEmoji(a.description),
            reason: stripEmoji(a.reason),
          }))}
          funds={state.funds}
          today={state.today}
          onUndone={() => {
            // Hoàn tác đổi số dư: tải lại state và Nhật ký.
            void refreshState(user);
            reload();
          }}
          onChanged={() => {
            void refreshState(user);
            reload();
          }}
        />
      </SettingsRow>
    </div>
  );
}

/** Một phần cài đặt: cột nhãn (tiêu đề, mô tả, tóm tắt) + panel. */
function SettingsRow({
  title,
  desc,
  summary,
  children,
}: {
  title: string;
  desc?: string;
  summary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4 border-b border-line py-8 last:border-b-0 xl:grid-cols-[360px_minmax(0,1fr)] xl:gap-8">
      <div className="flex flex-col gap-1 xl:sticky xl:top-8 xl:self-start xl:pt-1">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {desc && <p className="text-sm text-muted">{desc}</p>}
        {summary && <p className="mt-2 text-sm text-muted">{summary}</p>}
      </div>
      <div className="min-w-0 rounded-2xl bg-raised p-4">{children}</div>
    </section>
  );
}

function uniqueSorted(nums: number[]): number[] {
  return [...new Set(nums)].sort((a, b) => a - b);
}

/** 3 mức trong một rãnh phân đoạn: nền rãnh xám hồng, mức đang chọn là viên trắng. */
function LevelPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: AutonomyLevel;
  onChange: (l: AutonomyLevel) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={`Mức tự động: ${name}`}
      className="grid w-full shrink-0 grid-cols-3 gap-0.5 rounded-full bg-active p-0.5 md:w-[352px]"
    >
      {LEVELS.map((l) => {
        const on = l.id === value;
        return (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={on}
            title={l.hint}
            onClick={() => onChange(l.id)}
            className={`min-h-11 whitespace-nowrap rounded-full px-2 text-xs md:min-h-8 ${
              on
                ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "text-muted hover:text-ink"
            }`}
          >
            {l.label}
          </button>
        );
      })}
    </div>
  );
}

function Chips({
  label,
  options,
  value,
  text,
  money = false,
  onChange,
}: {
  label: string;
  options: number[];
  value: number;
  text: (n: number) => string;
  money?: boolean;
  onChange: (n: number) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((n) => {
        const on = n === value;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(n)}
            className={`tabular flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm md:min-h-9 ${
              on
                ? "border-ink bg-surface font-semibold text-ink"
                : "border-control bg-surface text-muted hover:text-ink"
            }`}
          >
            {on && <Icon name="check" size={14} />}
            {money ? <Money amount={n} format="short" /> : text(n)}
          </button>
        );
      })}
    </div>
  );
}

function LockedFunds({ user, state }: { user: string; state: UserState }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toggle = async (fundId: string, locked: boolean) => {
    setBusy(fundId);
    setError(null);
    try {
      setUserState(user, await api.setAiLock(user, fundId, locked));
    } catch {
      setError("Momchi chưa đổi được, bạn thử lại sau nha.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <SettingsRow
      title="Khóa với Momchi (mức 1)"
      desc="Momchi không tự chuyển tiền vào hay ra Quỹ đã khóa."
    >
      {state.funds.length === 0 ? (
        <p className="text-sm text-muted">Chưa có Quỹ nào.</p>
      ) : (
        <ul className="flex flex-col">
          {state.funds.map((f) => (
            <li
              key={f.id}
              className="flex min-h-14 items-center gap-3 border-b border-line text-sm last:border-b-0"
            >
              <FundMark fund={f} size={32} />
              <Link to={`/funds/${encodeURIComponent(f.id)}`} className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-ink">{f.name}</span>
                {f.saving_lock && f.saving_lock.until > state.today ? (
                  <span className="text-xs font-medium text-ink">Đang khóa để dành (mức 2)</span>
                ) : (
                  f.ai_locked && <span className="text-xs font-medium text-ink">Đang khóa với Momchi</span>
                )}
              </Link>
              <button
                type="button"
                role="switch"
                aria-checked={f.ai_locked}
                aria-label={`Khóa ${f.name} với Momchi`}
                disabled={busy === f.id}
                onClick={() => toggle(f.id, !f.ai_locked)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${f.ai_locked ? "bg-ink" : "bg-control"}`}
              >
                <span
                  className={`absolute top-0.5 size-5 rounded-full bg-surface transition-all ${f.ai_locked ? "left-[22px]" : "left-0.5"}`}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-coral-text">
          {error}
        </p>
      )}
    </SettingsRow>
  );
}

/** Mức ví đệm: chọn mức mới → nhờ Momchi soạn Lời dặn trong chat; bạn duyệt mới đổi quy tắc. */
function WalletFloat({ user, state }: { user: string; state: UserState }) {
  const target = walletFloatTarget(state.rules);
  const [asked, setAsked] = useState<ChatMessage | null>(null);
  const [askedAmount, setAskedAmount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const ask = async (amount: number) => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      setAskedAmount(amount);
      setAsked(await api.chat(user, walletFloatAsk(amount)));
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa soạn được việc cần duyệt, bạn thử lại giúp Momchi nha.").message);
    } finally {
      setBusy(false);
    }
  };

  const onDecided = (next: Proposal, msg: string) => {
    setAsked((a) =>
      a
        ? {
            ...a,
            proposals: a.proposals.map((p) => (p.id === next.id ? next : p)),
          }
        : a,
    );
    setNote(msg);
  };

  let body: ReactNode;
  if (!state.plan_approved || state.funds.length === 0) {
    body = <p className="text-sm text-muted">Bạn duyệt kế hoạch Quỹ xong thì Momchi mới giữ tiền sẵn trong ví giúp bạn nha.</p>;
  } else {
    body = (
      <>
        <div className="flex items-center gap-3">
          <FundMark tone={toneForId(WALLET_ID)} size={32} />
          <p className="text-sm text-ink">
            {target > 0 ? (
              <>
                Momchi đang giữ sẵn <Money amount={target} className="font-semibold" /> trong ví cho Grab,
                Shopee… Mỗi lần ví bị trừ, Momchi nạp lại từ đúng Quỹ.
              </>
            ) : (
              "Chưa có quy tắc tiền sẵn trong ví nào."
            )}
          </p>
        </div>
        <div role="group" aria-label="Chọn mức tiền sẵn trong ví mới" className="flex flex-wrap gap-2">
          {FLOAT_CHOICES.filter((n) => n !== target).map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              onClick={() => void ask(n)}
              className="btn btn-secondary min-h-11 md:min-h-9"
            >
              Đổi thành {formatShortVND(n)}
            </button>
          ))}
        </div>
      </>
    );
  }

  return (
    <SettingsRow
      title="Mức tiền sẵn trong ví"
      desc="Momchi không tự đổi quy tắc: bạn chọn mức, Momchi soạn sẵn, bạn duyệt mới đổi."
    >
      <div className="flex flex-col gap-3">
        {body}
        {busy && (
          <p role="status" className="text-sm text-muted">
            Momchi đang soạn việc cần duyệt…
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-amber-text">
            <Icon name="alert" size={16} className="mt-0.5" />
            {error}
          </p>
        )}
        {asked && (
          <div className="flex flex-col gap-3">
            {asked.proposals.length > 0 ? (
              <>
                <MomchiBubble>{stripEmoji(asked.text)}</MomchiBubble>
                <ProposalList user={user} state={state} proposals={asked.proposals} onDecided={onDecided} />
              </>
            ) : (
              <FloatNoProposal amount={askedAmount} />
            )}
          </div>
        )}
        {note && (
          <p role="status" className="flex items-start gap-1.5 text-sm font-medium text-mint-text">
            <Icon name="check" size={16} className="mt-0.5" />
            {note}
          </p>
        )}
      </div>
    </SettingsRow>
  );
}

/** Chat không soạn được Lời dặn đổi ví đệm: không hiện câu thô của chat, mời bạn nhắn thẳng với Momchi. */
export function FloatNoProposal({ amount }: { amount: number }) {
  return (
    <MomchiBubble
      actions={
        <Link
          to="/chat"
          state={{ draft: walletFloatAsk(amount) }}
          className="btn btn-secondary min-h-11 self-start"
        >
          Nhắn Momchi ở Hỏi Momchi
        </Link>
      }
    >
      Momchi chưa soạn sẵn được việc đổi mức tiền sẵn trong ví thành {formatShortVND(amount)}. Bạn qua phần Hỏi Momchi,
      Momchi đã điền sẵn câu này, bạn gửi là Momchi soạn tiếp nha.
    </MomchiBubble>
  );
}
