import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { qrRawDesc } from "../../lib/demoQr";
import type { DemoQr } from "../../lib/demoQr";
import { friendlyError } from "../../lib/errors";
import { defaultSource, holdIdOf } from "../../lib/holds";
import { merchantSources, sourceShortfall } from "../../lib/paySources";
import { amountValue } from "../../lib/record";
import type { RouteResult, UserState } from "../../lib/types";
import { formatMoneyInput } from "../onboarding/CreateProfile";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { AmountInput, ErrorLine, FlowHeader, PartyAvatar, PayBar, SourceRow } from "./PayKit";

/** Màn "Xác nhận thanh toán" sau khi quét mã cửa hàng: cửa hàng, số tiền (mã tĩnh thì tự nhập),
 *  nguồn tiền (mặc định: tiền đã gom mới nhất, không thì Momchi tự chọn Quỹ), nút Thanh toán. */
export default function MerchantConfirm({
  user,
  state,
  qr,
  onBack,
  onPaid,
}: {
  user: string;
  state: UserState;
  qr: DemoQr;
  onBack: () => void;
  onPaid: (res: RouteResult) => void;
}) {
  // Quỹ Momchi sẽ trừ (hỏi backend, cùng cách chọn Quỹ lúc trả thật). undefined = đang hỏi.
  const [predicted, setPredicted] = useState<string | null | undefined>(undefined);
  const sources = merchantSources(state, predicted);
  const [source, setSource] = useState(() => defaultSource(state));
  const touched = useRef(false);
  const [amount, setAmount] = useState(qr.amount != null ? formatMoneyInput(String(qr.amount)) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const value = amountValue(amount) ?? 0;
  const cur = sources.find((s) => s.value === source);
  const short = sourceShortfall(cur, value);
  const heldId = holdIdOf(source);

  useEffect(() => {
    if (qr.amount == null) amountRef.current?.focus();
  }, [qr]);

  useEffect(() => {
    let alive = true;
    setPredicted(undefined);
    api
      .routePreview(user, { merchant: qr.name, raw_desc: qrRawDesc(qr), amount: qr.amount ?? 1_000, channel: "confirm" })
      .then((d) => d.fund_id ?? null)
      .catch(() => null)
      .then((fid) => {
        if (!alive) return;
        setPredicted(fid);
        // Có tiền đã gom thì giữ nguồn đó; người dùng đã tự đổi thì thôi.
        if (fid && !touched.current) setSource((cur) => (holdIdOf(cur) ? cur : fid));
      });
    return () => {
      alive = false;
    };
  }, [user, qr]);

  const pay = async () => {
    if (value <= 0) {
      setError("Bạn nhập số tiền giúp Momchi nha.");
      amountRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.simulatePayment(user, {
        merchant: qr.name,
        raw_desc: qrRawDesc(qr),
        amount: value,
        channel: "confirm",
        fund_id: heldId ? null : source || null,
        ...(heldId ? { hold_id: heldId } : {}),
      });
      onPaid(res);
    } catch (e) {
      setError(friendlyError(e).message ?? "Momchi chưa thanh toán được, bạn bấm lại nha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <FlowHeader title="Xác nhận thanh toán" onBack={onBack} />

      <section className="card flex flex-col items-center gap-1 text-center">
        <PartyAvatar name={qr.name} person={false} size={64} />
        <p className="mt-1 text-lg font-semibold text-ink">{qr.name}</p>
        {qr.note && <p className="text-sm text-muted">{qr.note}</p>}
        <div className="mt-2 w-full border-t border-rule pt-2">
          <AmountInput
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError(null);
            }}
            locked={qr.amount}
            inputRef={amountRef}
            quick={false}
            disabled={busy}
          />
          {qr.amount == null && <p className="text-xs text-muted">Mã này không kèm số tiền, bạn nhập số tiền nha.</p>}
        </div>
      </section>

      <section aria-label="Nguồn tiền" className="card flex flex-col gap-2 !p-4">
        <SourceRow
          sources={sources}
          value={source}
          onChange={(v) => {
            touched.current = true;
            setSource(v);
          }}
          disabled={busy}
          loading={predicted === undefined && !heldId}
          badge={source && source === predicted ? "Momchi gợi ý" : undefined}
        />
        {short > 0 ? (
          <p className="flex items-start gap-1.5 text-sm text-amber-text">
            <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
            <span>
              {cur?.title} còn <Money amount={cur?.balance ?? 0} format="short" />, thiếu{" "}
              <Money amount={short} format="short" />. Bạn đổi nguồn tiền, hoặc cứ trả để Momchi gợi ý cách gom.
            </span>
          </p>
        ) : heldId ? (
          <p className="text-xs leading-5 text-muted">Trả từ khoản đã gom, các Quỹ giữ nguyên.</p>
        ) : predicted === null && !source ? (
          <p className="text-xs leading-5 text-muted">Momchi chưa biết cửa hàng này thuộc Quỹ nào, bạn chọn giúp nha.</p>
        ) : null}
      </section>

      {error && <ErrorLine>{error}</ErrorLine>}

      <PayBar label="Tổng thanh toán" amount={value}>
        <button type="button" disabled={busy} onClick={() => void pay()} className="btn btn-primary min-h-12 px-7">
          {busy ? "Đang trả…" : "Thanh toán"}
        </button>
      </PayBar>
    </div>
  );
}
