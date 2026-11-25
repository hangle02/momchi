import { formatShortVND, formatVND, spokenVND } from "../../lib/format";

interface MoneyProps {
  amount: number;
  /** "full": 280.000 đ · "short": 280k */
  format?: "full" | "short";
  /** Hiện dấu + cho số dương (VD biến động số dư). */
  signed?: boolean;
  className?: string;
}

/** Số tiền VND: chữ số thẳng cột (tabular-nums), screen reader đọc "280 nghìn đồng". */
export default function Money({
  amount,
  format = "full",
  signed = false,
  className = "",
}: MoneyProps) {
  const text = format === "short" ? formatShortVND(amount) : formatVND(amount);
  const prefix = signed && amount > 0 ? "+" : "";
  const spoken = (signed && amount > 0 ? "cộng " : "") + spokenVND(amount);
  return (
    // aria-label theo yêu cầu; thêm chữ sr-only cho trình đọc bỏ qua aria-label trên <span>.
    <span aria-label={spoken} className={`tabular whitespace-nowrap ${className}`}>
      <span aria-hidden>
        {prefix}
        {text}
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
