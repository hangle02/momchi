import { useState } from "react";
import type { ReactNode } from "react";
import { formatShortDate } from "../../lib/format";
import type { Child, MoneyIn, Sticker } from "../../lib/family";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import Money from "../ui/Money";

/* Mảnh dùng chung của Nhà Mình. Không emoji: sticker là icon nét (tim, sao, lấp lánh). */

export const STICKER_ICON: Record<Sticker, IconName> = { heart: "heart", star: "star", sparkle: "sparkle" };
const STICKER_LABEL: Record<Sticker, string> = { heart: "Trái tim", star: "Ngôi sao", sparkle: "Lấp lánh" };

const AVATAR_TINTS = ["bg-coral-soft text-coral-text", "bg-mint-soft text-mint-text", "bg-amber-soft text-amber-text"];

/** Hình đại diện: chữ cái đầu trên nền nhạt, mỗi con một màu. */
export function Avatar({ name, index = 0, size = 40 }: { name: string; index?: number; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${AVATAR_TINTS[index % AVATAR_TINTS.length]}`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Nhóm nút chọn một (segmented control). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  small = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-active p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full ${small ? "min-h-8 px-3 text-xs" : "min-h-9 px-4 text-sm"} ${
            value === o.value ? "bg-surface font-semibold text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Thẻ chọn (radio card) có tiêu đề + một câu giải thích. */
export function ChoiceCard({
  checked,
  onSelect,
  title,
  sub,
  icon,
  name,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  sub: string;
  icon?: IconName;
  name: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-tile border p-3 ${
        checked ? "border-ink bg-raised" : "border-control hover:border-muted"
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {icon && (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-coral-soft text-coral-text">
          <Icon name={icon} size={20} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-xs leading-5 text-muted">{sub}</span>
      </span>
      <span
        aria-hidden
        className={`mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border ${
          checked ? "border-ink bg-ink text-surface" : "border-control"
        }`}
      >
        {checked && <Icon name="check" size={12} />}
      </span>
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-ink" : "bg-control"}`}
    >
      <span
        className={`absolute top-0.5 size-5 rounded-full bg-surface transition-all ${checked ? "left-[22px]" : "left-0.5"}`}
      />
    </button>
  );
}

const vnd = new Intl.NumberFormat("vi-VN");

/** Ô nhập số tiền: gõ số đầy đủ, tự chèn dấu chấm (4.000.000 đ). Có thể kèm nút số tiền nhanh. */
export function MoneyField({
  label,
  value,
  onChange,
  note,
  quick,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  note?: string;
  quick?: number[];
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className={FIELD_LABEL}>
        {label}
        <span className="relative">
          <input
            inputMode="numeric"
            value={value ? vnd.format(value) : ""}
            placeholder="0"
            onChange={(e) => onChange(Math.min(1_000_000_000, Number(e.target.value.replace(/\D/g, "") || 0)))}
            className={`${FIELD} tabular pr-9`}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">đ</span>
        </span>
      </label>
      {quick && (
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onChange(q)}
              aria-pressed={value === q}
              className={`min-h-9 rounded-full border px-3 text-sm ${
                value === q ? "border-ink bg-raised font-medium text-ink" : "border-control text-muted"
              }`}
            >
              <Money amount={q} format="short" />
            </button>
          ))}
        </div>
      )}
      {note && <span className="text-xs text-muted">{note}</span>}
    </div>
  );
}

/** Lời nhắn kèm tiền, trình bày như bong bóng tin nhắn: lời nhắn là chính, số tiền phụ. */
export function MessageFeed({ items, empty, max = 5 }: { items: MoneyIn[]; empty: string; max?: number }) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {[...items]
        .reverse()
        .slice(0, max)
        .map((m) => (
          <li key={m.id} className="flex items-end gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text">
              <Icon name={m.sticker ? STICKER_ICON[m.sticker] : "heart"} size={16} />
            </span>
            <div className="min-w-0 flex-1 rounded-2xl rounded-bl-md bg-raised px-4 py-3">
              <p className="text-sm text-ink">{m.message || "Không kèm lời nhắn"}</p>
              <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {m.from} · {formatShortDate(m.date)}
                </span>
                <Money amount={m.amount} format="short" signed className="font-semibold text-mint-text" />
              </p>
            </div>
          </li>
        ))}
    </ul>
  );
}

export function StickerPicker({ value, onChange }: { value?: Sticker; onChange: (s: Sticker) => void }) {
  return (
    <div role="radiogroup" aria-label="Sticker" className="flex gap-2">
      {(Object.keys(STICKER_ICON) as Sticker[]).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          aria-label={STICKER_LABEL[s]}
          onClick={() => onChange(s)}
          className={`flex size-11 items-center justify-center rounded-full border ${
            value === s ? "border-coral-text bg-coral-soft text-coral-text" : "border-control text-muted"
          }`}
        >
          <Icon name={STICKER_ICON[s]} size={18} />
        </button>
      ))}
    </div>
  );
}

/** Gửi tiền kèm lời nhắn + sticker (ba mẹ gửi con, thưởng thêm).
 *  `source`: chỗ chọn Quỹ nguồn (màn ba mẹ); `onSend` có thể là async (trừ tiền thật), lỗi hiện ngay dưới nút. */
export function SendForm({
  title,
  defaultAmount,
  defaultMessage,
  submitLabel,
  onSend,
  onCancel,
  source,
  maxAmount,
}: {
  title?: string;
  defaultAmount: number;
  defaultMessage: string;
  submitLabel: string;
  onSend: (amount: number, message: string, sticker: Sticker) => void | Promise<string | null | void>;
  onCancel?: () => void;
  source?: ReactNode;
  /** Không gửi quá số này (VD số dư Quỹ nguồn). */
  maxAmount?: number;
}) {
  const [amount, setAmount] = useState(defaultAmount);
  const [message, setMessage] = useState(defaultMessage);
  const [sticker, setSticker] = useState<Sticker>("heart");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const over = maxAmount !== undefined && amount > maxAmount;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const err = await onSend(amount, message.trim(), sticker);
      if (err) setError(err);
    } catch {
      setError("Chưa gửi được, bạn thử lại sau chút nha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-tile bg-raised p-4">
      {title && <p className="text-sm font-semibold text-ink">{title}</p>}
      <label className={FIELD_LABEL}>
        Lời nhắn
        <input value={message} onChange={(e) => setMessage(e.target.value)} className={FIELD} />
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-ink">Kèm sticker</span>
        <StickerPicker value={sticker} onChange={setSticker} />
      </div>
      <MoneyField label="Số tiền" value={amount} onChange={setAmount} quick={[100_000, 200_000, 500_000]} />
      {source}
      {over && (
        <p role="alert" className="text-sm text-coral-text">
          Quỹ này chỉ còn <Money amount={maxAmount!} format="short" />, bạn chọn Quỹ khác hoặc gửi ít hơn nha.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-coral-text">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={amount <= 0 || busy || over} onClick={submit} className="btn btn-secondary">
          <Icon name="send" size={16} />
          {busy ? "Đang gửi…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-text">
            Thôi
          </button>
        )}
      </div>
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-label={title} className="card flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="card-title">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Một dòng cài đặt gập/mở: tiêu đề + giá trị hiện tại, bấm để sửa. */
export function SettingRow({
  icon,
  title,
  value,
  children,
}: {
  icon: IconName;
  title: string;
  value: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 items-center gap-3 py-2 text-left"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-tile bg-raised text-ink">
          <Icon name={icon} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{title}</span>
          <span className="block truncate text-xs text-muted">{value}</span>
        </span>
        <Icon name={open ? "chevron-down" : "chevron-right"} size={16} className="text-muted" />
      </button>
      {open && <div className="flex flex-col gap-3 pb-4">{children}</div>}
    </li>
  );
}

export function walletNote(c: Child): string {
  return c.wallet === "sub"
    ? `${c.name} dưới 15 tuổi nên dùng ví phụ ba mẹ tạo.`
    : `${c.name} từ 15 tuổi: mở ví MoMo riêng cần xác minh trực tiếp. Trong lúc chờ, con dùng tạm ví phụ.`;
}
