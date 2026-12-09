import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { loadActivity, saveActivity, stripEmoji } from "../../lib/activity";
import { api } from "../../lib/api";
import { proposalDecisionOutcome } from "../../lib/errors";
import { daysBetween } from "../../lib/coverage";
import { formatShortDate } from "../../lib/format";
import { prettyMatch, spendingCandidates, transferInfo, transferSentence } from "../../lib/payments";
import type { Fund, InternalAdvance, Proposal, ProposalStatus } from "../../lib/types";
import FundPicker from "../funds/FundPicker";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import ProposalCard, { DetailsToggle } from "../rules/ProposalCard";

interface HomeProposalsProps {
  user: string;
  proposals: Proposal[];
  /** Tổng số Lời dặn đang chờ (kể cả phần không hiện). */
  total: number;
  funds: Fund[];
  advances: InternalAdvance[];
  today: string;
  onDecided: (id: string, status: ProposalStatus) => void;
  /** Câu kết quả của thẻ hỏi Quỹ do trang cha giữ (Tổng quan dời khối này giữa hai cột khi hết
   *  Lời dặn chờ, nên state cục bộ sẽ mất). Không truyền thì tự giữ. */
  note?: string;
  onNote?: (msg: string) => void;
}

function saleOf(p: Proposal): { date: string; name: string } | null {
  const s = p.payload.sale as { date?: unknown; name?: unknown } | null | undefined;
  return s && typeof s.date === "string" ? { date: s.date, name: String(s.name ?? "Ngày sale") } : null;
}

/** Nội dung "Làm gì" của nhắc đồ dùng sắp hết (design.md §7H). Chỉ dòng đầu là <p> (tiêu đề của
 *  ProposalCard); các dòng sau là <div> 14px để không bị in đậm như tiêu đề. */
export function RestockWhat({ p, funds, today }: { p: Proposal; funds: Fund[]; today: string }) {
  const merchant = String(p.payload.merchant ?? "cửa hàng quen");
  const expected = typeof p.payload.expected_date === "string" ? p.payload.expected_date : null;
  const amount = Number(p.payload.expected_amount ?? 0);
  const fund = funds.find((f) => f.id === p.payload.fund_id);
  const have =
    typeof p.payload.fund_balance === "number" ? p.payload.fund_balance : (fund?.balance ?? null);
  const sale = saleOf(p);
  const left = expected ? daysBetween(today, expected) : null;
  // Ba dữ kiện thành hàng nhãn/giá trị (nhãn mờ trái, số đậm phải) thay vì ba câu dính nhau.
  const row = "flex items-baseline justify-between gap-3 border-t border-rule py-1.5 first:border-t-0";
  return (
    <div className="flex flex-col gap-2">
      <p>Đồ dùng ở {merchant} sắp hết</p>
      <dl className="flex flex-col text-sm font-normal leading-5">
        {expected && (
          <div className={row}>
            <dt className="text-muted">Dự kiến hết</dt>
            <dd className="tabular text-right font-semibold text-ink">
              {formatShortDate(expected)}
              {left != null && left > 0 && <span className="font-normal text-muted"> · còn {left} ngày</span>}
              {left === 0 && <span className="font-normal text-muted"> · hôm nay</span>}
            </dd>
          </div>
        )}
        {have != null && amount > 0 && (
          <div className={row}>
            <dt className="text-muted">{fund?.name ?? "Quỹ Đồ dùng"}</dt>
            <dd className="tabular flex items-center gap-1.5 text-right font-semibold text-ink">
              <span>
                <Money amount={have} format="short" />
                <span className="font-normal text-muted">
                  {" "}
                  / <Money amount={amount} format="short" />
                </span>
              </span>
              {have >= amount && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-mint-text">
                  <Icon name="check" size={14} />
                  đủ
                </span>
              )}
            </dd>
          </div>
        )}
        <div className={row}>
          <dt className="text-muted">Sale gần nhất</dt>
          <dd className="tabular text-right font-semibold text-ink">
            {sale ? (
              <>
                {formatShortDate(sale.date)} <span className="font-normal text-muted">({sale.name})</span>
              </>
            ) : (
              <span className="font-normal text-muted">Chưa có gần ngày hết</span>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/** Các Lời dặn đang chờ (Tổng quan truyền 1 thẻ, plan.md P0), một tầng thẻ, + "Xem tất cả (n)" ở đầu mục. */
export default function HomeProposals({
  user,
  proposals,
  total,
  funds,
  advances,
  today,
  onDecided,
  note: noteProp,
  onNote,
}: HomeProposalsProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Câu kết quả của thẻ hỏi Quỹ (thẻ biến mất sau khi duyệt nên giữ câu ở đây).
  const [localNote, setLocalNote] = useState("");
  const note = noteProp ?? localNote;
  const setNote = onNote ?? setLocalNote;
  const navigate = useNavigate();

  const remember = (id: string, status: ProposalStatus) => {
    const act = loadActivity(user);
    saveActivity(user, { ...act, decided: { ...act.decided, [id]: status } });
    onDecided(id, status);
  };

  const decide = async (p: Proposal, approve: boolean) => {
    const status: ProposalStatus = approve ? "approved" : "rejected";
    setBusy(p.id);
    setErrors((e) => ({ ...e, [p.id]: "" }));
    try {
      await (approve ? api.approveProposal(user, p.id) : api.rejectProposal(user, p.id));
      remember(p.id, status);
    } catch (e) {
      const outcome = proposalDecisionOutcome(e, { approve, kind: p.kind });
      if (outcome.local) remember(p.id, status);
      else setErrors((x) => ({ ...x, [p.id]: outcome.message }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="home-proposals" className="flex flex-col gap-3">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h2 id="home-proposals" className="card-title">
          Việc cần duyệt
        </h2>
        {total > 0 && (
          <Link to="/actions" className="btn-text inline-flex items-center text-sm">
            Xem tất cả ({total})
          </Link>
        )}
      </div>
      {note && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-mint-soft px-3 py-2.5 text-sm font-medium text-mint-text">
          <Icon name="check" size={16} className="mt-0.5 shrink-0" />
          {stripEmoji(note)}
        </p>
      )}
      {proposals.length === 0 ? (
        <p className="card flex items-start gap-2 text-sm text-ink">
          <Icon name="check" size={16} className="mt-0.5 shrink-0 text-mint-text" />
          Không có việc nào cần bạn duyệt. Mọi thứ đang ổn nha.
        </p>
      ) : (
        proposals.map((p) =>
          p.kind === "routing_confirm" ? (
            <article key={p.id} className="card flex flex-col gap-3">
              <p className="text-xs font-medium text-muted">Xác nhận Quỹ cho khoản chi</p>
              <FundPicker
                user={user}
                txId={String(p.payload.tx_id ?? "")}
                label={String(p.payload.raw_desc ?? "").split(" - ")[0] || "khoản này"}
                amount={Number(p.payload.amount ?? 0)}
                current={(p.payload.charged_fund as string | null | undefined) ?? null}
                candidates={spendingCandidates(
                  funds,
                  Array.isArray(p.payload.candidates) ? (p.payload.candidates as string[]) : [],
                )}
                matchKey={String(p.payload.remember_match ?? p.payload.merchant ?? "")}
                matchLabel={prettyMatch(
                  String(p.payload.remember_match ?? ""),
                  String(p.payload.raw_desc ?? "").split(" - ")[0] ?? "",
                )}
                question={stripEmoji(p.reason)}
                proposalId={p.id}
                onDone={(_, msg) => setNote(msg)}
                onApproved={() => onDecided(p.id, "approved")}
              />
              {p.if_not && (
                <DetailsToggle>
                  <p className="text-xs leading-5 text-muted">{stripEmoji(p.if_not)}</p>
                </DetailsToggle>
              )}
            </article>
          ) : (
            <div key={p.id} className="flex flex-col gap-1">
              <ProposalCard
                proposal={p}
                funds={funds}
                advances={advances}
                today={today}
                what={
                  p.kind === "restock_reminder" ? (
                    <RestockWhat p={p} funds={funds} today={today} />
                  ) : p.kind === "transfer" && transferInfo(p.payload, funds) ? (
                    <p>{transferSentence(transferInfo(p.payload, funds)!)}</p>
                  ) : undefined
                }
                busy={busy === p.id}
                collapseDetails
                onApprove={() => decide(p, true)}
                onReject={() => decide(p, false)}
                onEdit={() => navigate("/actions")}
              />
              {errors[p.id] && (
                <p role="alert" className="flex items-start gap-1.5 px-2 text-xs font-medium text-amber-text">
                  <Icon name="alert" size={12} className="mt-0.5 shrink-0" />
                  {errors[p.id]}
                </p>
              )}
            </div>
          ),
        )
      )}
    </section>
  );
}
