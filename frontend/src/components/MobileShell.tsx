import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

const LEFT = [
  { to: "/home", label: "Tổng quan", icon: "🏡" },
  { to: "/funds", label: "Quỹ", icon: "👛" },
];
const RIGHT = [
  { to: "/chat", label: "Hỏi Momchi", icon: "💬" },
  { to: "/permissions", label: "Quyền", icon: "🛡️" },
];

function Tab({ to, label, icon }: { to: string; label: string; icon: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex min-h-11 flex-col items-center justify-center gap-0.5 py-2 ${
          isActive ? "font-semibold text-brand" : "text-muted"
        }`
      }
    >
      <span className="text-lg" aria-hidden>
        {icon}
      </span>
      {label}
    </NavLink>
  );
}

/** Khung điện thoại (design.md §4): header + nội dung + bottom nav có FAB "Cần tiền gấp". */
export default function MobileShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col bg-white shadow-sm dark:bg-blush-100">
      <header className="sticky top-0 z-10 bg-blush-100 px-4 py-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-brand">Momchi · Chi tiêu thông minh như mẹ</p>
            <h1 className="text-lg font-semibold">{title}</h1>
          </div>
          {/* TODO(spec: autonomy): nút Tạm dừng Momchi */}
        </div>
      </header>
      <main className="flex-1 px-4 py-4">{children}</main>
      <p className="px-4 pb-2 text-center text-[11px] text-muted">
        Bản mô phỏng — không phải sản phẩm chính thức của MoMo
      </p>
      <nav className="sticky bottom-0 grid grid-cols-5 items-end border-t border-blush-100 bg-white text-xs dark:bg-blush-100">
        {LEFT.map((t) => (
          <Tab key={t.to} {...t} />
        ))}
        <NavLink
          to="/rescue"
          aria-label="Cần tiền gấp"
          className="-mt-5 flex flex-col items-center gap-1 pb-2"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-brand text-2xl text-white shadow-lg">
            🆘
          </span>
          <span className="font-semibold text-brand">Cần tiền gấp</span>
        </NavLink>
        {RIGHT.map((t) => (
          <Tab key={t.to} {...t} />
        ))}
      </nav>
    </div>
  );
}
