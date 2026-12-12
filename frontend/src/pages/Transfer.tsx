import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { formatMoneyInput } from "../components/onboarding/CreateProfile";
import { useMoneyInput } from "../components/ui/useMoneyInput";
import FundMark from "../components/funds/FundMark";
import { StartOnboarding } from "../components/funds/FundGrid";
import Icon from "../components/ui/icons";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { FIELD, FIELD_ERROR, FIELD_NOTE } from "../components/ui/fields";
import { api } from "../lib/api";
import { apiDetailLines, friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { WALLET_ID, available, doneSentence, endpointOf, endpoints, initialPair, lockedUntil, moneyWords, validateTransfer, QUICK_AMOUNTS } from "../lib/transfer";
import type { Endpoint } from "../lib/transfer";
import { toneForId } from "../lib/fundStyle";
import { amountValue } from "../lib/record";
import type { ActionLog, UserState } from "../lib/types";
import { setUserState, useUserState } from "../lib/userState";

const NOTE_MAX = 60;

/** Chuyển quỹ: người dùng tự chuyển tiền giữa các Quỹ của mình, hoặc giữa Quỹ và ví MoMo.
 *  Code quyết (không qua AI); chuyển xong hoàn tác được trong 24 giờ. */
export default function Transfer() {
  const user = getCurrentUser()!;
  const [params] = useSearchParams();
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={2} label="Momchi đang mở các Quỹ…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!state.plan_approved || state.funds.length === 0) return <StartOnboarding />;
  return (
    <TransferScreen user={user} state={state} from={params.get("from")} to={params.get("to")} />
  );
}

type Side = "from" | "to";

export function TransferScreen({
  user,
  state,
  from: fromParam,
  to: toParam,
}: {
  user: string;
  state: UserState;
  from?: string | null;
  to?: string | null;
}) {
  const [pair, setPair] = useState(() => initialPair(state, fromParam, toParam));
  const [open, setOpen] = useState<Side | null>(null);
  const [amountText, setAmountText] = useState("");
  const money = useMoneyInput(setAmountText);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ action: ActionLog; text: string } | null>(null);
  const [undone, setUndone] = useState<string | null>(null);

  const src = endpointOf(state, pair.from);
  const dst = endpointOf(state, pair.to);
  const amount = amountValue(amountText);
  const check = validateTransfer(state, pair.from, pair.to, amount);
  const canSend = check.valid && !busy;
  const have = src ? available(src, state.today) : 0;

  const pick = (side: Side, id: string) => {
    setOpen(null);
    setError(null);
    // Chọn đúng nơi đang ở đầu kia thì đổi chỗ cho khỏi trùng.
    const other = side === "from" ? pair.to : pair.from;
    setPair(
      id === other
        ? { from: pair.to, to: pair.from }
        : side === "from"
          ? { from: id, to: pair.to }
          : { from: pair.from, to: id },
    );
  };

  const swap = () => {
    setError(null);
    setOpen(null);
    setPair({ from: pair.to, to: pair.from });
  };

  const submit = async () => {
    if (!canSend || !src || !dst || amount == null) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.fundTransfer(user, {
        from_fund: pair.from,
        to_fund: pair.to,
        amount,
        note: note.trim() || null,
      });
      setUserState(user, res.state);
      setDone({ action: res.action, text: doneSentence(src.name, dst.name, amount) });
      setUndone(null);
    } catch (e) {
      setError(apiDetailLines(e)[0] ?? "Momchi chưa chuyển được, bạn thử lại nha.");
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!done) return;
    setBusy(true);
    setError(null);
    try {
      await api.undoAction(user, done.action.id);
      setUserState(user, await api.state(user));
      setUndone("Đã hoàn tác, tiền về lại như trước.");
    } catch (e) {
      setError(apiDetailLines(e)[0] ?? "Momchi chưa hoàn tác được, bạn thử lại nha.");
    } finally {
      setBusy(false);
    }
  };

  const again = () => {
    setDone(null);
    setUndone(null);
    setAmountText("");
    setNote("");
    setError(null);
  };

  if (done) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <section aria-labelledby="transfer-done" className="card flex flex-col gap-3">
          <h2 id="transfer-done" className="card-title flex items-center gap-2">
            <Icon name="check" size={18} className="text-mint-text" />
            {undone ? "Đã hoàn tác" : "Chuyển xong"}
          </h2>
          <p role="status" className="text-base text-ink">
            {undone ?? done.text}
          </p>
          {error && (
            <p role="alert" className={FIELD_ERROR}>
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {!undone && (
              <button type="button" onClick={undo} disabled={busy} className="btn-text text-sm">
                Hoàn tác
              </button>
            )}
            {undone && (
              <button type="button" onClick={again} className="btn-text text-sm">
                Chuyển tiếp
              </button>
            )}
            <Link to="/home" className="btn-text text-sm">
              Về Tổng quan
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <form
      className="mx-auto flex w-full max-w-lg flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-col gap-2">
        <Picker side="from" label="Từ" state={state} chosen={src} open={open === "from"} onToggle={() => setOpen(open === "from" ? null : "from")} onPick={(id) => pick("from", id)} />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={swap}
            aria-label="Đổi chiều"
            className="flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-raised"
          >
            <Icon name="swap-vertical" size={18} />
          </button>
        </div>
        <Picker side="to" label="Đến" state={state} chosen={dst} open={open === "to"} onToggle={() => setOpen(open === "to" ? null : "to")} onPick={(id) => pick("to", id)} />
      </div>

      <section aria-label="Số tiền" className="card flex flex-col gap-3">
        <label className="flex flex-col gap-2 text-sm font-medium text-ink">
          Số tiền
          <div className="relative">
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={amountText}
              onChange={(e) => {
                money.onChange(e);
                setError(null);
              }}
              aria-invalid={check.message != null && amount != null}
              className={`${FIELD} tabular pr-8 text-right text-lg font-semibold`}
            />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">
              đ
            </span>
          </div>
          {money.hint}
        </label>
        <ul aria-label="Số tiền nhanh" className="flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map((q) => (
            <li key={q}>
              <button
                type="button"
                disabled={q > have}
                onClick={() => setAmountText(formatMoneyInput(String(q)))}
                className="inline-flex h-9 items-center rounded-full border border-control bg-surface px-3 text-sm font-medium text-ink hover:border-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                {moneyWords(q)}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              disabled={have <= 0}
              onClick={() => setAmountText(formatMoneyInput(String(have)))}
              className="inline-flex h-9 items-center rounded-full border border-control bg-surface px-3 text-sm font-medium text-ink hover:border-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Tất cả
            </button>
          </li>
        </ul>
        {check.message && amount != null && (
          <p role="alert" className={FIELD_ERROR}>
            {check.message}
          </p>
        )}
        <label className="flex flex-col gap-2 text-sm font-medium text-ink">
          Ghi chú (không bắt buộc)
          <input
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Đi chơi cuối tuần"
            className={FIELD}
          />
        </label>
      </section>

      {error && (
        <p role="alert" className={FIELD_ERROR}>
          {error}
        </p>
      )}
      <button type="submit" disabled={!canSend} className="btn btn-primary w-full">
        {amount && amount > 0 ? `Chuyển ${moneyWords(amount)}` : "Chuyển"}
      </button>
      <p className={`${FIELD_NOTE} text-center`}>Chuyển xong, bạn hoàn tác được trong 24 giờ.</p>
    </form>
  );
}

function sub(e: Endpoint, today: string): { text: string; note?: string; muted?: boolean } {
  const until = lockedUntil(e.fund, today);
  if (until) {
    const [, m, d] = until.split("-");
    return { text: "Đang khóa để dành", note: `Mở khóa ngày ${Number(d)}/${Number(m)}, tiền chỉ vào được.`, muted: true };
  }
  const can = available(e, today);
  if (e.fund?.type === "buffer") {
    return {
      text: `Có thể chuyển ${moneyWords(can)}`,
      note: 'Chỉ phần vượt mức dự phòng. Còn lại dùng qua "Cần tiền gấp".',
    };
  }
  return { text: `Có thể chuyển ${moneyWords(can)}` };
}

function Picker({
  side,
  label,
  state,
  chosen,
  open,
  onToggle,
  onPick,
}: {
  side: Side;
  label: string;
  state: UserState;
  chosen: Endpoint | null;
  open: boolean;
  onToggle: () => void;
  onPick: (id: string) => void;
}) {
  const today = state.today;
  const row = (e: Endpoint) => {
    const s = sub(e, today);
    return (
      <>
        <FundMark fund={e.fund} tone={e.fund ? undefined : toneForId(WALLET_ID)} size={40} />
        <span className="flex min-w-0 flex-1 flex-col text-left">
          <span className="truncate text-sm font-semibold text-ink">{e.name}</span>
          <span className={`text-xs ${s.muted ? "text-muted" : "text-ink"}`}>{side === "from" ? s.text : `Đang có ${moneyWords(Math.max(0, e.balance))}`}</span>
          {side === "from" && s.note && <span className="text-xs text-muted">{s.note}</span>}
        </span>
      </>
    );
  };
  return (
    <section aria-label={label} className="card flex flex-col gap-2 !p-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${label}: ${chosen?.name ?? "chọn nơi chuyển"}`}
        className="flex w-full items-center gap-3 rounded-xl text-left"
      >
        <span className="w-9 shrink-0 text-xs font-medium text-muted">{label}</span>
        {chosen ? row(chosen) : <span className="flex-1 text-sm text-muted">Chọn nơi chuyển</span>}
        <Icon name="chevron-down" size={16} className={`shrink-0 text-muted ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul role="listbox" aria-label={`Chọn nơi ${label.toLowerCase()}`} className="flex flex-col border-t border-line pt-1">
          {endpoints(state).map((e) => (
            <li key={e.id} role="option" aria-selected={e.id === chosen?.id}>
              <button
                type="button"
                onClick={() => onPick(e.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-1 py-2 hover:bg-raised ${e.id === chosen?.id ? "bg-raised" : ""}`}
              >
                {row(e)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
