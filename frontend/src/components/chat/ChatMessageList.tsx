// Danh sách tin nhắn Hỏi Momchi, dùng chung cho màn /chat và khung chat nổi.
import { Link } from "react-router-dom";
import MomchiBubble from "../ui/MomchiBubble";
import ProposalList from "../rules/ProposalList";
import { stripEmoji } from "../../lib/proposalView";
import type { ChatMessage, Proposal, UserState } from "../../lib/types";

interface Props {
  user: string;
  /** Cần khi hiện thẻ duyệt đầy đủ (không `linkProposals`). */
  state?: UserState;
  messages: ChatMessage[];
  onDecided?: (next: Proposal, msg: string) => void;
  onStale?: () => void;
  /** Khung chat nổi / đang xem cuộc cũ: Lời dặn hiện gọn kèm link "Xem để duyệt" thay vì thẻ duyệt. */
  linkProposals?: boolean;
  /** Gọi khi bấm link sang màn khác (khung nổi dùng để thu nhỏ). */
  onNavigate?: () => void;
  className?: string;
}

/** Lời dặn trong tin nhắn, dạng gọn: số việc còn chờ + đường tới màn duyệt. */
export function ProposalLink({
  proposals,
  onNavigate,
}: {
  proposals: Proposal[];
  onNavigate?: () => void;
}) {
  const pending = proposals.filter((p) => p.status === "pending").length;
  return (
    <div className="flex flex-col items-start gap-1 rounded-xl border border-line bg-surface px-3 py-2">
      <p className="text-sm leading-6 text-ink">
        {pending > 0
          ? `Momchi soạn ${pending} việc cần bạn duyệt.`
          : "Các việc Momchi soạn trong lượt này đã được xử lý."}
      </p>
      {pending > 0 && (
        <Link to="/actions" onClick={onNavigate} className="btn-text flex min-h-10 items-center text-sm">
          Xem để duyệt
        </Link>
      )}
    </div>
  );
}

export default function ChatMessageList({
  user,
  state,
  messages,
  onDecided,
  onStale,
  linkProposals = false,
  onNavigate,
  className = "flex flex-1 flex-col gap-4",
}: Props) {
  return (
    <ol role="log" aria-live="polite" aria-relevant="additions" className={className} aria-label="Cuộc trò chuyện">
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
                  {linkProposals || !state ? (
                    <ProposalLink proposals={m.proposals} onNavigate={onNavigate} />
                  ) : (
                    <ProposalList
                      user={user}
                      state={state}
                      proposals={m.proposals}
                      onDecided={onDecided ?? (() => undefined)}
                      onStale={onStale ?? (() => undefined)}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </li>
      ))}
    </ol>
  );
}
