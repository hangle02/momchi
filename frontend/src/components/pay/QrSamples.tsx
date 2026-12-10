import { DEMO_QRS } from "../../lib/demoQr";
import type { DemoQr } from "../../lib/demoQr";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import PaySheet from "./PaySheet";

/** Danh sách mã mẫu để chạm khi không có mã thật để quét. */
export function QrSampleList({ onPick }: { onPick: (q: DemoQr) => void }) {
  return (
    <ul id="qr-samples" className="flex flex-col divide-y divide-rule">
      {DEMO_QRS.map((q) => (
        <li key={q.id}>
          <button type="button" onClick={() => onPick(q)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-ink">
              <Icon name={q.kind === "person" ? "user" : "bag"} size={17} />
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

/** Sheet "Mã mẫu": chạm một mã thay cho quét, kèm link bộ mã in được (/qr-demo). */
export default function QrSamplesSheet({ onPick, onClose }: { onPick: (q: DemoQr) => void; onClose: () => void }) {
  return (
    <PaySheet title="Chạm một mã mẫu" onClose={onClose}>
      <p className="text-sm text-muted">Không có mã để quét? Chạm một mã, Momchi làm như vừa quét xong.</p>
      <QrSampleList onPick={onPick} />
      <a
        href="/qr-demo"
        target="_blank"
        rel="noopener"
        className="btn-text inline-flex min-h-11 items-center gap-1 text-sm"
      >
        Mở bộ mã QR demo để quét bằng camera
        <Icon name="arrow-right" size={16} />
      </a>
    </PaySheet>
  );
}
