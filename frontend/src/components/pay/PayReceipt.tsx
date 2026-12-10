import { Link } from "react-router-dom";
import { stripEmoji } from "../../lib/activity";
import { formatFullDate } from "../../lib/format";
import { toneForId } from "../../lib/fundStyle";
import {
  fundSources,
  matchKeyFor,
  pendingSentence,
  prettyMatch,
  spendingCandidates,
  timingInfo,
  transferInfo,
  txLabel,
  walletPart,
} from "../../lib/payments";
import type { RouteResult, UserState } from "../../lib/types";
import { SplitEntryLink } from "../../pages/ReceiptSplit";
import FundMark from "../funds/FundMark";
import FundPicker from "../funds/FundPicker";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import Money from "../ui/Money";

/* Biên lai sau khi trả, như màn "Giao dịch thành công" của ví: vòng trạng thái, số tiền lớn, người
 * nhận, các dòng chi tiết (Quỹ bị trừ, ví sau giao dịch, thời gian). Chỉ `applied` mới hiện Quỹ bị
 * trừ: `pending` mới có ví trả, `failed` chưa có đồng nào đi. */

const LOOK = {
  applied: { icon: "check", ring: "bg-mint-soft text-mint-text", title: { pay: "Thanh toán thành công", transfer: "Chuyển tiền thành công", record: "Đã ghi lại" } },
  pending: { icon: "clock", ring: "bg-amber-soft text-amber-text", title: { pay: "Ví đã trả, chờ bạn duyệt", transfer: "Ví đã trả, chờ bạn duyệt", record: "Đã ghi, chờ bạn duyệt" } },
  failed: { icon: "alert", ring: "bg-coral-soft text-coral-text", title: { pay: "Chưa thanh toán được", transfer: "Chưa chuyển được", record: "Chưa ghi được" } },
} as const satisfies Record<string, { icon: IconName; ring: string; title: Record<string, string> }>;

export type ReceiptKind = "pay" | "transfer" | "record";

export default function PayReceipt({
  user,
  state,
  result,
  kind = "pay",
  onDone,
  onAgain,
  againLabel = "Giao dịch khác",
  onApproved,
}: {
  user: string;
  state: UserState;
  result: RouteResult;
  kind?: ReceiptKind;
  onDone: () => void;
  onAgain?: () => void;
  againLabel?: string;
  onApproved?: () => void;
}) {
  const look = LOOK[result.status];
  const d = result.decision;
  const tx = result.transaction;
  const funds = result.state.funds;
  const applied = result.status === "applied";
  const amount = tx?.amount ?? d.sources.reduce((s, [, a]) => s + a, 0);
  const t = timingInfo(d);
  const confirm = result.proposals.find((p) => p.kind === "routing_confirm");
  const transfer = (() => {
    const p = result.proposals.find((x) => x.kind === "transfer");
    return p ? transferInfo(p.payload, funds) : null;
  })();
  const rescue = result.rescue;
  const sources = applied ? fundSources(d) : [];
  const wallet = applied ? walletPart(d) : 0;

  return (
    <div className="flex flex-col gap-4">
      <section aria-live="polite" aria-label="Kết quả giao dịch" className="card flex flex-col items-center gap-2 text-center">
        <span className={`flex size-16 items-center justify-center rounded-full ${look.ring}`}>
          <Icon name={look.icon} size={30} />
        </span>
        <p className="text-base font-semibold text-ink">{look.title[kind]}</p>
        {amount > 0 && <Money amount={amount} className="text-[32px] font-semibold leading-10 text-ink" />}
        {tx && <p className="text-sm text-muted">{kind === "transfer" ? `Đến ${tx.merchant}` : txLabel(tx)}</p>}

        <dl className="mt-2 flex w-full flex-col divide-y divide-rule border-t border-rule text-left text-sm">
          {sources.map(([fid, amt]) => {
            const f = funds.find((x) => x.id === fid);
            return (
              <div key={fid} className="flex items-center gap-3 py-2.5">
                <dt className="flex min-w-0 flex-1 items-center gap-2 text-ink">
                  {f ? <FundMark fund={f} size={24} /> : <FundMark tone={toneForId("vi")} size={24} />}
                  <span className="truncate font-medium">{f?.name ?? fid}</span>
                </dt>
                <dd className="flex flex-col items-end">
                  <Money amount={-amt} format="short" className="font-semibold text-ink" />
                  {f && (
                    <span className="text-xs text-muted">
                      còn <Money amount={f.balance} format="short" />
                    </span>
                  )}
                </dd>
              </div>
            );
          })}
          {wallet > 0 && (
            <Row label="Ví chịu">
              <Money amount={wallet} format="short" className="font-semibold text-ink" />
            </Row>
          )}
          {result.status !== "failed" && (
            <Row label="Ví sau giao dịch">
              <Money amount={result.state.wallet_balance} format="short" className="font-semibold text-ink" />
            </Row>
          )}
          <Row label="Thời gian">
            <span className="tabular text-ink">{formatFullDate(tx?.date ?? state.today)}</span>
          </Row>
        </dl>
      </section>

      <div className="well flex flex-col gap-2">
        <p className="text-sm text-ink">{stripEmoji(result.message)}</p>
        {result.status === "pending" && (
          <p className="text-sm text-ink">
            {pendingSentence(amount, transfer, !!confirm)}
            {transfer && " Việc này nằm ở mục Cần duyệt, bạn duyệt là xong."}
          </p>
        )}
        {result.status === "failed" && <p className="text-sm text-ink">Chưa có tiền nào được chuyển giữa các Quỹ và ví.</p>}
        {applied && sources.length > 0 && (
          <details className="group text-sm">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-brand-text">
              Momchi trừ Quỹ thế nào
              <Icon name="chevron-down" size={16} className="group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-1 pb-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                {t.title}
                {t.proposed && (
                  <span className="inline-flex h-6 items-center gap-1 rounded-full bg-amber-soft px-2.5 text-xs font-medium text-amber-text">
                    <Icon name="sparkle" size={12} />
                    Đề xuất MoMo
                  </span>
                )}
              </p>
              <p className="text-xs leading-5 text-muted">{t.detail}</p>
              {d.topup_before > 0 && (
                <p className="text-ink">
                  Nạp trước khi trừ: <Money amount={d.topup_before} format="short" />
                </p>
              )}
              {d.refill_after > 0 && (
                <p className="text-ink">
                  Nạp lại sau khi trừ: <Money amount={d.refill_after} format="short" />
                </p>
              )}
            </div>
          </details>
        )}
      </div>

      {confirm && (
        <FundPicker
          user={user}
          txId={String(confirm.payload.tx_id ?? tx?.id ?? "")}
          label={tx ? txLabel(tx) : String(confirm.payload.raw_desc ?? "khoản này")}
          amount={Number(confirm.payload.amount ?? tx?.amount ?? 0)}
          current={(confirm.payload.charged_fund as string | null | undefined) ?? null}
          candidates={spendingCandidates(
            funds,
            Array.isArray(confirm.payload.candidates) ? (confirm.payload.candidates as string[]) : [],
          )}
          matchKey={
            typeof confirm.payload.remember_match === "string"
              ? confirm.payload.remember_match
              : matchKeyFor(tx ?? { merchant: "", raw_desc: "" })
          }
          matchLabel={tx ? prettyMatch(String(confirm.payload.remember_match ?? ""), txLabel(tx)) : undefined}
          proposalId={confirm.id}
          failed={result.status === "failed"}
          onApproved={onApproved}
        />
      )}

      <SplitEntryLink result={result} state={state} />

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        {rescue ? (
          <Link
            to={`/rescue?amount=${rescue.amount}&reason=${encodeURIComponent(rescue.reason)}`}
            state={{ rescue }}
            className="btn btn-primary min-h-12 flex-1"
          >
            <Icon name="siren" size={18} />
            Mở Cần tiền gấp
          </Link>
        ) : (
          <button type="button" onClick={onDone} className="btn btn-primary min-h-12 flex-1">
            Xong
          </button>
        )}
        {onAgain && (
          <button type="button" onClick={onAgain} className="btn btn-secondary min-h-12 flex-1">
            {againLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
