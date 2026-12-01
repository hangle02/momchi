// Màn "Hỏi Momchi" (design.md §7E, spec rescue-chat-permissions R2).
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import MomchiBubble from "../components/ui/MomchiBubble";
import MomchiMark from "../components/ui/MomchiMark";
import Money from "../components/ui/Money";
import ProposalList from "../components/rules/ProposalList";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import {
  CHAT_MAX_LENGTH,
  CHAT_SUGGESTIONS,
  applyLatest,
  canSend,
  draftFromNav,
  pendingUserMessage,
  replaceProposal,
} from "../lib/chat";
import { decisionFailure, friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { stripEmoji } from "../lib/proposalView";
import type { ChatMessage, Proposal, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, useUserState } from "../lib/userState";

async function loadChat(user: string): Promise<ChatMessage[]> {
  const [messages, proposals] = await Promise.all([api.chatHistory(user), api.proposals(user)]);
  return applyLatest(messages, proposals);
}

export default function Chat() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  const history = useAsync(() => loadChat(user), [user]);
  if ((!state && loading) || (history.loading && !history.data)) {
    return <SkeletonCards count={2} label="Momchi đang mở cuộc trò chuyện…" />;
  }
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!history.data) return <ErrorState {...friendlyError(history.error)} onRetry={history.reload} />;
  return <ChatView user={user} state={state} initial={history.data} />;
}

export function ChatView({
  user,
  state,
  initial,
}: {
  user: string;
  state: UserState;
  initial: ChatMessage[];
}) {
  const location = useLocation();
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [text, setText] = useState(() => draftFromNav(location.state));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composingRef = useRef(false);
  const justSentRef = useRef(false);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, sending]);

  const send = async (raw: string) => {
    if (sending || !canSend(raw)) return;
    const sent = raw.trim();
    justSentRef.current = true;
    setTimeout(() => {
      justSentRef.current = false;
    }, 50);
    setSending(true);
    setError("");
    setNote("");
    const mine = pendingUserMessage(sent);
    setMessages((m) => [...m, mine]);
    setText("");
    if (textareaRef.current) textareaRef.current.value = "";
    try {
      const reply = await api.chat(user, sent);
      setMessages((m) => [...m, reply]);
      // "Cơm trưa 55k" ghi tiền mặt vào đúng Quỹ: số dư đã đổi.
      await refreshState(user);
    } catch (e) {
      // Không mất câu đã gõ: bỏ bong bóng tạm, trả chữ về ô nhập.
      justSentRef.current = false;
      setMessages((m) => m.filter((x) => x !== mine));
      setText(sent);
      setError(
        decisionFailure(
          e,
          "Momchi chưa trả lời được, bạn bấm gửi lại giúp Momchi nha. Câu của bạn vẫn còn đó.",
        ).message,
      );
    } finally {
      setSending(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(textareaRef.current?.value ?? text);
  };

  const onDecided = (next: Proposal, msg: string) => {
    setMessages((m) => replaceProposal(m, next));
    setNote(msg);
  };

  // Lời dặn đã đổi ở nơi khác (Quyền, Lời dặn): tải lại để thẻ trong chat khớp backend.
  const onStale = () => {
    api.proposals(user).then(
      (all) => setMessages((m) => applyLatest(m, all)),
      () => undefined,
    );
  };

  // Desktop ≥1280: cuộc trò chuyện ≤ 760 bên trái + một cột 320 "Momchi giúp được gì" và các Quỹ lúc này
  // (1120 = 784 + 16 + 320). Ô nhập dính đáy màn hình để luôn trong tầm tay. Dưới 1280: một cột.
  return (
    <div className="flex flex-col gap-4">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex w-full max-w-[760px] flex-col gap-4 xl:min-h-[min(640px,calc(100dvh-260px))]">
          <MomchiBubble>
            Momchi đây! Bạn muốn chỉnh kế hoạch, hỏi chi tiêu hay ghi nhanh tiền mặt?
          </MomchiBubble>
          {!(state.plan_approved && state.funds.length > 0) && <NoPlanNote />}

          <ol
            role="log"
            aria-live="polite"
            aria-relevant="additions"
            className="flex flex-1 flex-col gap-4"
            aria-label="Cuộc trò chuyện"
          >
            {messages.map((m, i) => (
              <li key={i} className="flex flex-col gap-3">
                {m.role === "user" ? (
                  <div className="flex justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-md border border-line bg-surface px-4 py-3 text-sm leading-6 text-ink">
                      <span className="sr-only">Bạn nói: </span>
                      {m.text}
                    </p>
                  </div>
                ) : (
                  <>
                    <MomchiBubble>
                      <span className="whitespace-pre-wrap">{stripEmoji(m.text)}</span>
                    </MomchiBubble>
                    {m.proposals.length > 0 && (
                      <div className="sm:ml-10">
                        <ProposalList
                          user={user}
                          state={state}
                          proposals={m.proposals}
                          onDecided={onDecided}
                          onStale={onStale}
                        />
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ol>

          {sending && (
            <p role="status" className="flex items-center gap-3 text-sm text-muted">
              <MomchiMark size={28} />
              Momchi đang nghĩ…
            </p>
          )}
          {note && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-xl bg-mint-soft px-4 py-3 text-sm font-medium text-mint-text"
            >
              <Icon name="check" size={16} className="mt-0.5" />
              {note}
            </p>
          )}
          <div ref={end} />

          <div className="flex flex-col gap-3 bg-ground pt-2 lg:sticky lg:bottom-0 lg:pb-6">
            <div role="group" aria-label="Gợi ý câu hỏi" className="flex flex-wrap gap-2">
              {CHAT_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={sending}
                  onClick={() => void send(s)}
                  className="min-h-11 rounded-full border border-control bg-surface px-4 text-left text-sm text-ink hover:border-muted disabled:opacity-60 lg:min-h-9"
                >
                  {s}
                </button>
              ))}
            </div>
            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm font-medium text-amber-text">
                <Icon name="alert" size={16} className="mt-0.5" />
                {error}
              </p>
            )}
            <form
              onSubmit={onSubmit}
              className="flex min-h-12 items-center gap-2 rounded-3xl border border-control bg-surface py-0.5 pr-0.5 pl-4 transition-shadow lg:py-1 lg:pr-1 focus-within:border-muted focus-within:ring-2 focus-within:ring-brand/15"
            >
              <label className="flex min-w-0 flex-1">
                <span className="sr-only">Nhắn cho Momchi</span>
                <textarea
                  ref={textareaRef}
                  value={text}
                  rows={1}
                  maxLength={CHAT_MAX_LENGTH}
                  onCompositionStart={() => {
                    composingRef.current = true;
                  }}
                  onCompositionEnd={(e) => {
                    composingRef.current = false;
                    if (justSentRef.current) {
                      e.currentTarget.value = "";
                      setText("");
                    }
                  }}
                  onChange={(e) => {
                    if (justSentRef.current) {
                      e.currentTarget.value = "";
                      setText("");
                      return;
                    }
                    setText(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || composingRef.current || e.keyCode === 229) {
                      return;
                    }
                    if (e.key !== "Enter") {
                      justSentRef.current = false;
                      return;
                    }
                    if (!e.shiftKey) {
                      e.preventDefault();
                      void send(e.currentTarget.value);
                    }
                  }}
                  placeholder="VD: Cơm trưa 55k"
                  className="max-h-32 min-h-10 w-full resize-none bg-transparent py-2 text-base leading-6 text-ink outline-none focus-visible:outline-none placeholder:text-faint [field-sizing:content] lg:text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={sending || !canSend(text)}
                aria-label="Gửi"
                className="flex size-11 shrink-0 items-center justify-center self-end rounded-full bg-brand lg:size-10 text-white disabled:opacity-50"
              >
                <Icon name="send" size={18} />
              </button>
            </form>
          </div>
        </div>
        <ChatRail state={state} />
      </div>
    </div>
  );
}

/** Chưa duyệt kế hoạch: chat vẫn hỏi được, ghi được tiền mặt, nhưng chưa soạn được Lời dặn
 *  (tạo Quỹ, Cần tiền gấp…) vì chưa có Quỹ. Nói trước để người dùng không chờ thẻ duyệt. */
function NoPlanNote() {
  return (
    <section
      aria-label="Chưa có kế hoạch Quỹ"
      className="flex flex-col items-start gap-1 rounded-2xl border border-line bg-surface px-4 py-3 sm:ml-10"
    >
      <p className="text-sm leading-6 text-ink">
        Bạn chưa duyệt kế hoạch Quỹ nên Momchi chưa soạn được Lời dặn (tạo Quỹ, Cần tiền gấp). Bạn
        vẫn hỏi chi tiêu và ghi tiền mặt được nhé.
      </p>
      <Link to="/insights" className="btn-text flex min-h-10 items-center text-sm">
        Duyệt kế hoạch trước
      </Link>
    </section>
  );
}

/** Cột phải (≥1280): các Quỹ lúc này + lối tắt Cần tiền gấp. */
function ChatRail({ state }: { state: UserState }) {
  const funds = [...state.funds].sort((a, b) => b.balance - a.balance).slice(0, 5);
  return (
    <aside
      aria-label="Các Quỹ lúc này"
      className="hidden flex-col gap-4 xl:sticky xl:top-8 xl:flex xl:border-l xl:border-line xl:pl-6"
    >
      {funds.length > 0 && (
        <div className="flex flex-col">
          <h2 className="card-title pb-1">Các Quỹ lúc này</h2>
          <ul className="flex flex-col">
            {funds.map((f) => (
              <li
                key={f.id}
                className="flex min-h-11 items-center gap-3 border-b border-rule last:border-b-0"
              >
                <FundMark fund={f} size={24} />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{f.name}</span>
                <Money amount={f.balance} format="short" className="text-sm font-semibold text-ink" />
              </li>
            ))}
          </ul>
          {state.funds.length > funds.length && (
            <Link to="/funds" className="btn-text flex min-h-10 items-center self-start text-sm">
              Xem tất cả ({state.funds.length})
            </Link>
          )}
        </div>
      )}
      <Link
        to="/rescue"
        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 hover:border-control"
      >
        <Icon name="lifebuoy" size={18} className="shrink-0 text-brand-text" />
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-brand-text">Cần tiền gấp</span>
          <span className="text-xs text-muted">Xoay từ các Quỹ trước</span>
        </span>
      </Link>
    </aside>
  );
}
