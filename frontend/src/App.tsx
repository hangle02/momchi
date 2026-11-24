import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import MobileShell from "./components/MobileShell";
import Placeholder from "./components/Placeholder";
import { getCurrentUser } from "./lib/format";
import Login from "./pages/Login";

function RequireUser({ children }: { children: ReactNode }) {
  return getCurrentUser() ? <>{children}</> : <Navigate to="/" replace />;
}

// Mỗi màn hình dưới đây là một Placeholder; thay bằng component thật trong src/pages/ khi làm spec.
const SCREENS: { path: string; title: string; spec: string; todo: string[] }[] = [
  {
    path: "/insights",
    title: "AI hiểu bạn",
    spec: "analyzer",
    todo: ["Thu nhập (đều/biến động)", "Khoản cố định & định kỳ", "Top danh mục", "3–5 insight bằng lời"],
  },
  {
    path: "/plan",
    title: "Kế hoạch Quỹ",
    spec: "planner",
    todo: ["Bộ 3–6 Quỹ + quy tắc", "Giải thích 'vì sao' từng Quỹ", "Sửa / chấp nhận kế hoạch"],
  },
  {
    path: "/simulate",
    title: "Mô phỏng 30 ngày",
    spec: "rule-engine",
    todo: ["Biểu đồ số dư từng Quỹ theo ngày", "So sánh với cách chi hiện tại"],
  },
  {
    path: "/funds",
    title: "Quỹ của tôi",
    spec: "frontend-core",
    todo: ["Danh sách Quỹ + số dư", "Quy tắc đang bật trên từng Quỹ"],
  },
  {
    path: "/chat",
    title: "Trợ lý Quỹ",
    spec: "chat-agent",
    todo: ["Chat tiếng Việt", "Tool use sinh đề xuất", "Ví dụ: 'tháng sau đi Đà Lạt 3tr'"],
  },
  {
    path: "/actions",
    title: "Action Center",
    spec: "chat-agent",
    todo: ["Danh sách đề xuất của AI", "Duyệt / từ chối — chỉ áp dụng khi user duyệt"],
  },
];

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      {SCREENS.map((s) => (
        <Route
          key={s.path}
          path={s.path}
          element={
            <RequireUser>
              <MobileShell title={s.title}>
                <Placeholder spec={s.spec} todo={s.todo} />
              </MobileShell>
            </RequireUser>
          }
        />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
