import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { isRealUser } from "../../lib/auth";
import { clearActivity } from "../../lib/activity";
import { formatFullDate, formatShortDate, getCurrentUser } from "../../lib/format";
import { clearApproved } from "../../lib/onboarding";
import { clearDraft } from "../../lib/planDraft";
import { DEMO_TODAY } from "../../lib/rescue";
import { setUserState, useUserState } from "../../lib/userState";
import Icon from "../ui/icons";
import PauseButton from "./PauseButton";

/** The "Bản demo" group (spec §4): today's demo date, back to the demo day, reset, pause.
 *  Sits at the foot of the desktop sidebar and inside the phone's "more" sheet. */
export default function DemoBar({ onDone }: { onDone?: () => void }) {
  const user = getCurrentUser();
  const { state } = useUserState(user);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  // Tài khoản thật đi theo ngày thật: không có đồng hồ demo (MobileShell dùng AccountBar).
  if (!user || isRealUser(user)) return null;

  // The clock was moved (e.g. the rescue sample scenario): offer the way back to the demo day.
  const offDemoDay = !!state && state.today !== DEMO_TODAY;
  const backToDemoDay = async () => {
    setBusy(true);
    setError(null);
    try {
      setUserState(user, await api.setClock(user, DEMO_TODAY));
      onDone?.();
    } catch {
      setError("Momchi chưa đưa về ngày demo được, bạn thử lại giúp nha.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = await api.reset(user);
      clearActivity(user);
      clearDraft(user);
      clearApproved(user);
      setUserState(user, s);
      setAsking(false);
      onDone?.();
      navigate("/home");
    } catch {
      setError("Momchi chưa đặt lại được, bạn thử lại giúp nha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="demo-group" className="flex flex-col gap-2">
      <h2 id="demo-group" className="text-xs font-medium text-muted">
        Bản demo
      </h2>
      <p className="flex items-center gap-2 text-sm text-ink">
        <Icon name="calendar" size={16} className="text-muted" />
        Hôm nay:{" "}
        <span className="tabular font-semibold">{state ? formatFullDate(state.today) : "…"}</span>
      </p>
      {offDemoDay && (
        <button
          type="button"
          disabled={busy}
          onClick={backToDemoDay}
          className="btn btn-secondary w-full justify-start"
        >
          <Icon name="clock" size={16} />
          Về ngày demo {formatShortDate(DEMO_TODAY)}
        </button>
      )}
      <PauseButton />
      {!asking && (
        <button
          type="button"
          onClick={() => setAsking(true)}
          aria-expanded={asking}
          className="btn btn-secondary w-full justify-start"
        >
          <Icon name="refresh" size={16} />
          Đặt lại demo
        </button>
      )}
      {!asking && error && (
        <p role="alert" className="text-xs font-medium text-coral-text">
          {error}
        </p>
      )}
      {asking && (
        <div role="alertdialog" aria-labelledby="reset-title" className="well flex flex-col gap-2 text-sm">
          <p id="reset-title" className="font-semibold text-ink">
            Đặt lại demo cho hồ sơ này?
          </p>
          <p className="text-muted">
            Các Quỹ, quy tắc, việc cần duyệt và Nhật ký của phiên này về như lúc đầu (tiền nằm ở ví, hôm nay
            là 2/11/2026).
          </p>
          {error && (
            <p role="alert" className="font-medium text-coral-text">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={reset} className="btn btn-primary flex-1">
              {busy ? "Đang đặt lại…" : "Đặt lại"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAsking(false)}
              className="btn btn-secondary flex-1"
            >
              Thôi
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
