import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import { PasswordField, TextField } from "../components/ui/TextField";
import { api } from "../lib/api";
import {
  DISPLAY_NAME_MAX,
  REAL_DISCLAIMER,
  PASSWORD_MIN,
  homePath,
  realAccount,
  setAuth,
  signupBody,
  validateSignup,
} from "../lib/auth";
import type { SignupErrors, SignupForm } from "../lib/auth";
import { apiDetailLines, apiStatus } from "../lib/errors";
import { setCurrentUser } from "../lib/format";

const EMPTY: SignupForm = { display_name: "", username: "", password: "", confirm: "" };

/** Lỗi từ backend: 409 gắn vào ô tên đăng nhập, 422 hiện câu backend, còn lại câu thử lại. */
export function signupFailure(err: unknown): { field?: keyof SignupForm; message: string } {
  const status = apiStatus(err);
  const line = apiDetailLines(err)[0];
  if (status === 409) return { field: "username", message: line ?? "Tên đăng nhập này đã có người dùng" };
  if (status === 422) return { message: line ?? "Có ô chưa đúng định dạng, bạn xem lại giúp Momchi nha." };
  return { message: "Momchi chưa tạo được tài khoản, bạn thử lại sau ít phút nha." };
}

/** Tạo tài khoản (docs/accounts-spec.md §3.2). Xong thì sang /start kể Momchi nghe về bạn. */
export default function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState<SignupForm>(EMPTY);
  // Ô đã rời khỏi (blur) hoặc đã bấm gửi thì mới hiện lỗi ngay dưới ô.
  const [touched, setTouched] = useState<Partial<Record<keyof SignupForm, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<SignupErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const real = realAccount();
  if (real) return <Navigate to={homePath(real)} replace />;

  const all = validateSignup(form);
  const shown = (k: keyof SignupForm) => (touched[k] ? all[k] : undefined) ?? serverErrors[k];
  const set = (k: keyof SignupForm) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerErrors((e) => ({ ...e, [k]: undefined }));
  };
  const blur = (k: keyof SignupForm) => () => setTouched((t) => ({ ...t, [k]: true }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ display_name: true, username: true, password: true, confirm: true });
    if (Object.keys(validateSignup(form)).length > 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.signup(signupBody(form));
      setAuth(res);
      setCurrentUser(res.account.user_id);
      navigate("/start");
    } catch (err) {
      const f = signupFailure(err);
      if (f.field) setServerErrors({ [f.field]: f.message });
      else setError(f.message);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-ground">
      <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center gap-6 px-4 py-10">
        <Link to="/" className="flex items-center gap-2.5 self-center" aria-label="Momchi, về trang đăng nhập">
          <MomchiMark size={32} />
          <span className="text-base font-semibold text-ink">Momchi</span>
        </Link>
        <div className="flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-semibold text-ink">Tạo tài khoản</h1>
          <p className="text-sm text-muted">
            Một tên đăng nhập và mật khẩu là đủ, không cần email hay số điện thoại.
          </p>
        </div>

        <form onSubmit={submit} noValidate className="card flex flex-col gap-4">
          <TextField
            label="Tên gọi"
            note="Momchi gọi bạn là gì? Để trống thì Momchi dùng tên đăng nhập."
            value={form.display_name}
            onChange={set("display_name")}
            onBlur={blur("display_name")}
            maxLength={DISPLAY_NAME_MAX + 10}
            autoComplete="nickname"
            error={shown("display_name")}
          />
          <TextField
            label="Tên đăng nhập"
            note="3 đến 24 ký tự: chữ không dấu, số, dấu chấm, dấu gạch dưới."
            value={form.username}
            onChange={set("username")}
            onBlur={blur("username")}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            error={shown("username")}
          />
          <PasswordField
            label="Mật khẩu"
            note={`Ít nhất ${PASSWORD_MIN} ký tự.`}
            value={form.password}
            onChange={set("password")}
            onBlur={blur("password")}
            autoComplete="new-password"
            error={shown("password")}
          />
          <PasswordField
            label="Nhập lại mật khẩu"
            value={form.confirm}
            onChange={set("confirm")}
            onBlur={blur("confirm")}
            autoComplete="new-password"
            error={shown("confirm")}
          />
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-coral-soft px-4 py-3 text-sm text-coral-text">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full">
            {busy ? "Đang tạo tài khoản…" : "Tạo tài khoản"}
          </button>
        </form>

        <p className="text-center text-sm text-muted">
          Đã có tài khoản?{" "}
          <Link to="/" className="btn-text inline-flex min-h-11 items-center">
            Đăng nhập
          </Link>
        </p>
        <p className="text-center text-xs text-muted">{REAL_DISCLAIMER}</p>
      </main>
    </div>
  );
}
