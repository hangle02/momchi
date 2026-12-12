import { useState } from "react";
import { api } from "../../lib/api";
import { apiDetailLines } from "../../lib/errors";
import { formatFullDate, formatShortVND } from "../../lib/format";
import { groupBalance, groupCollected } from "../../lib/types";
import type { GroupFund, UserState } from "../../lib/types";
import { setUserState } from "../../lib/userState";
import { moneyValue } from "../onboarding/CreateProfile";
import CopyMessage from "../ui/CopyMessage";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { useMoneyInput } from "../ui/useMoneyInput";

/** Quỹ nhóm tạm nhờ gia đình góp (tạo khi duyệt gợi ý ở Cần tiền gấp). Bản demo không có người
 *  khác góp thật: bạn tự ghi lúc người thân chuyển, rồi rút về ví khi cần dùng. */
export default function GroupFundCard({ user, group }: { user: string; group: GroupFund }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const collected = groupCollected(group);
  const balance = groupBalance(group);
  const pct = Math.min(100, Math.round((collected / group.target) * 100));

  const run = async (call: () => Promise<UserState>) => {
    setBusy(true);
    setError(null);
    try {
      setUserState(user, await call());
      return true;
    } catch (e) {
      setError(apiDetailLines(e)[0] ?? "Momchi chưa làm được, bạn thử lại nha.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="flex flex-col gap-3 border-t border-rule pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{group.name}</p>
          <p className="text-xs text-muted">
            Nhờ góp {formatShortVND(group.target)}
            {group.due ? ` · mong có trước ${formatFullDate(group.due)}` : ""}
          </p>
        </div>
        <Money amount={balance} format="short" className="shrink-0 text-sm font-semibold text-ink" />
      </div>

      <div
        className="h-2 overflow-hidden rounded-full bg-rule"
        role="progressbar"
        aria-label="Đã góp"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
      <p className="tabular text-xs text-muted">
        Đã góp {formatShortVND(collected)} / {formatShortVND(group.target)}
        {group.withdrawn > 0 ? ` · đã rút về ví ${formatShortVND(group.withdrawn)}` : ""}
      </p>

      {group.contributions.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-ink">
          {group.contributions.map((c, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span>{c.who || "Người thân"} góp</span>
              <span className="tabular text-muted">
                {formatShortVND(c.amount)} · {formatFullDate(c.date)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {group.message && collected === 0 && (
        <CopyMessage text={group.message} title="Lời nhờ gia đình, bạn tự gửi nha" />
      )}

      {adding ? (
        <ContributeForm
          busy={busy}
          onCancel={() => setAdding(false)}
          onSubmit={async (amount, who) => {
            if (await run(() => api.contributeGroupFund(user, group.id, amount, who))) setAdding(false);
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} />
            Ghi tiền góp
          </button>
          {balance > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => run(() => api.withdrawGroupFund(user, group.id))}
            >
              Rút {formatShortVND(balance)} về ví
            </button>
          )}
          {balance === 0 && (
            <button
              type="button"
              className="btn btn-text"
              disabled={busy}
              onClick={() => run(() => api.closeGroupFund(user, group.id))}
            >
              Đóng Quỹ nhóm
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-amber-text">
          <Icon name="alert" size={14} className="mt-0.5" />
          {error}
        </p>
      )}
    </article>
  );
}

function ContributeForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (amount: number, who: string) => void;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [who, setWho] = useState("");
  const money = useMoneyInput(setAmount);
  const value = moneyValue(amount);
  const ok = value != null && value > 0;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSubmit(value, who.trim());
      }}
    >
      <label className={FIELD_LABEL}>
        Số tiền người thân góp
        <input
          className={FIELD}
          inputMode="numeric"
          placeholder="VD 500.000"
          value={amount}
          onChange={money.onChange}
        />
        {money.hint}
      </label>
      <label className={FIELD_LABEL}>
        Ai góp (không bắt buộc)
        <input
          className={FIELD}
          maxLength={40}
          placeholder="VD Mẹ"
          value={who}
          onChange={(e) => setWho(e.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-secondary" disabled={busy || !ok}>
          {busy ? "Đang ghi…" : "Ghi lại"}
        </button>
        <button type="button" className="btn btn-text" disabled={busy} onClick={onCancel}>
          Thôi
        </button>
      </div>
    </form>
  );
}
