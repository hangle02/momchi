import { Link } from "react-router-dom";
import Money from "../components/ui/Money";
import MomchiMark from "../components/ui/MomchiMark";
import QrCodeSvg from "../components/pay/QrCodeSvg";
import { DEMO_QRS, encodeDemoQr } from "../lib/demoQr";
import type { DemoQr } from "../lib/demoQr";

/** Bộ mã QR demo (công khai, mở được trên laptop không cần đăng nhập). Quét bằng điện thoại ở
 *  Thanh toán > Quét mã QR. Đây là mã giả, không phải mã trả tiền thật. */
export default function QrDemo() {
  return (
    <div className="min-h-dvh bg-ground">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
        <header className="flex flex-col gap-3">
          <Link
            to="/"
            aria-label="Momchi, về trang đăng nhập"
            className="flex items-center gap-2.5 self-start print:hidden"
          >
            <MomchiMark size={28} />
            <span className="text-base font-semibold text-ink">Momchi</span>
          </Link>
          <h1 className="text-2xl font-semibold text-ink">Mã QR demo</h1>
          <p className="max-w-3xl text-sm leading-6 text-muted">
            Mở Momchi trên điện thoại → Thanh toán → Quét mã QR, rồi quét các mã dưới đây. Đây là mã
            giả để demo, không trả tiền thật.
          </p>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-secondary self-start print:hidden"
          >
            In trang này
          </button>
        </header>

        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {DEMO_QRS.map((q) => (
            <li key={q.id} className="break-inside-avoid">
              <QrCard q={q} />
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

function QrCard({ q }: { q: DemoQr }) {
  return (
    <article className="card flex h-full flex-col items-center gap-3 !p-4 text-center">
      <QrCodeSvg
        text={encodeDemoQr(q)}
        label={`Mã QR demo: ${q.name}`}
        className="aspect-square w-full min-w-[200px] max-w-[260px] rounded-lg border border-line"
      />
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold text-ink">{q.name}</h2>
        <p className="text-xs text-muted">{q.note}</p>
        <p className="text-sm font-semibold text-ink">
          {q.amount != null ? <Money amount={q.amount} /> : <span className="font-normal text-muted">Không kèm số tiền</span>}
        </p>
      </div>
      <span className="rounded-full bg-raised px-2.5 py-0.5 text-xs font-medium text-muted">Demo</span>
    </article>
  );
}
