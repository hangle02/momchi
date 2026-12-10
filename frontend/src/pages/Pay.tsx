import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { usePersona, useWho } from "../components/layout/MobileShell";
import MerchantConfirm from "../components/pay/MerchantConfirm";
import { FlowHeader } from "../components/pay/PayKit";
import PayReceipt from "../components/pay/PayReceipt";
import type { ReceiptKind } from "../components/pay/PayReceipt";
import QrSamplesSheet from "../components/pay/QrSamples";
import QrScanner from "../components/pay/QrScanner";
import ReceiveQr from "../components/pay/ReceiveQr";
import TransferSend from "../components/pay/TransferSend";
import RecordTransaction from "../components/home/RecordTransaction";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { addRecords, loadActivity, saveActivity } from "../lib/activity";
import { api } from "../lib/api";
import { cashSummary } from "../lib/cash";
import { parseScannedQr, scanFailureText } from "../lib/demoQr";
import type { DemoQr } from "../lib/demoQr";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { DEMO_PAYMENTS } from "../lib/payments";
import type { RouteResult, Transaction, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, setUserState, useUserState } from "../lib/userState";

/* Thanh toán (nút giữa thanh điều hướng), làm theo cách các ví điện tử làm:
 * - màn chính: khối "Quét mã QR" lớn + lưới thao tác (Chuyển tiền, QR nhận tiền, ghi khoản đã trả,
 *   ghi tiền vào) + đơn ví liên kết + lối vào Cần tiền gấp, tiền mặt;
 * - mỗi việc là một màn riêng có nút lùi: Xác nhận thanh toán → Biên lai; Chuyển tiền: chọn người →
 *   số tiền → Momchi kiểm tra → Biên lai. Nguồn tiền chọn trong bottom sheet.
 * Mỗi khoản chi được Momchi trừ đúng Quỹ như thanh toán thật. */

export { recentRecipients } from "../components/pay/TransferSend";

type View =
  | { k: "home" }
  | { k: "merchant"; qr: DemoQr }
  | { k: "transfer"; recipient?: string; amount?: number }
  | { k: "receive" }
  | { k: "manual" }
  | { k: "income" }
  | { k: "receipt"; res: RouteResult; kind: ReceiptKind; again?: "scan" | "transfer" };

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

function initialView(mode: string | null): View {
  if (mode === "transfer") return { k: "transfer" };
  if (mode === "manual") return { k: "manual" };
  if (mode === "income") return { k: "income" };
  if (mode === "receive") return { k: "receive" };
  return { k: "home" };
}

function PayScreen({ user, state }: { user: string; state: UserState }) {
  const [params] = useSearchParams();
  const mode = params.get("mode");
  const [view, setView] = useState<View>(() => initialView(mode));
  // Vào từ "Quét mã QR" ở màn khác thì mở camera luôn, như ví thật.
  const [scanning, setScanning] = useState(mode === "qr");
  const [samples, setSamples] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const txs = useAsync(() => api.transactions(user).catch(() => []), [user]);
  const ready = state.plan_approved && state.funds.length > 0;
  const name = useReceiveName(user);

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") window.scrollTo(0, 0);
  }, [view.k]);

  const recorded = (res: RouteResult) => {
    setUserState(user, res.state);
    remember(user, res);
    txs.reload();
  };
  const finished = (res: RouteResult, kind: ReceiptKind, again?: "scan" | "transfer") => {
    recorded(res);
    setView({ k: "receipt", res, kind, again });
  };
  const home = () => setView({ k: "home" });

  const openQr = (q: DemoQr) => {
    setSamples(false);
    setScanning(false);
    setScanMsg(null);
    setView(q.kind === "person" ? { k: "transfer", recipient: q.name, amount: q.amount } : { k: "merchant", qr: q });
  };
  const onScanned = (text: string) => {
    setScanning(false);
    const r = parseScannedQr(text);
    if (r.ok) openQr(r.qr);
    else setScanMsg(scanFailureText(r.reason));
  };

  const overlays = (
    <>
      {scanning && (
        <QrScanner
          onResult={onScanned}
          onClose={() => setScanning(false)}
          onSamples={() => {
            setScanning(false);
            setSamples(true);
          }}
          onReceive={() => {
            setScanning(false);
            setView({ k: "receive" });
          }}
        />
      )}
      {samples && <QrSamplesSheet onPick={openQr} onClose={() => setSamples(false)} />}
    </>
  );

  // Các luồng cần kế hoạch Quỹ (để biết trừ Quỹ nào). Ghi tay và QR nhận tiền thì không cần.
  const needsPlan = view.k === "merchant" || view.k === "transfer";
  if (needsPlan && !ready) {
    return (
      <Flow>
        <FlowHeader title="Thanh toán" onBack={home} />
        <NotReady />
      </Flow>
    );
  }

  if (view.k === "merchant") {
    return (
      <Flow>
        <MerchantConfirm
          user={user}
          state={state}
          qr={view.qr}
          onBack={home}
          onPaid={(res) => finished(res, "pay", "scan")}
        />
      </Flow>
    );
  }

  if (view.k === "transfer") {
    return (
      <Flow>
        <TransferSend
          user={user}
          state={state}
          txs={txs.data ?? []}
          initialRecipient={view.recipient}
          initialAmount={view.amount}
          onBack={home}
          onPaid={(res) => finished(res, "transfer", "transfer")}
        />
      </Flow>
    );
  }

  if (view.k === "receive") {
    return (
      <Flow>
        <ReceiveQr name={name} onBack={home} />
      </Flow>
    );
  }

  if (view.k === "manual" || view.k === "income") {
    const income = view.k === "income";
    return (
      <Flow>
        <FlowHeader title={income ? "Ghi tiền vào" : "Ghi khoản đã trả"} onBack={home} />
        <RecordTransaction
          key={view.k}
          user={user}
          state={state}
          initialOpen
          preset={income ? { direction: "in" } : undefined}
          receipt={!income}
          title={income ? "Ghi tiền vào" : "Nhập số tiền đã trả"}
          subtitle={income ? "Momchi chia vào các Quỹ theo quy tắc" : "Chi qua MoMo hay tiền mặt đều ghi được"}
          onResult={recorded}
          onApproved={() => void refreshState(user)}
        />
      </Flow>
    );
  }

  if (view.k === "receipt") {
    const again = view.again;
    return (
      <Flow>
        <PayReceipt
          user={user}
          state={state}
          result={view.res}
          kind={view.kind}
          onDone={home}
          onAgain={
            again === "scan"
              ? () => {
                  home();
                  setScanning(true);
                }
              : again === "transfer"
                ? () => setView({ k: "transfer" })
                : undefined
          }
          againLabel={again === "transfer" ? "Chuyển tiếp" : "Quét mã khác"}
          onApproved={() => void refreshState(user)}
        />
        {overlays}
      </Flow>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
        <ScanHero
          ready={ready}
          onScan={() => {
            setScanMsg(null);
            setScanning(true);
          }}
          onSamples={() => setSamples(true)}
        />
        {scanMsg && (
          <div role="alert" className="flex flex-col items-start gap-1 rounded-[20px] bg-coral-soft p-4">
            <p className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {scanMsg}
            </p>
            <button type="button" onClick={() => setScanning(true)} className="btn-text text-sm">
              Quét lại
            </button>
          </div>
        )}
        {!ready && <NotReady />}

        <nav aria-label="Việc khác" className="card grid grid-cols-4 gap-1 !px-2 !py-4">
          <ActionTile icon="send" label="Chuyển tiền" onClick={() => setView({ k: "transfer" })} />
          <ActionTile icon="money-bag" label="QR nhận tiền" onClick={() => setView({ k: "receive" })} />
          <ActionTile icon="receipt" label="Ghi khoản đã trả" onClick={() => setView({ k: "manual" })} />
          <ActionTile icon="plus-circle" label="Ghi tiền vào" onClick={() => setView({ k: "income" })} />
        </nav>

        <LinkedOrders user={user} ready={ready} onPaid={(res) => finished(res, "pay")} />
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
        <section aria-label="Khi cần thêm" className="card flex flex-col divide-y divide-rule !py-1">
          <RowLink
            to="/rescue"
            icon="siren"
            tint="bg-blush-100 text-brand-text"
            title="Không đủ tiền cho khoản này?"
            detail="Cần tiền gấp: Momchi xoay từ các Quỹ, có lịch hoàn trả"
          />
          <CashRow txs={txs.data ?? []} />
        </section>
      </div>
      {overlays}
    </div>
  );
}

/** Khung cho các màn con: một cột hẹp ở giữa, như màn hình ví. */
function Flow({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">{children}</div>;
}

/** Tên in trên QR nhận tiền: tên tài khoản thật, không thì tên hồ sơ demo. */
function useReceiveName(user: string): string {
  const who = useWho();
  const persona = usePersona(who.real ? null : user);
  const raw = who.real?.display_name || who.demo?.display_name || persona?.name || "Bạn";
  return raw.split(/\s+[—-]\s+/)[0].trim() || "Bạn";
}

function NotReady() {
  return (
    <section className="card flex flex-col gap-2">
      <p className="text-sm font-semibold text-ink">Lập kế hoạch Quỹ trước nha</p>
      <p className="text-sm text-muted">Duyệt kế hoạch xong, Momchi mới biết mỗi khoản chi lấy từ Quỹ nào.</p>
      <Link to="/plan" className="btn btn-secondary self-start">
        Lập kế hoạch Quỹ
      </Link>
    </section>
  );
}

/** Khối quét mã lớn đầu màn (nút hồng duy nhất của màn). */
export function ScanHero({ ready, onScan, onSamples }: { ready: boolean; onScan: () => void; onSamples: () => void }) {
  return (
    <section
      aria-labelledby="scan-title"
      className="relative flex items-center gap-4 overflow-hidden rounded-[24px] bg-[#2b2126] p-5 text-white"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="scan-title" className="text-xl font-semibold">
          Quét mã QR
        </h2>
        <p className="text-sm text-white/75">Trả ở quầy hoặc chuyển cho người quen. Momchi trừ đúng Quỹ.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onScan}
            disabled={!ready}
            className={`btn min-h-11 px-5 ${ready ? "btn-primary" : "bg-white/15 text-white"}`}
          >
            <Icon name="qr" size={18} />
            Mở camera quét
          </button>
          <button
            type="button"
            onClick={onSamples}
            disabled={!ready}
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-white/90 hover:bg-white/10 disabled:opacity-50"
          >
            Dùng mã mẫu
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={onScan}
        disabled={!ready}
        aria-label="Mở camera quét mã"
        className="relative hidden size-28 shrink-0 items-center justify-center rounded-[20px] bg-white/10 sm:flex"
      >
        {["top-2 left-2 border-t-[3px] border-l-[3px] rounded-tl-lg", "top-2 right-2 border-t-[3px] border-r-[3px] rounded-tr-lg", "bottom-2 left-2 border-b-[3px] border-l-[3px] rounded-bl-lg", "bottom-2 right-2 border-b-[3px] border-r-[3px] rounded-br-lg"].map((c) => (
          <span key={c} aria-hidden className={`absolute size-6 border-white ${c}`} />
        ))}
        <Icon name="qr" size={40} />
      </button>
    </section>
  );
}

function ActionTile({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-20 flex-col items-center gap-2 rounded-2xl px-1 py-2 text-center hover:bg-raised"
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-blush-100 text-brand-text">
        <Icon name={icon} size={22} />
      </span>
      <span className="text-xs font-medium leading-4 text-ink">{label}</span>
    </button>
  );
}

function RowLink({
  to,
  icon,
  tint,
  title,
  detail,
  trailing,
}: {
  to: string;
  icon: IconName;
  tint: string;
  title: string;
  detail: string;
  trailing?: React.ReactNode;
}) {
  return (
    <Link to={to} className="flex min-h-16 items-center gap-3 py-3 hover:opacity-90">
      <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tint}`}>
        <Icon name={icon} size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <span className="text-xs text-muted">{detail}</span>
      </span>
      {trailing}
      <Icon name="chevron-right" size={16} className="text-muted" />
    </Link>
  );
}

/** Tiền mặt: lối vào ví tiền mặt (chỉ theo dõi, không tính vào kế hoạch). */
function CashRow({ txs }: { txs: Transaction[] }) {
  const c = cashSummary(txs);
  return (
    <RowLink
      to="/cash"
      icon="cash"
      tint="bg-mint-soft text-mint-text"
      title="Trả bằng tiền mặt?"
      detail={c.tracked ? "Ghi vào ví tiền mặt để theo dõi" : "Bắt đầu theo dõi tiền mặt"}
      trailing={c.tracked ? <Money amount={c.balance} format="short" className="text-sm font-semibold text-ink" /> : undefined}
    />
  );
}

/** Đơn ở app liên kết (Grab…): app trừ thẳng ví, Momchi nạp lại từ đúng Quỹ (ví đệm). */
function LinkedOrders({ user, ready, onPaid }: { user: string; ready: boolean; onPaid: (res: RouteResult) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (id: string) => {
    const p = LINKED.find((x) => x.id === id)!;
    setBusy(id);
    setError(null);
    try {
      onPaid(await api.simulatePayment(user, p.body));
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
        <p className="text-xs leading-5 text-muted">Chạm để thử một đơn, Momchi nạp lại ví từ đúng Quỹ.</p>
      </div>
      <ul className="flex flex-col divide-y divide-rule">
        {LINKED.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={!ready || busy !== null}
              onClick={() => void run(p.id)}
              aria-label={`Giả lập đơn ${p.label}`}
              className="flex min-h-12 w-full items-center gap-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-ink">
                <Icon name="bag" size={17} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{p.name}</span>
              <span className="text-sm font-semibold text-ink">
                {busy === p.id ? "Đang trả…" : <Money amount={p.body.amount} format="short" />}
              </span>
              <Icon name="chevron-right" size={16} className="text-muted" />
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
    </section>
  );
}
