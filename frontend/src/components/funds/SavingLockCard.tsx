import { useState } from "react";
import { api } from "../../lib/api";
import { isRealUser } from "../../lib/auth";
import { addDays } from "../../lib/coverage";
import { apiDetailLines } from "../../lib/errors";
import { formatFullDate, formatShortVND } from "../../lib/format";
import {
  canLock,
  costLine,
  lockedOn,
  lockPresets,
  readyLabel,
  unlockErrors,
  unlockReady,
  UNLOCK_WAIT_HOURS,
} from "../../lib/savingLock";
import type { Fund, UserState } from "../../lib/types";
import { setUserState } from "../../lib/userState";
import { formatMoneyInput, moneyValue } from "../onboarding/CreateProfile";
import { FIELD } from "../ui/fields";
import Icon from "../ui/icons";

/** Khóa để dành trên trang Quỹ: khóa tới một ngày; mở sớm phải gõ lý do + tên Quỹ và chờ 24 giờ. */
export default function SavingLockCard({ user, state, fund }: { user: string; state: UserState; fund: Fund }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  if (!canLock(fund)) return null;

  const today = state.today;
  const lock = fund.saving_lock ?? null;
  const active = lockedOn(fund, today);

  const run = async (call: () => Promise<UserState>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      setUserState(user, await call());
      after?.();
    } catch (err) {
      setError(apiDetailLines(err)[0] ?? "Momchi chưa làm được, bạn thử lại sau nha.");
    } finally {
      setBusy(false);
    }
  };

  const req = lock?.unlock ?? null;

  return (
    <section aria-labelledby="saving-lock" className="card flex flex-col gap-3">
      <h2 id="saving-lock" className="card-title flex items-center gap-2">
        <Icon name="lock" size={18} className="text-muted" />
        Khóa để dành
      </h2>

      {!active && (
        <>
          {lock ? (
            <p className="text-sm text-ink">
              Khóa đã hết hạn ngày {formatFullDate(lock.until)}. Tiền trong Quỹ dùng bình thường được rồi.
            </p>
          ) : (
            <p className="text-sm text-muted">
              Tiền chỉ vào, không ra cho tới ngày bạn chọn: không thanh toán, không chuyển, Momchi cũng không ứng
              từ Quỹ này. Muốn dùng sớm phải nêu lý do và chờ {UNLOCK_WAIT_HOURS} giờ.
            </p>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Khóa tới">
            {lockPresets(today, fund.deadline).map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={busy}
                onClick={() => run(() => api.setSavingLock(user, fund.id, p.until))}
                className="btn btn-secondary min-h-11 text-sm"
              >
                {p.label} · tới {formatFullDate(p.until)}
              </button>
            ))}
          </div>
          {lock && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => api.clearSavingLock(user, fund.id))}
              className="btn-text self-start text-sm"
            >
              Bỏ khóa
            </button>
          )}
        </>
      )}

      {active && lock && !req && !asking && (
        <>
          <p className="text-sm text-ink">
            Đang khóa tới <strong className="font-semibold">{formatFullDate(lock.until)}</strong>. Tiền chỉ vào,
            không ra.
          </p>
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="btn-text self-start text-sm"
          >
            Muốn dùng tiền này sớm?
          </button>
        </>
      )}

      {active && lock && !req && asking && (
        <UnlockForm
          fund={fund}
          today={today}
          busy={busy}
          onCancel={() => setAsking(false)}
          onSubmit={(body) => run(() => api.askUnlock(user, fund.id, body), () => setAsking(false))}
        />
      )}

      {req && (
        <div className="well flex flex-col gap-2">
          {unlockReady(req, today) ? (
            <>
              <p className="text-sm font-semibold text-ink">Đã đủ {UNLOCK_WAIT_HOURS} giờ.</p>
              <p className="text-xs text-muted">Lý do: {req.reason}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api.completeUnlock(user, fund.id))}
                  className="btn btn-secondary min-h-11"
                >
                  {req.amount > 0
                    ? `Rút ${formatShortVND(Math.min(req.amount, fund.balance))} về ví`
                    : "Bỏ khóa"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api.cancelUnlock(user, fund.id))}
                  className="btn-text text-sm"
                >
                  Thôi, giữ lại
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Icon name="clock" size={16} className="text-muted" />
                Sẽ mở lúc {readyLabel(req.ready_at)}
              </p>
              <p className="text-xs text-muted">
                {req.amount > 0 ? `Rút ${formatShortVND(req.amount)}` : "Bỏ khóa"}
                {req.end_lock && req.amount > 0 ? " rồi bỏ khóa" : ""} · Lý do: {req.reason}
              </p>
              <p className="text-xs text-muted">
                Chờ một ngày để chắc đây không phải quyết định vội, hay lời giục của ai đó. Đổi ý thì hủy được.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api.cancelUnlock(user, fund.id))}
                  className="btn btn-secondary min-h-11"
                >
                  Hủy yêu cầu
                </button>
                {!isRealUser(user) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => api.setClock(user, addDays(today, 1)))}
                    className="btn-text text-sm"
                  >
                    Bản demo: sang ngày mai
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-coral-text">
          {error}
        </p>
      )}
    </section>
  );
}

function UnlockForm({
  fund,
  today,
  busy,
  onCancel,
  onSubmit,
}: {
  fund: Fund;
  today: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (body: { amount: number; reason: string; confirm_name: string; end_lock: boolean }) => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [endLock, setEndLock] = useState(false);
  const [touched, setTouched] = useState(false);
  const value = moneyValue(amount);
  const errors = touched ? unlockErrors(fund, { amount: value, reason, confirm, endLock }) : {};

  const submit = () => {
    setTouched(true);
    if (Object.keys(unlockErrors(fund, { amount: value, reason, confirm, endLock })).length > 0) return;
    onSubmit({ amount: value ?? 0, reason: reason.trim(), confirm_name: confirm, end_lock: endLock });
  };

  return (
    <div className="well flex flex-col gap-3" role="group" aria-label="Xin mở khóa sớm">
      <p className="rounded-xl bg-amber-soft px-3 py-2 text-sm text-amber-text">{costLine(fund, today, value ?? 0)}</p>
      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Muốn rút bao nhiêu
        <input
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          placeholder={`Tối đa ${formatShortVND(fund.balance)}`}
          onChange={(e) => setAmount(formatMoneyInput(e.target.value))}
          aria-invalid={errors.amount ? true : undefined}
          className={`${FIELD} tabular`}
        />
        {errors.amount && <span role="alert" className="text-xs font-normal text-coral-text">{errors.amount}</span>}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={endLock} onChange={(e) => setEndLock(e.target.checked)} />
        Rút xong thì bỏ khóa luôn
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Vì sao cần dùng sớm?
        <textarea
          value={reason}
          maxLength={200}
          rows={2}
          placeholder="VD: Đóng học phí kỳ hè sớm hơn dự kiến"
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={errors.reason ? true : undefined}
          className={`${FIELD} py-2`}
        />
        {errors.reason && <span role="alert" className="text-xs font-normal text-coral-text">{errors.reason}</span>}
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Gõ lại tên Quỹ để xác nhận: “{fund.name}”
        <input
          value={confirm}
          autoComplete="off"
          onPaste={(e) => e.preventDefault()}
          onChange={(e) => setConfirm(e.target.value)}
          aria-invalid={errors.confirm ? true : undefined}
          className={FIELD}
        />
        {errors.confirm && <span role="alert" className="text-xs font-normal text-coral-text">{errors.confirm}</span>}
      </label>
      <p className="text-xs text-muted">Gửi xong phải chờ {UNLOCK_WAIT_HOURS} giờ mới rút được. Trong lúc chờ bạn hủy được.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={submit} className="btn btn-secondary min-h-11">
          Gửi yêu cầu mở
        </button>
        <button type="button" onClick={onCancel} className="btn-text text-sm">
          Thôi
        </button>
      </div>
    </div>
  );
}
