import { useEffect, useRef, useState } from "react";
import { useNavigate, type NavigateFunction } from "react-router-dom";
import CreateProfile, { EMPTY_FORM, type ProfileForm } from "../components/onboarding/CreateProfile";
import FollowUp from "../components/onboarding/FollowUp";
import MomchiMark from "../components/ui/MomchiMark";
import { clearActivity } from "../lib/activity";
import { api } from "../lib/api";
import { REAL_DISCLAIMER, realAccount, signOut, startRedirect, updateAccount } from "../lib/auth";
import { setCurrentUser } from "../lib/format";
import { clearApproved } from "../lib/onboarding";
import type { Answers } from "../lib/followUp";
import { clearDraft } from "../lib/planDraft";
import { clearStartDraft, loadStartDraft, saveStartDraft } from "../lib/startDraft";
import type { ProfileSpec } from "../lib/types";
import { resetUserStateCache } from "../lib/userState";

export const START_NOTE =
  "Bước 1/2 · Momchi chỉ dùng câu trả lời để lập kế hoạch, không phải dữ liệu thật của bạn.";

/** Gửi hồ sơ (form + câu hỏi thêm), bỏ mọi thứ trình duyệt còn nhớ về lần trước, vào kế hoạch. */
export async function submitProfile(spec: ProfileSpec, navigate: NavigateFunction): Promise<void> {
  const next = await api.setProfile(spec);
  updateAccount(next);
  setCurrentUser(next.user_id);
  // Backend vừa đặt lại dữ liệu: bỏ mọi thứ trình duyệt còn nhớ về lần trước.
  clearActivity(next.user_id);
  clearDraft(next.user_id);
  clearApproved(next.user_id);
  clearStartDraft(next.user_id);
  resetUserStateCache();
  navigate("/plan"); // tài khoản mới chưa có gì để nhìn lại: vào thẳng kế hoạch
}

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

  // Bước 1: form (không gọi API). Bước 2: câu hỏi thêm, rồi mới gửi hồ sơ.
  const [step, setStep] = useState<1 | 2>(1);
  const [spec, setSpec] = useState<ProfileSpec | null>(null);
  // Nháp (lib/startDraft.ts): tải lại trang, đổi link, đăng xuất rồi vào lại vẫn còn những gì đã nhập.
  const draftUser = account?.user_id ?? "";
  const [restored] = useState(() => (draftUser ? loadStartDraft(draftUser) : null));
  const [answers, setAnswers] = useState<Answers>(restored?.answers ?? {});
  // Nháp cũ có thể thiếu ô mới (VD khoảng thu nhập): ghép lên EMPTY_FORM cho đủ trường.
  const restoredForm = restored ? { ...EMPTY_FORM, ...restored.form } : EMPTY_FORM;
  const formRef = useRef<ProfileForm>(restoredForm);
  const saveForm = (form: ProfileForm) => {
    formRef.current = form;
    if (draftUser) saveStartDraft(draftUser, form, answers);
  };
  const saveAnswers = (next: Answers) => {
    setAnswers(next);
    if (draftUser) saveStartDraft(draftUser, formRef.current, next);
  };
  // Đổi bước thì về đầu trang (form dài, câu hỏi thêm nằm trên cùng) và đưa focus tới tiêu đề của
  // bước mới, để bàn phím / trình đọc màn hình không rơi về đầu tài liệu. Lần mở trang đầu thì không.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const switched = useRef(false);
  const goTo = (s: 1 | 2) => {
    switched.current = true;
    setStep(s);
  };
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo?.(0, 0);
    if (switched.current) titleRef.current?.focus();
  }, [step]);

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
        <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold text-ink outline-none">
          {step === 1 ? `Chào ${name}, kể Momchi nghe về bạn` : "Momchi hỏi thêm chút nha"}
        </h1>
        {/* Form vẫn giữ (ẩn) ở bước 2 để Quay lại còn nguyên những gì bạn đã nhập. */}
        <div hidden={step !== 1}>
          <CreateProfile
            initial={restoredForm}
            onFormChange={saveForm}
            title="Thu chi của bạn"
            submitLabel="Tiếp tục"
            note={START_NOTE}
            submit={async (s) => {
              setSpec(s);
              goTo(2);
            }}
          />
        </div>
        {step === 2 && spec && (
          <FollowUp
            spec={spec}
            initialAnswers={answers}
            onAnswers={saveAnswers}
            onBack={() => goTo(1)}
            submit={(final) => submitProfile(final, navigate)}
          />
        )}
        <p className="text-xs text-muted">{REAL_DISCLAIMER}</p>
      </main>
    </div>
  );
}
