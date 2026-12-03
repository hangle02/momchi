import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ChildSide from "../components/family/ChildSide";
import { Avatar } from "../components/family/parts";
import { FIELD, FIELD_LABEL } from "../components/ui/fields";
import Icon from "../components/ui/icons";
import { findByInvite, getChildSession, setChildSession, useFamily } from "../lib/familyStore";
import type { ChildSession } from "../lib/familyStore";

const DISCLAIMER = "Bản mô phỏng, không phải sản phẩm chính thức của MoMo.";

/** Nhà Mình phía con: đăng nhập riêng bằng mã ba mẹ gửi, giao diện riêng (không có menu của ba mẹ). */
export default function ChildApp() {
  const [params] = useSearchParams();
  const [session, setSession] = useState<ChildSession | null>(() => {
    const code = params.get("code");
    const found = code ? findByInvite(code) : null;
    if (found) {
      const s = { owner: found.owner, childId: found.childId };
      setChildSession(s);
      return s;
    }
    return getChildSession();
  });

  const signOut = () => {
    setChildSession(null);
    setSession(null);
  };

  return (
    <div className="min-h-dvh bg-ground">
      <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col">
        {session ? <ChildHome session={session} onSignOut={signOut} /> : <ChildLogin onIn={setSession} />}
        <p className="px-4 pt-2 pb-6 text-center text-xs text-muted">{DISCLAIMER}</p>
      </div>
    </div>
  );
}

function ChildLogin({ onIn }: { onIn: (s: ChildSession) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const found = findByInvite(code);
    if (!found) {
      setError("Mã chưa đúng. Con hỏi lại ba mẹ mã trong mục Nhà Mình nha.");
      return;
    }
    const s = { owner: found.owner, childId: found.childId };
    setChildSession(s);
    onIn(s);
  };
  return (
    <main className="flex flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-coral-soft text-coral-text">
          <Icon name="family" size={32} />
        </span>
        <h1 className="text-2xl font-semibold text-ink">Chào con</h1>
        <p className="text-sm text-muted">Nhập mã ba mẹ gửi để vào Nhà Mình.</p>
      </div>
      <form
        className="card flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className={FIELD_LABEL}>
          Mã của con
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            placeholder="VD: NM-ABC1"
            autoCapitalize="characters"
            className={`${FIELD} tabular tracking-wide uppercase`}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-coral-text">
            {error}
          </p>
        )}
        <button type="submit" disabled={!code.trim()} className="btn btn-primary w-full">
          Vào Nhà Mình
        </button>
        <p className="text-center text-xs text-muted">
          Bản thử: con mở trên cùng trình duyệt với ba mẹ. Ba mẹ thấy mã trong Nhà Mình.
        </p>
      </form>
    </main>
  );
}

function ChildHome({ session, onSignOut }: { session: ChildSession; onSignOut: () => void }) {
  const { state, apply } = useFamily(session.owner);
  const index = state.children.findIndex((c) => c.id === session.childId);
  const child = state.children[index];

  // Ba mẹ xóa con hoặc làm lại từ đầu: phiên của con hết hiệu lực.
  useEffect(() => {
    if (!child) onSignOut();
  }, [child, onSignOut]);
  if (!child) return null;

  return (
    <>
      <header className="sticky top-0 z-10 flex h-14 items-center gap-3 bg-ground/95 px-4 backdrop-blur">
        <Avatar name={child.name} index={index} size={32} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Nhà Mình của {child.name}</p>
        </div>
        <button type="button" onClick={onSignOut} className="btn-text text-sm">
          Thoát
        </button>
      </header>
      <main className="flex flex-col gap-4 px-4 pb-4">
        <ChildSide child={child} index={index} state={state} apply={apply} aiUser={session.owner} />
      </main>
    </>
  );
}
