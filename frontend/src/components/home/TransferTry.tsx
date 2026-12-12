import { useState } from "react";
import { Link } from "react-router-dom";
import { formatMoneyInput } from "../onboarding/CreateProfile";
import { useMoneyInput } from "../ui/useMoneyInput";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import { api } from "../../lib/api";
import { amountValue } from "../../lib/record";
import { friendlyError } from "../../lib/errors";
import { DEMO_TRANSFER, transferPayment, transferSources } from "../../lib/payments";
import type { RescueRequest, RouteResult, TransferCheck, UserState } from "../../lib/types";
import Icon from "../ui/icons";
import Money from "../ui/Money";

type Stage = "idle" | "checking" | "checked" | "paying" | "later" | "short";

interface TransferTryProps {
  user: string;
  state: UserState;
  disabled?: boolean;
  /** User đã xác nhận và khoản chuyển đã chạy qua luồng thanh toán. */
  onPaid: (res: RouteResult) => void;
  /** Người nhận / số tiền lấy từ mã QR đã quét. Không có thì dùng mẫu DEMO_TRANSFER. */
  initialRecipient?: string;
  initialAmount?: number;
  /** Cho nhập tay số tiền (QR cá nhân thường không kèm số tiền). */
  amountEditable?: boolean;
}

/** Chốt chặn chuyển tiền (README §6): trước khi tiền đi, Momchi chấm dấu hiệu từ lịch sử và kế
 *  hoạch của chính bạn. Có từ 2 dấu hiệu (hoặc người nhận bị báo cáo) thì nhắc "Kiểm trước tin
 *  sau". Không chặn: bạn quyết.
 *
 *  Không đủ tiền: người bạn từng chuyển và chưa bị báo cáo (`check.trusted`) thì mời "Gom & chuyển"
 *  qua Cần tiền gấp luôn; người nhận mới / bị báo cáo thì cảnh báo trước, vẫn cho gom nếu bạn chắc. */
export default function TransferTry({
  user,
  state,
  disabled,
  onPaid,
  initialRecipient,
  initialAmount,
  amountEditable,
}: TransferTryProps) {
  const sources = transferSources(state.funds);
  const [fundId, setFundId] = useState<string>(sources[0]?.id ?? "");
  const [stage, setStage] = useState<Stage>("idle");
  const [check, setCheck] = useState<TransferCheck | null>(null);
  // Kết quả kiểm tra của lần chuyển vừa thử: giữ lại khi thiếu tiền để biết có gom luôn được không.
  const [lastCheck, setLastCheck] = useState<TransferCheck | null>(null);
  const [rescue, setRescue] = useState<RescueRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recipient = initialRecipient ?? DEMO_TRANSFER.recipient;
  const [amountText, setAmountText] = useState(() =>
    amountEditable ? (initialAmount ? formatMoneyInput(String(initialAmount)) : "") : "",
  );
  const money = useMoneyInput(setAmountText);
  const amount = amountEditable ? (amountValue(amountText) ?? 0) : (initialAmount ?? DEMO_TRANSFER.amount);
  const busy = stage === "checking" || stage === "paying";

  const start = async () => {
    if (amount < 1_000) {
      setError("Bạn nhập số tiền muốn chuyển nha.");
      return;
    }
    setStage("checking");
    setError(null);
    setRescue(null);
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
      setLastCheck(check);
      setCheck(null);
      if (res.status === "failed") {
        // Không đủ tiền, chưa tiền nào đi. Gom từ Quỹ khác qua Cần tiền gấp (xem khối "short").
        setRescue(res.rescue ?? null);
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
          <span className="truncate text-xs leading-4 text-muted">{recipientNote(check ?? lastCheck)}</span>
        </span>
        {!amountEditable && <Money amount={amount} format="short" className="text-sm font-semibold text-ink" />}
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

      {amountEditable && (
        <label className={FIELD_LABEL}>
          Số tiền
          <input
            inputMode="numeric"
            autoComplete="off"
            autoFocus={!initialAmount}
            placeholder="VD 500.000"
            value={amountText}
            disabled={disabled || busy}
            onChange={(e) => {
              money.onChange(e);
              // Đổi số tiền thì kiểm tra lại từ đầu (dấu hiệu phụ thuộc số tiền).
              setCheck(null);
              setStage("idle");
              setError(null);
            }}
            className={`${FIELD} tabular`}
          />
          {money.hint}
        </label>
      )}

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
        <ShortTransfer
          recipient={recipient}
          amount={amount}
          fundName={sources.find((f) => f.id === fundId)?.name ?? "Quỹ này"}
          check={lastCheck}
          rescue={rescue}
          onLater={later}
        />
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

/** Chuyển thiếu tiền. Người quen chưa bị báo cáo: mời gom luôn. Còn lại: cảnh báo, kèm câu tự hỏi,
 *  nút chính là "Để mai chuyển"; vẫn gom được nếu bạn đã kiểm tra. */
/** Dòng nhỏ dưới tên người nhận: chỉ biết sau khi Momchi đã kiểm tra. */
export function recipientNote(check: TransferCheck | null): string {
  if (!check) return "Momchi kiểm tra trước khi chuyển";
  if (check.signals.some((s) => s.kind === "reported")) return "Đã bị nhiều người báo cáo";
  return check.trusted ? "Người bạn từng chuyển" : "Người nhận mới";
}

export function ShortTransfer({
  recipient,
  amount,
  fundName,
  check,
  rescue,
  onLater,
}: {
  recipient: string;
  amount: number;
  fundName: string;
  check: TransferCheck | null;
  rescue: RescueRequest | null;
  onLater: () => void;
}) {
  const shortText = (
    <>
      {fundName} và ví chưa đủ <Money amount={amount} format="short" /> nên Momchi chưa chuyển.
    </>
  );
  if (!rescue) {
    return (
      <p aria-live="polite" className="text-sm text-muted">
        {shortText}
      </p>
    );
  }
  const to = `/rescue?amount=${rescue.amount}&reason=${encodeURIComponent(rescue.reason)}`;
  if (check?.trusted) {
    return (
      <div aria-live="polite" className="flex flex-col gap-2">
        <p className="text-sm text-ink">
          {shortText} {recipient} là người bạn từng chuyển, Momchi gom thêm từ các Quỹ khác rồi chuyển
          luôn nha.
        </p>
        <Link to={to} state={{ rescue }} className="btn btn-primary self-start">
          Gom & chuyển cho {recipient}
        </Link>
      </div>
    );
  }
  const reported = check?.signals.some((s) => s.kind === "reported") ?? false;
  const why = reported
    ? `${recipient} đã bị nhiều người dùng báo cáo có dấu hiệu lừa đảo.`
    : `Bạn chưa từng chuyển tiền cho ${recipient}.`;
  return (
    <div
      role="region"
      aria-label="Cảnh báo trước khi gom tiền"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-xl bg-amber-soft p-3"
    >
      <p className="flex items-start gap-2 text-sm font-semibold text-amber-text">
        <Icon name="shield" size={16} className="mt-0.5 shrink-0" />
        Khoan đã, đừng vội lấy tiền từ Quỹ khác để chuyển.
      </p>
      <p className="text-sm text-ink">
        {shortText} {why} Kẻ gian hay giục chuyển gấp, nên bạn kiểm tra kỹ trước khi gom nha.
      </p>
      <ul className="flex list-disc flex-col gap-0.5 pl-5 text-sm text-ink">
        {(check?.checklist.length ? check.checklist : DEFAULT_CHECKLIST).map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" onClick={onLater} className="btn btn-secondary">
          <Icon name="clock" size={16} />
          Để mai chuyển
        </button>
        <Link to={to} state={{ rescue }} className="btn-text inline-flex min-h-11 items-center text-sm">
          Mình đã kiểm tra, vẫn gom
        </Link>
      </div>
    </div>
  );
}

/** Câu tự hỏi khi check không kèm sẵn (khoản nhỏ, chỉ một dấu hiệu). Giống CHECKLIST ở backend. */
const DEFAULT_CHECKLIST = [
  "Bạn đã gọi lại đúng số đã lưu của người nhận chưa?",
  "Có ai giục bạn chuyển gấp, hoặc dặn đừng kể với ai không?",
  "Có ai tự xưng công an, ngân hàng hay MoMo bảo bạn chuyển không?",
];
