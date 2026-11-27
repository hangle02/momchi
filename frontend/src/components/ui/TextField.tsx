import { useId, useState } from "react";
import type { InputHTMLAttributes } from "react";
import { FIELD, FIELD_ERROR, FIELD_LABEL, FIELD_NOTE } from "./fields";

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "onChange"> {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Gợi ý dưới ô (ẩn khi có lỗi). */
  note?: string;
  error?: string | null;
}

/** Nhãn + ô + dòng lỗi ngay dưới ô (Đăng nhập, Tạo tài khoản). */
export function TextField({ label, value, onChange, note, error, ...rest }: TextFieldProps) {
  const hint = useId();
  return (
    <label className={FIELD_LABEL}>
      {label}
      <input
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || note ? hint : undefined}
        className={FIELD}
      />
      {error ? (
        <span id={hint} role="alert" className={FIELD_ERROR}>
          {error}
        </span>
      ) : note ? (
        <span id={hint} className={FIELD_NOTE}>
          {note}
        </span>
      ) : null}
    </label>
  );
}

/** Ô mật khẩu có nút hiện / ẩn (vùng bấm 44px). */
export function PasswordField({
  label,
  value,
  onChange,
  note,
  error,
  autoComplete = "current-password",
  onBlur,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  note?: string;
  error?: string | null;
  autoComplete?: string;
  onBlur?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const id = useId();
  const hint = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || note ? hint : undefined}
          className={`${FIELD} pr-20`}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          aria-controls={id}
          className="absolute inset-y-0 right-0 flex min-h-11 items-center rounded-r-xl px-3 text-sm font-semibold text-brand-text lg:min-h-10"
        >
          {shown ? "Ẩn" : "Hiện"}
        </button>
      </div>
      {error ? (
        <span id={hint} role="alert" className={FIELD_ERROR}>
          {error}
        </span>
      ) : note ? (
        <span id={hint} className={FIELD_NOTE}>
          {note}
        </span>
      ) : null}
    </div>
  );
}
