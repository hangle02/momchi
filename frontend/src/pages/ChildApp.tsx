import { useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Icon from "../components/ui/icons";
import { stashJoinCode } from "../lib/familyStore";
import { getCurrentUser } from "../lib/format";

const DISCLAIMER = "Bản mô phỏng, không phải sản phẩm chính thức của MoMo.";

/** Link mời trong Nhà Mình (/con?code=…). Con vào Nhà Mình bằng tài khoản Momchi của chính mình:
 *  đã đăng nhập thì sang /family điền sẵn mã ("Mình là con"); chưa thì giữ mã lại và mời đăng nhập. */
export default function ChildApp() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const code = params.get("code")?.trim() || null;
  const user = getCurrentUser();

  useEffect(() => {
    stashJoinCode(code);
    if (user) navigate(code ? `/family?join=${encodeURIComponent(code)}` : "/family", { replace: true });
  }, [code, user, navigate]);

  if (user) return null;
  return (
    <div className="min-h-dvh bg-ground">
      <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center gap-6 px-4 py-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-coral-soft text-coral-text">
            <Icon name="family" size={32} />
          </span>
          <h1 className="text-2xl font-semibold text-ink">Ba mẹ mời bạn vào Nhà Mình</h1>
          {code && (
            <p className="text-sm text-muted">
              Mã của bạn: <span className="tabular font-semibold tracking-wide text-ink">{code.toUpperCase()}</span>
            </p>
          )}
          <p className="text-sm text-muted">
            Bạn đăng nhập Momchi trên máy này, rồi vào Nhà Mình, chọn "Mình là con". Momchi nhớ sẵn mã
            cho bạn.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <Link to="/" className="btn btn-primary w-full">
            Đăng nhập
          </Link>
          <Link to="/signup" className="btn btn-secondary w-full">
            Tạo tài khoản
          </Link>
        </div>
        <p className="text-center text-xs text-muted">{DISCLAIMER}</p>
      </main>
    </div>
  );
}
