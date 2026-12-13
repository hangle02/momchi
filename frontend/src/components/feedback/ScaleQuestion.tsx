/** Một câu chấm điểm 1–5 (khảo sát cuối, Góp ý): 5 nút bấm, nhãn hai đầu thang. */
export default function ScaleQuestion({
  id,
  question,
  low,
  high,
  value,
  onChange,
}: {
  id: string;
  question: string;
  low: string;
  high: string;
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend id={id} className="pb-2 text-sm font-medium text-ink">
        {question}
      </legend>
      <div className="flex flex-col gap-2">
        <div role="group" aria-labelledby={id} className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={value === n}
              onClick={() => onChange(n)}
              className={`btn tabular ${value === n ? "border border-ink bg-active text-ink" : "btn-secondary"}`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="flex justify-between text-xs text-muted">
          <span>{low}</span>
          <span>{high}</span>
        </div>
      </div>
    </fieldset>
  );
}
