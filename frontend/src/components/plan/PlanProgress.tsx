import { useEffect, useState } from "react";
import Icon from "../ui/icons";
import MomchiMark from "../ui/MomchiMark";

// Lập kế hoạch bằng model local mất ~30–110 giây (tracking 10–12/12/2026: trung vị 54 giây).
// Màn chỉ có khung xám thì người dùng tưởng web bị đơ: hiện các bước Momchi đang làm, thanh tiến
// trình chạy chậm dần và số giây đã chờ. Các bước đi theo thời gian (backend chưa báo tiến độ thật),
// nên thanh không bao giờ tới 100% khi chưa xong.

export const PLAN_STEPS: { at: number; text: string }[] = [
  { at: 0, text: "Đọc thu chi 6 tháng của bạn" },
  { at: 6, text: "Tìm nhịp chi và các khoản cố định" },
  { at: 18, text: "Chia tiền vào từng Quỹ" },
  { at: 40, text: "Kiểm tra lại cho chắc" },
];

/** Sau chừng này giây thì nói thêm một câu trấn an. */
export const SLOW_AFTER_S = 75;

export interface ProgressView {
  /** Bước đang làm (các bước trước coi như xong). */
  step: number;
  /** 0–95: tiến gần 95% theo hàm mũ, không bao giờ "xong" giả. */
  pct: number;
  slow: boolean;
}

export function planProgress(elapsedS: number): ProgressView {
  const t = Math.max(0, elapsedS);
  let step = 0;
  PLAN_STEPS.forEach((s, i) => {
    if (t >= s.at) step = i;
  });
  return { step, pct: Math.round(95 * (1 - Math.exp(-t / 35))), slow: t >= SLOW_AFTER_S };
}

export function useElapsedSeconds(): number {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return Math.floor((now - start) / 1000);
}

/** Thẻ "Momchi đang soạn kế hoạch". `compact`: bản gọn khi tính lại kế hoạch đang có. */
export default function PlanProgress({
  title = "Momchi đang soạn kế hoạch Quỹ",
  compact = false,
}: {
  title?: string;
  compact?: boolean;
}) {
  const elapsed = useElapsedSeconds();
  const { step, pct, slow } = planProgress(elapsed);
  const current = PLAN_STEPS[step].text;

  const bar = (
    <div
      role="progressbar"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-1.5 w-full overflow-hidden rounded-full bg-line"
    >
      <div
        className="h-full rounded-full bg-brand transition-[width] duration-1000 ease-out"
        style={{ width: `${Math.max(4, pct)}%` }}
      />
    </div>
  );

  if (compact) {
    return (
      <div className="flex flex-col gap-2">
        {bar}
        <p role="status" aria-live="polite" className="text-xs text-muted">
          {current}… <span className="tabular">{elapsed} giây</span>
          {slow && " · Lâu hơn thường lệ một chút, Momchi vẫn đang làm nha."}
        </p>
      </div>
    );
  }

  return (
    <section className="card flex flex-col gap-4" aria-busy="true">
      <div className="flex items-center gap-3">
        <MomchiMark size={36} className="plan-progress-mark" />
        <div className="flex flex-col">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="text-xs text-muted">
            Thường mất khoảng 1 phút · đã <span className="tabular">{elapsed}</span> giây
          </p>
        </div>
      </div>
      {bar}
      <ol className="flex flex-col gap-2">
        {PLAN_STEPS.map((s, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li
              key={s.text}
              className={`flex items-center gap-2 text-sm ${
                done ? "text-muted" : active ? "font-medium text-ink" : "text-faint"
              }`}
            >
              <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
                {done ? (
                  <Icon name="check" size={14} className="text-mint-text" />
                ) : (
                  <span className={`size-2 rounded-full ${active ? "plan-progress-dot bg-brand" : "bg-line"}`} />
                )}
              </span>
              {s.text}
              {done && <span className="sr-only"> (xong)</span>}
            </li>
          );
        })}
      </ol>
      <p role="status" aria-live="polite" className="sr-only">
        {current}
      </p>
      {slow && (
        <p className="text-xs text-muted">
          Lâu hơn thường lệ một chút, Momchi vẫn đang làm nha. Bạn cứ để trang này mở.
        </p>
      )}
    </section>
  );
}
