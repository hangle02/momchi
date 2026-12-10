// Khung chat nổi của Momchi (như bong bóng chat): nút tròn ở góc phải dưới, bấm mở khung chat nhỏ.
// Gắn một lần trong khung ứng dụng (MobileShell). Trạng thái mở / đóng nằm ở lib/chatBubble.ts nên
// còn nguyên khi đổi màn. Điện thoại: tờ trượt từ đáy ~80% màn hình; desktop: khung 360x520 trên nút.
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Icon from "../ui/icons";
import MomchiBubble from "../ui/MomchiBubble";
import MomchiMark from "../ui/MomchiMark";
import ChatComposer from "./ChatComposer";
import ChatMessageList from "./ChatMessageList";
import { api } from "../../lib/api";
import { BUBBLE_SUGGESTIONS, applyLatest } from "../../lib/chat";
import {
  bubbleHiddenOnMobile,
  isBubbleOpen,
  setBubbleOpen,
  shouldShowBubble,
  useBubbleOpen,
} from "../../lib/chatBubble";
import { getCurrentUser } from "../../lib/format";
import { useChatThread } from "../../lib/useChatThread";
import type { ChatThread } from "../../lib/useChatThread";
import { useUserState } from "../../lib/userState";

export interface ChatBubbleViewProps {
  open: boolean;
  /** Momchi trả lời khi khung đang đóng. */
  unread?: boolean;
  /** Đang tải tin nhắn của cuộc hiện tại. */
  loading?: boolean;
  thread: ChatThread;
  /** Điện thoại: màn có thanh hành động dính đáy, ẩn để không che nút chính. */
  hiddenOnMobile?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  onFull?: () => void;
  onNewChat?: () => void;
  bubbleRef?: RefObject<HTMLButtonElement>;
  panelRef?: RefObject<HTMLDivElement>;
  endRef?: RefObject<HTMLDivElement>;
}

const HEADER_BTN =
  "flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-raised disabled:opacity-50 lg:size-9";

/** Phần hiển thị thuần (dễ test); logic nằm ở ChatBubble. */
export function ChatBubbleView({
  open,
  unread = false,
  loading = false,
  thread,
  hiddenOnMobile = false,
  onToggle,
  onClose,
  onFull,
  onNewChat,
  bubbleRef,
  panelRef,
  endRef,
}: ChatBubbleViewProps) {
  const { messages, sending, error, note } = thread;
  const empty = messages.length === 0 && !loading;
  return (
    <div className={hiddenOnMobile ? "max-lg:hidden" : undefined}>
      <button
        ref={bubbleRef}
        type="button"
        onClick={onToggle}
        aria-label="Chat với Momchi"
        aria-expanded={open}
        aria-haspopup="dialog"
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-30 flex size-14 items-center justify-center rounded-full bg-brand shadow-[0_6px_16px_rgba(216,45,139,0.35)] transition-transform hover:scale-105 active:scale-95 lg:right-6 lg:bottom-6"
      >
        <MomchiMark size={30} />
        {unread && !open && (
          <span
            data-testid="chat-unread"
            aria-label="Momchi có tin mới"
            className="absolute top-0.5 right-0.5 size-3.5 rounded-full border-2 border-white bg-mint-text"
          />
        )}
      </button>

      {open && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Thu nhỏ khung chat"
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/30 lg:hidden"
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Chat với Momchi"
            tabIndex={-1}
            className="fixed inset-x-0 bottom-0 z-40 flex h-[80dvh] flex-col overflow-hidden rounded-t-[20px] bg-surface shadow-[0_-8px_24px_rgba(0,0,0,0.12)] outline-none lg:inset-x-auto lg:right-6 lg:bottom-24 lg:h-[520px] lg:max-h-[calc(100dvh-8rem)] lg:w-[360px] lg:rounded-2xl lg:border lg:border-line lg:shadow-[0_12px_32px_rgba(0,0,0,0.16)]"
          >
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <MomchiMark size={28} />
              <p className="min-w-0 flex-1 truncate text-base font-semibold text-ink">Momchi</p>
              <button
                type="button"
                onClick={onNewChat}
                disabled={thread.starting || sending}
                aria-label="Cuộc trò chuyện mới"
                title="Cuộc trò chuyện mới"
                className={HEADER_BTN}
              >
                <Icon name="plus" size={18} />
              </button>
              <button
                type="button"
                onClick={onFull}
                aria-label="Mở toàn màn hình"
                title="Mở toàn màn hình"
                className={HEADER_BTN}
              >
                <Icon name="arrow-right" size={18} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Thu nhỏ"
                title="Thu nhỏ"
                className={HEADER_BTN}
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
              {loading ? (
                <p role="status" className="text-sm text-muted">
                  Momchi đang mở cuộc trò chuyện…
                </p>
              ) : (
                <>
                  <MomchiBubble>
                    Momchi đây! Bạn muốn hỏi chi tiêu hay ghi nhanh tiền mặt?
                  </MomchiBubble>
                  {empty && (
                    <div role="group" aria-label="Gợi ý câu hỏi" className="flex flex-col items-start gap-2 sm:ml-10">
                      {BUBBLE_SUGGESTIONS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={sending}
                          onClick={() => void thread.send(s)}
                          className="min-h-11 rounded-full border border-control bg-surface px-4 text-left text-sm text-ink hover:border-muted disabled:opacity-60"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                  {messages.length > 0 && (
                    <ChatMessageList
                      user=""
                      messages={messages}
                      linkProposals
                      onNavigate={onClose}
                      className="flex flex-col gap-3"
                    />
                  )}
                </>
              )}
              {sending && (
                <p role="status" className="flex items-center gap-3 text-sm text-muted">
                  <MomchiMark size={24} />
                  Momchi đang nghĩ…
                </p>
              )}
              {note && (
                <p role="status" className="text-sm font-medium text-mint-text">
                  {note}
                </p>
              )}
              <div ref={endRef} />
            </div>

            <div className="flex flex-col gap-2 border-t border-line px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]">
              {error && (
                <p role="alert" className="text-sm font-medium text-amber-text">
                  {error}
                </p>
              )}
              <ChatComposer thread={thread} compact />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Gắn trong khung ứng dụng: tự ẩn ở /chat, onboarding và màn công khai. */
export default function ChatBubble() {
  const { pathname } = useLocation();
  const user = getCurrentUser();
  const { state } = useUserState(user);
  if (!user || !shouldShowBubble(pathname, { loggedIn: true, planApproved: !!state?.plan_approved })) {
    return null;
  }
  return <ChatBubbleLive user={user} hiddenOnMobile={bubbleHiddenOnMobile(pathname)} />;
}

function ChatBubbleLive({ user, hiddenOnMobile }: { user: string; hiddenOnMobile: boolean }) {
  const navigate = useNavigate();
  const open = useBubbleOpen();
  const thread = useChatThread(user, []);
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(false);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const loadRef = useRef(thread.load);
  loadRef.current = thread.load;
  const sendingRef = useRef(thread.sending);
  sendingRef.current = thread.sending;

  // Mỗi lần mở: đọc lại cuộc trò chuyện hiện tại từ backend (có thể đã gửi thêm ở màn /chat).
  useEffect(() => {
    if (!open) return;
    setUnread(false);
    if (sendingRef.current) return;
    let alive = true;
    setLoading(true);
    Promise.all([api.chatHistory(user), api.proposals(user)])
      .then(([msgs, proposals]) => alive && loadRef.current(applyLatest(msgs, proposals)))
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, user]);

  // Tiêu điểm: vào ô nhập khi mở, về nút bong bóng khi đóng.
  useEffect(() => {
    if (open) {
      (thread.textareaRef.current ?? panelRef.current)?.focus();
    } else if (wasOpen.current) {
      bubbleRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, loading, thread.textareaRef]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBubbleOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [thread.messages.length, thread.sending, open]);

  const send = async (raw: string) => {
    const ok = await thread.send(raw);
    if (ok && !isBubbleOpen()) setUnread(true);
    return ok;
  };

  return (
    <ChatBubbleView
      open={open}
      unread={unread}
      loading={loading}
      thread={{
        ...thread,
        send,
        onSubmit: (e) => {
          e.preventDefault();
          void send(thread.textareaRef.current?.value ?? thread.text);
        },
      }}
      hiddenOnMobile={hiddenOnMobile}
      onToggle={() => setBubbleOpen(!open)}
      onClose={() => setBubbleOpen(false)}
      onFull={() => {
        setBubbleOpen(false);
        navigate("/chat");
      }}
      onNewChat={() => void thread.startNew()}
      bubbleRef={bubbleRef}
      panelRef={panelRef}
      endRef={endRef}
    />
  );
}
