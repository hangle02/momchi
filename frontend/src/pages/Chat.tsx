// Màn "Hỏi Momchi" (design.md §7E, spec rescue-chat-permissions R2).
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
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

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, sending]);

  const send = async (raw: string) => {
    if (sending || !canSend(raw)) return;
    const sent = raw.trim();
    setSending(true);
    setError("");
    setNote("");
    const mine = pendingUserMessage(sent);
    setMessages((m) => [...m, mine]);
    setText("");
    try {
      const reply = await api.chat(user, sent);
      setMessages((m) => [...m, reply]);
      // "Cơm trưa 55k" ghi tiền mặt vào đúng Quỹ: số dư đã đổi.
      await refreshState(user);
    } catch (e) {
      // Không mất câu đã gõ: bỏ bong bóng tạm, trả chữ về ô nhập.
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
    void send(text);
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
      <p className="-mt-2 text-sm text-muted">
        Mọi thay đổi Momchi chỉ soạn thành Lời dặn, bạn duyệt mới làm nha.
      </p>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex w-full max-w-[760px] flex-col gap-4 xl:min-h-[min(640px,calc(100dvh-260px))]">
          <MomchiBubble>
            Chào bạn, Momchi đây. Bạn muốn chỉnh kế hoạch, hỏi chuyện chi tiêu, hay ghi nhanh một khoản tiền
            mặt?
          </MomchiBubble>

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
              className="flex min-h-12 items-center gap-2 rounded-3xl border border-control bg-surface py-0.5 pr-0.5 pl-4 lg:py-1 lg:pr-1 focus-within:border-muted"
            >
              <label className="flex min-w-0 flex-1">
                <span className="sr-only">Nhắn cho Momchi</span>
                <textarea
                  value={text}
                  rows={1}
                  maxLength={CHAT_MAX_LENGTH}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send(text);
                    }
                  }}
                  placeholder="VD: Cơm trưa 55k"
                  className="max-h-32 min-h-10 w-full resize-none bg-transparent py-2 text-base leading-6 text-ink outline-none placeholder:text-faint [field-sizing:content] lg:text-sm"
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

const CAN_DO: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "funds",
    title: "Chỉnh kế hoạch",
    text: "Thêm Quỹ Đà Lạt 3 triệu, đổi mức ví đệm, sửa quy tắc.",
  },
  {
    icon: "trend",
    title: "Hỏi chuyện chi tiêu",
    text: "Vì sao Quỹ Ăn uống hết nhanh, tháng này còn bao nhiêu.",
  },
  {
    icon: "receipt",
    title: "Ghi tiền mặt",
    text: "Gõ “Cơm trưa 55k”, Momchi trừ đúng Quỹ, hoàn tác được.",
  },
];

/** Cột phải (≥1280): Momchi giúp được gì + các Quỹ lúc này để hỏi cho trúng. */
function ChatRail({ state }: { state: UserState }) {
  const funds = [...state.funds].sort((a, b) => b.balance - a.balance).slice(0, 5);
  return (
    <aside
      aria-label="Momchi giúp được gì"
      className="hidden flex-col gap-4 xl:sticky xl:top-8 xl:flex xl:border-l xl:border-line xl:pl-6"
    >
      <h2 className="card-title">Momchi giúp được gì</h2>
      <ul className="flex flex-col gap-3">
        {CAN_DO.map((c) => (
          <li key={c.title} className="flex items-start gap-3">
            <Icon name={c.icon} size={16} className="mt-0.5 text-muted" />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-ink">{c.title}</span>
              <span className="text-xs text-muted">{c.text}</span>
            </span>
          </li>
        ))}
        <li>
          <Link to="/rescue" className="flex min-h-11 items-start gap-3">
            <Icon name="lifebuoy" size={16} className="mt-0.5 text-muted" />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-brand-text">Cần tiền gấp</span>
              <span className="text-xs text-muted">Momchi xoay từ các Quỹ trước, bạn bấm mới chuyển.</span>
            </span>
          </Link>
        </li>
      </ul>
      {funds.length > 0 && (
        <div className="flex flex-col border-t border-rule pt-4">
          <h3 className="pb-1 text-sm font-semibold text-ink">Các Quỹ lúc này</h3>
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
            <Link to="/funds" className="btn-text flex min-h-11 items-center self-start text-sm">
              Xem tất cả ({state.funds.length})
            </Link>
          )}
        </div>
      )}
    </aside>
  );
}
