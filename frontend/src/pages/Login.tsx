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

/** Câu lỗi đăng nhập: 401 / 429 dùng đúng câu của backend. */
export function loginErrorText(err: unknown): string {
  const status = apiStatus(err);
  if (status === 401 || status === 429 || status === 422) {
    return apiDetailLines(err)[0] ?? "Tên đăng nhập hoặc mật khẩu chưa đúng.";
  }
  return "Momchi chưa kết nối được máy chủ, bạn thử lại sau ít phút nha.";
}

/** Màn đăng nhập (căn giữa): form + link tạo tài khoản. */
export default function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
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

  const expired = params.get("expired") === "1";
  const errors = touched ? validateLogin(form) : {};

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
      <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center gap-8 px-4 py-10">
        <header className="flex flex-col items-center gap-3 text-center">
          <MomchiMark size={56} />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-ink">Momchi</h1>
            <p className="text-base text-muted">Chi tiêu thông minh như mẹ</p>
          </div>
        </header>

        <section aria-labelledby="login-title" className="card flex w-full flex-col gap-4">
          <h2 id="login-title" className="card-title">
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
          <p className="text-center text-sm text-muted">
            Chưa có tài khoản?{" "}
            <Link to="/signup" className="btn-text inline-flex min-h-11 items-center">
              Tạo tài khoản
            </Link>
          </p>
        </section>

        <p className="text-center text-xs text-muted">
          Bản mô phỏng — không phải sản phẩm chính thức của MoMo. Momchi chưa kết nối ví MoMo thật.
        </p>
      </main>
    </div>
  );
}
