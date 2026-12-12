// Tiền đã gom về Ví MoMo cho khoản sắp chi (WalletHold, sau "Gom về Ví MoMo" ở Cần tiền gấp).
// Mỗi khoản đang giữ một thẻ: nhắc cách trả (quét mã, chọn nguồn "Tiền đã gom") và hai lối chốt:
// báo thực tế hết ít hơn (phần thừa về đúng Quỹ đã lấy) hoặc không dùng nữa (trả hết về Quỹ).
// Không có nút chính: màn Tổng quan đã có một việc chính.
import { useState } from "react";
import { useMoneyInput } from "../ui/useMoneyInput";
import { api } from "../../lib/api";
import { decisionFailure } from "../../lib/errors";
import { formatShortVND } from "../../lib/format";
import { activeHolds, holdRemaining } from "../../lib/holds";
import { amountValue } from "../../lib/record";
import type { HoldSettleResult, UserState, WalletHold } from "../../lib/types";
import { setUserState } from "../../lib/userState";
import { FIELD, FIELD_LABEL } from "../ui/fields";

export function HoldCard({
  user,
  hold,
  onSettled,
}: {
  user: string;
  hold: WalletHold;
  onSettled: (res: HoldSettleResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const money = useMoneyInput(setAmount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remaining = holdRemaining(hold);
  const titleId = `hold-${hold.id}`;
  const fieldId = `hold-spent-${hold.id}`;

  const settle = async (spent: number | null) => {
    setBusy(true);
    setError("");
    try {
      const res = await api.settleHold(user, hold.id, spent);
      setUserState(user, res.state);
      setOpen(false);
      setAmount("");
      onSettled(res);
    } catch (e) {
      setError(
        decisionFailure(e, "Momchi chưa chốt được khoản này, bạn thử lại nha. Tiền chưa động tới.").message,
      );
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const v = amountValue(amount);
    if (v == null) {
      setError("Bạn nhập số tiền thực tế giúp Momchi nha.");
      return;
    }
    void settle(v);
  };

  return (
    <section aria-labelledby={titleId} className="card flex flex-col gap-3 !p-4">
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-sm font-semibold text-ink">
          Đang giữ {formatShortVND(remaining)} cho {hold.reason}
        </h2>
        <p className="text-sm text-muted">Lúc trả, bạn quét mã, ở Nguồn tiền chọn &quot;Tiền đã gom&quot;.</p>
        {hold.used > 0 && (
          <p className="text-sm text-muted">Đã trả {formatShortVND(hold.used)} từ khoản này.</p>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-3">
          <label htmlFor={fieldId} className={FIELD_LABEL}>
            Thực tế hết bao nhiêu (tính cả phần đã trả)?
            <input
              id={fieldId}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={amount}
              onChange={money.onChange}
              className={`${FIELD} tabular`}
            />
            {money.hint}
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            className="btn btn-secondary min-h-11 w-full sm:w-fit"
          >
            {busy ? "Đang trả về Quỹ…" : "Trả phần thừa về Quỹ"}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={fieldId}
          onClick={() => setOpen((v) => !v)}
          className="btn-text min-h-11 text-sm"
        >
          Hết ít hơn?
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void settle(null)}
          className="btn-text min-h-11 text-sm"
        >
          Không dùng nữa
        </button>
      </div>
    </section>
  );
}

/** Các khoản đang giữ + câu kết quả sau khi chốt (giữ ở đây để câu không biến mất cùng thẻ vừa đóng). */
export default function HoldCards({
  user,
  state,
  onChanged,
}: {
  user: string;
  state: Pick<UserState, "holds">;
  onChanged?: () => void;
}) {
  const [message, setMessage] = useState("");
  const holds = activeHolds(state);
  if (holds.length === 0 && !message) return null;
  return (
    <>
      {holds.map((h) => (
        <HoldCard
          key={h.id}
          user={user}
          hold={h}
          onSettled={(res) => {
            setMessage(res.message);
            onChanged?.();
          }}
        />
      ))}
      <p
        role="status"
        aria-live="polite"
        className={
          message
            ? "rounded-2xl border border-mint/30 bg-mint-soft px-4 py-3 text-sm text-ink"
            : "sr-only"
        }
      >
        {message}
      </p>
    </>
  );
}
