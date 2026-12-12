import { lazy, Suspense, useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import MobileShell from "./components/layout/MobileShell";
import { SkeletonCards } from "./components/ui/States";
import { getAuth, guardRedirect } from "./lib/auth";
import { getCurrentUser } from "./lib/format";
import { installTracking, trackScreen } from "./lib/track";
import Actions from "./pages/Actions";
import AiLab from "./pages/AiLab";
import Cash from "./pages/Cash";
import Chat from "./pages/Chat";
import ChildApp from "./pages/ChildApp";
import Family from "./pages/Family";
import FundDetail from "./pages/FundDetail";
import Funds from "./pages/Funds";
import Rules from "./pages/Rules";
import History from "./pages/History";
import Home from "./pages/Home";
import Insights from "./pages/Insights";
import Login from "./pages/Login";
import Me from "./pages/Me";
import MonthReview from "./pages/MonthReview";
import Pay from "./pages/Pay";
import Permissions from "./pages/Permissions";
import PlanPage from "./pages/Plan";
import ReceiptSplit from "./pages/ReceiptSplit";
import Rescue from "./pages/Rescue";
import Signup from "./pages/Signup";
import Transfer from "./pages/Transfer";
import Start from "./pages/Start";
import UiGallery from "./pages/UiGallery";

function RequireUser({ children }: { children: ReactNode }) {
  const to = guardRedirect(getCurrentUser(), getAuth());
  return to ? <Navigate to={to} replace /> : <>{children}</>;
}

/** /start: chỉ cho tài khoản thật đang đăng nhập. */
function RequireRealAccount({ children }: { children: ReactNode }) {
  const auth = getAuth();
  return auth?.account.kind === "real" ? <>{children}</> : <Navigate to="/" replace />;
}

// Màn Mô phỏng kéo theo Recharts (~350 kB): tải riêng khi cần.
const Simulate = lazy(() => import("./pages/Simulate"));
// Trang mã QR demo kéo theo bộ tạo mã QR: tải riêng, công khai.
const QrDemo = lazy(() => import("./pages/QrDemo"));

// Onboarding (spec onboarding-screens, design.md §7A).
const ONBOARDING: { path: string; title: string; element: ReactNode }[] = [
  { path: "/insights", title: "Momchi hiểu bạn", element: <Insights /> },
  { path: "/plan", title: "Kế hoạch Quỹ", element: <PlanPage /> },
  {
    path: "/simulate",
    title: "Mô phỏng 30 ngày",
    element: (
      <Suspense fallback={<SkeletonCards count={3} />}>
        <Simulate />
      </Suspense>
    ),
  },
];

// Tổng quan, Quỹ, Chi tiết Quỹ (spec home-funds, design.md §4, §7B, §7F, §7H).
const MAIN: { path: string; title: string; element: ReactNode }[] = [
  { path: "/home", title: "Tổng quan", element: <Home /> },
  { path: "/funds", title: "Quỹ", element: <Funds /> },
  { path: "/funds/:id", title: "Chi tiết Quỹ", element: <FundDetail /> },
  { path: "/rules", title: "Quy tắc", element: <Rules /> },
  { path: "/transfer", title: "Chuyển quỹ", element: <Transfer /> },
  { path: "/history", title: "Lịch sử giao dịch", element: <History /> },
  { path: "/month", title: "Nhìn lại tháng", element: <MonthReview /> },
];

// Cần tiền gấp, Hỏi Momchi, Lời dặn, Quyền của Momchi (spec rescue-chat-permissions, design.md §7D, §7E, §7G).
const ASSISTANT: { path: string; title: string; element: ReactNode }[] = [
  { path: "/pay", title: "Thanh toán", element: <Pay /> },
  { path: "/cash", title: "Tiền mặt", element: <Cash /> },
  { path: "/receipt-split", title: "Chia hóa đơn", element: <ReceiptSplit /> },
  { path: "/rescue", title: "Cần tiền gấp", element: <Rescue /> },
  { path: "/chat", title: "Hỏi Momchi", element: <Chat /> },
  { path: "/actions", title: "Việc cần duyệt", element: <Actions /> },
  { path: "/permissions", title: "Quyền của Momchi", element: <Permissions /> },
  { path: "/me", title: "Tôi", element: <Me /> },
  { path: "/family", title: "Nhà Mình", element: <Family /> },
];

/** Tracking: mỗi lần đổi màn ghi một `screen_view` (docs/tracking-plan.md). */
function ScreenTracker() {
  const { pathname } = useLocation();
  useEffect(() => installTracking(), []);
  useEffect(() => trackScreen(pathname), [pathname]);
  return null;
}

export default function App() {
  return (
    <>
    <ScreenTracker />
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      {/* Link mời Nhà Mình: giữ mã, đăng nhập rồi vào /family "Mình là con". */}
      <Route path="/con" element={<ChildApp />} />
      {/* Mã QR demo: mở trên laptop để quét bằng điện thoại, không cần đăng nhập. */}
      <Route
        path="/qr-demo"
        element={
          <Suspense fallback={<SkeletonCards count={3} />}>
            <QrDemo />
          </Suspense>
        }
      />
      <Route
        path="/start"
        element={
          <RequireRealAccount>
            <Start />
          </RequireRealAccount>
        }
      />
      {import.meta.env.DEV && <Route path="/ui" element={<UiGallery />} />}
      {import.meta.env.DEV && <Route path="/ai-lab" element={<AiLab />} />}
      {[...ONBOARDING, ...MAIN, ...ASSISTANT].map((s) => (
        <Route
          key={s.path}
          path={s.path}
          element={
            <RequireUser>
              <MobileShell title={s.title}>{s.element}</MobileShell>
            </RequireUser>
          }
        />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
