// AI Lab (chỉ dev: /ai-lab) — thử phần AI của Momchi và xem AI đã làm gì ở mỗi lượt:
// AI thật hay câu/kế hoạch mẫu, tool đã gọi, token, thời gian, chi phí. Dùng phiên riêng.
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  callName,
  labApi,
  labSession,
  SAMPLE_PROMPTS,
  totals,
  traceSource,
} from "../lib/aiLab";
import type { LlmCall, RequestTrace, SourceTone } from "../lib/aiLab";
import { formatShortVND } from "../lib/format";
import type { ChatMessage, Persona, Plan, RescuePlan } from "../lib/types";

const TONE: Record<SourceTone, string> = {
  ai: "bg-mint-soft text-mint-text",
  template: "bg-amber-soft text-amber-text",
  mock: "bg-raised text-muted",
  none: "bg-raised text-muted",
};

const secondary =
  "rounded-xl border border-control bg-surface px-3 py-2 text-sm font-medium text-ink " +
  "hover:bg-raised disabled:opacity-50";

function Badge({ tone, children }: { tone: SourceTone; children: string }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[tone]}`}>
      {children}
    </span>
  );
}

function CallDetail({ c }: { c: LlmCall }) {
  return (
    <details className="rounded-lg border border-rule bg-ground px-3 py-2 text-xs">
      <summary className="cursor-pointer text-ink">
        <span className="font-medium">{callName(c.label)}</span>
        <span className="text-muted">
          {" "}
          · {c.ms ?? "?"}ms · in {c.in_tokens ?? 0} / out {c.out_tokens ?? 0}
          {c.cache_read ? ` · cache ${c.cache_read}` : ""}
          {c.usd ? ` · $${c.usd.toFixed(4)}` : ""}
        </span>
        {c.error && <span className="text-coral-text"> · lỗi</span>}
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        {c.error && <p className="text-coral-text">{c.error}</p>}
        {(c.tool_calls ?? []).map((t, i) => (
          <div key={i}>
            <p className="font-medium text-ink">Tool: {t.name}</p>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-muted">
              {JSON.stringify(t.input, null, 2)}
            </pre>
          </div>
        ))}
        {c.text && (
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-muted">
            {c.text}
          </pre>
        )}
      </div>
    </details>
  );
}

function TraceCard({ t }: { t: RequestTrace }) {
  const src = traceSource(t);
  const notes = Object.entries(t.notes).filter(([, v]) => v !== null && v !== undefined);
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-ink">/{t.endpoint}</span>
        <Badge tone={src.tone}>{src.label}</Badge>
        <span className="ml-auto text-xs text-muted">
          {(t.ms / 1000).toFixed(1)}s · {t.calls.length} lượt · ${t.usd.toFixed(4)}
        </span>
      </div>
      {notes.length > 0 && (
        <p className="break-words text-xs text-muted">
          {notes.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(" · ")}
        </p>
      )}
      {t.calls.map((c, i) => (
        <CallDetail key={i} c={c} />
      ))}
    </li>
  );
}

export default function AiLab() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [persona, setPersona] = useState("freelancer");
  const [session, setSession] = useState(() => labSession("freelancer"));
  const [provider, setProvider] = useState("?");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [approved, setApproved] = useState(false);
  const [rescue, setRescue] = useState<RescuePlan | null>(null);
  const [traces, setTraces] = useState<RequestTrace[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    labApi.health().then((h) => setProvider(h.llm_provider)).catch(() => setProvider("?"));
    labApi.personas().then(setPersonas).catch(() => setPersonas([]));
  }, []);

  const refresh = useCallback(async () => {
    try {
      setTraces((await labApi.traces(session, persona)).slice().reverse());
    } catch (e) {
      setError(String(e));
    }
  }, [session, persona]);

  async function run(what: string, fn: () => Promise<void>) {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
      await refresh();
    }
  }

  function newSession(p: string) {
    setPersona(p);
    setSession(labSession(p));
    setMessages([]);
    setPlan(null);
    setApproved(false);
    setRescue(null);
    setTraces([]);
    setError(null);
  }

  async function send(e?: FormEvent, preset?: string) {
    e?.preventDefault();
    const msg = (preset ?? text).trim();
    if (!msg || busy) return;
    setText("");
    setMessages((m) => [...m, { role: "user", text: msg, proposals: [] }]);
    await run("chat", async () => {
      const reply = await labApi.chat(session, persona, msg);
      setMessages((m) => [...m, reply]);
    });
  }

  const current = personas.find((p) => p.id === persona);
  const sum = totals(traces);

  return (
    <div className="min-h-dvh bg-ground px-4 py-6 text-ink">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold">AI Lab</h1>
          <Badge tone={provider === "bedrock" ? "ai" : "mock"}>
            {provider === "bedrock" ? "Bedrock (tốn tiền)" : `LLM: ${provider}`}
          </Badge>
          <span className="text-xs text-muted">Phiên {session}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            {(personas.length ? personas.map((p) => p.id) : ["sinhvien", "vanphong", "freelancer"]).map(
              (id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => newSession(id)}
                  className={`${secondary} ${id === persona ? "border-brand text-brand-text" : ""}`}
                >
                  {id}
                </button>
              ),
            )}
            <button type="button" className={secondary} onClick={() => newSession(persona)}>
              Phiên mới
            </button>
          </div>
        </header>
        {current && <p className="-mt-3 text-sm text-muted">{current.bio}</p>}
        {error && (
          <p className="rounded-xl bg-coral-soft px-4 py-3 text-sm text-coral-text">{error}</p>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondary}
                disabled={!!busy}
                onClick={() =>
                  run("plan", async () => {
                    setPlan(await labApi.plan(session, persona, null));
                  })
                }
              >
                {busy === "plan" ? "Đang lập…" : "1. Lập kế hoạch"}
              </button>
              <button
                type="button"
                className={secondary}
                disabled={!plan || approved || !!busy}
                onClick={() =>
                  run("approve", async () => {
                    await labApi.approve(session, persona, plan!);
                    setApproved(true);
                  })
                }
              >
                {approved ? "Đã duyệt" : "2. Duyệt kế hoạch"}
              </button>
              <button
                type="button"
                className={secondary}
                disabled={!current || !!busy}
                onClick={() =>
                  run("rescue", async () => {
                    setRescue(await labApi.rescue(session, persona, current!));
                  })
                }
              >
                {busy === "rescue" ? "Đang tính…" : "Cần tiền gấp (tình huống mẫu)"}
              </button>
            </div>

            {plan && (
              <div className="rounded-xl border border-line bg-surface p-4 text-sm">
                <p className="font-semibold">Kế hoạch</p>
                <p className="mt-1 text-muted">{plan.summary}</p>
                <ul className="mt-2 flex flex-col gap-1">
                  {plan.funds.map((f) => (
                    <li key={f.fund.id}>
                      <span className="font-medium">{f.fund.name}</span>
                      <span className="text-muted"> — {f.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {rescue && (
              <div className="rounded-xl border border-line bg-surface p-4 text-sm">
                <p className="font-semibold">
                  Cần tiền gấp: {formatShortVND(rescue.need)} · {rescue.reason}
                </p>
                <p className="mt-1 text-muted">{rescue.summary}</p>
                {rescue.question && <p className="mt-1 text-muted">Hỏi lại: {rescue.question}</p>}
                <ul className="mt-2 list-disc pl-5 text-muted">
                  {rescue.sources.map((s, i) => (
                    <li key={i}>
                      {s.label}: {formatShortVND(s.amount)}
                      {s.message ? ` — "${s.message}"` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
              <p className="text-sm font-semibold">Hỏi Momchi</p>
              {!approved && (
                <p className="text-xs text-muted">
                  Duyệt kế hoạch trước để Momchi có Quỹ mà trả lời (đề xuất Quỹ, ghi tiền mặt…).
                </p>
              )}
              <ul className="flex max-h-[480px] flex-col gap-2 overflow-auto">
                {messages.map((m, i) => (
                  <li
                    key={i}
                    className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${
                      m.role === "user" ? "self-end bg-raised" : "self-start bg-blush-50"
                    }`}
                  >
                    {m.text}
                    {m.proposals.map((p) => (
                      <span
                        key={p.id}
                        className="mt-2 block rounded-lg border border-line bg-surface px-2 py-1 text-xs"
                      >
                        Lời dặn ({p.kind}): {p.reason}
                      </span>
                    ))}
                  </li>
                ))}
                {busy === "chat" && <li className="text-xs text-muted">Momchi đang nghĩ…</li>}
              </ul>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_PROMPTS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    title={s.text}
                    className="rounded-full border border-control px-3 py-1 text-xs text-muted hover:bg-raised"
                    onClick={() => send(undefined, s.text)}
                    disabled={!!busy}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <form onSubmit={send} className="flex gap-2">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={500}
                  placeholder="Nhắn cho Momchi…"
                  className="min-w-0 flex-1 rounded-xl border border-control bg-surface px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || !!busy}
                  className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Gửi
                </button>
              </form>
            </div>
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-base font-semibold">AI đã làm gì</h2>
              <span className="text-xs text-muted">
                {sum.requests} request · {sum.calls} lượt LLM · in {sum.inTokens} / out{" "}
                {sum.outTokens}
                {sum.cacheRead ? ` · cache ${sum.cacheRead}` : ""} · ${sum.usd.toFixed(4)} · chậm
                nhất {(sum.slowestMs / 1000).toFixed(1)}s
              </span>
            </div>
            {traces.length === 0 ? (
              <p className="rounded-xl border border-dashed border-control p-4 text-sm text-muted">
                Bấm Lập kế hoạch hoặc nhắn cho Momchi, mỗi lượt sẽ hiện ở đây.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {traces.map((t, i) => (
                  <TraceCard key={`${t.at}-${i}`} t={t} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
