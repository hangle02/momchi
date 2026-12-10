// Trạng thái một cuộc trò chuyện Hỏi Momchi, dùng chung cho màn /chat và khung chat nổi.
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import { applyLatest, canSend, pendingUserMessage, replaceProposal } from "./chat";
import { decisionFailure } from "./errors";
import type { ChatMessage, Proposal } from "./types";
import { refreshState } from "./userState";

export function useChatThread(user: string, initial: ChatMessage[], initialText = "") {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [text, setText] = useState(initialText);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [starting, setStarting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composingRef = useRef(false);
  const justSentRef = useRef(false);

  /** Trả về true nếu Momchi đã trả lời (để nơi gọi đánh dấu "chưa đọc" khi khung đang đóng). */
  const send = async (raw: string): Promise<boolean> => {
    if (sending || !canSend(raw)) return false;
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
      return true;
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
      return false;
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

  /** Thay cả cuộc trò chuyện đang xem (mở khung, tiếp tục cuộc cũ). */
  const load = (next: ChatMessage[]) => {
    setMessages(next);
    setNote("");
    setError("");
  };

  /** "Cuộc trò chuyện mới": backend đặt phiên mới làm hiện tại; khung chat trống lại. */
  const startNew = async (): Promise<boolean> => {
    if (starting || sending) return false;
    setStarting(true);
    setError("");
    try {
      await api.newChatSession(user);
      load([]);
      setText("");
      if (textareaRef.current) textareaRef.current.value = "";
      return true;
    } catch (e) {
      setError(decisionFailure(e, "Chưa mở được cuộc trò chuyện mới, bạn thử lại giúp Momchi nha.").message);
      return false;
    } finally {
      setStarting(false);
    }
  };

  return {
    messages,
    text,
    setText,
    sending,
    starting,
    error,
    note,
    send,
    onSubmit,
    onDecided,
    onStale,
    load,
    startNew,
    textareaRef,
    composingRef,
    justSentRef,
  };
}

export type ChatThread = ReturnType<typeof useChatThread>;
