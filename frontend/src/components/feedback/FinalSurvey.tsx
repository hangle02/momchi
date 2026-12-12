import { useEffect, useState } from "react";
import { markFinal, noteVisit, shouldShowFinal } from "../../lib/survey";
import { flush, track } from "../../lib/track";
import ScaleQuestion from "./ScaleQuestion";

type Feeling = "cared" | "managed";

/** Khảo sát cuối ở Tổng quan (docs/tracking-plan.md mục 5, H4 H5 H7). Hiện một lần sau khi đã duyệt
 * kế hoạch và quay lại app (hoặc dùng ≥ 10 phút); "Để sau" thì hỏi lại hôm sau. */
export default function FinalSurvey() {
  const [show, setShow] = useState(false);
  const [sent, setSent] = useState(false);
  const [control, setControl] = useState<number | null>(null);
  const [feeling, setFeeling] = useState<Feeling | null>(null);
  const [activate, setActivate] = useState<number | null>(null);
  const [whyNot, setWhyNot] = useState("");

  useEffect(() => {
    noteVisit();
    if (shouldShowFinal()) {
      setShow(true);
      track("survey_shown", { survey: "final" });
    }
  }, []);

  if (sent) {
    return (
      <p role="status" className="card text-sm text-ink">
        Cảm ơn bạn nhiều nha! Momchi sẽ đọc kỹ từng câu để làm tốt hơn.
      </p>
    );
  }
  if (!show) return null;

  const ready = control !== null && feeling !== null && activate !== null;

  function later() {
    markFinal("later");
    track("survey_dismissed", { survey: "final" });
    flush();
    setShow(false);
  }

  function submit() {
    if (!ready) return;
    markFinal("done");
    track("survey_answered", {
      survey: "final",
      control,
      feeling,
      activate,
      why_not: whyNot.trim().slice(0, 1000) || null,
    });
    flush();
    setSent(true);
  }

  return (
    <section aria-labelledby="final-survey-title" className="card flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="final-survey-title" className="card-title">
          Bạn dùng Momchi thấy sao?
        </h2>
        <p className="text-sm text-muted">Chỉ 3 câu thôi, chừng 30 giây là xong.</p>
      </div>

      <ScaleQuestion
        id="q-control"
        question="Giờ bạn thấy mình nắm tiền của mình rõ cỡ nào?"
        low="Vẫn mù mờ"
        high="Rõ lắm luôn"
        value={control}
        onChange={setControl}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-sm font-medium text-ink">
          Momchi tự nhận là "chi tiêu thông minh như mẹ". Dùng rồi, bạn thấy giống…
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["cared", "Có người lo giúp mình"],
              ["managed", "Bị quản hơi kỹ"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={feeling === id}
              onClick={() => setFeeling(id)}
              className={`btn ${feeling === id ? "border border-ink bg-active text-ink" : "btn-secondary"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <ScaleQuestion
        id="q-activate"
        question="Nếu MoMo có sẵn Momchi, bạn có muốn bật lên dùng không?"
        low="Chắc là không"
        high="Bật liền"
        value={activate}
        onChange={setActivate}
      />

      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Có gì làm bạn còn lăn tăn không? Kể Momchi nghe với (không bắt buộc)
        <textarea
          value={whyNot}
          onChange={(e) => setWhyNot(e.target.value)}
          rows={3}
          maxLength={1000}
          className="rounded-tile border border-control bg-surface px-3 py-2 text-sm font-normal text-ink"
        />
      </label>

      <div className="flex items-center justify-between gap-3">
        <button type="button" className="btn-text text-sm" onClick={later}>
          Để lúc khác
        </button>
        <button type="button" className="btn btn-secondary" disabled={!ready} onClick={submit}>
          Gửi cho Momchi
        </button>
      </div>
    </section>
  );
}
