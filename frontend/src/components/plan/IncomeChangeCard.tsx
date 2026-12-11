// Thẻ báo thu nhập định kỳ đổi mức (lương tăng/giảm) trên màn Kế hoạch.
// Tăng: hỏi người dùng chia phần tăng thế nào (chưa trả lời thì Momchi tạm theo "Chi như cũ").
// Giảm: chỉ báo, kế hoạch đã theo mức mới.
import { formatShortVND } from "../../lib/format";
import type { IncomeChange, IncomeChoice } from "../../lib/types";

const OPTIONS: { value: IncomeChoice; title: string; sub: string }[] = [
  {
    value: "save",
    title: "Chi như cũ, cất phần tăng",
    sub: "Các Quỹ chi tiêu giữ số tiền như trước, phần tăng vào Quỹ Dự phòng. Nếu đây chỉ là tiền thưởng, chọn cách này nha.",
  },
  {
    value: "spend",
    title: "Tăng chi theo lương mới",
    sub: "Mỗi Quỹ nhận cùng tỉ lệ như trước nên đều nhận nhiều hơn.",
  },
];

/** "2026-10" -> "10/2026". */
export function monthLabel(since: string): string {
  const [y, m] = since.split("-");
  if (!y || !m) return since;
  return `${Number(m)}/${y}`;
}

/** Gọi onChoose khi không bận và lựa chọn này chưa được xác nhận (chọn lại đúng lựa chọn tạm
 *  thời thì vẫn gửi, để Momchi ghi nhận câu trả lời). */
export function pickIncomeChoice(
  current: IncomeChoice | null | undefined,
  next: IncomeChoice,
  busy: boolean,
  onChoose: (c: IncomeChoice) => void,
  confirmed = true,
): void {
  if (busy || (confirmed && current === next)) return;
  onChoose(next);
}

export default function IncomeChangeCard({
  change,
  choice,
  busy,
  onChoose,
  confirmed = true,
  edited = false,
  failed = false,
  onRetry,
}: {
  change: IncomeChange;
  choice: IncomeChoice | null | undefined;
  busy: boolean;
  onChoose: (c: IncomeChoice) => void;
  /** false: người dùng chưa trả lời, `choice` là lựa chọn tạm của Momchi. */
  confirmed?: boolean;
  /** Kế hoạch đã sửa tay: chọn lại sẽ lập lại kế hoạch, mất các chỉnh sửa. */
  edited?: boolean;
  failed?: boolean;
  onRetry?: () => void;
}) {
  const month = monthLabel(change.since);
  const before = formatShortVND(change.before);
  const after = formatShortVND(change.after);

  if (change.direction === "down") {
    return (
      <div role="note" className="well text-sm text-ink">
        Từ tháng {month}, thu nhập của bạn giảm từ khoảng {before} xuống {after} mỗi tháng. Momchi đã lập kế hoạch
        theo mức mới.
      </div>
    );
  }

  const sources = change.sources
    .map((s) => `${s.source} ${formatShortVND(s.before)} → ${formatShortVND(s.after)}`)
    .join(" · ");

  return (
    <section aria-label="Thu nhập tăng" className="card flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="card-title">Thu nhập của bạn đã tăng</h2>
        <p className="text-sm text-ink">
          Từ tháng {month}, thu nhập của bạn tăng từ khoảng {before} lên {after} mỗi tháng.
        </p>
        {sources && <p className="text-xs text-muted">{sources}</p>}
      </div>
      <p className="text-sm font-semibold text-ink">Bạn muốn Momchi chia phần tăng thế nào?</p>
      {!confirmed && (
        <p className="text-xs text-muted">Bạn chưa chọn nên Momchi đang tạm chia theo cách "Chi như cũ".</p>
      )}
      <div role="radiogroup" aria-label="Chia phần thu nhập tăng" className="flex flex-col gap-2">
        {OPTIONS.map((o) => {
          const on = confirmed && choice === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              onClick={() => pickIncomeChoice(choice, o.value, busy, onChoose, confirmed)}
              className={`flex min-h-11 flex-col items-start gap-0.5 rounded-tile border p-3 text-left disabled:opacity-60 ${
                on ? "border-coral-text bg-coral-soft" : "border-control hover:border-muted"
              }`}
            >
              <span className={`text-sm font-semibold ${on ? "text-coral-text" : "text-ink"}`}>{o.title}</span>
              <span className="text-xs leading-5 text-muted">{o.sub}</span>
            </button>
          );
        })}
      </div>
      {edited && !busy && (
        <p className="text-xs text-muted">Chọn lại thì Momchi lập lại kế hoạch, các chỉnh sửa của bạn trên thẻ sẽ mất.</p>
      )}
      {busy && (
        <p role="status" className="text-sm text-muted">
          Momchi đang tính lại kế hoạch…
        </p>
      )}
      {failed && !busy && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <span>Chưa lưu được lựa chọn của bạn.</span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn-text inline-flex min-h-11 items-center text-sm">
              Thử lại
            </button>
          )}
        </div>
      )}
    </section>
  );
}
