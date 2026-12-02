import { useState } from "react";
import { Link } from "react-router-dom";
import { childStatus, totalBalance } from "../../lib/family";
import type { FamilyState } from "../../lib/family";
import { loadFamily } from "../../lib/familyStore";
import Icon from "../ui/icons";
import Money from "../ui/Money";

/* Lối vào Nhà Mình ở các màn chính: một dòng trong trang Quỹ (cạnh Ví MoMo, Tiền mặt)
 * và một dải giới thiệu "Mới" trên Tổng quan cho người chưa dùng. */

/** Dòng "Nhà Mình" trong trang Quỹ: tổng tiền các con đang giữ, hoặc "Bắt đầu" khi chưa có con. */
export function FamilyFundRow({ user, family }: { user: string | null; family?: FamilyState }) {
  const [state] = useState(() => family ?? loadFamily(user));
  const kids = state.children;
  const total = kids.reduce((s, c) => s + totalBalance(c), 0);
  const attention = kids.filter((c) => childStatus(state, c).tone === "attention").length;
  return (
    <Link
      to="/family"
      className="flex items-center gap-3 rounded-[20px] border border-line bg-surface px-4 py-3 shadow-[0_1px_4px_rgba(43,33,38,0.03)] hover:border-control"
    >
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-coral-soft text-coral-text">
        <Icon name="family" size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-bold text-ink">
          Nhà Mình
          {kids.length === 0 && (
            <span className="rounded-full bg-brand px-1.5 text-[10px] leading-4 font-semibold text-white">MỚI</span>
          )}
        </span>
        <span className="block truncate text-xs text-muted">
          {kids.length === 0
            ? "Cùng con dùng Quỹ: lì xì, học xa nhà, tiêu vặt"
            : attention > 0
              ? `${attention} việc cần ba mẹ`
              : `${kids.map((c) => c.name).join(", ")} đang giữ`}
        </span>
      </span>
      {kids.length === 0 ? (
        <span className="text-sm font-semibold text-brand-text">Bắt đầu</span>
      ) : (
        <Money amount={total} className="text-base font-bold text-ink" />
      )}
    </Link>
  );
}

const SEEN_KEY = (user: string | null) => `momchi:family-intro-seen:${user ?? "guest"}`;

/** Dải giới thiệu trên Tổng quan: chỉ hiện khi chưa có con và chưa bấm "Để sau". */
export function FamilyAnnouncement({ user, family }: { user: string | null; family?: FamilyState }) {
  const [state] = useState(() => family ?? loadFamily(user));
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(SEEN_KEY(user)) === "1";
    } catch {
      return false;
    }
  });
  if (hidden || state.children.length > 0) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(SEEN_KEY(user), "1");
    } catch {
      /* bỏ qua */
    }
  };
  return (
    <section
      aria-label="Tính năng mới: Nhà Mình"
      className="flex flex-col gap-3 rounded-card bg-coral-soft p-4 sm:flex-row sm:items-center sm:gap-4"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface text-coral-text">
        <Icon name="family" size={24} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="rounded-full bg-brand px-1.5 text-[10px] leading-4 font-semibold text-white">MỚI</span>
          Nhà Mình: cùng con dùng Quỹ
        </p>
        <p className="mt-0.5 text-sm text-muted">
          Lì xì có QR riêng, con học xa nhà thấy "hôm nay còn tiêu được bao nhiêu", con hơi kẹt thì tự chọn nhắn ba mẹ.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <Link to="/family" className="btn btn-secondary">
          Khám phá
          <Icon name="arrow-right" size={16} />
        </Link>
        <button type="button" onClick={dismiss} className="btn-text text-sm">
          Để sau
        </button>
      </div>
    </section>
  );
}
