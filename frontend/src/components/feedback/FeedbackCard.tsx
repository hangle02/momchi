import { useState } from "react";
import { flush, track } from "../../lib/track";
import ScaleQuestion from "./ScaleQuestion";

/** Góp ý ở màn Tôi (docs/tracking-plan.md mục 5): điểm 1–5 và một ô chữ, gửi bao nhiêu lần cũng được. */
export default function FeedbackCard() {
  const [rating, setRating] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const ready = rating !== null || text.trim() !== "";

  function send() {
    if (!ready) return;
    track("feedback_sent", { screen: "/me", rating, text: text.trim().slice(0, 2000) || null });
    flush();
    setRating(null);
    setText("");
    setSent(true);
  }

  return (
    <section aria-labelledby="feedback-title" className="card flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="feedback-title" className="card-title">
          Góp ý cho Momchi
        </h2>
        <p className="text-sm text-muted">Chỗ nào khó hiểu, chỗ nào bạn thích, cứ nói thẳng nha.</p>
      </div>
      <ScaleQuestion
        id="q-feedback"
        question="Bạn chấm Momchi mấy điểm?"
        low="Chưa ổn lắm"
        high="Thích lắm"
        value={rating}
        onChange={(v) => {
          setRating(v);
          setSent(false);
        }}
      />
      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Bạn muốn nhắn gì thêm cho Momchi không?
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSent(false);
          }}
          rows={3}
          maxLength={2000}
          className="rounded-tile border border-control bg-surface px-3 py-2 text-sm font-normal text-ink"
        />
      </label>
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-sm text-mint-text">
          {sent ? "Momchi nhận được rồi, cảm ơn bạn nha!" : ""}
        </p>
        <button type="button" className="btn btn-secondary" disabled={!ready} onClick={send}>
          Gửi góp ý
        </button>
      </div>
    </section>
  );
}
