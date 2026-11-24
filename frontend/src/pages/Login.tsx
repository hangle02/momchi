import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { setCurrentUser } from "../lib/format";
import type { Persona } from "../lib/types";

/** Chọn persona demo — giám khảo dùng các tài khoản này, không cần đăng ký. */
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
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col gap-4 bg-white px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold text-brand">Quỹ Autopilot</h1>
        <p className="mt-1 text-sm text-muted">
          Trợ lý AI đọc lịch sử chi tiêu, đề xuất cách chia tiền vào các Quỹ và tự chạy quy tắc
          cho bạn.
        </p>
      </div>
      <h2 className="text-sm font-semibold">Chọn một hồ sơ để trải nghiệm</h2>
      {error && <p className="text-sm text-red-600">Không kết nối được API: {error}</p>}
      {personas.map((p) => (
        <button
          key={p.id}
          onClick={() => choose(p.id)}
          className="rounded-xl border p-4 text-left transition hover:border-brand hover:bg-brand-soft/40"
        >
          <p className="font-medium">{p.name}</p>
          <p className="text-sm text-muted">{p.bio}</p>
        </button>
      ))}
    </div>
  );
}
