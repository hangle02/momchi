import type { Fund, InternalAdvance, Rule } from "../../lib/types";
import { ruleSegments } from "../../lib/ruleSentence";

interface RuleSentenceProps {
  rule: Rule;
  funds?: Fund[];
  advances?: InternalAdvance[];
  today?: string;
  /** Có callback thì phần số liệu gạch chân thành nút bấm để sửa (design.md §6). */
  onEdit?: (field: string, rule: Rule) => void;
  className?: string;
}

/** Quy tắc Quỹ hiển thị bằng một câu dễ hiểu; phần số liệu gạch chân, chạm để sửa. */
export default function RuleSentence({
  rule,
  funds,
  advances,
  today,
  onEdit,
  className = "",
}: RuleSentenceProps) {
  const segs = ruleSegments(rule, { funds, advances, today });
  return (
    <p className={`text-sm leading-loose text-ink ${className}`} data-rule={rule.type}>
      {segs.map((s, i) => {
        if (s.field && onEdit) {
          return (
            <button
              key={i}
              type="button"
              data-field={s.field}
              aria-label={s.label ?? `Sửa ${s.text}`}
              onClick={() => onEdit(s.field!, rule)}
              className="tabular relative rounded px-0.5 font-semibold after:absolute after:-inset-x-3 after:-inset-y-3 after:content-[''] underline decoration-brand-text decoration-2 underline-offset-4 hover:bg-blush-100 focus-visible:outline-2 focus-visible:outline-brand-text"
            >
              {s.text}
            </button>
          );
        }
        if (s.field || s.strong) {
          return (
            <strong key={i} className="tabular font-semibold">
              {s.text}
            </strong>
          );
        }
        return <span key={i}>{s.text}</span>;
      })}
    </p>
  );
}
