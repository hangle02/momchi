import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import { Skeleton } from "../components/ui/States";
import { api } from "../lib/api";
import { setCurrentUser } from "../lib/format";
import { clearDraft } from "../lib/planDraft";
import type { Persona } from "../lib/types";

/** Mỗi người một sắc (cách nhau ≥ 60°): nền nhạt, chữ là sắc đậm của chính nó. */
const PEOPLE_TINTS = [
  { bg: "#dcebff", ink: "#0b4a8f", bgDark: "#14263b" },
  { bg: "#ffe8d6", ink: "#8a3c06", bgDark: "#33200f" },
  { bg: "#e2f4dc", ink: "#2f5d14", bgDark: "#18281a" },
];

/** Nên thử gì trước với từng hồ sơ (bản demo). */
const TRY_FIRST: Record<string, string> = {
  vanphong: "Duyệt kế hoạch Quỹ, rồi thử thanh toán đi chợ cuối tuần xem Momchi trừ đúng Quỹ.",
  sinhvien: "Cuối tháng điện thoại vỡ màn hình: thử Cần tiền gấp với tình huống mẫu.",
  freelancer: "Thu nhập dồn cục: xem Momchi chia khoản tiền về vào các Quỹ trong Mô phỏng 30 ngày.",
};

function splitName(full: string): { name: string; role: string } {
  const [name, ...rest] = full.split(/\s+[—–-]\s+/);
  const role = rest.join(" — ").trim();
  return { name: name.trim(), role: role.charAt(0).toUpperCase() + role.slice(1) };
}

/** Chọn hồ sơ demo — giám khảo dùng các hồ sơ này, không cần đăng ký. Bắt đầu onboarding. */
export default function Login() {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .personas()
      .then(setPersonas)
      .catch((e: Error) => setError(e.message));
  }, []);

  const choose = (id: string) => {
    setCurrentUser(id);
    clearDraft(id);
    navigate("/insights");
  };

  return (
    <div className="min-h-dvh bg-ground">
      <main className="mx-auto flex min-h-dvh w-full max-w-[960px] flex-col justify-center gap-10 px-4 py-10 lg:px-8">
        <header className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <MomchiMark size={48} className="max-sm:size-10" />
            <h1 className="text-2xl font-semibold text-ink sm:text-[32px] sm:leading-10">Momchi</h1>
          </div>
          <div className="flex max-w-[640px] flex-col gap-2">
            <p className="text-xl font-semibold leading-7 text-ink">Chi tiêu thông minh như mẹ</p>
            <p className="text-base leading-6 text-muted">
              Momchi đọc lịch sử thanh toán của bạn, chia tiền vào các Quỹ MoMo, gắn cho mỗi Quỹ một quy tắc
              dễ hiểu và đỡ bạn khi cần tiền gấp. Bạn đặt luật chơi, Momchi giữ luật giúp bạn.
            </p>
          </div>
        </header>

        <section aria-labelledby="persona-title" className="flex flex-col gap-4">
          <h2 id="persona-title" className="text-base font-semibold text-ink">
            Chọn một hồ sơ để trải nghiệm
          </h2>
          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-coral-soft px-4 py-3 text-sm text-coral-text"
            >
              <Icon name="alert" size={16} className="mt-0.5" />
              Momchi chưa kết nối được máy chủ: {error}
            </p>
          )}
          <ul className="grid gap-4 md:grid-cols-3">
            {personas === null && !error
              ? [0, 1, 2].map((i) => (
                  <li key={i} className="card flex flex-col gap-3" aria-hidden>
                    <Skeleton className="size-10 rounded-full" />
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-2/3" />
                  </li>
                ))
              : (personas ?? []).map((p, i) => {
                  const { name, role } = splitName(p.name);
                  const t = PEOPLE_TINTS[i % PEOPLE_TINTS.length];
                  return (
                    <li key={p.id} className="flex">
                      <button
                        type="button"
                        onClick={() => choose(p.id)}
                        aria-label={`Trải nghiệm với hồ sơ ${p.name}`}
                        className="card flex w-full flex-col items-start gap-4 text-left transition-colors hover:border-control"
                      >
                        <span className="flex items-center gap-3">
                          <span
                            aria-hidden
                            className="flex size-10 shrink-0 items-center justify-center rounded-full text-base font-semibold"
                            style={{
                              background: `light-dark(${t.bg}, ${t.bgDark})`,
                              color: `light-dark(${t.ink}, ${t.bg})`,
                            }}
                          >
                            {name.charAt(0)}
                          </span>
                          <span className="flex flex-col">
                            <span className="text-base font-semibold text-ink">{name}</span>
                            {role && <span className="text-xs text-muted">{role}</span>}
                          </span>
                        </span>
                        <span className="text-sm text-muted">{p.bio}</span>
                        <span className="mt-auto flex w-full flex-col gap-1 border-t border-rule pt-3">
                          <span className="text-xs text-muted">Nên thử trước</span>
                          <span className="text-sm text-ink">
                            {TRY_FIRST[p.id] ?? "Bắt đầu từ Momchi hiểu bạn, rồi xem kế hoạch Quỹ."}
                          </span>
                          <span className="mt-2 flex items-center gap-1 text-sm font-semibold text-brand-text">
                            Bắt đầu với {name}
                            <Icon name="arrow-right" size={16} />
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
          </ul>
        </section>

        <p className="text-xs text-muted">
          Bản mô phỏng — không phải sản phẩm chính thức của MoMo. Dữ liệu giao dịch là giả lập.
        </p>
      </main>
    </div>
  );
}
