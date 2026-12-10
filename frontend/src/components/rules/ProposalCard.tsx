import { useState } from "react";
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
  record_income: "Ghi khoản tiền vào",
  release_hold: "Trả phần thừa về Quỹ",
};

const STATUS_LABEL = { approved: "Đã duyệt", rejected: "Đã bỏ qua", expired: "Không còn cần" } as const;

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
  /** Tổng quan: "Vì sao" và "Nếu không làm" nằm sau nút "Chi tiết", mặc định đóng. */
  collapseDetails?: boolean;
}

/** Nút "Chi tiết" (aria-expanded) + phần nội dung chỉ hiện khi mở. */
export function DetailsToggle({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="btn-text inline-flex items-center self-start text-xs"
      >
        {open ? "Ẩn chi tiết" : "Chi tiết"}
      </button>
      {open && children}
    </div>
  );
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
  collapseDetails = false,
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

  const explain = (
    <>
      {proposal.reason && (
        <p className="line-clamp-2 text-xs leading-5 text-muted">
          <span className="sr-only">Vì sao: </span>
          {proposal.reason}
        </p>
      )}
      {proposal.if_not && (
        <p className="line-clamp-1 text-xs leading-4 text-muted">
          <span className="font-medium text-ink">Nếu không làm: </span>
          {proposal.if_not}
        </p>
      )}
    </>
  );

  return (
    <article className="card flex flex-col gap-2.5 !p-4">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">
        {KIND_LABEL[proposal.kind]}
      </p>
      <div className="text-sm font-semibold leading-5 text-ink [&_p]:text-sm [&_p]:font-semibold">
        {body}
      </div>
      {collapseDetails ? (
        (proposal.reason || proposal.if_not) && <DetailsToggle>{explain}</DetailsToggle>
      ) : (
        explain
      )}

      {proposal.status === "pending" ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onApprove}
            className="btn min-h-9 bg-ink px-4 text-xs text-surface hover:opacity-90"
          >
            Duyệt
          </button>
          {onEdit && (
            <button
              type="button"
              disabled={busy}
              onClick={onEdit}
              className="btn btn-secondary min-h-9 px-3.5 text-xs"
            >
              Sửa
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onReject}
            className="btn btn-text min-h-9 text-xs text-muted"
          >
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
