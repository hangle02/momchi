import { useId, useRef, useState } from "react";
import { stripEmoji } from "../../lib/activity";
import { api } from "../../lib/api";
import { decisionFailure } from "../../lib/errors";
import { spendingCandidates } from "../../lib/payments";
import {
  EMPTY_RECORD,
  MERCHANT_MAX,
  NOTE_MAX,
  buildManualTransaction,
  validateRecord,
  type RecordForm,
} from "../../lib/record";
import type { RouteResult, UserState } from "../../lib/types";
import { presetFromReceipt, useReceiptReader } from "../../lib/receipt";
import { refreshState } from "../../lib/userState";
import { useMoneyInput } from "../ui/useMoneyInput";
import { FIELD, FIELD_ERROR, FIELD_LABEL, FIELD_NOTE } from "../ui/fields";
import Icon from "../ui/icons";
import ReceiptNote from "./ReceiptNote";
import { PaymentResult } from "./TryPayment";

interface RecordTransactionProps {
  user: string;
  state: UserState;
  /** Màn cha lưu Nhật ký / Lời dặn mới và cập nhật state. */
  onResult?: (res: RouteResult) => void;
  onApproved?: () => void;
  /** Mở sẵn form (test render tĩnh). */
  initialOpen?: boolean;
  /** Giá trị mở form (VD Thanh toán > Tiền mặt: chọn sẵn "tiền mặt"). */
  preset?: Partial<RecordForm>;
  /** Tiêu đề thẻ (mặc định "Tự ghi thu chi"). */
  title?: string;
  subtitle?: string;
  /** Hiện nút "Đọc từ ảnh hóa đơn": Momchi đọc ảnh, điền sẵn số tiền / nơi chi / Quỹ. */
  receipt?: boolean;
}

const SEGMENTS: { id: RecordForm["direction"]; label: string }[] = [
  { id: "out", label: "Chi" },
  { id: "in", label: "Thu" },
];

/** "Ghi giao dịch" trên Tổng quan: tự ghi khoản chi, khoản thu thật của hôm nay. */
export default function RecordTransaction({
  user,
  state,
  onResult,
  onApproved,
  initialOpen = false,
  preset,
  title = "Tự ghi thu chi",
  subtitle = "Chi / Thu hôm nay",
  receipt = false,
}: RecordTransactionProps) {
  const fresh = { ...EMPTY_RECORD, ...preset };
  const headId = useId();
  const [open, setOpen] = useState(initialOpen);
  const [form, setForm] = useState<RecordForm>(fresh);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ res: RouteResult; spend: boolean } | null>(null);

  const set = <K extends keyof RecordForm>(k: K, v: RecordForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const money = useMoneyInput((v) => set("amount", v));
  const errors = touched ? validateRecord(form) : {};
  const out = form.direction === "out";
  const funds = spendingCandidates(state.funds);
  const reader = useReceiptReader(user);
  const fileRef = useRef<HTMLInputElement>(null);
  const onPhoto = async (file: File | undefined) => {
    await reader.readFile(file);
    if (fileRef.current) fileRef.current.value = "";
  };
  // Đọc xong thì điền sẵn (một lần cho mỗi kết quả đọc); người dùng vẫn sửa được trước khi ghi.
  const [filledFrom, setFilledFrom] = useState<typeof reader.read>(null);
  if (reader.read && reader.read !== filledFrom) {
    setFilledFrom(reader.read);
    setForm((f) => ({ ...f, ...presetFromReceipt(reader.read!, funds) }));
  }

  const start = () => {
    setForm(fresh);
    setTouched(false);
    setError(null);
    setResult(null);
    setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(validateRecord(form)).length > 0) return;
    const body = buildManualTransaction(form);
    setBusy(true);
    setError(null);
    try {
      const res = await api.recordTransaction(user, body);
      setResult({ res, spend: body.direction === "out" && !body.cash });
      setOpen(false);
      onResult?.(res);
      void refreshState(user);
    } catch (err) {
      setError(decisionFailure(err, "Momchi chưa ghi được khoản này, bạn thử lại giúp nha. Tiền chưa đổi.").message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={headId} className="card flex flex-col gap-3 !p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headId} className="text-sm font-semibold text-ink">
            {title}
          </h2>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>
        {!open && (
          <button type="button" onClick={start} className="btn btn-secondary min-h-9 shrink-0 px-3.5 text-xs">
            <Icon name="plus" size={14} />
            Ghi giao dịch
          </button>
        )}
      </div>

      {open && (
        <form onSubmit={save} noValidate className="flex flex-col gap-4">
          {receipt && out && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={reader.reading}
                onClick={() => fileRef.current?.click()}
                className="btn btn-secondary self-start"
              >
                <Icon name="image" size={16} />
                {reader.reading ? "Momchi đang đọc…" : "Đọc từ ảnh hóa đơn"}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Chọn ảnh hóa đơn"
                onChange={(e) => void onPhoto(e.target.files?.[0])}
              />
              {reader.error && (
                <p role="alert" className="text-sm font-medium text-coral-text">
                  {reader.error}
                </p>
              )}
              {reader.read && <ReceiptNote read={reader.read} />}
            </div>
          )}
          <div role="group" aria-label="Loại giao dịch" className="grid grid-cols-2 gap-1 rounded-full bg-raised p-1">
            {SEGMENTS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={form.direction === s.id}
                onClick={() => set("direction", s.id)}
                className={`min-h-11 rounded-full text-sm font-semibold transition-colors lg:min-h-9 ${
                  form.direction === s.id ? "bg-surface text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <label className={FIELD_LABEL}>
            Số tiền
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={form.amount}
              onChange={money.onChange}
              aria-invalid={errors.amount ? true : undefined}
              className={`${FIELD} tabular`}
            />
            {errors.amount && (
              <span role="alert" className={FIELD_ERROR}>
                {errors.amount}
              </span>
            )}
            {!errors.amount && money.hint}
          </label>

          <label className={FIELD_LABEL}>
            {out ? "Chi cho" : "Nhận từ"}
            <input
              value={form.merchant}
              maxLength={MERCHANT_MAX}
              placeholder={out ? "VD: Cơm tấm, Grab, tiền điện" : "VD: Lương công ty, mẹ gửi"}
              onChange={(e) => set("merchant", e.target.value)}
              aria-invalid={errors.merchant ? true : undefined}
              className={FIELD}
            />
            {errors.merchant && (
              <span role="alert" className={FIELD_ERROR}>
                {errors.merchant}
              </span>
            )}
          </label>

          <label className={FIELD_LABEL}>
            Ghi chú (tùy chọn)
            <input
              value={form.note}
              maxLength={NOTE_MAX}
              onChange={(e) => set("note", e.target.value)}
              aria-invalid={errors.note ? true : undefined}
              className={FIELD}
            />
            {errors.note && (
              <span role="alert" className={FIELD_ERROR}>
                {errors.note}
              </span>
            )}
          </label>

          {out && (
            <>
              <label className={FIELD_LABEL}>
                Trừ vào Quỹ
                <select value={form.fund_id} onChange={(e) => set("fund_id", e.target.value)} className={FIELD}>
                  <option value="">Momchi tự chọn</option>
                  {funds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                {funds.length === 0 && (
                  <span className={FIELD_NOTE}>Chưa có Quỹ chi tiêu: khoản chi trừ thẳng vào ví.</span>
                )}
              </label>
            </>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
            <input type="checkbox" checked={form.cash} onChange={(e) => set("cash", e.target.checked)} />
            {out ? "Trả bằng tiền mặt" : "Nhận tiền mặt (rút ATM, được cho…)"}
          </label>
          {form.cash && (
            <p className="-mt-3 text-xs text-muted">
              {out
                ? "Tiền mặt không đi qua ví: Momchi trừ vào số dư tiền mặt và ghi vào chi tiêu của Quỹ."
                : "Momchi cộng vào số dư tiền mặt để bạn theo dõi, không chia vào Quỹ."}
            </p>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full sm:w-fit">
              {busy ? "Momchi đang ghi…" : "Ghi lại"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="btn btn-text min-h-11 w-full sm:w-fit"
            >
              Thôi
            </button>
          </div>
        </form>
      )}

      {result &&
        (result.spend ? (
          <PaymentResult user={user} state={state} result={result.res} onApproved={onApproved} />
        ) : (
          <p aria-live="polite" className="well flex items-start gap-2 text-sm text-ink">
            <Icon name="check" size={16} className="mt-0.5 shrink-0 text-mint-text" />
            {stripEmoji(result.res.message)}
          </p>
        ))}
    </section>
  );
}
