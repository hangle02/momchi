import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { friendlyError } from "../../lib/errors";
import {
  DEMO_PAYMENTS,
  fundSources,
  matchKeyFor,
  pendingSentence,
  prettyMatch,
  spendingCandidates,
  timingInfo,
  transferInfo,
  txLabel,
  walletFloatTarget,
  walletPart,
} from "../../lib/payments";
import type { RouteResult, UserState } from "../../lib/types";
import { stripEmoji } from "../../lib/activity";
import { toneForId } from "../../lib/fundStyle";
import FundMark from "../funds/FundMark";
import FundPicker from "../funds/FundPicker";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import Money from "../ui/Money";
import TransferTry from "./TransferTry";

const STATUS = {
  applied: { icon: "check", label: "Đã thanh toán", box: "bg-mint-soft text-mint-text" },
  pending: { icon: "clock", label: "Ví đã trả · chờ bạn duyệt", box: "bg-amber-soft text-amber-text" },
  failed: { icon: "alert", label: "Chưa thanh toán được", box: "bg-coral-soft text-coral-text" },
} as const satisfies Record<string, { icon: IconName; label: string; box: string }>;

interface TryPaymentProps {
  user: string;
  state: UserState;
  onResult?: (res: RouteResult) => void;
  /** Đã duyệt Lời dặn hỏi Quỹ ở backend: màn cha tải lại state, Lời dặn, Nhật ký. */
  onApproved?: () => void;
  /** Chưa thử được (VD chưa duyệt kế hoạch): câu giải thích, các nút "Thử" bị tắt. */
  disabledReason?: string;
}

/** "Thử thanh toán" cho giám khảo (design.md §7F): mỗi hàng giả lập một khoản chi hôm nay. */
export default function TryPayment({ user, state, onResult, onApproved, disabledReason }: TryPaymentProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<RouteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paidId, setPaidId] = useState<string | null>(null);

  const pay = async (id: string) => {
    const p = DEMO_PAYMENTS.find((x) => x.id === id)!;
    setPaidId(id);
    setBusy(id);
    setError(null);
    try {
      const res = await api.simulatePayment(user, p.body);
      setResult(res);
      onResult?.(res);
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa gửi được khoản thử này, bạn bấm lại nha.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="try-pay" className="card flex flex-col gap-3 !p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="try-pay" className="text-sm font-semibold text-ink">
          Thử thanh toán
        </h2>
        <span className="text-xs text-muted">{disabledReason ? "Chưa bật" : "Mô phỏng nhanh"}</span>
      </div>
      {disabledReason && <p className="text-xs leading-5 text-muted">{disabledReason}</p>}
      <ul className="grid grid-cols-2 gap-2">
        {DEMO_PAYMENTS.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={busy !== null || !!disabledReason}
              onClick={() => pay(p.id)}
              aria-label={`Thử thanh toán ${p.label}`}
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-raised/70 px-3 py-2 text-left text-xs transition-colors hover:border-control hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="min-w-0 truncate font-semibold text-ink">{p.name}</span>
              <span className="shrink-0 font-semibold text-brand-text">
                {busy === p.id ? "…" : <Money amount={p.body.amount} format="short" />}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <TransferTry
        user={user}
        state={state}
        disabled={busy !== null || !!disabledReason}
        onPaid={(res) => {
          setPaidId(null);
          setResult(res);
          onResult?.(res);
        }}
      />
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      {result && (
        <PaymentResult
          user={user}
          state={state}
          result={result}
          retrying={busy !== null && busy === paidId}
          // Gửi lại đúng thanh toán đó; backend tạo giao dịch mới (id mới).
          onRetry={paidId ? () => pay(paidId) : undefined}
          onApproved={onApproved}
        />
      )}
    </section>
  );
}

/** Kết quả một lần thử thanh toán. Chỉ `applied` mới hiện cách trừ / nạp ví và Quỹ bị trừ:
 *  `pending` mới chỉ có ví trả, `failed` chưa có tiền nào được chuyển. */
export function PaymentResult({
  user,
  state,
  result,
  onRetry,
  retrying = false,
  onApproved,
}: {
  user: string;
  state: UserState;
  result: RouteResult;
  onRetry?: () => void;
  retrying?: boolean;
  onApproved?: () => void;
}) {
  const d = result.decision;
  const rescue = result.rescue;
  const st = STATUS[result.status];
  const applied = result.status === "applied";
  const t = timingInfo(d);
  const funds = result.state.funds;
  const name = (id: string) => funds.find((f) => f.id === id);
  const confirm = result.proposals.find((p) => p.kind === "routing_confirm");
  const transfer = (() => {
    const p = result.proposals.find((x) => x.kind === "transfer");
    return p ? transferInfo(p.payload, funds) : null;
  })();
  const floatTarget = walletFloatTarget(state.rules);
  const tx = result.transaction;

  return (
    <div aria-live="polite" className="flex flex-col gap-3">
      <div className="well flex flex-col gap-2">
        <span
          className={`inline-flex h-6 items-center gap-1 self-start whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${st.box}`}
        >
          <Icon name={st.icon} size={12} />
          {st.label}
        </span>
        <p className="text-sm text-ink">{stripEmoji(result.message)}</p>

        {applied && (
          <ul className="flex flex-col gap-1.5 text-sm">
            {fundSources(d).map(([fid, amt]) => {
              const f = name(fid);
              return (
                <li key={fid} className="flex items-center gap-2 text-ink">
                  {f ? <FundMark fund={f} size={24} /> : <FundMark tone={toneForId("vi")} size={24} />}
                  <span className="min-w-0 flex-1 truncate font-medium">{f?.name ?? fid}</span>
                  <span className="flex flex-col items-end">
                    <Money amount={-amt} format="short" className="font-semibold" />
                    {f && (
                      <span className="text-xs text-muted">
                        · còn <Money amount={f.balance} format="short" />
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
            {walletPart(d) > 0 && (
              <li className="flex items-center gap-2 text-ink">
                <FundMark tone={toneForId("vi")} size={24} />
                <span className="flex-1">Ví chịu</span>
                <Money amount={walletPart(d)} format="short" className="font-semibold" />
              </li>
            )}
          </ul>
        )}

        {/* Chỉ nói "trừ Quỹ lúc nào" khi có Quỹ chịu; ví trả hết (VD tiền đã gom) thì bỏ. */}
        {applied && fundSources(d).length > 0 && (
          <div className="flex flex-col gap-0.5 border-t border-line pt-2 text-sm">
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
        )}

        {result.status === "pending" && (
          <p className="text-sm text-ink">
            {pendingSentence(tx?.amount ?? d.sources.reduce((s, [, a]) => s + a, 0), transfer, !!confirm)}
            {transfer && " Việc này nằm ở mục Cần duyệt, bạn duyệt là xong."}
          </p>
        )}

        {result.status === "failed" && (
          <p className="text-sm text-ink">Chưa có tiền nào được chuyển giữa các Quỹ và ví.</p>
        )}

        {result.status !== "failed" && (
          <p className="text-xs leading-5 text-muted">
            Ví sau thanh toán:{" "}
            <Money amount={result.state.wallet_balance} format="short" className="font-semibold text-ink" />
            {floatTarget > 0 && (
              <>
                {" "}
                · mức tiền sẵn <Money amount={floatTarget} format="short" />
              </>
            )}
          </p>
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
          onRetry={onRetry}
          retrying={retrying}
          onApproved={onApproved}
        />
      )}

      {(result.status === "failed" && !confirm && onRetry) || rescue ? (
        <div className="flex flex-wrap gap-2">
          {result.status === "failed" && !confirm && onRetry && (
            <button type="button" disabled={retrying} onClick={onRetry} className="btn btn-secondary">
              <Icon name="refresh" size={16} />
              {retrying ? "Đang thanh toán…" : "Thử lại thanh toán"}
            </button>
          )}
          {rescue && (
            <Link
              to={`/rescue?amount=${rescue.amount}&reason=${encodeURIComponent(rescue.reason)}`}
              state={{ rescue }}
              className="btn btn-secondary"
            >
              <Icon name="siren" size={16} />
              Mở Cần tiền gấp
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}
