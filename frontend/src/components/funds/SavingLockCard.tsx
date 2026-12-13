import { useState } from "react";
import { api } from "../../lib/api";
import { isRealUser } from "../../lib/auth";
import { addDays } from "../../lib/coverage";
import { apiDetailLines } from "../../lib/errors";
import { formatFullDate, formatShortDate, formatShortVND } from "../../lib/format";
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
import { moneyValue } from "../onboarding/CreateProfile";
import { useMoneyInput } from "../ui/useMoneyInput";
import { FIELD } from "../ui/fields";
import Icon from "../ui/icons";

/** "Khóa Quỹ" trên trang Quỹ, hai mức: (1) khóa với Momchi — Momchi không tự chuyển vào / ra, bạn vẫn
 *  dùng; (2) khóa để dành — cả bạn cũng không lấy ra tới ngày hẹn, mở sớm phải chờ 24 giờ. */
export default function SavingLockCard({ user, state, fund }: { user: string; state: UserState; fund: Fund }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const lockable = canLock(fund);

  const today = state.today;
  const lock = fund.saving_lock ?? null;
  const active = lockedOn(fund, today);
  const req = lock?.unlock ?? null;
  // Mặc định thu gọn 1 dòng để không chiếm đầu trang Chi tiết Quỹ; tự mở nếu đang có yêu cầu mở khóa.
  const [open, setOpen] = useState(Boolean(req));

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

  const statusSummary = req
    ? "Đang chờ mở khóa"
    : active && lock
      ? `Khóa để dành tới ${formatShortDate(lock.until)}`
      : fund.ai_locked
        ? "Khóa với Momchi"
        : "Đang mở";

  return (
    <section aria-labelledby="saving-lock" className="card flex flex-col gap-3 !p-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="saving-lock-body"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center gap-2.5 text-left"
      >
        <Icon name="lock" size={18} className="shrink-0 text-muted" />
        <span id="saving-lock" className="card-title min-w-0 flex-1">
          Khóa Quỹ
        </span>
        <span className="shrink-0 text-xs font-medium text-muted">{statusSummary}</span>
        <Icon
          name="chevron-down"
          size={16}
          className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div id="saving-lock-body" className="flex flex-col gap-3 border-t border-rule pt-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Mức 1 · Khóa với Momchi</p>
              <p className="text-xs leading-5 text-muted">
                Momchi không tự chuyển vào/ra Quỹ này.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={fund.ai_locked}
              aria-label="Khóa với Momchi"
              disabled={busy}
              onClick={() => run(() => api.setAiLock(user, fund.id, !fund.ai_locked))}
              className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors ${
                fund.ai_locked ? "bg-ink" : "bg-control"
              }`}
            >
              <span
                className={`absolute top-0.5 size-5 rounded-full bg-surface transition-all ${
                  fund.ai_locked ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </div>

          <div className="border-t border-line" />
          <div>
            <p className="text-sm font-semibold text-ink">Mức 2 · Khóa để dành</p>
            <p className="text-xs leading-5 text-muted">
              {lockable
                ? `Khóa rút tới ngày hẹn. Mở sớm cần chờ ${UNLOCK_WAIT_HOURS} giờ.`
                : "Không khóa được vì cần sẵn cho hóa đơn hoặc việc gấp."}
            </p>
          </div>

      {lockable && !active && (
        <>
          {lock && (
            <p className="text-sm text-ink">
              Khóa đã hết hạn ngày {formatFullDate(lock.until)}. Tiền trong Quỹ dùng bình thường được rồi.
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
        </div>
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
  const money = useMoneyInput(setAmount);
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
          onChange={money.onChange}
          aria-invalid={errors.amount ? true : undefined}
          className={`${FIELD} tabular`}
        />
        {errors.amount ? (
          <span role="alert" className="text-xs font-normal text-coral-text">{errors.amount}</span>
        ) : (
          money.hint
        )}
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
