// Ô nhập tin nhắn Hỏi Momchi + nút Gửi. Enter gửi, Shift+Enter xuống dòng, an toàn với bộ gõ
// tiếng Việt (IME). Trạng thái nằm ở useChatThread. `onAttach`: nút gửi ảnh hóa đơn ở đầu ô.
import { useRef } from "react";
import Icon from "../ui/icons";
import { CHAT_MAX_LENGTH, canSend } from "../../lib/chat";
import type { ChatThread } from "../../lib/useChatThread";

export default function ChatComposer({
  thread,
  compact = false,
  onAttach,
  attaching = false,
}: {
  thread: ChatThread;
  compact?: boolean;
  /** Người dùng chọn một ảnh hóa đơn (Momchi đọc rồi điền sẵn khoản chi). */
  onAttach?: (file: File) => void;
  attaching?: boolean;
}) {
  const { text, setText, sending, textareaRef, composingRef, justSentRef, onSubmit, send } = thread;
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <form
      onSubmit={onSubmit}
      className={`flex min-h-12 items-center gap-2 rounded-3xl border border-control bg-surface py-0.5 pr-0.5 ${onAttach ? "pl-0.5" : "pl-4"} transition-shadow focus-within:border-muted focus-within:ring-2 focus-within:ring-brand/15 ${
        compact ? "" : "lg:py-1 lg:pr-1"
      }`}
    >
      {onAttach && (
        <>
          <button
            type="button"
            disabled={attaching}
            onClick={() => fileRef.current?.click()}
            aria-label="Gửi ảnh hóa đơn"
            title="Gửi ảnh hóa đơn"
            className={`flex size-11 shrink-0 items-center justify-center self-end rounded-full text-muted hover:bg-raised hover:text-ink disabled:opacity-50 ${
              compact ? "" : "lg:size-10"
            }`}
          >
            <Icon name="image" size={20} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onAttach(f);
            }}
          />
        </>
      )}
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
          className={`max-h-32 min-h-10 w-full resize-none bg-transparent py-2 text-base leading-6 text-ink outline-none focus-visible:outline-none placeholder:text-faint [field-sizing:content] ${
            compact ? "" : "lg:text-sm"
          }`}
        />
      </label>
      <button
        type="submit"
        disabled={sending || !canSend(text)}
        aria-label="Gửi"
        className={`flex size-11 shrink-0 items-center justify-center self-end rounded-full bg-brand text-white disabled:opacity-50 ${
          compact ? "" : "lg:size-10"
        }`}
      >
        <Icon name="send" size={18} />
      </button>
    </form>
  );
}
