import { useState } from "react";
import type { ReactNode, RefObject } from "react";
import { formatMoneyInput } from "../onboarding/CreateProfile";
import { useMoneyInput } from "../ui/useMoneyInput";
import FundMark from "../funds/FundMark";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { formatVND } from "../../lib/format";
import { toneForId } from "../../lib/fundStyle";
import { QUICK_AMOUNTS, initialOf } from "../../lib/paySources";
import type { PaySource } from "../../lib/paySources";
import PaySheet from "./PaySheet";

/* Các mảnh dùng chung của luồng Thanh toán, theo cách các ví điện tử làm: tiêu đề có nút lùi,
 * avatar người nhận, ô số tiền lớn ở giữa, hàng "Nguồn tiền" mở bottom sheet, thanh tổng tiền dính đáy. */

export function FlowHeader({ title, onBack, backLabel = "Quay lại" }: { title: string; onBack: () => void; backLabel?: string }) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink ring-1 ring-line hover:bg-raised"
      >
        <Icon name="chevron-right" size={20} className="rotate-180" />
      </button>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
    </div>
  );
}

/** Avatar tròn với chữ cái đầu (người nhận / cửa hàng). */
export function PartyAvatar({ name, person, size = 56 }: { name: string; person: boolean; size?: 40 | 56 | 64 }) {
  const text = size >= 56 ? "text-xl" : "text-base";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${text} ${
        person ? "bg-blush-100 text-brand-text" : "bg-raised text-ink"
      }`}
      style={{ width: size, height: size }}
    >
      {person ? initialOf(name, true) : <Icon name="bag" size={size >= 56 ? 26 : 20} />}
    </span>
  );
}

/** Ô số tiền lớn ở giữa + chip số tiền nhanh. `locked`: mã đã kèm số tiền, chỉ hiển thị. */
export function AmountInput({
  value,
  onChange,
  locked,
  inputRef,
  label = "Số tiền",
  quick = true,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  locked?: number;
  inputRef?: RefObject<HTMLInputElement>;
  label?: string;
  quick?: boolean;
  disabled?: boolean;
}) {
  const money = useMoneyInput(onChange);
  if (locked != null) {
    return (
      <div className="flex flex-col items-center gap-1 py-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className="tabular text-[32px] font-semibold leading-10 text-ink">
          {formatVND(locked).replace(/\s*đ$/, "")}
          <span className="ml-1 text-xl text-muted">đ</span>
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 py-2">
      <label className="flex w-full flex-col items-center gap-1">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className="flex items-baseline justify-center gap-1 border-b-2 border-line px-2 focus-within:border-brand">
          <input
            ref={inputRef}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={value}
            disabled={disabled}
            onChange={money.onChange}
            // Ô co theo số đã gõ để chữ "đ" đứng sát số, như ví thật.
            style={{ width: `${Math.max(1, value.length) + 0.6}ch` }}
            className="tabular max-w-[70vw] min-w-[2ch] bg-transparent text-center text-[32px] font-semibold leading-[48px] text-ink outline-none placeholder:text-faint"
          />
          <span className="text-xl font-semibold text-muted">đ</span>
        </span>
        {money.hint}
      </label>
      {quick && (
        <ul className="flex flex-wrap justify-center gap-2" aria-label="Số tiền nhanh">
          {QUICK_AMOUNTS.map((a) => (
            <li key={a}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(formatMoneyInput(String(a)))}
                className="tabular inline-flex min-h-9 items-center rounded-full bg-raised px-3.5 text-sm font-medium text-ink hover:bg-active"
              >
                {formatVND(a).replace(/\s*đ$/, "")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SourceMark({ src, size = 40 }: { src: PaySource; size?: 32 | 40 }) {
  if (src.kind === "fund" && src.fund) return <FundMark fund={src.fund} size={size} />;
  if (src.kind === "hold") return <FundMark tone={toneForId("vi")} size={size} />;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-blush-100 text-brand-text"
      style={{ width: size, height: size }}
    >
      <Icon name="sparkle" size={size >= 40 ? 20 : 18} />
    </span>
  );
}

/** Hàng "Nguồn tiền": hiện sẵn Quỹ sẽ trừ (kèm số dư), nút "Đổi nguồn tiền" mở sheet chọn nguồn.
 *  `loading`: đang hỏi Momchi Quỹ nào. Chưa có nguồn nào khớp `value` thì mời chọn. */
export function SourceRow({
  sources,
  value,
  onChange,
  disabled,
  loading,
  badge,
  title = "Nguồn tiền",
}: {
  sources: PaySource[];
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  loading?: boolean;
  /** Nhãn nhỏ cạnh tên nguồn, VD "Momchi gợi ý". */
  badge?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const cur = sources.find((s) => s.value === value);
  if (sources.length === 0) return null;
  return (
    <>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <div className="flex min-h-16 items-center gap-3 rounded-2xl bg-raised px-3 py-2.5" aria-live="polite">
          {cur ? (
            <SourceMark src={cur} />
          ) : (
            <span aria-hidden className="size-10 shrink-0 rounded-xl bg-active" />
          )}
          {loading ? (
            <span className="flex-1 text-sm text-muted">Momchi đang chọn Quỹ…</span>
          ) : cur ? (
            <>
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="truncate text-sm font-semibold text-ink">{cur.title}</span>
                {badge && (
                  <span className="rounded-full bg-blush-100 px-2 py-0.5 text-[11px] font-semibold text-brand-text">
                    {badge}
                  </span>
                )}
              </span>
              {cur.balance != null && (
                <span className="flex shrink-0 flex-col items-end">
                  <span className="text-[11px] text-muted">Số dư</span>
                  <Money amount={cur.balance} className="text-base font-bold text-brand-text" />
                </span>
              )}
            </>
          ) : (
            <span className="flex-1 text-sm font-semibold text-ink">Chưa chọn Quỹ</span>
          )}
        </div>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="btn btn-secondary min-h-11 w-full"
        >
          <Icon name="swap" size={16} />
          {cur ? "Đổi nguồn tiền" : "Chọn nguồn tiền"}
        </button>
      </div>
      {open && (
        <PaySheet title={`Chọn ${title.toLocaleLowerCase("vi")}`} onClose={() => setOpen(false)}>
          <ul className="flex flex-col divide-y divide-rule" role="radiogroup" aria-label={title}>
            {sources.map((s) => {
              const on = s.value === cur?.value;
              return (
                <li key={s.value}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      onChange(s.value);
                      setOpen(false);
                    }}
                    className="flex min-h-16 w-full items-center gap-3 py-2 text-left"
                  >
                    <SourceMark src={s} size={32} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-ink">{s.title}</span>
                      {s.detail && <span className="truncate text-xs text-muted">{s.detail}</span>}
                    </span>
                    {s.balance != null && <Money amount={s.balance} format="short" className="text-sm font-semibold text-ink" />}
                    <span
                      aria-hidden
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        on ? "border-brand bg-brand text-white" : "border-control"
                      }`}
                    >
                      {on && <Icon name="check" size={12} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </PaySheet>
      )}
    </>
  );
}

/** Thanh dính đáy: tổng tiền bên trái, nút chính bên phải. Điện thoại nằm trên thanh điều hướng. */
export function PayBar({ label, amount, children }: { label: string; amount: number; children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 -mx-1 flex items-center gap-3 rounded-[20px] border border-line bg-surface p-3 pl-4 shadow-[0_8px_24px_rgba(43,33,38,0.10)] lg:bottom-4">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted">{label}</span>
        <Money amount={amount} className="text-lg font-semibold text-ink" />
      </span>
      {children}
    </div>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
      <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
      {children}
    </p>
  );
}
