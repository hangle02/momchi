// Màn "Hỏi Momchi" (design.md §7E, spec rescue-chat-permissions R2).
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import MomchiBubble from "../components/ui/MomchiBubble";
import MomchiMark from "../components/ui/MomchiMark";
import Money from "../components/ui/Money";
import ChatComposer from "../components/chat/ChatComposer";
import ChatMessageList from "../components/chat/ChatMessageList";
import PastSessions from "../components/chat/ChatSessions";
import RecordTransaction from "../components/home/RecordTransaction";
import ReceiptNote from "../components/home/ReceiptNote";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { CHAT_SUGGESTIONS, applyLatest, draftFromNav } from "../lib/chat";
import { decisionFailure, friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import type { ChatMessage, ChatSessionInfo, UserState } from "../lib/types";
import { addRecords, loadActivity, saveActivity } from "../lib/activity";
import { spendingCandidates } from "../lib/payments";
import { presetFromReceipt, useReceiptReader } from "../lib/receipt";
import { useAsync } from "../lib/useAsync";
import { useChatThread } from "../lib/useChatThread";
import { setUserState, useUserState } from "../lib/userState";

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

const PAST_RETRY = "Chưa mở được cuộc trò chuyện này, bạn thử lại giúp Momchi nha.";

interface Viewing {
  id: string;
  title: string;
  messages: ChatMessage[];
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
  const thread = useChatThread(user, initial, draftFromNav(location.state));
  const { messages, sending, error, note } = thread;
  // Đang đọc lại một cuộc trò chuyện cũ (chỉ đọc): chưa đổi cuộc hiện tại cho tới khi bấm "Tiếp tục".
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [pastError, setPastError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  // Ảnh hóa đơn gửi trong chat: code đọc (POST /receipt, không qua chat LLM), điền sẵn một khoản
  // chi; tiền chỉ đổi khi người dùng bấm Ghi.
  const receipt = useReceiptReader(user);
  const [receiptKey, setReceiptKey] = useState(0);
  const attach = (file: File) => {
    setReceiptKey((k) => k + 1);
    void receipt.readFile(file);
  };

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, sending, viewing, receipt.reading, receipt.read]);

  const startNew = async () => {
    if (await thread.startNew()) {
      setViewing(null);
      setPastError("");
    }
  };

  const openPast = async (s: ChatSessionInfo) => {
    setPastError("");
    if (s.current) {
      setViewing(null);
      return;
    }
    setOpening(s.id);
    try {
      const [msgs, proposals] = await Promise.all([api.chatHistory(user, s.id), api.proposals(user)]);
      setViewing({ id: s.id, title: s.title, messages: applyLatest(msgs, proposals) });
    } catch (e) {
      setPastError(decisionFailure(e, PAST_RETRY).message);
    } finally {
      setOpening(null);
    }
  };

  const resume = async () => {
    if (!viewing) return;
    setOpening(viewing.id);
    setPastError("");
    try {
      await api.switchChatSession(user, viewing.id);
      thread.load(viewing.messages);
      setViewing(null);
    } catch (e) {
      setPastError(decisionFailure(e, PAST_RETRY).message);
    } finally {
      setOpening(null);
    }
  };

  // Desktop ≥1280: cuộc trò chuyện ≤ 760 bên trái + một cột 320 "Momchi giúp được gì" và các Quỹ lúc này
  // (1120 = 784 + 16 + 320). Ô nhập dính đáy màn hình để luôn trong tầm tay. Dưới 1280: một cột.
  return (
    <div className="flex flex-col gap-4">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex w-full min-w-0 max-w-[760px] flex-col gap-4 xl:min-h-[min(640px,calc(100dvh-260px))]">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-4">
              <button
                type="button"
                onClick={() => void startNew()}
                disabled={thread.starting || sending}
                className="btn-text inline-flex min-h-11 items-center gap-2 text-sm disabled:opacity-60"
              >
                <Icon name="plus" size={16} />
                Cuộc trò chuyện mới
              </button>
              <PastSessions user={user} onOpen={(s) => void openPast(s)} busyId={opening} />
            </div>
            {pastError && (
              <p role="alert" className="flex items-start gap-2 text-sm font-medium text-amber-text">
                <Icon name="alert" size={16} className="mt-0.5" />
                {pastError}
              </p>
            )}
          </div>

          {viewing ? (
            <>
              <section
                aria-label="Cuộc trò chuyện cũ"
                className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-3"
              >
                <p className="text-sm leading-6 text-ink">
                  Bạn đang xem lại cuộc trò chuyện cũ: {viewing.title}. Cuộc này chỉ để đọc.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void resume()}
                    disabled={opening !== null}
                    className="btn btn-secondary disabled:opacity-60"
                  >
                    Tiếp tục trò chuyện này
                  </button>
                  <button type="button" onClick={() => setViewing(null)} className="btn-text text-sm">
                    Về cuộc hiện tại
                  </button>
                </div>
              </section>
              <ChatMessageList user={user} messages={viewing.messages} linkProposals />
            </>
          ) : (
            <>
              <MomchiBubble>
                Momchi đây! Bạn muốn chỉnh kế hoạch, hỏi chi tiêu hay ghi nhanh tiền mặt?
              </MomchiBubble>
              {!(state.plan_approved && state.funds.length > 0) && <NoPlanNote />}

              <ChatMessageList
                user={user}
                state={state}
                messages={messages}
                onDecided={thread.onDecided}
                onStale={thread.onStale}
              />

              {sending && (
                <p role="status" className="flex items-center gap-3 text-sm text-muted">
                  <MomchiMark size={28} />
                  Momchi đang nghĩ…
                </p>
              )}
              <ReceiptDraft
                key={receiptKey}
                user={user}
                state={state}
                reading={receipt.reading}
                read={receipt.read}
                error={receipt.error}
                onClose={receipt.clear}
              />
              {note && (
                <p
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-mint-soft px-4 py-3 text-sm font-medium text-mint-text"
                >
                  <Icon name="check" size={16} className="mt-0.5" />
                  {note}
                </p>
              )}
            </>
          )}
          <div ref={end} />

          {!viewing && (
            <div className="flex flex-col gap-3 bg-ground pt-2 lg:sticky lg:bottom-0 lg:pb-6">
              {/* Một hàng vuốt ngang, không xuống dòng: gợi ý không chiếm chỗ của cuộc trò chuyện. */}
              <div
                role="group"
                aria-label="Gợi ý câu hỏi"
                className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0"
              >
                {CHAT_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={sending}
                    onClick={() => void thread.send(s)}
                    className="h-9 shrink-0 whitespace-nowrap rounded-full border border-control bg-surface px-3.5 text-[13px] text-ink hover:border-muted disabled:opacity-60 lg:text-sm"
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
              <ChatComposer thread={thread} onAttach={attach} attaching={receipt.reading} />
            </div>
          )}
        </div>
        <ChatRail state={state} />
      </div>
    </div>
  );
}

/** Khoản chi đọc từ ảnh hóa đơn gửi trong chat: Momchi báo đọc được gì, form ghi điền sẵn để xem
 *  lại. Tiền chỉ đổi khi bấm Ghi lại (cùng đường với "Nhập số tiền"). */
export function ReceiptDraft({
  user,
  state,
  reading,
  read,
  error,
  onClose,
}: {
  user: string;
  state: UserState;
  reading: boolean;
  read: ReturnType<typeof useReceiptReader>["read"];
  error: string | null;
  onClose: () => void;
}) {
  if (reading) {
    return (
      <p role="status" className="flex items-center gap-3 text-sm text-muted">
        <MomchiMark size={28} />
        Momchi đang đọc hóa đơn…
      </p>
    );
  }
  if (error) {
    return (
      <p role="alert" className="flex items-start gap-2 text-sm font-medium text-amber-text">
        <Icon name="alert" size={16} className="mt-0.5" />
        {error}
      </p>
    );
  }
  if (!read) return null;
  return (
    <div className="flex flex-col gap-2">
      <ReceiptNote read={read} />
      <RecordTransaction
        user={user}
        state={state}
        initialOpen
        preset={presetFromReceipt(read, spendingCandidates(state.funds))}
        title="Ghi khoản chi từ ảnh hóa đơn"
        subtitle="Xem lại rồi bấm Ghi lại"
        onResult={(res) => {
          setUserState(user, res.state);
          saveActivity(user, addRecords(loadActivity(user), [res.action, ...(res.actions ?? [])], res.proposals));
        }}
      />
      <button type="button" onClick={onClose} className="btn-text min-h-11 self-start text-sm">
        Đóng
      </button>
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
        Bạn chưa duyệt kế hoạch Quỹ nên Momchi chưa soạn được việc cần bạn duyệt (tạo Quỹ, Cần tiền gấp). Bạn
        vẫn hỏi chi tiêu và ghi tiền mặt được nhé.
      </p>
      <Link to="/plan" className="btn-text flex min-h-10 items-center text-sm">
        Lập kế hoạch Quỹ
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
        <Icon name="siren" size={18} className="shrink-0 text-brand-text" />
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-brand-text">Cần tiền gấp</span>
          <span className="text-xs text-muted">Xoay từ các Quỹ trước</span>
        </span>
      </Link>
    </aside>
  );
}
