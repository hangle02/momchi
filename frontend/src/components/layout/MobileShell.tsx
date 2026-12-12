import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { REAL_DISCLAIMER, getAuth, isRealUser, onSignOut, signOut, updateAccount } from "../../lib/auth";
import { getCurrentUser, setCurrentUser } from "../../lib/format";
import { useBottomNavHidden } from "../../lib/shell";
import { resetUserStateCache, useUserState } from "../../lib/userState";
import type { AccountView, Persona } from "../../lib/types";
import ChatBubble from "../chat/ChatBubble";
import AccountBar from "./AccountBar";
import DemoBar from "./DemoBar";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import MomchiMark from "../ui/MomchiMark";
import { PauseNotice } from "./PauseButton";

/* App shell (spec §4), style "pastel-consumer", shell "open plane".
 * ≥1024px: a 240px labelled sidebar on the page ground (no border, no tint) + a fluid canvas
 *   (padding 32, content ≤ 1120). Sidebar: mark + name, profile, nav on a 36px pitch with a
 *   neutral active pill (two groups: "Quản lý" / "Trợ lý & hỗ trợ"), the one primary action "Cần tiền gấp", and the "Bản demo" group at the foot.
 * <1024px: a 56px top bar (mark + name, Lời dặn, "more" sheet) and a bottom nav of five with the
 *   rescue action raised in the middle. The screen title is the canvas's one h1 at every width. */

type NavItem = { to: string; label: string; icon: IconName; count?: "proposals" };

/** Sidebar chia hai nhóm: xem tiền của mình / nhờ Momchi và các việc cần hỗ trợ. */
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Quản lý",
    items: [
      { to: "/home", label: "Tổng quan", icon: "house" },
      { to: "/funds", label: "Quỹ", icon: "funds" },
      { to: "/rules", label: "Quy tắc", icon: "sliders" },
      { to: "/history", label: "Lịch sử", icon: "list" },
    ],
  },
  {
    label: "Trợ lý & hỗ trợ",
    items: [
      { to: "/chat", label: "Hỏi Momchi", icon: "chat" },
      { to: "/rescue", label: "Cần tiền gấp", icon: "siren" },
      { to: "/actions", label: "Cần duyệt", icon: "inbox", count: "proposals" },
      { to: "/family", label: "Nhà Mình", icon: "family" },
    ],
  },
];

let personasCache: Promise<Persona[]> | null = null;
/** Lần tải trang này đã hỏi `/auth/me` chưa (kiểm tra token còn hạn, lấy has_profile mới). */
let accountChecked = false;
onSignOut(() => {
  personasCache = null;
  accountChecked = false;
});

export function usePersona(id: string | null): Persona | null {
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

/** Tài khoản thật: hỏi `/auth/me` một lần mỗi lần tải trang. 401 thì api.ts tự đưa về trang
 *  đăng nhập; chưa có hồ sơ thì sang `/start`. */
function useAccountCheck(account: AccountView | null) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!account || accountChecked) return;
    accountChecked = true;
    api.me().then(
      (me) => {
        updateAccount(me);
        if (me.kind === "real" && !me.has_profile) navigate("/start", { replace: true });
      },
      () => {
        accountChecked = false;
      },
    );
  }, [account, navigate]);
}

/** Ai đang dùng: tài khoản thật (`acct:`), tài khoản demo, hay khách chọn hồ sơ mẫu. */
export interface Who {
  user: string | null;
  /** Tài khoản thật đang đăng nhập đúng id `user`. */
  real: AccountView | null;
  /** Đăng nhập tài khoản demo (demo_an…). */
  demo: AccountView | null;
}

export function useWho(): Who {
  const user = getCurrentUser();
  const account = getAuth()?.account ?? null;
  const real = account && account.kind === "real" && isRealUser(user) ? account : null;
  const demo = account && account.kind === "demo" ? account : null;
  return { user, real, demo };
}

/** Pending Lời dặn, refreshed on every navigation and whenever the user state changes. */
export function usePendingCount(user: string | null): number {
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

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-active text-sm font-semibold text-ink"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Hàng tài khoản (docs/accounts-spec.md §3.2). Tài khoản thật: tên gọi + @username + Đăng xuất.
 *  Khách / demo: tên hồ sơ + "Đổi hồ sơ" + "Tạo tài khoản". */
export function ProfileRow({ who, persona }: { who: Who; persona: Persona | null }) {
  const navigate = useNavigate();
  if (who.real) {
    const name = who.real.display_name || who.real.username;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex min-h-11 items-center gap-3 px-2 py-1.5">
          <Avatar name={name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">{name}</span>
            <span className="block truncate text-xs text-muted">@{who.real.username}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="btn-text inline-flex min-h-11 items-center gap-2 self-start px-2 text-sm"
        >
          Đăng xuất
        </button>
      </div>
    );
  }
  const name = persona?.name ?? "…";
  const change = () => {
    // Tài khoản demo: đổi hồ sơ là đăng xuất. Khách: chỉ bỏ hồ sơ đang chọn.
    if (who.demo) {
      void signOut();
      return;
    }
    setCurrentUser(null);
    resetUserStateCache();
    navigate("/");
  };
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={change}
        className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-active"
        aria-label={`Hồ sơ: ${name}. Đổi hồ sơ`}
      >
        <Avatar name={name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">{name}</span>
          <span className="block truncate text-xs text-muted">
            {who.demo ? `Tài khoản demo @${who.demo.username} · Đổi hồ sơ` : "Đổi hồ sơ"}
          </span>
        </span>
        <Icon name="chevron-right" size={16} className="text-muted" />
      </button>
      <Link
        to="/signup"
        className="px-2 text-xs font-medium text-brand-text hover:underline"
      >
        Tạo tài khoản mới
      </Link>
    </div>
  );
}

const DEMO_NOTE = "Bản mô phỏng, không phải sản phẩm chính thức của MoMo.";

/** Chân sidebar / sheet: "Bản demo" cho khách và demo, "Sổ của bạn" cho tài khoản thật. */
export function ShellFoot({ who, onDone }: { who: Who; onDone?: () => void }) {
  return (
    <>
      {who.real ? <AccountBar onDone={onDone} /> : <DemoBar onDone={onDone} />}
      <p className="px-1 text-xs text-muted">{who.real ? REAL_DISCLAIMER : DEMO_NOTE}</p>
    </>
  );
}

function Sidebar({ who, persona, pending }: { who: Who; persona: Persona | null; pending: number }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[240px] shrink-0 flex-col gap-6 overflow-y-auto px-4 py-6 lg:flex">
      <Link to="/home" className="flex items-center gap-2.5 px-2" aria-label="Momchi, về Tổng quan">
        <MomchiMark size={28} />
        <span className="text-base font-semibold text-ink">Momchi</span>
      </Link>

      <MeLink who={who} persona={persona} />

      <nav aria-label="Điều hướng chính" className="flex flex-col gap-4">
        {NAV_GROUPS.map((g, i) => (
          <div
            key={g.label}
            role="group"
            aria-label={g.label}
            className={`flex flex-col gap-0.5 ${i > 0 ? "border-t border-rule pt-3" : ""}`}
          >
            <p className="px-3 pb-1 text-xs font-medium text-muted">{g.label}</p>
            {g.items.map((n) => (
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
          </div>
        ))}
      </nav>

      <NavLink to="/pay" className="btn btn-primary w-full">
        <Icon name="qr" size={18} />
        Thanh toán
      </NavLink>

      <p className="mt-auto px-1 text-xs text-muted">{who.real ? REAL_DISCLAIMER : DEMO_NOTE}</p>
    </aside>
  );
}

/** Đầu sidebar: người đang dùng = tab "Tôi" (hồ sơ, cài đặt AI, tài khoản / bản demo). */
function MeLink({ who, persona }: { who: Who; persona: Persona | null }) {
  // Hồ sơ mẫu "An — nhân viên văn phòng": chỉ hiện tên gọi "An".
  const full = who.real ? who.real.display_name || who.real.username : (persona?.name ?? "…");
  const name = full.split(" — ")[0].trim() || full;
  const sub = who.real
    ? `@${who.real.username}`
    : who.demo
      ? `Tài khoản demo @${who.demo.username}`
      : "Hồ sơ dùng thử";
  return (
    <NavLink
      to="/me"
      aria-label={`${name}: hồ sơ và cài đặt`}
      className={({ isActive }) =>
        `flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 ${
          isActive ? "bg-active" : "hover:bg-raised"
        }`
      }
    >
      <Avatar name={name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{name}</span>
        <span className="block truncate text-xs text-muted">{sub}</span>
      </span>
      <Icon name="chevron-right" size={16} className="text-muted" />
    </NavLink>
  );
}

function MoreSheet({ who, persona, onClose }: { who: Who; persona: Persona | null; onClose: () => void }) {
  const title = who.real ? "Tài khoản" : "Hồ sơ và bản demo";
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Đóng" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col gap-4 overflow-y-auto rounded-t-[20px] bg-surface p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.12)] outline-none"
      >
        <div className="flex items-center justify-between">
          <p className="text-base font-semibold text-ink">{title}</p>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-full hover:bg-raised"
            aria-label="Đóng"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <ProfileRow who={who} persona={persona} />
        <ShellFoot who={who} onDone={onClose} />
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
        to="/pay"
        aria-label="Thanh toán"
        className="-mt-4 flex flex-col items-center gap-1 pb-2 text-xs font-semibold whitespace-nowrap text-brand-text"
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-brand text-white shadow-[0_4px_12px_rgba(216,45,139,0.3)]">
          <Icon name="qr" size={22} />
        </span>
        Thanh toán
      </NavLink>
      {item("/chat", "Hỏi Momchi", "chat")}
      {item("/me", "Tôi", "user")}
    </nav>
  );
}

/** The app frame. `title` becomes the screen's one h1. */
export default function MobileShell({ title, children }: { title: string; children: ReactNode }) {
  const who = useWho();
  const user = who.user;
  const persona = usePersona(who.real ? null : user);
  useAccountCheck(who.real);
  const pending = usePendingCount(user);
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMore(false), [pathname]);
  const onboarding = useBottomNavHidden();

  return (
    <div className="flex min-h-dvh bg-ground">
      <Sidebar who={who} persona={persona} pending={pending} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* phone / tablet top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-line bg-ground/95 px-4 backdrop-blur-sm lg:hidden">
          <Link to="/home" className="shrink-0" aria-label="Momchi, về Tổng quan">
            <MomchiMark size={26} />
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-base font-bold text-ink">{title}</h1>
          <Link
            to="/actions"
            className="relative flex size-10 items-center justify-center rounded-full hover:bg-raised"
            aria-label={pending > 0 ? `Cần duyệt, ${pending} việc đang chờ` : "Cần duyệt"}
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
            className="flex size-10 items-center justify-center rounded-full hover:bg-raised"
            aria-label={who.real ? "Tài khoản" : "Hồ sơ và bản demo"}
            aria-expanded={more}
          >
            <Icon name="more" size={20} />
          </button>
        </header>

        <main
          className={`mx-auto flex w-full max-w-[1184px] flex-1 flex-col gap-4 px-4 pt-3 lg:gap-5 lg:px-8 lg:pt-8 lg:pb-12 ${
            onboarding ? "pb-4" : "pb-28"
          }`}
        >
          <h1 className="hidden text-2xl font-semibold text-ink lg:block">{title}</h1>
          <PauseNotice />
          {children}
        </main>
      </div>

      {!onboarding && <BottomNav />}
      <ChatBubble />
      {more && <MoreSheet who={who} persona={persona} onClose={() => setMore(false)} />}
    </div>
  );
}
