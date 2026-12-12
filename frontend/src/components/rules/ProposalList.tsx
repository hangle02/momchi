import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { loadActivity, saveActivity } from "../../lib/activity";
import { api } from "../../lib/api";
import { decisionFailure } from "../../lib/errors";
import { spendingCandidates } from "../../lib/payments";
import {
  chatDraftFor,
  displayProposal,
  editMode,
  isGroupFund,
  isReminder,
  proposalTitle,
  rescueRequestOf,
  snoozeNote,
  sourceMessage,
  stripEmoji,
} from "../../lib/proposalView";
import type { Fund, Proposal, ProposalDecision, Rule, UserState } from "../../lib/types";
import { refreshState } from "../../lib/userState";
import CopyMessage from "../ui/CopyMessage";
import FundMark from "../funds/FundMark";
import Money from "../ui/Money";
import Icon from "../ui/icons";
import { RestockWhat } from "../home/HomeProposals";
import ProposalCard from "./ProposalCard";
import RuleSentence from "./RuleSentence";
import { lockedOn } from "../../lib/savingLock";

interface ProposalListProps {
  user: string;
  state: UserState;
  proposals: Proposal[];
  /** Một Lời dặn đã đổi trạng thái (UserState đã được tải lại); `note` là câu báo cho người dùng. */
  onDecided: (next: Proposal, note: string) => void;
  /** Backend báo 409 / 404 (Lời dặn không còn như lúc hiển thị): cha tải lại danh sách. */
  onStale?: () => void;
}

/** Nhớ lựa chọn để thẻ Lời dặn trên Tổng quan (còn đọc `activity.decided`) khớp với backend. */
function rememberDecided(user: string, p: Proposal) {
  const act = loadActivity(user);
  saveActivity(user, { ...act, decided: { ...act.decided, [p.id]: p.status } });
}

function approvedNote(p: Proposal): string {
  switch (p.kind) {
    case "transfer":
      return "Momchi đã chuyển tiền giữa các Quỹ rồi nha. Việc này hoàn tác được trong Nhật ký.";
    case "routing_confirm":
      return "Momchi ghi nhận rồi nha. Bạn đổi lại được trong Nhật ký.";
    case "create_fund":
      return "Momchi đã tạo Quỹ rồi nha.";
    case "raise_autonomy":
      return "Momchi sẽ tự làm việc này rồi báo bạn sau. Bạn chỉnh lại ở Quyền của Momchi bất cứ lúc nào.";
    case "add_rule":
    case "update_rule":
    case "remove_rule":
    case "update_fund":
      return "Momchi đã cập nhật rồi nha.";
    case "record_income":
      return "Momchi đã ghi khoản tiền vào rồi nha.";
    default:
      return "Momchi ghi nhận rồi nha.";
  }
}

/** Danh sách Lời dặn có Duyệt / Sửa / Bỏ qua, gọi backend thật. Dùng ở /actions, /chat,
 *  /permissions (spec rescue-chat-permissions R2, R3). */
export default function ProposalList({ user, state, proposals, onDecided, onStale }: ProposalListProps) {
  return (
    <div className="flex flex-col gap-4">
      {proposals.map((p) => (
        <ProposalItem
          key={p.id}
          user={user}
          state={state}
          proposal={p}
          onDecided={onDecided}
          onStale={onStale}
        />
      ))}
    </div>
  );
}

function ProposalItem({
  user,
  state,
  proposal: p,
  onDecided,
  onStale,
}: Omit<ProposalListProps, "proposals"> & { proposal: Proposal }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const funds = state.funds;
  const raw = sourceMessage(p);
  const message = raw ? stripEmoji(raw) : null;

  const decide = async (approve: boolean, decision?: ProposalDecision) => {
    setBusy(true);
    setError("");
    try {
      const next = approve
        ? await api.approveProposal(user, p.id, decision)
        : await api.rejectProposal(user, p.id);
      rememberDecided(user, next);
      await refreshState(user);
      setPicking(false);
      // Khoản tiền vào: backend trả câu nói đúng việc đã làm (chia Quỹ nào, chờ duyệt gì).
      const result = typeof next.payload?.result === "string" ? next.payload.result : "";
      onDecided(next, approve ? result || approvedNote(p) : snoozeNote(state.autonomy.snooze_days));
      const req = approve ? rescueRequestOf(p) : null;
      if (req) navigate("/rescue", { state: { request: req } });
    } catch (e) {
      const f = decisionFailure(
        e,
        approve
          ? "Momchi chưa duyệt được việc này, bạn thử lại giúp Momchi nha. Tiền chưa chuyển."
          : "Momchi chưa bỏ qua được việc này, bạn thử lại giúp Momchi nha.",
      );
      setError(f.message);
      // 4xx: Lời dặn / số dư đã khác lúc hiển thị, tải lại để danh sách khớp backend.
      if (!f.retryable) onStale?.();
    } finally {
      setBusy(false);
    }
  };

  const edit = () => {
    const mode = editMode(p);
    if (mode === "pick_fund") setPicking((v) => !v);
    else if (mode === "rescue_form") navigate("/rescue", { state: { request: rescueRequestOf(p) } });
    else navigate("/chat", { state: { draft: chatDraftFor(p, funds) } });
  };

  return (
    <div className="flex flex-col gap-2">
      <ProposalCard
        proposal={displayProposal(p)}
        funds={funds}
        advances={state.advances}
        today={state.today}
        what={whatOf(p, state)}
        busy={busy}
        onApprove={() => decide(true)}
        onEdit={edit}
        onReject={() => decide(false)}
      />
      {p.status === "pending" && isReminder(p) && p.kind === "rescue" && (
        <p className="px-1 text-xs text-muted">
          {isGroupFund(p)
            ? "Duyệt thì Momchi tạo Quỹ nhóm tạm ở trang Quỹ. Người thân góp tới đâu bạn ghi tới đó."
            : "Momchi không tự làm việc này. Bấm Duyệt để Momchi ghi nhận bạn đã xem."}
        </p>
      )}
      {p.status === "approved" && isGroupFund(p) && (
        <Link to="/funds" className="btn btn-text self-start px-1 text-xs">
          Xem Quỹ nhóm ở trang Quỹ
        </Link>
      )}
      {message && <CopyMessage text={message} />}
      {picking && p.status === "pending" && (
        <FundChoice
          proposal={p}
          funds={funds}
          busy={busy}
          onPick={(fundId, remember) => decide(true, { fund_id: fundId, remember })}
          onCancel={() => setPicking(false)}
        />
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 px-1 text-xs font-medium text-amber-text">
          <Icon name="alert" size={14} className="mt-0.5" />
          {error}
        </p>
      )}
    </div>
  );
}

/** "Làm gì" của một Lời dặn: câu từ `proposalTitle`, nhắc đồ dùng, hoặc quy tắc dạng câu. */
function whatOf(p: Proposal, state: UserState): ReactNode | undefined {
  if (p.kind === "restock_reminder") {
    return <RestockWhat p={p} funds={state.funds} today={state.today} />;
  }
  const title = proposalTitle(p, state.funds);
  if (title) return <p className="text-sm font-semibold text-ink">{stripEmoji(title)}</p>;
  if (p.kind === "remove_rule" && isRuleLike(p.payload.old_rule)) {
    return (
      <div>
        <p className="text-sm font-semibold text-ink">Bỏ quy tắc này:</p>
        <RuleSentence
          rule={p.payload.old_rule}
          funds={state.funds}
          advances={state.advances}
          today={state.today}
        />
      </div>
    );
  }
  return undefined;
}

function isRuleLike(x: unknown): x is Rule {
  return typeof x === "object" && x !== null && typeof (x as { type?: unknown }).type === "string";
}

interface FundChoiceProps {
  proposal: Proposal;
  funds: Fund[];
  busy: boolean;
  onPick: (fundId: string, remember: boolean) => void;
  onCancel: () => void;
}

/** Chọn Quỹ ngay trên thẻ: routing_confirm ("Lần sau cũng vậy") hoặc transfer thiếu Quỹ nguồn. */
function FundChoice({ proposal: p, funds, busy, onPick, onCancel }: FundChoiceProps) {
  const [remember, setRemember] = useState(true);
  const routing = p.kind === "routing_confirm";
  const amount = Number(p.payload.amount ?? 0);
  const toFund = typeof p.payload.to_fund === "string" ? p.payload.to_fund : "";
  const options: Fund[] = routing
    ? spendingCandidates(funds, Array.isArray(p.payload.candidates) ? (p.payload.candidates as string[]) : [])
    : // Quỹ Dự phòng chỉ dùng qua "Cần tiền gấp"; Quỹ khóa không bị Momchi chạm vào.
      funds.filter((f) => f.type !== "buffer" && !f.ai_locked && !lockedOn(f) && f.id !== toFund);
  const match = String(p.payload.remember_match ?? "");

  return (
    <div className="well flex flex-col gap-3">
      <p className="text-sm font-semibold text-ink">
        {routing ? "Tính vào Quỹ nào nhỉ?" : "Bạn muốn chuyển từ Quỹ nào?"}
      </p>
      {options.length === 0 ? (
        <p className="text-sm text-muted">Chưa có Quỹ nào phù hợp để chọn.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {options.map((f) => {
            const short = !routing && amount > 0 && f.balance < amount;
            return (
              <button
                key={f.id}
                type="button"
                disabled={busy || short}
                onClick={() => onPick(f.id, remember)}
                className="flex min-h-11 items-center gap-2 rounded-full border border-control bg-surface py-1 pr-4 pl-1.5 text-sm font-medium text-ink hover:border-muted disabled:opacity-60"
              >
                <FundMark fund={f} size={24} className="rounded-full" />
                {f.name.replace(/^Quỹ\s+/, "")}
                {!routing && (
                  <span className="text-xs font-normal text-muted">
                    · còn <Money amount={f.balance} format="short" />
                    {short ? ", chưa đủ" : ""}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {routing && match && (
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="size-5 accent-brand"
          />
          Lần sau {match} cũng vậy
        </label>
      )}
      <button type="button" onClick={onCancel} className="btn btn-text min-h-11 self-start text-muted">
        Thôi
      </button>
    </div>
  );
}
