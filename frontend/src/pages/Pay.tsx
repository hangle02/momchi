import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import QrScanner from "../components/pay/QrScanner";
import RecordTransaction from "../components/home/RecordTransaction";
import TransferTry from "../components/home/TransferTry";
import { PaymentResult } from "../components/home/TryPayment";
import { SplitEntryLink } from "./ReceiptSplit";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { addRecords, loadActivity, saveActivity } from "../lib/activity";
import { api } from "../lib/api";
import { cashSummary } from "../lib/cash";
import { DEMO_QRS, parseScannedQr, qrRawDesc, scanFailureText } from "../lib/demoQr";
import type { DemoQr } from "../lib/demoQr";
import { friendlyError } from "../lib/errors";
import { formatShortVND, getCurrentUser } from "../lib/format";
import { defaultSource, holdIdOf, holdSourceOptions } from "../lib/holds";
import { DEMO_PAYMENTS, spendingCandidates } from "../lib/payments";
import { amountValue } from "../lib/record";
import type { RouteResult, Transaction, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, setUserState, useUserState } from "../lib/userState";
import { formatMoneyInput } from "../components/onboarding/CreateProfile";
import { FIELD, FIELD_LABEL, FIELD_NOTE } from "../components/ui/fields";

/* Thanh toán (nút giữa của thanh điều hướng). Quét mã QR (mô phỏng), chuyển tiền cho một người, hoặc
 * nhập số tiền đã trả. Mỗi khoản chi được Momchi trừ đúng Quỹ như thanh toán thật. Kèm: đơn ở app liên kết (ví đệm),
 * tiền mặt (chỉ theo dõi) và lối vào "Cần tiền gấp" khi không đủ tiền. */

type Mode = "qr" | "transfer" | "manual" | "income";
const MODES: Mode[] = ["qr", "transfer", "manual", "income"];

const LINKED = DEMO_PAYMENTS.filter((p) => p.body.channel === "linked");

function remember(user: string, res: RouteResult) {
  saveActivity(user, addRecords(loadActivity(user), [res.action, ...(res.actions ?? [])], res.proposals));
}

export default function Pay() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={2} label="Momchi đang mở Thanh toán…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  return <PayScreen user={user} state={state} />;
}

function PayScreen({ user, state }: { user: string; state: UserState }) {
  const [params] = useSearchParams();
  const initial = params.get("mode");
  const [mode, setMode] = useState<Mode | null>(
    MODES.includes(initial as Mode) ? (initial as Mode) : null,
  );
  const txs = useAsync(() => api.transactions(user).catch(() => []), [user]);
  const ready = state.plan_approved && state.funds.length > 0;
  const onResult = (res: RouteResult) => {
    setUserState(user, res.state);
    remember(user, res);
    txs.reload();
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
        {/* Hai cách thanh toán */}
        <div role="group" aria-label="Cách thanh toán" className="grid grid-cols-2 gap-3">
          <ModeTile
            icon="qr"
            title="Quét mã QR"
            detail="Trả ở quầy"
            active={mode === "qr"}
            onClick={() => setMode(mode === "qr" ? null : "qr")}
          />
          <ModeTile
            icon="send"
            title="Chuyển tiền"
            detail="Cho người thân, bạn bè"
            active={mode === "transfer"}
            onClick={() => setMode(mode === "transfer" ? null : "transfer")}
          />
        </div>
        <div role="group" aria-label="Ghi lại khoản đã trả hoặc tiền vào" className="grid gap-3 sm:grid-cols-2">
          <ModeTile
            icon="receipt"
            title="Nhập số tiền"
            detail="Đã trả, ghi lại"
            active={mode === "manual"}
            onClick={() => setMode(mode === "manual" ? null : "manual")}
            compact
          />
          <ModeTile
            icon="plus-circle"
            title="Ghi tiền vào"
            active={mode === "income"}
            onClick={() => setMode(mode === "income" ? null : "income")}
            compact
          />
        </div>

        {mode === "qr" && <QrFlow user={user} state={state} ready={ready} onResult={onResult} />}
        {mode === "transfer" && (
          <TransferFlow user={user} state={state} ready={ready} txs={txs.data ?? []} onResult={onResult} />
        )}
        {mode === "manual" && (
          <RecordTransaction
            key="manual"
            user={user}
            state={state}
            initialOpen
            title="Nhập số tiền đã trả"
            subtitle="Chi qua MoMo hay tiền mặt đều ghi được"
            receipt
            onResult={onResult}
            onApproved={() => void refreshState(user)}
          />
        )}
        {mode === "income" && (
          <RecordTransaction
            key="income"
            user={user}
            state={state}
            initialOpen
            preset={{ direction: "in" }}
            title="Ghi tiền vào"
            subtitle="Momchi chia vào các Quỹ theo quy tắc"
            onResult={onResult}
            onApproved={() => void refreshState(user)}
          />
        )}

        <LinkedOrders user={user} state={state} ready={ready} onResult={onResult} />
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
        <section aria-labelledby="pay-rescue" className="card flex flex-col gap-3">
          <h2 id="pay-rescue" className="card-title">
            Không đủ tiền cho khoản này?
          </h2>
          <p className="text-sm text-muted">
            Momchi xoay từ các Quỹ của bạn, có lịch hoàn trả.
          </p>
          {/* Mỗi màn một nút hồng: đang mở một cách thanh toán thì nút chính nằm trong đó. */}
          <Link to="/rescue" className={`btn ${mode ? "btn-secondary" : "btn-primary"} w-full`}>
            <Icon name="siren" size={18} />
            Cần tiền gấp
          </Link>
        </section>

        <CashCard txs={txs.data ?? []} />
      </div>
    </div>
  );
}

/** Người bạn đã chuyển tiền gần đây (mới nhất trước, không trùng tên), tối đa `max`. */
export function recentRecipients(txs: Transaction[], max = 4): string[] {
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

/** Chuyển tiền cho một người: chọn người đã chuyển gần đây hoặc gõ tên, rồi qua chốt chặn chuyển
 *  tiền (TransferTry): Momchi kiểm tra trước khi tiền đi; thiếu tiền thì gom (người quen) hoặc cảnh
 *  báo (người mới / bị báo cáo). */
export function TransferFlow({
  user,
  state,
  ready,
  txs,
  onResult,
}: {
  user: string;
  state: UserState;
  ready: boolean;
  txs: Transaction[];
  onResult: (res: RouteResult) => void;
}) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<RouteResult | null>(null);
  const recent = recentRecipients(txs);

  if (!ready) {
    return (
      <section className="card flex flex-col gap-2">
        <p className="text-sm text-muted">Lập kế hoạch Quỹ trước, Momchi mới biết lấy tiền chuyển từ Quỹ nào nha.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="transfer-title" className="card flex flex-col gap-4">
      <h2 id="transfer-title" className="card-title">
        Chuyển tiền
      </h2>
      {result && <PaymentResult user={user} state={state} result={result} />}
      {picked ? (
        <div className="flex flex-col gap-3">
          <BackLink onClick={() => setPicked(null)} label="Chọn người khác" />
          <TransferTry
            key={picked}
            user={user}
            state={state}
            initialRecipient={picked}
            amountEditable
            onPaid={(res) => {
              setResult(res);
              setPicked(null);
              setName("");
              onResult(res);
            }}
          />
        </div>
      ) : (
        <>
          {recent.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-muted">Gần đây</p>
              <ul className="flex flex-wrap gap-2">
                {recent.map((r) => (
                  <li key={r}>
                    <button
                      type="button"
                      onClick={() => {
                        setResult(null);
                        setPicked(r);
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm text-ink hover:border-control"
                    >
                      <Icon name="user" size={16} className="text-muted" />
                      {r}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = name.trim();
              if (!n) return;
              setResult(null);
              setPicked(n);
            }}
          >
            <label className={FIELD_LABEL}>
              Người nhận
              <input
                autoComplete="off"
                maxLength={80}
                placeholder="Tên hoặc số điện thoại"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={FIELD}
              />
            </label>
            <button type="submit" disabled={!name.trim()} className="btn btn-secondary self-start disabled:opacity-50">
              Tiếp tục
            </button>
          </form>
        </>
      )}
    </section>
  );
}

function ModeTile({
  icon,
  title,
  detail,
  active,
  onClick,
  compact = false,
}: {
  icon: IconName;
  title: string;
  detail?: string;
  active: boolean;
  onClick: () => void;
  /** Một hàng ngang (lối vào phụ dưới hai cách thanh toán). */
  compact?: boolean;
}) {
  const layout = compact ? "flex-row items-center !py-3" : "min-h-[112px] flex-col items-start";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`card flex ${layout} gap-3 text-left transition-colors ${
        active ? "!border-brand ring-1 ring-brand" : "hover:border-control"
      }`}
    >
      <span className="flex size-11 items-center justify-center rounded-xl bg-blush-100 text-brand-text">
        <Icon name={icon} size={22} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-base font-semibold text-ink">{title}</span>
        {detail && <span className="text-xs leading-4 text-muted">{detail}</span>}
      </span>
    </button>
  );
}

/** Quét mã QR: mở camera thật (hoặc chọn ảnh), đọc mã demo của Momchi. Không có mã thì chạm một mã
 *  mẫu. Mã cửa hàng → màn xác nhận (số tiền, Quỹ trừ); mã cá nhân → chốt chặn chuyển tiền. */
export function QrFlow({
  user,
  state,
  ready,
  onResult,
}: {
  user: string;
  state: UserState;
  ready: boolean;
  onResult: (res: RouteResult) => void;
}) {
  const [picked, setPicked] = useState<DemoQr | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [fundId, setFundId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RouteResult | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const funds = spendingCandidates(state.funds);
  const holdOptions = holdSourceOptions(state, formatShortVND);
  const heldId = holdIdOf(fundId);

  const scan = (q: DemoQr) => {
    setPicked(q);
    setAmount(q.amount != null ? formatMoneyInput(String(q.amount)) : "");
    // Có tiền đã gom thì chọn sẵn khoản mới nhất; không thì để Momchi gợi ý Quỹ.
    setFundId(q.kind === "merchant" ? defaultSource(state) : "");
    setError(null);
    setScanMsg(null);
    setResult(null);
  };

  const onScanned = (text: string) => {
    setScanning(false);
    const r = parseScannedQr(text);
    if (r.ok) scan(r.qr);
    else setScanMsg(scanFailureText(r.reason));
  };

  const needsAmount = picked != null && picked.kind === "merchant" && picked.amount == null;
  useEffect(() => {
    if (needsAmount) amountRef.current?.focus();
  }, [needsAmount, picked]);

  const pay = async () => {
    if (!picked) return;
    const v = amountValue(amount);
    if (!v || v <= 0) {
      setError("Bạn nhập số tiền giúp Momchi nha.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.simulatePayment(user, {
        merchant: picked.name,
        raw_desc: qrRawDesc(picked),
        amount: v,
        channel: "confirm",
        fund_id: heldId ? null : fundId || null,
        ...(heldId ? { hold_id: heldId } : {}),
      });
      setResult(res);
      setPicked(null);
      onResult(res);
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa thanh toán được, bạn bấm lại nha.");
    } finally {
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <section className="card flex flex-col gap-2">
        <p className="text-sm text-ink">Duyệt kế hoạch Quỹ xong là bạn quét QR được.</p>
        <p className="text-xs text-muted">Momchi cần biết mỗi khoản chi thuộc Quỹ nào.</p>
        <Link to="/plan" className="btn btn-secondary self-start">
          Lập kế hoạch Quỹ
        </Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="qr-title" className="card flex flex-col gap-4">
      <h2 id="qr-title" className="card-title">
        Quét mã QR
      </h2>

      {!picked && !result && (
        <>
          {/* Chạm khung để mở camera quét */}
          <button
            type="button"
            onClick={() => {
              setScanMsg(null);
              setScanning(true);
            }}
            className="relative mx-auto flex aspect-square w-full max-w-[260px] items-center justify-center rounded-[20px] bg-ink text-surface"
          >
            {["top-3 left-3 border-t-2 border-l-2", "top-3 right-3 border-t-2 border-r-2", "bottom-3 left-3 border-b-2 border-l-2", "bottom-3 right-3 border-b-2 border-r-2"].map(
              (c) => (
                <span key={c} aria-hidden className={`absolute size-8 rounded-md border-surface ${c}`} />
              ),
            )}
            <span className="flex flex-col items-center gap-2 px-6 text-center text-sm font-medium">
              <Icon name="qr" size={36} />
              Mở camera quét mã
            </span>
          </button>

          {scanMsg && (
            <div role="alert" className="flex flex-col items-start gap-1">
              <p className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
                {scanMsg}
              </p>
              <button type="button" onClick={() => setScanning(true)} className="btn-text text-sm">
                Quét lại
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              aria-expanded={samplesOpen}
              aria-controls="qr-samples"
              onClick={() => setSamplesOpen((v) => !v)}
              className="btn-text inline-flex items-center gap-1 self-start text-sm"
            >
              Không có mã để quét? Chạm một mã mẫu
              <Icon name="chevron-down" size={16} className={samplesOpen ? "rotate-180" : ""} />
            </button>
            {samplesOpen && <QrSampleList onPick={scan} />}
            <a
              href="/qr-demo"
              target="_blank"
              rel="noopener"
              className="btn-text inline-flex min-h-11 items-center self-start text-sm"
            >
              Mở bộ mã QR demo
            </a>
          </div>
        </>
      )}

      {picked?.kind === "person" && (
        <div className="flex flex-col gap-3">
          <BackLink onClick={() => setPicked(null)} />
          <TransferTry
            user={user}
            state={state}
            initialRecipient={picked.name}
            initialAmount={picked.amount}
            amountEditable
            onPaid={(res) => {
              setResult(res);
              setPicked(null);
              onResult(res);
            }}
          />
        </div>
      )}

      {picked && picked.kind === "merchant" && (
        <div className="flex flex-col gap-4">
          <BackLink onClick={() => setPicked(null)} />
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-raised text-ink">
              <Icon name="qr" size={24} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-xl font-semibold leading-7 text-ink">{picked.name}</span>
              {picked.note && <span className="text-sm text-muted">{picked.note}</span>}
            </span>
          </div>
          <label className={FIELD_LABEL}>
            Số tiền
            <input
              ref={amountRef}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(formatMoneyInput(e.target.value))}
              className={`${FIELD} tabular !h-14 !text-2xl font-semibold`}
            />
            {needsAmount && (
              <span className={FIELD_NOTE}>Mã này không kèm số tiền, bạn nhập số tiền nha.</span>
            )}
          </label>
          <label className={FIELD_LABEL}>
            Nguồn tiền
            <select value={fundId} onChange={(e) => setFundId(e.target.value)} className={FIELD}>
              {holdOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              <option value="">Momchi gợi ý Quỹ phù hợp</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            {heldId && <span className={FIELD_NOTE}>Trả từ khoản đã gom, các Quỹ giữ nguyên.</span>}
          </label>
          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
          <button type="button" disabled={busy} onClick={() => void pay()} className="btn btn-secondary min-h-11 w-full">
            {busy ? "Đang thanh toán…" : (
              <>
                Thanh toán <Money amount={amountValue(amount) ?? 0} format="short" />
              </>
            )}
          </button>
        </div>
      )}

      {result && !picked && (
        <>
          <PaymentResult user={user} state={state} result={result} />
          <SplitEntryLink result={result} state={state} />
          <button
            type="button"
            onClick={() => setResult(null)}
            className="btn btn-secondary min-h-11 w-full"
          >
            <Icon name="qr" size={16} />
            Quét mã khác
          </button>
        </>
      )}

      {scanning &&
        createPortal(
          <QrScanner onResult={onScanned} onClose={() => setScanning(false)} />,
          document.body,
        )}
    </section>
  );
}

/** Danh sách mã mẫu để chạm khi không có mã thật để quét. */
export function QrSampleList({ onPick }: { onPick: (q: DemoQr) => void }) {
  return (
    <ul id="qr-samples" className="flex flex-col divide-y divide-rule">
      {DEMO_QRS.map((q) => (
        <li key={q.id}>
          <button
            type="button"
            onClick={() => onPick(q)}
            className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-raised text-ink">
              <Icon name={q.kind === "person" ? "user" : "qr"} size={17} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-ink">{q.name}</span>
              <span className="truncate text-xs text-muted">{q.note}</span>
            </span>
            {q.amount != null ? (
              <Money amount={q.amount} format="short" className="text-sm font-semibold text-ink" />
            ) : (
              <span className="text-xs text-muted">Tự nhập</span>
            )}
            <Icon name="chevron-right" size={16} className="text-muted" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function BackLink({ onClick, label = "Quét mã khác" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm">
      <Icon name="chevron-right" size={16} className="rotate-180" />
      {label}
    </button>
  );
}

/** Đơn ở app liên kết (Grab…): app trừ thẳng ví, Momchi nạp lại từ đúng Quỹ (ví đệm). */
function LinkedOrders({
  user,
  state,
  ready,
  onResult,
}: {
  user: string;
  state: UserState;
  ready: boolean;
  onResult: (res: RouteResult) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<RouteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (id: string) => {
    const p = LINKED.find((x) => x.id === id)!;
    setBusy(id);
    setError(null);
    try {
      const res = await api.simulatePayment(user, p.body);
      setResult(res);
      onResult(res);
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa ghi được đơn này, bạn bấm lại nha.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-labelledby="linked" className="card flex flex-col gap-3 !p-4">
      <div className="flex flex-col gap-0.5">
        <h2 id="linked" className="text-sm font-semibold text-ink">
          Đơn trả bằng ví liên kết
        </h2>
        <p className="text-xs leading-5 text-muted">
          Chạm để thử một đơn, Momchi nạp lại ví từ đúng Quỹ.
        </p>
      </div>
      <ul className="grid grid-cols-3 gap-2">
        {LINKED.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={!ready || busy !== null}
              onClick={() => void run(p.id)}
              aria-label={`Giả lập đơn ${p.label}`}
              className="flex min-h-11 w-full flex-col items-start rounded-xl border border-line bg-raised/70 px-3 py-2 text-left text-xs hover:border-control disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="truncate font-semibold text-ink">{p.name}</span>
              <span className="font-semibold text-brand-text">
                {busy === p.id ? "…" : <Money amount={p.body.amount} format="short" />}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!ready && <p className="text-xs text-muted">Duyệt kế hoạch Quỹ xong là bạn thử được.</p>}
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {error}
        </p>
      )}
      {result && <PaymentResult user={user} state={state} result={result} onApproved={() => void refreshState(user)} />}
      {result && <SplitEntryLink result={result} state={state} />}
    </section>
  );
}

/** Tiền mặt: lối vào ví tiền mặt (chỉ theo dõi, không tính vào kế hoạch). */
function CashCard({ txs }: { txs: Transaction[] }) {
  const c = cashSummary(txs);
  return (
    <Link to="/cash" aria-label="Mở ví tiền mặt" className="card flex items-center gap-3 hover:border-control">
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-mint-text">
        <Icon name="cash" size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold text-ink">Trả bằng tiền mặt?</span>
        <span className="text-xs text-muted">
          {c.tracked ? "Ghi vào ví tiền mặt để theo dõi" : "Bắt đầu theo dõi tiền mặt"}
        </span>
      </span>
      {c.tracked && <Money amount={c.balance} format="short" className="text-sm font-semibold text-ink" />}
      <Icon name="chevron-right" size={16} className="text-muted" />
    </Link>
  );
}
