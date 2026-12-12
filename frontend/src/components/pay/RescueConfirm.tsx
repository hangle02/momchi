import { useEffect, useRef } from "react";
import { formatFullDate, formatShortDate } from "../../lib/format";
import { toneForId } from "../../lib/fundStyle";
import { isPersonTransfer, layer1Sources, repaySchedule } from "../../lib/rescue";
import type { Fund, RescueConfirmResult, RescuePlan } from "../../lib/types";
import FundMark from "../funds/FundMark";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import PaySheet from "./PaySheet";

/* Cần tiền gấp, bước cuối như ví thật: bấm "Gom & trả …" thì hiện sheet "Xác nhận giao dịch"
 * (trả cho ai, bao nhiêu, lấy từ Quỹ nào, hạn hoàn lại), bấm Xác nhận tiền mới đi; xong thì biên
 * nhận "Thanh toán / Chuyển tiền thành công" (cùng kiểu PayReceipt). */

export type RescueKind = "pay" | "transfer" | "hold";

export function rescueKind(plan: Pick<RescuePlan, "payment">): RescueKind {
  if (!plan.payment) return "hold";
  return isPersonTransfer(plan.payment) ? "transfer" : "pay";
}

const TITLES: Record<RescueKind, { confirm: string; done: string; to: string }> = {
  pay: { confirm: "Xác nhận thanh toán", done: "Thanh toán thành công", to: "Trả cho" },
  transfer: { confirm: "Xác nhận chuyển tiền", done: "Chuyển tiền thành công", to: "Chuyển đến" },
  hold: { confirm: "Xác nhận gom tiền", done: "Đã gom về Ví MoMo", to: "Gom về" },
};

/** Số tiền trả / chuyển đi: có thanh toán gốc thì đúng khoản cần chi, gom về ví thì cả phần đã gom. */
export function rescueAmount(plan: Pick<RescuePlan, "need" | "payment">, gatheredTotal: number): number {
  return plan.payment ? plan.need : gatheredTotal;
}

/** Ngày giờ biên nhận: "14:05 · 2/11/2026". */
export function receiptTime(iso: string | null | undefined, fallbackDay: string): string {
  const m = iso ? /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(iso) : null;
  return m ? `${m[2]}:${m[3]} · ${formatFullDate(m[1])}` : formatFullDate(fallbackDay);
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

function SourceRow({ fund, fundId, amount, after }: { fund?: Fund; fundId: string; amount: number; after?: number }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <dt className="flex min-w-0 flex-1 items-center gap-2 text-ink">
        {fund ? <FundMark fund={fund} size={24} /> : <FundMark tone={toneForId(fundId)} size={24} />}
        <span className="truncate font-medium">{fund?.name ?? fundId}</span>
      </dt>
      <dd className="flex flex-col items-end">
        <Money amount={-amount} format="short" className="font-semibold text-ink" />
        {after != null && (
          <span className="text-xs text-muted">
            còn <Money amount={after} format="short" />
          </span>
        )}
      </dd>
    </div>
  );
}

/** Sheet xác nhận trước khi tiền đi. Đang gửi thì khóa nút; lỗi (`error`) thì đóng để thẻ phương án
 *  hiện câu lỗi. */
export function RescueConfirmSheet({
  plan,
  values,
  funds,
  today,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  plan: RescuePlan;
  /** fund_id → số tiền theo thanh kéo. */
  values: Record<string, number>;
  funds: Fund[];
  today: string;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const kind = rescueKind(plan);
  const t = TITLES[kind];
  const rows = Object.entries(values).filter(([, v]) => v > 0);
  const total = rows.reduce((s, [, v]) => s + v, 0);
  const amount = rescueAmount(plan, total);
  const keep = plan.payment ? Math.max(0, total - plan.need) : 0;
  const repays = repaySchedule(plan, values, funds, today);

  // Bấm Xác nhận rồi mà lỗi: đóng sheet, câu lỗi hiện ở thẻ phương án.
  const sent = useRef(false);
  useEffect(() => {
    if (busy) sent.current = true;
    else if (sent.current && error) onClose();
  }, [busy, error, onClose]);

  return (
    <PaySheet title={t.confirm} onClose={busy ? () => {} : onClose}>
      <div className="flex flex-col gap-4 pt-2">
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-sm text-muted">{t.to}</span>
          <span className="text-base font-semibold text-ink">
            {plan.payment ? plan.payment.merchant : "Ví MoMo của bạn"}
          </span>
          <Money amount={amount} className="text-[32px] font-semibold leading-10 text-ink" />
          <span className="text-sm text-muted">{plan.reason}</span>
        </div>

        <dl className="flex flex-col divide-y divide-rule border-t border-rule text-sm">
          <p className="pt-2.5 text-xs font-medium text-muted">Nguồn tiền: các Quỹ của bạn</p>
          {rows.map(([fid, v]) => (
            <SourceRow key={fid} fundId={fid} fund={funds.find((f) => f.id === fid)} amount={v} />
          ))}
          {keep > 0 && (
            <Row label="Giữ lại trong ví">
              <Money amount={keep} format="short" className="font-semibold text-ink" />
            </Row>
          )}
          <Row label="Phí giao dịch">
            <span className="font-semibold text-ink">Miễn phí</span>
          </Row>
          {repays.map((r) => (
            <Row key={r.fundId} label={`Hoàn lại ${r.fundName}`}>
              <span className="text-ink">
                <Money amount={r.amount} format="short" className="font-semibold" /> trước{" "}
                {formatShortDate(r.repayBy)}
              </span>
            </Row>
          ))}
        </dl>

        <p className="text-xs leading-5 text-muted">
          Bấm Xác nhận thì Momchi mới chuyển tiền. Mọi khoản ứng từ Quỹ đều có lịch hoàn trả.
        </p>

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <button type="button" disabled={busy} onClick={onConfirm} className="btn btn-primary min-h-12 flex-1">
            {busy ? "Đang chuyển…" : "Xác nhận"}
          </button>
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-secondary min-h-12 flex-1">
            Quay lại
          </button>
        </div>
      </div>
    </PaySheet>
  );
}

/** Phần trên cùng của biên nhận sau khi gom xong. */
export function RescueReceipt({ result }: { result: RescueConfirmResult }) {
  const plan = result.plan;
  const kind = rescueKind(plan);
  const t = TITLES[kind];
  const funds = result.state.funds;
  const sources = layer1Sources(plan).filter((s) => s.amount > 0);
  const total = sources.reduce((s, x) => s + x.amount, 0);
  const amount = result.transaction?.amount ?? rescueAmount(plan, total);
  const code = result.transaction?.id ?? result.action?.id ?? plan.id;

  return (
    <section aria-live="polite" aria-label="Kết quả giao dịch" className="flex flex-col items-center gap-2 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-mint-soft text-mint-text">
        <Icon name="check" size={30} />
      </span>
      <p className="text-base font-semibold text-ink">{t.done}</p>
      {amount > 0 && <Money amount={amount} className="text-[32px] font-semibold leading-10 text-ink" />}
      <p className="text-sm text-muted">
        {plan.payment ? `${kind === "transfer" ? "Đến" : "Cho"} ${plan.payment.merchant}` : "Giữ riêng trong Ví MoMo"}
        {" · "}
        {plan.reason}
      </p>

      <dl className="mt-2 flex w-full flex-col divide-y divide-rule border-t border-rule text-left text-sm">
        {sources.map((s) => {
          const f = funds.find((x) => x.id === s.fund_id);
          return <SourceRow key={s.fund_id} fundId={s.fund_id!} fund={f} amount={s.amount} after={f?.balance} />;
        })}
        <Row label="Ví sau giao dịch">
          <Money amount={result.state.wallet_balance} format="short" className="font-semibold text-ink" />
        </Row>
        <Row label="Thời gian">
          <span className="tabular text-ink">{receiptTime(result.action?.at, result.state.today)}</span>
        </Row>
        <Row label="Mã giao dịch">
          <span className="tabular break-all text-ink">{code}</span>
        </Row>
      </dl>
    </section>
  );
}
