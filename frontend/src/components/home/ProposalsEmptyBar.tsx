import { Link } from "react-router-dom";
import Icon from "../ui/icons";

/** Cột phải desktop khi không có Lời dặn chờ: một dòng mỏng thay cho thẻ rỗng, để "Momchi đã làm gì"
 *  nhích lên. Có Lời dặn thì Tổng quan dùng thẻ đầy đủ (HomeProposals). */
export default function ProposalsEmptyBar({ className = "" }: { className?: string }) {
  return (
    <section
      aria-label="Việc cần duyệt"
      className={`min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface px-4 text-sm text-ink ${className}`}
    >
      <Icon name="check" size={16} className="shrink-0 text-mint-text" />
      <span className="min-w-0 flex-1">Không có việc cần duyệt</span>
      <Link to="/actions" className="btn-text inline-flex shrink-0 items-center text-sm">
        Lịch sử
      </Link>
    </section>
  );
}
