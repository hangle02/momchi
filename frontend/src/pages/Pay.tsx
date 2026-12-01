import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import RecordTransaction from "../components/home/RecordTransaction";
import TransferTry from "../components/home/TransferTry";
import { PaymentResult } from "../components/home/TryPayment";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { addRecords, loadActivity, saveActivity } from "../lib/activity";
import { api } from "../lib/api";
import { cashSummary } from "../lib/cash";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { DEMO_PAYMENTS, spendingCandidates } from "../lib/payments";
import { amountValue } from "../lib/record";
import type { RouteResult, Transaction, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, setUserState, useUserState } from "../lib/userState";
import { formatMoneyInput } from "../components/onboarding/CreateProfile";
import { FIELD, FIELD_LABEL } from "../components/ui/fields";

/* Thanh toán (nút giữa của thanh điều hướng). Hai cách: quét mã QR (mô phỏng) hoặc nhập số tiền đã
 * trả. Mỗi khoản chi được Momchi trừ đúng Quỹ như thanh toán thật. Kèm: đơn ở app liên kết (ví đệm),
 * tiền mặt (chỉ theo dõi) và lối vào "Cần tiền gấp" khi không đủ tiền. */

type Mode = "qr" | "manual" | "income";
const MODES: Mode[] = ["qr", "manual", "income"];

/** Mã QR mẫu: cửa hàng (trả thẳng từ Quỹ) và một QR cá nhân (đi qua chốt chặn chuyển tiền). */
const QR_SAMPLES: { id: string; name: string; note: string; amount: number; person?: boolean }[] = [
  { id: "pho", name: "Phở Thìn", note: "Quán ăn", amount: 60_000 },
  { id: "highlands", name: "Highlands Coffee", note: "Cà phê", amount: 55_000 },
  { id: "circlek", name: "Circle K", note: "Cửa hàng tiện lợi", amount: 42_000 },
  { id: "person", name: "Nguyễn Văn Hùng", note: "QR cá nhân · chuyển tiền", amount: 1_500_000, person: true },
];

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
        <p className="-mt-2 text-sm text-muted">
          Trả xong là Momchi trừ đúng Quỹ cho khoản đó. Bạn chọn cách trả bên dưới.
        </p>

        {/* Hai cách thanh toán */}
        <div role="group" aria-label="Cách thanh toán" className="grid grid-cols-2 gap-3">
          <ModeTile
            icon="qr"
            title="Quét mã QR"
            detail="Quét mã ở quầy, Momchi chọn Quỹ"
            active={mode === "qr"}
            onClick={() => setMode(mode === "qr" ? null : "qr")}
          />
          <ModeTile
            icon="receipt"
            title="Nhập số tiền"
            detail="Đã trả rồi, ghi lại số tiền"
            active={mode === "manual"}
            onClick={() => setMode(mode === "manual" ? null : "manual")}
          />
        </div>
        <ModeTile
          icon="plus-circle"
          title="Ghi tiền vào"
          detail="Lương, người nhà gửi, khách trả: Momchi chia vào các Quỹ"
          active={mode === "income"}
          onClick={() => setMode(mode === "income" ? null : "income")}
          compact
        />

        {mode === "qr" && <QrFlow user={user} state={state} ready={ready} onResult={onResult} />}
        {mode === "manual" && (
          <RecordTransaction
            key="manual"
            user={user}
            state={state}
            initialOpen
            title="Nhập số tiền đã trả"
            subtitle="Chi qua MoMo hay tiền mặt đều ghi được"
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
            subtitle="Tiền vào ví MoMo, Momchi chia vào các Quỹ theo quy tắc"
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
            Momchi xoay từ các Quỹ của bạn trước, có lịch hoàn trả rõ ràng. Chưa chuyển đồng nào khi bạn
            chưa bấm.
          </p>
          <Link to="/rescue" className="btn btn-primary w-full">
            <Icon name="lifebuoy" size={18} />
            Cần tiền gấp
          </Link>
        </section>

        <CashCard txs={txs.data ?? []} />
      </div>
    </div>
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
  detail: string;
  active: boolean;
  onClick: () => void;
  /** Một hàng ngang (lối vào phụ dưới hai cách thanh toán). */
  compact?: boolean;
}) {
  const layout = compact ? "flex-row items-center !py-3" : "min-h-[132px] flex-col items-start";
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
        <span className="text-xs leading-4 text-muted">{detail}</span>
      </span>
    </button>
  );
}

/** Quét QR mô phỏng: khung camera + mã mẫu. Mã cửa hàng → màn xác nhận (số tiền, Quỹ trừ);
 *  mã cá nhân → chốt chặn chuyển tiền. */
function QrFlow({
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
  const [picked, setPicked] = useState<(typeof QR_SAMPLES)[number] | null>(null);
  const [amount, setAmount] = useState("");
  const [fundId, setFundId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RouteResult | null>(null);
  const funds = spendingCandidates(state.funds);

  const scan = (q: (typeof QR_SAMPLES)[number]) => {
    setPicked(q);
    setAmount(formatMoneyInput(String(q.amount)));
    setFundId("");
    setError(null);
    setResult(null);
  };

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
        raw_desc: `Quét QR - ${picked.name}`,
        amount: v,
        channel: "confirm",
        fund_id: fundId || null,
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
        <Link to="/insights" className="btn btn-secondary self-start">
          Bắt đầu: Momchi hiểu bạn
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
          {/* Khung camera mô phỏng */}
          <div className="relative mx-auto flex aspect-square w-full max-w-[260px] items-center justify-center rounded-[20px] bg-ink text-surface">
            {["top-3 left-3 border-t-2 border-l-2", "top-3 right-3 border-t-2 border-r-2", "bottom-3 left-3 border-b-2 border-l-2", "bottom-3 right-3 border-b-2 border-r-2"].map(
              (c) => (
                <span key={c} aria-hidden className={`absolute size-8 rounded-md border-surface ${c}`} />
              ),
            )}
            <span className="flex flex-col items-center gap-2 px-6 text-center text-sm">
              <Icon name="qr" size={36} />
              Đưa mã QR vào khung
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted">Bản demo: chạm một mã mẫu để quét</p>
            <ul className="flex flex-col divide-y divide-rule">
              {QR_SAMPLES.map((q) => (
                <li key={q.id}>
                  <button
                    type="button"
                    onClick={() => scan(q)}
                    className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-raised text-ink">
                      <Icon name={q.person ? "user" : "qr"} size={17} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-ink">{q.name}</span>
                      <span className="truncate text-xs text-muted">{q.note}</span>
                    </span>
                    <Money amount={q.amount} format="short" className="text-sm font-semibold text-ink" />
                    <Icon name="chevron-right" size={16} className="text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {picked?.person && (
        <div className="flex flex-col gap-3">
          <BackLink onClick={() => setPicked(null)} />
          <TransferTry
            user={user}
            state={state}
            onPaid={(res) => {
              setResult(res);
              setPicked(null);
              onResult(res);
            }}
          />
        </div>
      )}

      {picked && !picked.person && (
        <div className="flex flex-col gap-4">
          <BackLink onClick={() => setPicked(null)} />
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-raised text-ink">
              <Icon name="qr" size={20} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-base font-semibold text-ink">{picked.name}</span>
              <span className="text-xs text-muted">{picked.note}</span>
            </span>
          </div>
          <label className={FIELD_LABEL}>
            Số tiền
            <input
              inputMode="numeric"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(formatMoneyInput(e.target.value))}
              className={`${FIELD} tabular`}
            />
          </label>
          <label className={FIELD_LABEL}>
            Nguồn tiền
            <select value={fundId} onChange={(e) => setFundId(e.target.value)} className={FIELD}>
              <option value="">Momchi gợi ý Quỹ phù hợp</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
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
    </section>
  );
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm">
      <Icon name="chevron-right" size={16} className="rotate-180" />
      Quét mã khác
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
          Grab, Shopee… tự trừ ví MoMo. Momchi nạp lại ví từ đúng Quỹ. Bản demo: chạm để giả lập một đơn.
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
