import { useState } from "react";
import { api } from "../../lib/api";
import { friendlyError } from "../../lib/errors";
import { transferPayment } from "../../lib/payments";
import { defaultTransferSource, sourceShortfall, transferSourceList } from "../../lib/paySources";
import { amountValue } from "../../lib/record";
import type { RescueRequest, RouteResult, Transaction, TransferCheck, UserState } from "../../lib/types";
import { recipientNote, ShortTransfer } from "../home/TransferTry";
import { formatMoneyInput } from "../onboarding/CreateProfile";
import { FIELD } from "../ui/fields";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { AmountInput, ErrorLine, FlowHeader, PartyAvatar, PayBar, SourceRow } from "./PayKit";

/** Người bạn đã chuyển tiền gần đây (mới nhất trước, không trùng tên), tối đa `max`. */
export function recentRecipients(txs: Transaction[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const sorted = [...txs].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const t of sorted) {
    if (t.direction !== "out" || t.channel !== "transfer") continue;
    const key = t.merchant.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(t.merchant.trim());
    if (out.length >= max) break;
  }
  return out;
}

type Step = "pick" | "amount" | "check" | "short" | "later";

/** Chuyển tiền cho một người, theo các bước của ví: chọn người nhận → nhập số tiền và nguồn tiền →
 *  Momchi kiểm tra (chốt chặn chuyển tiền, chỉ nhắc, không chặn) → chuyển. Thiếu tiền: người quen
 *  thì mời gom qua Cần tiền gấp, người mới / bị báo cáo thì cảnh báo trước (ShortTransfer). */
export default function TransferSend({
  user,
  state,
  txs,
  initialRecipient,
  initialAmount,
  onBack,
  onPaid,
}: {
  user: string;
  state: UserState;
  txs: Transaction[];
  initialRecipient?: string;
  initialAmount?: number;
  onBack: () => void;
  onPaid: (res: RouteResult) => void;
}) {
  const sources = transferSourceList(state);
  const [step, setStep] = useState<Step>(initialRecipient ? "amount" : "pick");
  const [recipient, setRecipient] = useState(initialRecipient ?? "");
  const [query, setQuery] = useState("");
  const [amountText, setAmountText] = useState(initialAmount ? formatMoneyInput(String(initialAmount)) : "");
  const [fundId, setFundId] = useState(() => defaultTransferSource(sources));
  const [check, setCheck] = useState<TransferCheck | null>(null);
  const [rescue, setRescue] = useState<RescueRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = amountValue(amountText) ?? 0;
  const recent = recentRecipients(txs);
  const cur = sources.find((s) => s.value === fundId);
  const short = sourceShortfall(cur, amount);

  const pickRecipient = (name: string) => {
    const n = name.trim();
    if (!n) return;
    setRecipient(n);
    setCheck(null);
    setError(null);
    setStep("amount");
  };

  const runCheck = async () => {
    if (amount < 1_000) {
      setError("Bạn nhập số tiền muốn chuyển nha.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setCheck(await api.transferCheck(user, { recipient, amount, fund_id: fundId || null }));
      setStep("check");
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa kiểm tra được khoản này, bạn bấm lại nha.");
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.simulatePayment(user, transferPayment(recipient, amount, fundId));
      if (res.status === "failed") {
        // Không đủ tiền, chưa tiền nào đi: gom từ Quỹ khác qua Cần tiền gấp.
        setRescue(res.rescue ?? null);
        setStep("short");
        return;
      }
      onPaid(res);
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa chuyển được, bạn bấm lại nha.");
    } finally {
      setBusy(false);
    }
  };

  if (sources.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <FlowHeader title="Chuyển tiền" onBack={onBack} />
        <p className="card text-sm text-muted">Bạn chưa có Quỹ nào chuyển tiền được (Quỹ đang khóa thì mở khóa trước nha).</p>
      </div>
    );
  }

  if (step === "pick") {
    return (
      <div className="flex flex-col gap-4">
        <FlowHeader title="Chuyển tiền" onBack={onBack} />
        <form
          className="card flex flex-col gap-3 !p-4"
          onSubmit={(e) => {
            e.preventDefault();
            pickRecipient(query);
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Người nhận
            <span className="relative">
              <Icon name="user" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input
                autoComplete="off"
                autoFocus
                maxLength={80}
                placeholder="Tên hoặc số điện thoại"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={`${FIELD} !rounded-full !pl-10`}
              />
            </span>
          </label>
          <button type="submit" disabled={!query.trim()} className="btn btn-primary min-h-11 w-full">
            Tiếp tục
          </button>
        </form>

        {recent.length > 0 && (
          <section aria-labelledby="recent-title" className="card flex flex-col gap-3 !p-4">
            <h3 id="recent-title" className="text-sm font-semibold text-ink">
              Gần đây
            </h3>
            <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1">
              {recent.map((r) => (
                <li key={r} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => pickRecipient(r)}
                    className="flex w-[76px] flex-col items-center gap-1.5 rounded-2xl px-1 py-2 hover:bg-raised"
                  >
                    <PartyAvatar name={r} person size={56} />
                    <span className="line-clamp-2 text-center text-xs leading-4 text-ink">{r}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  const header = (
    <section className="card flex items-center gap-3 !p-4">
      <PartyAvatar name={recipient} person size={56} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-base font-semibold text-ink">{recipient}</span>
        <span className="truncate text-xs text-muted">{recipientNote(check)}</span>
      </span>
      {step === "amount" && (
        <button type="button" onClick={() => setStep("pick")} className="btn-text min-h-11 shrink-0 text-sm">
          Đổi
        </button>
      )}
    </section>
  );

  if (step === "amount") {
    return (
      <div className="flex flex-col gap-4">
        <FlowHeader title="Chuyển tiền" onBack={initialRecipient ? onBack : () => setStep("pick")} />
        {header}
        <section className="card !p-4">
          <AmountInput
            value={amountText}
            onChange={(v) => {
              setAmountText(v);
              setError(null);
            }}
            disabled={busy}
          />
        </section>
        <section aria-label="Nguồn tiền" className="card flex flex-col gap-2 !p-4">
          <SourceRow sources={sources} value={fundId} onChange={setFundId} disabled={busy} title="Lấy từ" />
          {short > 0 && (
            <p className="flex items-start gap-1.5 text-sm text-amber-text">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              <span>
                {cur?.title} còn <Money amount={cur?.balance ?? 0} format="short" />, thiếu{" "}
                <Money amount={short} format="short" />.
              </span>
            </p>
          )}
        </section>
        {error && <ErrorLine>{error}</ErrorLine>}
        <PayBar label="Số tiền chuyển" amount={amount}>
          <button type="button" disabled={busy} onClick={() => void runCheck()} className="btn btn-primary min-h-12 px-7">
            {busy ? "Đang xem…" : "Tiếp tục"}
          </button>
        </PayBar>
      </div>
    );
  }

  const caution = check?.level === "caution";
  const summary = (
    <dl className="flex flex-col divide-y divide-rule text-sm">
      <div className="flex justify-between gap-3 py-2">
        <dt className="text-muted">Số tiền</dt>
        <dd>
          <Money amount={amount} className="font-semibold text-ink" />
        </dd>
      </div>
      <div className="flex justify-between gap-3 py-2">
        <dt className="text-muted">Lấy từ</dt>
        <dd className="text-right font-medium text-ink">{cur?.title}</dd>
      </div>
    </dl>
  );

  return (
    <div className="flex flex-col gap-4">
      <FlowHeader title="Xác nhận chuyển tiền" onBack={() => setStep("amount")} />
      {header}
      <section className="card !p-4">{summary}</section>

      {step === "check" && check && (
        <section
          aria-label="Momchi kiểm tra trước khi chuyển"
          aria-live="polite"
          className={`flex flex-col gap-2 rounded-[20px] p-4 ${caution ? "bg-amber-soft" : "bg-mint-soft"}`}
        >
          <p className={`flex items-start gap-2 text-sm font-semibold ${caution ? "text-amber-text" : "text-mint-text"}`}>
            <Icon name={caution ? "shield" : "check"} size={18} className="mt-0.5 shrink-0" />
            {check.message}
          </p>
          {caution && (
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {check.signals.map((s) => (
                <li key={s.kind} className="flex items-start gap-2">
                  <Icon name="alert" size={14} className="mt-1 shrink-0 text-amber-text" />
                  {s.text}
                </li>
              ))}
            </ul>
          )}
          {check.checklist.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-black/10 pt-2">
              <p className="text-xs font-semibold text-ink">Kiểm trước, tin sau:</p>
              <ul className="flex list-disc flex-col gap-0.5 pl-5 text-sm text-ink">
                {check.checklist.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {step === "short" && (
        <ShortTransfer
          recipient={recipient}
          amount={amount}
          fundName={cur?.title ?? "Quỹ này"}
          check={check}
          rescue={rescue}
          onLater={() => setStep("later")}
        />
      )}

      {step === "later" && (
        <p aria-live="polite" className="well text-sm text-ink">
          Momchi chưa chuyển đồng nào. Bạn gọi lại xác minh xong hẵng chuyển nha.
        </p>
      )}

      {error && <ErrorLine>{error}</ErrorLine>}

      {step === "check" &&
        (caution ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" disabled={busy} onClick={() => setStep("later")} className="btn btn-primary min-h-12 flex-1">
              <Icon name="clock" size={16} />
              Để mai chuyển
            </button>
            <button type="button" disabled={busy} onClick={() => void send()} className="btn btn-secondary min-h-12 flex-1">
              {busy ? "Đang chuyển…" : "Mình đã kiểm tra, chuyển"}
            </button>
          </div>
        ) : (
          <PayBar label="Chuyển cho" amount={amount}>
            <button type="button" disabled={busy} onClick={() => void send()} className="btn btn-primary min-h-12 px-7">
              {busy ? "Đang chuyển…" : "Xác nhận"}
            </button>
          </PayBar>
        ))}

      {step === "later" && (
        <button type="button" onClick={onBack} className="btn btn-secondary min-h-12">
          Về Thanh toán
        </button>
      )}
    </div>
  );
}
