import { Link } from "react-router-dom";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";

/* Điện thoại: 4 lối tắt ngay dưới thẻ tổng tiền. Nút tròn trung tính (không hồng: màn này chỉ có
 * một nút chính), nhãn 12px bên dưới. "Chuyển quỹ" dẫn tới /transfer (chuyển giữa các Quỹ / ví). */
export const QUICK_ACTIONS: { to: string; label: string; icon: IconName }[] = [
  { to: "/pay?mode=income", label: "Nạp tiền", icon: "plus-circle" },
  { to: "/transfer", label: "Chuyển quỹ", icon: "swap" },
  { to: "/rescue", label: "Cần tiền gấp", icon: "lifebuoy" },
  { to: "/family", label: "Nhà Mình", icon: "family" },
];

export default function QuickActions({ className = "" }: { className?: string }) {
  return (
    <ul aria-label="Lối tắt" className={`grid grid-cols-4 gap-2 ${className}`}>
      {QUICK_ACTIONS.map((a) => (
        <li key={a.to} className="min-w-0">
          <Link to={a.to} className="group flex flex-col items-center gap-1.5 rounded-2xl py-1">
            <span className="flex size-12 items-center justify-center rounded-full border border-line bg-surface text-ink transition-colors group-hover:bg-raised group-active:bg-active">
              <Icon name={a.icon} size={22} />
            </span>
            <span className="max-w-full text-center text-xs leading-4 text-ink">{a.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
