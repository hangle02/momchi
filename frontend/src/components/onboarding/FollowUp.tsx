import { useEffect, useId, useRef, useState } from "react";
import {
  COMMUTE_OPTIONS,
  FOCUS_OPTIONS,
  FOLLOW_LIMITS,
  GOAL_AMOUNTS,
  GOAL_MONTHS,
  GOAL_OPTIONS,
  SHORT_OPTIONS,
  SURPRISE_AMOUNTS,
  SURPRISE_OPTIONS,
  answerLabel,
  answered,
  applyAnswers,
  dropFrom,
  nextQuestion,
  promptFor,
  reactionFor,
  totalQuestions,
  type Answers,
  type QuestionId,
} from "../../lib/followUp";
import { formatShortVND } from "../../lib/format";
import type { ProfileSpec, SpendFocus } from "../../lib/types";
import MomchiBubble from "../ui/MomchiBubble";
import { FIELD } from "../ui/fields";
import Icon from "../ui/icons";
import { createErrorText, formatMoneyInput, moneyValue } from "./CreateProfile";
import { useMoneyInput } from "../ui/useMoneyInput";

/** Câu trả lời đang chọn dở cho câu hiện tại (chưa bấm Tiếp). */
export interface Draft {
  focus: SpendFocus[];
  choice: string | null;
  amount: string;
  text: string;
  months: number | null;
}

export const EMPTY_DRAFT: Draft = { focus: [], choice: null, amount: "", text: "", months: null };

/** Câu trả lời cũ → bản nháp (khi Quay lại sửa). */
export function draftFrom(q: QuestionId, answers: Answers): Draft {
  const a = answers[q];
  if (a === undefined || a === "skip") return EMPTY_DRAFT;
  switch (q) {
    case "focus":
      return { ...EMPTY_DRAFT, focus: a as SpendFocus[] };
    case "commute":
    case "short":
      return { ...EMPTY_DRAFT, choice: a as string };
    case "surprise": {
      const s = answers.surprise as Exclude<Answers["surprise"], "skip" | undefined>;
      return { ...EMPTY_DRAFT, choice: s.kind, amount: s.amount ? formatMoneyInput(String(s.amount)) : "" };
    }
    case "goal": {
      const g = answers.goal as Exclude<Answers["goal"], "skip" | undefined>;
      return {
        ...EMPTY_DRAFT,
        choice: g.kind,
        amount: g.amount ? formatMoneyInput(String(g.amount)) : "",
        text: g.text ?? "",
        months: g.months ?? null,
      };
    }
  }
}

/** Bản nháp → câu trả lời; null = chưa chọn gì (nút Tiếp tắt). */
export function draftAnswer(q: QuestionId, d: Draft): Answers[QuestionId] | null {
  switch (q) {
    case "focus":
      return d.focus.length > 0 ? d.focus : null;
    case "commute":
    case "short":
      return (d.choice as Answers["commute"] & Answers["short"]) ?? null;
    case "surprise":
      if (!d.choice) return null;
      if (d.choice === "none") return { kind: "none" };
      return { kind: d.choice as never, amount: moneyValue(d.amount) ?? undefined };
    case "goal":
      if (!d.choice) return null;
      if (d.choice === "none") return { kind: "none" };
      return {
        kind: d.choice as never,
        text: d.choice === "khac" ? d.text : undefined,
        amount: moneyValue(d.amount) ?? undefined,
        months: d.months ?? undefined,
      };
  }
}

/** Bấm một chip của Đi vào đâu: bật/tắt, giữ tối đa 2 (chọn thêm thì bỏ cái cũ nhất). */
export function toggleFocus(list: SpendFocus[], id: SpendFocus): SpendFocus[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-FOLLOW_LIMITS.focusMax);
}

/** Bấm một chip chọn một: bấm lại thì bỏ chọn. Đổi giữa hai loại (VD Sửa xe → Khám bệnh) vẫn giữ số
 *  tiền / số tháng / chữ đã nhập; chỉ xóa khi chọn "Không có"/"Chưa có" hoặc bỏ chọn. */
export function pickChoice(d: Draft, id: string): Draft {
  const choice = d.choice === id ? null : id;
  if (choice === null || choice === "none") return { ...d, choice, amount: "", text: "", months: null };
  return { ...d, choice };
}

/** Quay lại: mở lại câu vừa trả lời (điền sẵn) hoặc null = về form bước 1. */
export function stepBack(spec: ProfileSpec, answers: Answers): { answers: Answers; draft: Draft } | null {
  const done = answered(spec, answers);
  const last = done[done.length - 1];
  if (!last) return null;
  return { answers: dropFrom(answers, last), draft: draftFrom(last, answers) };
}

/** Số tiền gõ vào vượt trần của hợp đồng (sẽ bị kẹp): trả trần để báo, không thì null. */
export function overCap(value: string, max: number): number | null {
  const v = moneyValue(value);
  return v != null && v > max ? max : null;
}

export const DONE_TEXT = "Momchi đủ hiểu rồi. Lập kế hoạch cho bạn nhé?";

const CHIP_BASE = "min-h-11 rounded-full border px-4 text-sm transition-colors";
const chipClass = (on: boolean) =>
  `${CHIP_BASE} ${on ? "border-ink bg-raised font-semibold text-ink" : "border-control text-muted hover:text-ink"}`;

function Chips<T extends string | number>({
  label,
  options,
  isOn,
  onToggle,
}: {
  label: string;
  options: { id: T; label: string }[];
  isOn: (id: T) => boolean;
  onToggle: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={String(o.id)} type="button" aria-pressed={isOn(o.id)} onClick={() => onToggle(o.id)} className={chipClass(isOn(o.id))}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function AmountPicker({
  label,
  quick,
  max,
  value,
  onChange,
}: {
  label: string;
  quick: number[];
  max: number;
  value: string;
  onChange: (v: string) => void;
}) {
  const v = moneyValue(value);
  const cap = overCap(value, max);
  const noteId = useId();
  const money = useMoneyInput(onChange);
  return (
    <div className="flex flex-col gap-2">
      <Chips
        label={label}
        options={quick.map((q) => ({ id: q, label: formatShortVND(q) }))}
        isOn={(q) => v === q}
        onToggle={(q) => onChange(v === q ? "" : formatMoneyInput(String(q)))}
      />
      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Số khác
        <span className="relative">
          <input
            inputMode="numeric"
            aria-describedby={cap ? noteId : undefined}
            autoComplete="off"
            placeholder="Hoặc nhập số khác"
            value={value}
            onChange={money.onChange}
            className={`${FIELD} tabular pr-8`}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">đ</span>
        </span>
        {money.hint}
      </label>
      {cap && (
        <p id={noteId} className="text-xs text-muted">
          Momchi tính tối đa {formatShortVND(cap)} cho câu này.
        </p>
      )}
    </div>
  );
}

export interface FollowUpProps {
  /** Hồ sơ từ bước 1 (form). */
  spec: ProfileSpec;
  /** Gửi hồ sơ đã ghép câu trả lời. Lỗi ném ra thì hiện câu lỗi. */
  submit: (final: ProfileSpec) => Promise<void>;
  /** Quay về form bước 1. */
  onBack: () => void;
  /** Câu trả lời có sẵn (giữ khi quay về form rồi sang lại; test render sẵn). */
  initialAnswers?: Answers;
  /** Báo câu trả lời mỗi khi đổi, để trang giữ lại. */
  onAnswers?: (a: Answers) => void;
}

/** Bước 2 của /start: Momchi hỏi thêm vài câu bấm chọn, mỗi lần một câu. */
export default function FollowUp({ spec, submit, onBack, initialAnswers = {}, onAnswers }: FollowUpProps) {
  const [answers, setAnswersState] = useState<Answers>(initialAnswers);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLParagraphElement>(null);
  // Chỉ đưa focus tới câu hỏi sau khi bạn bấm (không phải lúc vừa mở; StrictMode chạy effect hai lần).
  const moved = useRef(false);

  const current = nextQuestion(spec, answers);
  const done = answered(spec, answers);
  const total = totalQuestions(spec, answers);

  const setAnswers = (a: Answers) => {
    setAnswersState(a);
    onAnswers?.(a);
  };

  // Câu mới hiện ra: đưa focus bàn phím tới câu hỏi (bỏ qua lần render đầu).
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [current]);

  const commit = (value: Answers[QuestionId]) => {
    if (!current) return;
    moved.current = true;
    setAnswers({ ...answers, [current]: value });
    setDraft(EMPTY_DRAFT);
    setError(null);
  };

  const back = () => {
    setError(null);
    const prev = stepBack(spec, answers);
    if (!prev) {
      onBack();
      return;
    }
    moved.current = true;
    setDraft(prev.draft);
    setAnswers(prev.answers);
  };

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      await submit(applyAnswers(spec, answers));
    } catch (err) {
      setError(createErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const ready = current ? draftAnswer(current, draft) : null;
  const onPrimary = () => {
    if (current) {
      if (ready !== null) commit(ready);
    } else void finish();
  };

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const pick = (id: string) => setDraft((d) => pickChoice(d, id));

  const inputs = () => {
    switch (current) {
      case "focus":
        return (
          <Chips
            label="Phần lớn tiền tiêu đi vào"
            options={FOCUS_OPTIONS}
            isOn={(id) => draft.focus.includes(id)}
            onToggle={(id) => set({ focus: toggleFocus(draft.focus, id) })}
          />
        );
      case "commute":
        return <Chips label="Cách đi lại" options={COMMUTE_OPTIONS} isOn={(id) => draft.choice === id} onToggle={pick} />;
      case "short":
        return <Chips label="Hết tiền trước kỳ nhận" options={SHORT_OPTIONS} isOn={(id) => draft.choice === id} onToggle={pick} />;
      case "surprise":
        return (
          <div className="flex flex-col gap-4">
            <Chips label="Khoản chi bất ngờ" options={SURPRISE_OPTIONS} isOn={(id) => draft.choice === id} onToggle={pick} />
            {draft.choice && draft.choice !== "none" && (
              <AmountPicker label="Khoảng bao nhiêu" quick={SURPRISE_AMOUNTS} max={FOLLOW_LIMITS.surpriseMax} value={draft.amount} onChange={(amount) => set({ amount })} />
            )}
          </div>
        );
      case "goal":
        return (
          <div className="flex flex-col gap-4">
            <Chips label="Mục tiêu để dành" options={GOAL_OPTIONS} isOn={(id) => draft.choice === id} onToggle={pick} />
            {draft.choice === "khac" && (
              <label className="flex flex-col gap-2 text-sm font-medium text-ink">
                Mục tiêu của bạn
                <input
                  value={draft.text}
                  maxLength={FOLLOW_LIMITS.goalTextMax}
                  placeholder="VD: Mua xe máy"
                  onChange={(e) => set({ text: e.target.value })}
                  className={FIELD}
                />
              </label>
            )}
            {draft.choice && draft.choice !== "none" && (
              <>
                <AmountPicker label="Cần khoảng" quick={GOAL_AMOUNTS} max={FOLLOW_LIMITS.goalMax} value={draft.amount} onChange={(amount) => set({ amount })} />
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium text-ink">Trong bao lâu</span>
                  <Chips
                    label="Trong bao lâu"
                    options={GOAL_MONTHS.map((m) => ({ id: m, label: `${m} tháng` }))}
                    isOn={(m) => draft.months === m}
                    onToggle={(m) => set({ months: draft.months === m ? null : m })}
                  />
                </div>
              </>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  const prompt = current ? promptFor(current, spec) : null;

  return (
    <section aria-labelledby="follow-up-title" className="card flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="follow-up-title" className="card-title">
          Vài câu hỏi thêm
        </h2>
        {current && (
          <span className="tabular text-xs text-muted">
            Câu {done.length + 1}/{total}
          </span>
        )}
      </div>

      {done.length > 0 && (
        <ol aria-label="Câu đã trả lời" className="flex flex-col gap-3">
          {done.map((q) => {
            const reaction = reactionFor(q, answers[q], spec);
            return (
              <li key={q} className="flex flex-col gap-2">
                <p className="text-sm text-muted">{promptFor(q, spec).text}</p>
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-tr-md border border-line bg-surface px-3 py-2 text-sm text-ink">
                    <span className="sr-only">Bạn trả lời: </span>
                    {answerLabel(q, answers)}
                  </p>
                </div>
                {reaction && <p className="text-sm text-ink">{reaction}</p>}
              </li>
            );
          })}
        </ol>
      )}

      <div aria-live="polite" className="flex flex-col gap-4">
        <MomchiBubble>
          <p ref={headingRef} tabIndex={-1} className="font-medium outline-none">
            {prompt ? prompt.text : DONE_TEXT}
          </p>
          {prompt?.sub && <p className="text-muted">{prompt.sub}</p>}
        </MomchiBubble>
      </div>

      {current && inputs()}

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-coral-soft px-4 py-3 text-sm text-coral-text">
          <Icon name="alert" size={16} className="mt-0.5" />
          Momchi chưa lập được kế hoạch: {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onPrimary}
          disabled={busy || (current !== null && ready === null)}
          className="btn btn-primary min-h-11 w-full sm:w-fit"
        >
          {busy ? "Momchi đang lập kế hoạch…" : current ? "Tiếp" : "Lập kế hoạch"}
        </button>
        {current && (
          <button type="button" onClick={() => commit("skip")} disabled={busy} className="btn-text inline-flex min-h-11 items-center px-3 text-sm">
            Bỏ qua
          </button>
        )}
        <button type="button" onClick={back} disabled={busy} className="btn-text inline-flex min-h-11 items-center px-3 text-sm">
          Quay lại
        </button>
      </div>
    </section>
  );
}
