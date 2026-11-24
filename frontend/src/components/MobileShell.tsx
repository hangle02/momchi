import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

const TABS = [
  { to: "/insights", label: "Hiểu bạn", icon: "📊" },
  { to: "/plan", label: "Kế hoạch", icon: "🧭" },
  { to: "/funds", label: "Quỹ", icon: "👛" },
  { to: "/chat", label: "Trợ lý", icon: "💬" },
  { to: "/actions", label: "Duyệt", icon: "✅" },
];

/** Khung giống màn hình điện thoại; trên desktop căn giữa, rộng tối đa 430px. */
export default function MobileShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col bg-white shadow-sm">
      <header className="sticky top-0 z-10 bg-brand px-4 py-3 text-white">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-xs opacity-80">Bản mô phỏng — không phải sản phẩm chính thức của MoMo</p>
      </header>
      <main className="flex-1 px-4 py-4">{children}</main>
      <nav className="sticky bottom-0 grid grid-cols-5 border-t bg-white text-xs">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 ${isActive ? "text-brand font-semibold" : "text-muted"}`
            }
          >
            <span className="text-lg">{t.icon}</span>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
