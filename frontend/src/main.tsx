import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";

// Deep link `?as=<hồ sơ>&session=<id>`: chọn sẵn hồ sơ demo (+ phiên). Dùng cho link trong hướng dẫn
// giám khảo (vd. /rescue?as=sinhvien) và để chụp màn hình kiểm tra giao diện. Chỉ nhận 3 hồ sơ có sẵn (tài khoản thật phải đăng nhập).
{
  const q = new URLSearchParams(window.location.search);
  try {
    const as = q.get("as");
    const session = q.get("session");
    if (as && ["sinhvien", "vanphong", "freelancer"].includes(as)) localStorage.setItem("momchi:user", as);
    if (session && /^[A-Za-z0-9-]{1,64}$/.test(session)) localStorage.setItem("momchi:session", session);
  } catch {
    /* private mode */
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
