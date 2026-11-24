import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import MobileShell from "./components/MobileShell";
import Placeholder from "./components/Placeholder";
import { getCurrentUser } from "./lib/format";
import Login from "./pages/Login";

function RequireUser({ children }: { children: ReactNode }) {
  return getCurrentUser() ? <>{children}</> : <Navigate to="/" replace />;
}

// Màn hình theo design.md §10. Thay Placeholder bằng component thật trong src/pages/ khi làm spec.
const SCREENS: { path: string; title: string; spec: string; todo: string[] }[] = [
  // Onboarding
  {
    path: "/insights",
    title: "Momchi hiểu bạn",
    spec: "analyzer",
    todo: [
      "Thu nhập đều/biến động, khoản cố định & định kỳ",
      "Chi theo danh mục, khoản chi bất thường",
      "3–5 lời nhận xét kèm số liệu → nút 'Xem kế hoạch'",
    ],
  },
  {
    path: "/plan",
    title: "Kế hoạch Quỹ",
    spec: "planner",
    todo: ["3–6 thẻ Quỹ + quy tắc dạng câu", "'Vì sao?' từng Quỹ", "Sửa / xóa / giữ → Mô phỏng"],
  },
  {
    path: "/simulate",
    title: "Mô phỏng 30 ngày",
    spec: "rule-engine",
    todo: ["Biểu đồ số dư từng Quỹ theo ngày", "So với cách chi hiện tại", "Chọn mức tự động → Duyệt"],
  },
  // Tabs
  {
    path: "/home",
    title: "Tổng quan",
    spec: "frontend-core",
    todo: ["Tổng tiền + 'an tâm đến ngày …'", "Lời dặn của Momchi", "Lưới Quỹ", "Nhật ký vun vén"],
  },
  {
    path: "/funds",
    title: "Quỹ của bạn",
    spec: "frontend-core",
    todo: ["Danh sách Quỹ MoMo + trạng thái màu", "Chi tiết: quy tắc, lịch sử, khoản ứng đang mở"],
  },
  {
    path: "/rescue",
    title: "Cần tiền gấp",
    spec: "rescue",
    todo: [
      "Nhập số tiền + lý do, cần hay muốn",
      "Lớp 1: ứng nội bộ + lịch hoàn trả",
      "Lớp 2 (D-3): Quỹ nhóm tạm, nhắc nợ, tằn tiện",
    ],
  },
  {
    path: "/chat",
    title: "Hỏi Momchi",
    spec: "chat-agent",
    todo: ["Chat tiếng Việt + thẻ đề xuất ngay trong chat", "Hỏi xác nhận routing (VD GrabMart)"],
  },
  {
    path: "/actions",
    title: "Lời dặn của Momchi",
    spec: "chat-agent",
    todo: ["Đề xuất chờ duyệt: làm gì · vì sao · nếu không làm thì sao", "Duyệt / Sửa / Bỏ qua"],
  },
  {
    path: "/permissions",
    title: "Quyền của Momchi",
    spec: "autonomy",
    todo: ["Mức tự động theo từng loại việc", "Quỹ khóa, hạn mức, Tạm dừng", "Nhật ký + hoàn tác"],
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
