import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import { PasswordField, TextField } from "../components/ui/TextField";
import { api } from "../lib/api";
import { getAuth, homePath, normalizeUsername, setAuth, validateLogin } from "../lib/auth";
import type { LoginForm } from "../lib/auth";
import { apiDetailLines, apiStatus } from "../lib/errors";
import { getCurrentUser, setCurrentUser } from "../lib/format";
import { clearDraft } from "../lib/planDraft";

export const EXPIRED_TEXT = "Phiên đăng nhập đã hết, bạn đăng nhập lại nha.";

export const PITCH =
  "Momchi chia tiền vào các Quỹ MoMo theo đúng cách bạn tiêu, trừ đúng Quỹ khi bạn thanh toán, và gom tiền giúp khi bạn cần gấp.";

/** Hồ sơ dùng thử (khách, không cần đăng ký): người nào, nên thử gì trước. */
export const TRY_PROFILES = [
  { id: "sinhvien", name: "Bình", role: "Sinh viên", tryFirst: "Điện thoại vỡ màn hình cuối tháng: thử Cần tiền gấp." },
  { id: "vanphong", name: "An", role: "Nhân viên văn phòng", tryFirst: "Duyệt kế hoạch Quỹ, rồi thử thanh toán GrabFood." },
  { id: "freelancer", name: "Chi", role: "Freelancer", tryFirst: "Thu nhập dồn cục: xem Momchi chia khoản tiền về." },
] as const;

export const DEMO_HINT = "Tài khoản demo: demo_an · demo_binh · demo_chi, mật khẩu momchi2026.";

/** Câu lỗi đăng nhập: 401 / 429 dùng đúng câu của backend. */
export function loginErrorText(err: unknown): string {
  const status = apiStatus(err);
  if (status === 401 || status === 422 || status === 429) {
    return apiDetailLines(err)[0] ?? "Tên đăng nhập hoặc mật khẩu chưa đúng.";
  }
  return "Momchi chưa kết nối được máy chủ, bạn thử lại sau ít phút nha.";
}

/** Màn đầu: dùng thử bằng một hồ sơ mẫu (lối chính), hoặc đăng nhập / tạo tài khoản (lối phụ). */
export default function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const expired = params.get("expired") === "1";
  const [mode, setMode] = useState<"try" | "login">(expired || params.get("login") === "1" ? "login" : "try");
  const [profile, setProfile] = useState<string>(TRY_PROFILES[0].id);
  const [form, setForm] = useState<LoginForm>({ username: "", password: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auth = getAuth();

  // Đã đăng nhập (token còn): vào thẳng app.
  if (auth) {
    if (getCurrentUser() !== auth.account.user_id) setCurrentUser(auth.account.user_id);
    return <Navigate to={homePath(auth.account)} replace />;
  }

  const errors = touched ? validateLogin(form) : {};
  const chosen = TRY_PROFILES.find((p) => p.id === profile) ?? TRY_PROFILES[0];

  const tryNow = () => {
    setCurrentUser(chosen.id);
    clearDraft(chosen.id);
    navigate("/plan");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(validateLogin(form)).length > 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.login({ username: normalizeUsername(form.username), password: form.password });
      setAuth(res);
      setCurrentUser(res.account.user_id);
      clearDraft(res.account.user_id);
      navigate(homePath(res.account, true));
    } catch (err) {
      setError(loginErrorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-ground">
      <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center gap-6 px-4 py-10">
        <header className="flex flex-col items-center gap-3 text-center">
          <MomchiMark size={56} />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-ink">Momchi</h1>
            <p className="text-base text-muted">Chi tiêu thông minh như mẹ</p>
          </div>
          <p className="text-base text-ink">{PITCH}</p>
        </header>

        {mode === "try" ? (
          <section aria-labelledby="try-title" className="card flex w-full flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="try-title" className="text-base font-semibold text-ink">
                Dùng thử, không cần đăng ký
              </h2>
              <p className="text-sm text-muted">Chọn một người để xem Momchi làm gì. Tiền chỉ là mô phỏng.</p>
            </div>
            <div role="radiogroup" aria-label="Hồ sơ dùng thử" className="flex flex-col gap-2">
              {TRY_PROFILES.map((p) => {
                const on = p.id === profile;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setProfile(p.id)}
                    className={`flex min-h-11 w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                      on ? "border-brand bg-surface ring-1 ring-brand" : "border-control bg-surface"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                        on ? "border-brand" : "border-control"
                      }`}
                    >
                      {on && <span className="size-2 rounded-full bg-brand" />}
                    </span>
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-semibold text-ink">
                        {p.name} · {p.role}
                      </span>
                      <span className="text-sm text-muted">{p.tryFirst}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={tryNow} className="btn btn-primary min-h-11 w-full">
              Dùng thử với {chosen.name}
            </button>
          </section>
        ) : (
          <section aria-labelledby="login-title" className="card flex w-full flex-col gap-4">
            <h2 id="login-title" className="text-base font-semibold text-ink">
              Đăng nhập
            </h2>
            {expired && (
              <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-text">
                <Icon name="clock" size={16} className="mt-0.5 shrink-0" />
                {EXPIRED_TEXT}
              </p>
            )}
            <form onSubmit={submit} noValidate className="flex flex-col gap-4">
              <TextField
                label="Tên đăng nhập"
                value={form.username}
                onChange={(v) => setForm((f) => ({ ...f, username: v }))}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                error={errors.username}
              />
              <PasswordField
                label="Mật khẩu"
                value={form.password}
                onChange={(v) => setForm((f) => ({ ...f, password: v }))}
                error={errors.password}
              />
              {error && (
                <p role="alert" className="flex items-start gap-2 rounded-xl bg-coral-soft px-4 py-3 text-sm text-coral-text">
                  <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full">
                {busy ? "Đang đăng nhập…" : "Đăng nhập"}
              </button>
            </form>
            <p className="text-xs text-muted">{DEMO_HINT}</p>
          </section>
        )}

        <div className="flex flex-col items-center gap-1 text-center text-sm text-muted">
          {mode === "try" ? (
            <p>
              Đã có tài khoản?{" "}
              <button type="button" onClick={() => setMode("login")} className="btn-text inline-flex min-h-11 items-center">
                Đăng nhập
              </button>
            </p>
          ) : (
            <p>
              Chưa muốn đăng nhập?{" "}
              <button type="button" onClick={() => setMode("try")} className="btn-text inline-flex min-h-11 items-center">
                Dùng thử
              </button>
            </p>
          )}
          <p>
            Muốn dùng số của chính bạn?{" "}
            <Link to="/signup" className="btn-text inline-flex min-h-11 items-center">
              Tạo tài khoản
            </Link>
          </p>
        </div>

        <p className="text-center text-xs text-muted">Bản mô phỏng — không phải sản phẩm chính thức của MoMo.</p>
      </main>
    </div>
  );
}
