import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { setCurrentUser } from "../lib/format";
import type { Persona } from "../lib/types";

/** Chọn hồ sơ demo — giám khảo dùng các hồ sơ này, không cần đăng ký. Bắt đầu onboarding. */
export default function Login() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.personas().then(setPersonas).catch((e: Error) => setError(e.message));
  }, []);

  const choose = (id: string) => {
    setCurrentUser(id);
    navigate("/insights");
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col gap-4 bg-white px-4 py-8 dark:bg-blush-100">
      <div>
        <h1 className="text-3xl font-bold text-brand">Momchi</h1>
        <p className="mt-1 font-semibold">Chi tiêu thông minh như mẹ</p>
        <p className="text-sm text-muted">Vẫn thoải mái sống, vẫn dư dả tương lai.</p>
        <p className="mt-3 text-sm">
          Momchi đọc lịch sử thanh toán của bạn, đề xuất cách chia tiền vào các Quỹ MoMo, gắn cho
          mỗi Quỹ một quy tắc dễ hiểu và đỡ bạn khi cần tiền gấp. Bạn đặt luật chơi, Momchi giữ
          luật giúp bạn.
        </p>
      </div>
      <h2 className="text-sm font-semibold">Chọn một hồ sơ để trải nghiệm</h2>
      {error && <p className="text-sm text-coral-text">Không kết nối được máy chủ: {error}</p>}
      {personas.map((p) => (
        <button
          key={p.id}
          onClick={() => choose(p.id)}
          className="min-h-11 rounded-xl border border-blush-100 p-4 text-left transition hover:border-brand hover:bg-blush-50"
        >
          <p className="font-medium">{p.name}</p>
          <p className="text-sm text-muted">{p.bio}</p>
        </button>
      ))}
      <p className="mt-auto text-center text-[11px] text-muted">
        Bản mô phỏng — không phải sản phẩm chính thức của MoMo. Dữ liệu giao dịch là giả lập.
      </p>
    </div>
  );
}
