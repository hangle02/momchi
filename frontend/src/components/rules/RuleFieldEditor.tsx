import { useId, useState } from "react";
import type { FormEvent } from "react";
import { applyRuleEdit, fieldSpec, parseMoney } from "../../lib/planDraft";
import type { Rule } from "../../lib/types";
import Money from "../ui/Money";

interface RuleFieldEditorProps {
  rule: Rule;
  field: string;
  /** Tên Quỹ của field `allocations.<id>` (để ghi nhãn). */
  fundName?: string;
  onSave: (rule: Rule) => void;
  onCancel: () => void;
}

const FIELD =
  "min-h-11 rounded-xl border border-control bg-surface px-3 text-base text-ink sm:text-sm";

/** Ô sửa một phần gạch chân của câu quy tắc (design.md §6). */
export default function RuleFieldEditor({
  rule,
  field,
  fundName,
  onSave,
  onCancel,
}: RuleFieldEditorProps) {
  const spec = fieldSpec(rule, field);
  const [value, setValue] = useState(spec?.value ?? "");
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  if (!spec) {
    return (
      <div className="well flex flex-wrap items-center gap-x-2 text-sm text-muted">
        Phần này chưa sửa được ở đây.
        <button type="button" onClick={onCancel} className="btn-text min-h-11 text-sm">
          Đóng
        </button>
      </div>
    );
  }

  if (spec.readOnlyNote) {
    return (
      <div className="well flex flex-wrap items-center gap-x-2 text-sm text-muted">
        {spec.readOnlyNote}
        <button type="button" onClick={onCancel} className="btn-text min-h-11 text-sm">
          Đóng
        </button>
      </div>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const res = applyRuleEdit(rule, field, value);
    if ("error" in res) setError(res.error);
    else onSave(res.rule);
  };

  const label = spec.kind === "percent" && fundName ? `Phần chia vào ${fundName} (%)` : spec.label;
  const preview = spec.kind === "money" ? parseMoney(value) : null;

  return (
    <form onSubmit={submit} className="well flex flex-col gap-2">
      <label htmlFor={id} className="text-xs font-medium text-muted">
        {label}
      </label>
      {spec.kind === "period" ? (
        <select
          id={id}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={FIELD}
        >
          {spec.options!.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          autoFocus
          type={spec.kind === "date" ? "date" : "text"}
          inputMode={spec.kind === "money" ? "text" : spec.kind === "date" ? undefined : "numeric"}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          className={`tabular ${FIELD}`}
        />
      )}
      {spec.kind === "money" && preview != null && (
        <p className="text-xs text-muted">
          = <Money amount={preview} />
        </p>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-xs font-medium text-coral-text">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button type="submit" className="btn btn-secondary min-h-11 lg:min-h-9">
          Lưu
        </button>
        <button type="button" onClick={onCancel} className="btn-text min-h-11 px-3 text-sm lg:min-h-9">
          Thôi
        </button>
      </div>
    </form>
  );
}
