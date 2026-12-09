// "Trò chuyện trước": danh sách các cuộc trò chuyện Hỏi Momchi để mở lại.
import { useState } from "react";
import Icon from "../ui/icons";
import { api } from "../../lib/api";
import { sessionTime } from "../../lib/chat";
import type { ChatSessionInfo } from "../../lib/types";

/** Danh sách thuần (dễ test): mỗi dòng là một nút mở cuộc trò chuyện. */
export function SessionList({
  sessions,
  onOpen,
  busyId = null,
}: {
  sessions: ChatSessionInfo[];
  onOpen: (s: ChatSessionInfo) => void;
  busyId?: string | null;
}) {
  if (sessions.length === 0) {
    return <p className="px-1 py-2 text-sm text-muted">Chưa có cuộc trò chuyện nào trước đó.</p>;
  }
  return (
    <ul aria-label="Các cuộc trò chuyện" className="flex flex-col">
      {sessions.map((s) => (
        <li key={s.id} className="border-b border-rule last:border-b-0">
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => onOpen(s)}
            className="flex min-h-12 w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-raised disabled:opacity-60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{s.title}</span>
              <span className="block truncate text-xs text-muted">
                {[sessionTime(s.last_at), `${s.count} tin`, s.current ? "Đang dùng" : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Nút "Trò chuyện trước" mở / đóng danh sách; tải danh sách mỗi lần mở. */
export default function PastSessions({
  user,
  onOpen,
  busyId = null,
}: {
  user: string;
  onOpen: (s: ChatSessionInfo) => void;
  busyId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionInfo[] | null>(null);
  const [failed, setFailed] = useState(false);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setFailed(false);
    api.chatSessions(user).then(setSessions, () => setFailed(true));
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="btn-text inline-flex min-h-11 items-center gap-2 self-start text-sm"
      >
        <Icon name="clock" size={16} />
        Trò chuyện trước
      </button>
      {open && (
        <div className="rounded-2xl border border-line bg-surface px-3 py-1">
          {failed ? (
            <p role="alert" className="px-1 py-2 text-sm text-amber-text">
              Chưa tải được danh sách, bạn thử lại giúp Momchi nha.
            </p>
          ) : sessions === null ? (
            <p role="status" className="px-1 py-2 text-sm text-muted">
              Đang tải…
            </p>
          ) : (
            <SessionList
              sessions={sessions}
              busyId={busyId}
              onOpen={(s) => {
                onOpen(s);
                setOpen(false);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
