import { useState } from "react";
import { encodeDemoQr } from "../../lib/demoQr";
import { amountValue } from "../../lib/record";
import Money from "../ui/Money";
import { AmountInput, FlowHeader } from "./PayKit";
import QrCodeSvg from "./QrCodeSvg";

/** "QR nhận tiền": mã cá nhân của bạn để người khác quét chuyển tiền. Có thể kèm số tiền.
 *  Là mã demo của Momchi (không phải VietQR), nên app ngân hàng thật không đọc được. */
export default function ReceiveQr({ name, onBack }: { name: string; onBack: () => void }) {
  const [amountText, setAmountText] = useState("");
  const [asking, setAsking] = useState(false);
  const amount = amountValue(amountText) ?? 0;
  const text = encodeDemoQr({ kind: "person", name, note: "QR cá nhân · chuyển tiền", amount: amount >= 1_000 ? amount : undefined });

  return (
    <div className="flex flex-col gap-4">
      <FlowHeader title="QR nhận tiền" onBack={onBack} />
      <section className="flex flex-col items-center gap-3 overflow-hidden rounded-[24px] bg-brand p-5 text-center text-white">
        <p className="text-sm font-medium text-white/85">Đưa mã này để nhận tiền</p>
        <div className="rounded-[20px] bg-white p-3">
          <QrCodeSvg text={text} label={`Mã QR nhận tiền của ${name}`} className="aspect-square w-[min(64vw,240px)]" />
        </div>
        <p className="text-lg font-semibold">{name}</p>
        {amount >= 1_000 && (
          <p className="rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">
            Số tiền <Money amount={amount} />
          </p>
        )}
        <p className="text-xs text-white/80">Mã demo của Momchi, không nhận tiền thật.</p>
      </section>

      {asking ? (
        <section className="card !p-4">
          <AmountInput value={amountText} onChange={setAmountText} label="Số tiền muốn nhận" />
        </section>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className="btn btn-secondary min-h-12">
          Thêm số tiền vào mã
        </button>
      )}
    </div>
  );
}
