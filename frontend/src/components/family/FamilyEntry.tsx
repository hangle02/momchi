import { useState } from "react";
import { Link } from "react-router-dom";
import { childStatus, totalBalance } from "../../lib/family";
import type { FamilyState } from "../../lib/family";
import { loadFamily, loadFamilyMeta } from "../../lib/familyStore";
import { dismiss, isDismissed } from "../../lib/homeDismiss";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { Avatar } from "./parts";

/* Lối vào Nhà Mình ở các màn chính: một dòng trong trang Quỹ (cạnh Ví MoMo, Tiền mặt)
 * và một dải giới thiệu "Mới" trên Tổng quan cho người chưa dùng. */

export const familyRowKey = (user: string | null) => `momchi:family-row-hidden:${user ?? "guest"}`;

/** Lối vào Nhà Mình trong trang Quỹ. Chưa có con: một dòng gọn như "Quy tắc tự động", có nút ẩn
 *  (người không cần thì tắt được; vẫn vào được từ nút "Nhà Mình" ở Tổng quan). Đã có con: thẻ
 *  "Quỹ Nhà Mình" cùng cỡ thẻ Quỹ, hiện tổng tiền các con đang giữ và ảnh đại diện từng con. */
export function FamilyFundRow({ user, family }: { user: string | null; family?: FamilyState }) {
  const [state] = useState(() => family ?? loadFamily(user));
  const [meta] = useState(() => (family ? null : loadFamilyMeta(user)));
  const [hidden, setHidden] = useState(() => isDismissed(familyRowKey(user)));
  // Ở vai con: chỉ thấy tiền của mình.
  const kids = meta?.role === "child" ? state.children.filter((c) => c.id === meta.child_id) : state.children;
  if (kids.length === 0 && meta?.role !== "child") {
    if (hidden) return null;
    return (
      <div className="flex items-center gap-1 rounded-[16px] border border-line bg-surface py-1 pr-1 pl-3.5 shadow-[0_1px_4px_rgba(43,33,38,0.03)]">
        <Link to="/family" className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/10 text-brand-text">
            <Icon name="family" size={16} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-bold text-ink">Quỹ Nhà Mình</span>
            <span className="truncate text-xs text-muted">Cùng con dùng Quỹ, lì xì</span>
          </span>
          <span className="ml-auto shrink-0 text-sm font-semibold text-brand-text">Thêm con</span>
        </Link>
        <button
          type="button"
          aria-label="Ẩn Quỹ Nhà Mình khỏi trang Quỹ"
          onClick={() => {
            dismiss(familyRowKey(user));
            setHidden(true);
          }}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-raised hover:text-ink"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    );
  }
  const total = kids.reduce((s, c) => s + totalBalance(c), 0);
  const attention =
    meta?.role === "child" ? 0 : kids.filter((c) => childStatus(state, c).tone === "attention").length;
  return (
    <Link
      to="/family"
      aria-label="Quỹ Nhà Mình"
      className="relative flex min-h-[132px] flex-col justify-between overflow-hidden rounded-[20px] border border-[#f6c6dc] bg-gradient-to-br from-[#ffd9e8] via-[#ffeaf2] to-[#fff6f9] p-4 text-[#8c1d43] shadow-[0_2px_10px_rgba(216,45,139,0.10)] transition-transform duration-150 hover:-translate-y-0.5"
    >
      <FamilyArt className="pointer-events-none absolute right-0 bottom-0 h-[120px] w-auto" />
      <div className="relative z-10 flex flex-col gap-1 pr-24">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-base font-bold tracking-tight">Quỹ Nhà Mình</span>
          {kids.length === 0 ? (
            <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] leading-4 font-semibold text-white">MỚI</span>
          ) : attention > 0 ? (
            <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-semibold text-coral-text">
              {attention} cần ba mẹ
            </span>
          ) : null}
        </span>
        <span className="text-xs font-medium opacity-85">
          {meta?.role === "child"
            ? `Nhà của ${meta.owner_name}`
            : kids.length === 0
              ? "Cùng con dùng Quỹ: lì xì, học xa nhà, tiêu vặt"
              : "Tiền các con đang giữ"}
        </span>
      </div>
      <div className="relative z-10 mt-5 flex items-end justify-between gap-2 pr-24">
        {kids.length === 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand px-3.5 py-1.5 text-sm font-semibold text-white">
            Thêm con
            <Icon name="arrow-right" size={14} />
          </span>
        ) : (
          <div className="flex flex-col gap-2">
            <Money amount={total} className="text-xl font-bold" />
            <span className="flex -space-x-2">
              {kids.slice(0, 4).map((c, i) => (
                <span key={c.id} className="rounded-full ring-2 ring-[#ffeaf2]">
                  <Avatar name={c.name} index={i} size={28} />
                </span>
              ))}
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}

/** Hình minh họa: mái nhà có trái tim, bao lì xì và đồng xu. Vẽ nét, không có người. */
function FamilyArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 150" className={className} aria-hidden fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="132" cy="92" r="66" fill="#ffc9de" opacity="0.55" />
      <path d="M160 18l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#fff" stroke="#d82d8b" strokeWidth="2" />
      <rect x="88" y="70" width="88" height="80" rx="6" fill="#fff" stroke="#b3206f" strokeWidth="4" />
      <path d="M76 78l56-46 56 46" stroke="#b3206f" strokeWidth="6" />
      <path
        d="M132 124s-20-12-20-26a10 10 0 0 1 20-3 10 10 0 0 1 20 3c0 14-20 26-20 26z"
        fill="#d82d8b"
        stroke="#b3206f"
        strokeWidth="2"
      />
      <rect x="34" y="104" width="40" height="46" rx="5" fill="#e0457b" stroke="#b3206f" strokeWidth="3" />
      <path d="M34 116l20 12 20-12" stroke="#ffd36b" strokeWidth="3" />
      <circle cx="54" cy="128" r="5" fill="#ffd36b" />
      <circle cx="22" cy="138" r="8" fill="#ffd36b" stroke="#c98a12" strokeWidth="2" />
      <circle cx="80" cy="96" r="6" fill="#ffd36b" stroke="#c98a12" strokeWidth="2" />
    </svg>
  );
}

const SEEN_KEY = (user: string | null) => `momchi:family-intro-seen:${user ?? "guest"}`;

/** Dải giới thiệu trên Tổng quan: chỉ hiện khi chưa có con và chưa bấm "Để sau". */
export function FamilyAnnouncement({ user, family }: { user: string | null; family?: FamilyState }) {
  const [state] = useState(() => family ?? loadFamily(user));
  const [joined] = useState(() => !family && (loadFamilyMeta(user)?.role ?? "owner") !== "owner");
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(SEEN_KEY(user)) === "1";
    } catch {
      return false;
    }
  });
  if (hidden || joined || state.children.length > 0) return null;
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
