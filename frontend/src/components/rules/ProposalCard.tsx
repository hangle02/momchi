import type { ReactNode } from "react";
import Icon from "../ui/icons";
import RuleSentence from "./RuleSentence";
import type { Fund, InternalAdvance, Proposal, ProposalKind, Rule } from "../../lib/types";

const KIND_LABEL: Record<ProposalKind, string> = {
  create_fund: "Tạo Quỹ mới",
  update_fund: "Chỉnh Quỹ",
  add_rule: "Thêm quy tắc",
  update_rule: "Sửa quy tắc",
  remove_rule: "Bỏ quy tắc",
  transfer: "Chuyển tiền giữa các Quỹ",
  rescue: "Phương án Cần tiền gấp",
  routing_confirm: "Xác nhận Quỹ cho khoản chi",
  raise_autonomy: "Nâng mức tự động",
  restock_reminder: "Đồ dùng sắp hết",
};

const STATUS_LABEL = { approved: "Đã duyệt", rejected: "Đã bỏ qua" } as const;

function isRule(x: unknown): x is Rule {
  return typeof x === "object" && x !== null && typeof (x as { type?: unknown }).type === "string";
}

interface ProposalCardProps {
  proposal: Proposal;
  /** "Làm gì". Mặc định lấy payload.title/summary, payload.rule, rồi tới tên loại đề xuất. */
  what?: ReactNode;
  funds?: Fund[];
  advances?: InternalAdvance[];
  /** "Hôm nay" của demo (ISO), dùng để tính số tuần còn lại của quy tắc. */
  today?: string;
  onApprove?: () => void;
  onEdit?: () => void;
  onReject?: () => void;
  busy?: boolean;
}

/** "Lời dặn của Momchi" (design.md §7E, §8): làm gì · vì sao · nếu không làm thì sao. */
export default function ProposalCard({
  proposal,
  what,
  funds,
  advances,
  today,
  onApprove,
  onEdit,
  onReject,
  busy = false,
}: ProposalCardProps) {
  const p = proposal.payload;
  const text =
    typeof p.title === "string" ? p.title : typeof p.summary === "string" ? p.summary : null;
  const body =
    what ??
    (text ? (
      <p className="text-sm font-semibold text-ink">{text}</p>
    ) : isRule(p.rule) ? (
      <RuleSentence
        rule={p.rule}
        funds={funds}
        advances={advances}
        today={today}
        className="font-medium"
      />
    ) : (
      <p className="text-sm font-semibold text-ink">{KIND_LABEL[proposal.kind]}</p>
    ));

  return (
    <article className="card flex flex-col gap-3">
      <p className="text-xs font-medium text-muted">{KIND_LABEL[proposal.kind]}</p>
      <div className="text-base font-semibold leading-6 text-ink [&_p]:text-base [&_p]:font-semibold">
        {body}
      </div>
      {proposal.reason && (
        <p className="text-sm leading-6 text-muted">
          <span className="sr-only">Vì sao: </span>
          {proposal.reason}
        </p>
      )}
      {proposal.if_not && (
        <p className="text-xs leading-5 text-muted">
          <span className="font-medium text-ink">Nếu không làm: </span>
          {proposal.if_not}
        </p>
      )}

      {proposal.status === "pending" ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" disabled={busy} onClick={onApprove} className="btn bg-ink text-surface hover:opacity-90">
            Duyệt
          </button>
          {onEdit && (
            <button type="button" disabled={busy} onClick={onEdit} className="btn btn-secondary">
              Sửa
            </button>
          )}
          <button type="button" disabled={busy} onClick={onReject} className="btn btn-text text-muted">
            Bỏ qua
          </button>
        </div>
      ) : (
        <p
          className={`flex items-center gap-1.5 text-sm font-semibold ${
            proposal.status === "approved" ? "text-mint-text" : "text-muted"
          }`}
        >
          {proposal.status === "approved" && <Icon name="check" size={16} />}
          {STATUS_LABEL[proposal.status]}
        </p>
      )}
    </article>
  );
}
