import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { api } from "../../lib/api";
import { getCurrentUser } from "../../lib/format";
import { useUserState } from "../../lib/userState";
import type { Persona } from "../../lib/types";
import DemoBar from "./DemoBar";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import MomchiMark from "../ui/MomchiMark";
import { PauseNotice } from "./PauseButton";

/* App shell (spec §4), style "pastel-consumer", shell "open plane".
 * ≥1024px: a 240px labelled sidebar on the page ground (no border, no tint) + a fluid canvas
 *   (padding 32, content ≤ 1120). Sidebar: mark + name, profile, nav on a 36px pitch with a
 *   neutral active pill, the one primary action "Cần tiền gấp", and the "Bản demo" group at the foot.
 * <1024px: a 56px top bar (mark + name, Lời dặn, "more" sheet) and a bottom nav of five with the
 *   rescue action raised in the middle. The screen title is the canvas's one h1 at every width. */

const NAV: { to: string; label: string; icon: IconName; count?: "proposals" }[] = [
  { to: "/home", label: "Tổng quan", icon: "house" },
  { to: "/funds", label: "Quỹ", icon: "funds" },
  { to: "/actions", label: "Lời dặn", icon: "inbox", count: "proposals" },
  { to: "/chat", label: "Hỏi Momchi", icon: "chat" },
  { to: "/permissions", label: "Quyền của Momchi", icon: "permissions" },
];

let personasCache: Promise<Persona[]> | null = null;
function usePersona(id: string | null): Persona | null {
  const [p, setP] = useState<Persona | null>(null);
  useEffect(() => {
    if (!id) return;
    personasCache ??= api.personas().catch(() => {
      personasCache = null;
      return [];
    });
    let alive = true;
    personasCache.then((list) => alive && setP(list.find((x) => x.id === id) ?? null));
    return () => {
      alive = false;
    };
  }, [id]);
  return p;
}

/** Pending Lời dặn, refreshed on every navigation and whenever the user state changes. */
function usePendingCount(user: string | null): number {
  const { pathname } = useLocation();
  const { state } = useUserState(user);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    api
      .proposals(user)
      .then((ps) => alive && setN(ps.filter((p) => p.status === "pending").length))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user, pathname, state]);
  return n;
}

function ProfileRow({ persona }: { persona: Persona | null }) {
  const name = persona?.name ?? "…";
  const initial = name.trim().charAt(0) || "?";
  return (
    <Link
      to="/"
      className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-active"
      aria-label={`Hồ sơ: ${name}. Đổi hồ sơ`}
    >
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-active text-sm font-semibold text-ink"
      >
        {initial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{name}</span>
        <span className="block text-xs text-muted">Đổi hồ sơ</span>
      </span>
      <Icon name="chevron-right" size={16} className="text-muted" />
    </Link>
  );
}

function Sidebar({ persona, pending }: { persona: Persona | null; pending: number }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[240px] shrink-0 flex-col gap-6 overflow-y-auto px-4 py-6 lg:flex">
      <Link to="/home" className="flex items-center gap-2.5 px-2" aria-label="Momchi, về Tổng quan">
        <MomchiMark size={28} />
        <span className="text-base font-semibold text-ink">Momchi</span>
      </Link>

      <ProfileRow persona={persona} />

      <nav aria-label="Điều hướng chính" className="flex flex-col gap-0.5">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              `flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-sm ${
                isActive ? "bg-active font-medium text-ink" : "text-muted hover:bg-raised hover:text-ink"
              }`
            }
          >
            <Icon name={n.icon} size={16} />
            <span className="flex-1">{n.label}</span>
            {n.count && pending > 0 && (
              <span className="tabular rounded-full bg-coral-soft px-2 text-xs font-semibold leading-5 text-coral-text">
                {pending}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <NavLink to="/rescue" className="btn btn-primary w-full">
        <Icon name="lifebuoy" size={18} />
        Cần tiền gấp
      </NavLink>

      <div className="mt-auto flex flex-col gap-4">
        <DemoBar />
        <p className="px-1 text-xs text-muted">Bản mô phỏng, không phải sản phẩm chính thức của MoMo.</p>
      </div>
    </aside>
  );
}

function MoreSheet({ persona, onClose }: { persona: Persona | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Bản demo và hồ sơ">
      <button type="button" aria-label="Đóng" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col gap-4 overflow-y-auto rounded-t-[20px] bg-surface p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.12)] outline-none"
      >
        <div className="flex items-center justify-between">
          <p className="text-base font-semibold text-ink">Hồ sơ và bản demo</p>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-full hover:bg-raised"
            aria-label="Đóng"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <ProfileRow persona={persona} />
        <DemoBar onDone={onClose} />
        <p className="text-xs text-muted">Bản mô phỏng, không phải sản phẩm chính thức của MoMo.</p>
      </div>
    </div>
  );
}

function BottomNav() {
  const item = (to: string, label: string, icon: IconName) => (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex min-h-14 flex-col items-center justify-center gap-1 text-xs ${
          isActive ? "font-semibold text-ink" : "text-muted"
        }`
      }
    >
      <Icon name={icon} size={20} />
      {label}
    </NavLink>
  );
  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-end border-t border-line bg-surface px-3 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {item("/home", "Tổng quan", "house")}
      {item("/funds", "Quỹ", "funds")}
      <NavLink
        to="/rescue"
        aria-label="Cần tiền gấp"
        className="-mt-4 flex flex-col items-center gap-1 pb-2 text-xs font-semibold whitespace-nowrap text-brand-text"
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-brand text-white">
          <Icon name="lifebuoy" size={22} />
        </span>
        Tiền gấp
      </NavLink>
      {item("/chat", "Hỏi Momchi", "chat")}
      {item("/permissions", "Quyền", "permissions")}
    </nav>
  );
}

/** The app frame. `title` becomes the screen's one h1. */
export default function MobileShell({ title, children }: { title: string; children: ReactNode }) {
  const user = getCurrentUser();
  const persona = usePersona(user);
  const pending = usePendingCount(user);
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMore(false), [pathname]);

  return (
    <div className="flex min-h-dvh bg-ground">
      <Sidebar persona={persona} pending={pending} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* phone / tablet top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-line bg-ground px-4 lg:hidden">
          <Link to="/home" className="flex flex-1 items-center gap-2" aria-label="Momchi, về Tổng quan">
            <MomchiMark size={24} />
            <span className="text-base font-semibold text-ink">Momchi</span>
          </Link>
          <Link
            to="/actions"
            className="relative flex size-11 items-center justify-center rounded-full hover:bg-raised"
            aria-label={pending > 0 ? `Lời dặn, ${pending} đang chờ` : "Lời dặn"}
          >
            <Icon name="inbox" size={20} />
            {pending > 0 && (
              <span className="tabular absolute top-1 right-0.5 rounded-full bg-brand px-1.5 text-[11px] font-semibold leading-4 text-white">
                {pending}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMore(true)}
            className="flex size-11 items-center justify-center rounded-full hover:bg-raised"
            aria-label="Hồ sơ và bản demo"
            aria-expanded={more}
          >
            <Icon name="more" size={20} />
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-[1184px] flex-1 flex-col gap-5 px-4 pt-5 pb-28 lg:px-8 lg:pt-8 lg:pb-12">
          <h1 className="text-xl font-semibold text-ink lg:text-2xl">{title}</h1>
          <PauseNotice />
          {children}
        </main>
      </div>

      <BottomNav />
      {more && <MoreSheet persona={persona} onClose={() => setMore(false)} />}
    </div>
  );
}
