import { receiptTone } from "../../lib/receipt";
import type { ReceiptRead } from "../../lib/types";
import Icon from "../ui/icons";
import Money from "../ui/Money";

/** Khung báo Momchi đọc được gì từ ảnh hóa đơn (hoặc chưa đọc được), kèm lời nhắc kiểm tra lại. */
export default function ReceiptNote({ read }: { read: ReceiptRead }) {
  return (
    <p role="status" className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${receiptTone(read)}`}>
      <Icon name={read.source === "none" ? "alert" : "sparkle"} size={16} className="mt-0.5 shrink-0" />
      <span>
        {read.source !== "none" && read.amount != null && (
          <>
            Đọc được: <strong className="font-semibold">{read.merchant ?? "Hóa đơn"}</strong> ·{" "}
            <Money amount={read.amount} format="short" className="font-semibold" />.{" "}
          </>
        )}
        {read.note}
      </span>
    </p>
  );
}
