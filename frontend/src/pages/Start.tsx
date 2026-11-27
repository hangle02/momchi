import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import CreateProfile from "../components/onboarding/CreateProfile";
import MomchiMark from "../components/ui/MomchiMark";
import { clearActivity } from "../lib/activity";
import { api } from "../lib/api";
import { REAL_DISCLAIMER, realAccount, signOut, startRedirect, updateAccount } from "../lib/auth";
import { setCurrentUser } from "../lib/format";
import { clearApproved } from "../lib/onboarding";
import { clearDraft } from "../lib/planDraft";
import type { ProfileSpec } from "../lib/types";
import { resetUserStateCache } from "../lib/userState";

export const START_NOTE =
  "Momchi dựng 6 tháng chi tiêu giả lập giống bạn làm điểm xuất phát. Từ hôm nay bạn tự ghi khoản chi, khoản thu thật, Momchi học dần.";

/** /start: tài khoản thật kể Momchi nghe về mình (docs/accounts-spec.md §3.2). Guard ở App.tsx
 *  bảo đảm đã đăng nhập tài khoản thật. */
export default function Start() {
  const navigate = useNavigate();
  const account = realAccount();
  const name = account?.display_name || account?.username || "bạn";

  // Guard chỉ đọc `momchi:auth` trong trình duyệt, có thể đã cũ: hỏi lại máy chủ. Đã trả lời câu hỏi
  // (VD ở trình duyệt khác) thì vào thẳng app, không để bấm "Bắt đầu" xóa dữ liệu đang có.
  useEffect(() => {
    let live = true;
    api.me().then(
      (me) => {
        if (!live) return;
        updateAccount(me);
        const to = startRedirect(me);
        if (to) {
          setCurrentUser(me.user_id);
          resetUserStateCache();
          navigate(to, { replace: true });
        }
      },
      () => {}, // 401 đã được api.ts xử lý (về trang đăng nhập); lỗi mạng: vẫn ở lại /start
    );
    return () => {
      live = false;
    };
  }, [navigate]);

  const submit = async (spec: ProfileSpec) => {
    const next = await api.setProfile(spec);
    updateAccount(next);
    setCurrentUser(next.user_id);
    // Backend vừa đặt lại dữ liệu: bỏ mọi thứ trình duyệt còn nhớ về lần trước.
    clearActivity(next.user_id);
    clearDraft(next.user_id);
    clearApproved(next.user_id);
    resetUserStateCache();
    navigate("/insights");
  };

  return (
    <div className="min-h-dvh bg-ground">
      <main className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col gap-6 px-4 py-8 lg:py-12">
        <div className="flex items-center gap-2.5">
          <MomchiMark size={32} />
          <span className="flex-1 text-base font-semibold text-ink">Momchi</span>
          <button type="button" onClick={() => void signOut()} className="btn btn-text min-h-11 text-sm">
            Đăng xuất
          </button>
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-ink">Chào {name}, kể Momchi nghe về bạn</h1>
          <p className="text-sm text-muted">Vài câu thôi, đoán gần đúng là được. Bạn sửa dần về sau.</p>
        </div>
        <CreateProfile submit={submit} title="Thu chi của bạn" submitLabel="Bắt đầu" note={START_NOTE} />
        <p className="text-xs text-muted">{REAL_DISCLAIMER}</p>
      </main>
    </div>
  );
}
