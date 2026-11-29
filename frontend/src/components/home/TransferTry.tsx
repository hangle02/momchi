import { useState } from "react";
import { api } from "../../lib/api";
import { friendlyError } from "../../lib/errors";
import { DEMO_TRANSFER, transferPayment, transferSources } from "../../lib/payments";
import type { RouteResult, TransferCheck, UserState } from "../../lib/types";
import Icon from "../ui/icons";
import Money from "../ui/Money";

type Stage = "idle" | "checking" | "checked" | "paying" | "later" | "short";

interface TransferTryProps {
  user: string;
  state: UserState;
  disabled?: boolean;
  /** User đã xác nhận và khoản chuyển đã chạy qua luồng thanh toán. */
  onPaid: (res: RouteResult) => void;
}

/** Chốt chặn chuyển tiền (README §6): trước khi tiền đi, Momchi chấm dấu hiệu từ lịch sử và kế
 *  hoạch của chính bạn. Có từ 2 dấu hiệu thì nhắc "Kiểm trước tin sau". Không chặn: bạn quyết. */
export default function TransferTry({ user, state, disabled, onPaid }: TransferTryProps) {
  const sources = transferSources(state.funds);
  const [fundId, setFundId] = useState<string>(sources[0]?.id ?? "");
  const [stage, setStage] = useState<Stage>("idle");
  const [check, setCheck] = useState<TransferCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { recipient, amount } = DEMO_TRANSFER;
  const busy = stage === "checking" || stage === "paying";

  const start = async () => {
    setStage("checking");
    setError(null);
    try {
      setCheck(await api.transferCheck(user, { recipient, amount, fund_id: fundId || null }));
      setStage("checked");
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa kiểm tra được khoản này, bạn bấm lại nha.");
      setStage("idle");
    }
  };

  const transfer = async () => {
    setStage("paying");
    setError(null);
    try {
      const res = await api.simulatePayment(user, transferPayment(recipient, amount, fundId));
      setCheck(null);
      if (res.status === "failed") {
        // Không đủ tiền: không gợi ý "Cần tiền gấp" để gom tiền gửi người lạ. Chưa tiền nào đi.
        setStage("short");
        return;
      }
      setStage("idle");
      onPaid(res);
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa chuyển được, bạn bấm lại nha.");
      setStage("checked");
    }
  };

  const later = () => {
    setCheck(null);
    setStage("later");
  };

  if (sources.length === 0) return null;
  const caution = check?.level === "caution";

  return (
    <div className="flex flex-col gap-2 border-t border-rule pt-3">
      <div className="flex min-h-12 items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col py-1.5">
          <span className="truncate text-sm font-medium leading-5 text-ink">Chuyển tiền cho {recipient}</span>
          <span className="truncate text-xs leading-4 text-muted">Người nhận mới</span>
        </span>
        <Money amount={amount} format="short" className="text-sm font-semibold text-ink" />
        <button
          type="button"
          disabled={disabled || busy || stage === "checked"}
          onClick={start}
          aria-label={`Thử chuyển tiền cho ${recipient}`}
          className="btn-text min-h-11 w-[4.5rem] text-right text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {stage === "checking" ? "Đang xem…" : "Thử"}
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs text-muted">
        Lấy từ
        <select
          value={fundId}
          disabled={disabled || busy || stage === "checked"}
          onChange={(e) => {
            setFundId(e.target.value);
            setStage("idle");
          }}
          className="min-h-11 flex-1 rounded-lg border border-control bg-surface px-2 text-sm text-ink lg:min-h-9"
        >
          {sources.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {stage === "short" && (
        <p aria-live="polite" className="text-sm text-muted">
          {sources.find((f) => f.id === fundId)?.name ?? "Quỹ này"} và ví chưa đủ{" "}
          <Money amount={amount} format="short" /> nên Momchi chưa chuyển. Momchi không lấy thêm từ
          Quỹ khác cho khoản chuyển này nha.
        </p>
      )}

      {stage === "later" && (
        <p aria-live="polite" className="text-sm text-muted">
          Momchi chưa chuyển đồng nào. Bạn gọi lại xác minh xong hẵng chuyển nha.
        </p>
      )}

      {check && (stage === "checked" || stage === "paying") && (
        <div
          role="region"
          aria-label="Momchi kiểm tra trước khi chuyển"
          aria-live="polite"
          className={`flex flex-col gap-2 rounded-xl p-3 ${caution ? "bg-amber-soft" : "well"}`}
        >
          <p className={`flex items-start gap-2 text-sm font-semibold ${caution ? "text-amber-text" : "text-ink"}`}>
            <Icon name={caution ? "shield" : "check"} size={16} className="mt-0.5 shrink-0" />
            {check.message}
          </p>
          {caution && (
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {check.signals.map((s) => (
                <li key={s.kind} className="flex items-start gap-2">
                  <Icon name="alert" size={14} className="mt-1 shrink-0 text-amber-text" />
                  {s.text}
                </li>
              ))}
            </ul>
          )}
          {check.checklist.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-line pt-2">
              <p className="text-xs font-semibold text-ink">Kiểm trước, tin sau:</p>
              <ul className="flex list-disc flex-col gap-0.5 pl-5 text-sm text-ink">
                {check.checklist.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" disabled={busy} onClick={later} className="btn btn-secondary">
              <Icon name="clock" size={16} />
              {caution ? "Để mai chuyển" : "Thôi, chưa chuyển"}
            </button>
            <button type="button" disabled={busy} onClick={transfer} className="btn-text min-h-11 text-sm">
              {stage === "paying" ? "Đang chuyển…" : caution ? "Mình đã kiểm tra, chuyển" : "Chuyển"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
