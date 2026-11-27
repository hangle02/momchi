import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatFullDate, getCurrentUser } from "../../lib/format";
import { RESTART_FAILED, restartAccount } from "../../lib/restart";
import { useUserState } from "../../lib/userState";
import Icon from "../ui/icons";
import PauseButton from "./PauseButton";
import RestartConfirm from "./RestartConfirm";

/** Nhóm cuối sidebar / sheet cho tài khoản thật (thay "Bản demo"): ngày thật, tạm dừng, bắt đầu lại.
 *  Tài khoản thật đi theo ngày thật nên không có nút đổi ngày. */
export default function AccountBar({ onDone }: { onDone?: () => void }) {
  const user = getCurrentUser();
  const { state } = useUserState(user);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  if (!user) return null;

  const restart = async () => {
    setBusy(true);
    setError(null);
    try {
      await restartAccount(user);
      setAsking(false);
      onDone?.();
      navigate("/start");
    } catch {
      setError(RESTART_FAILED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="account-group" className="flex flex-col gap-2">
      <h2 id="account-group" className="text-xs font-medium text-muted">
        Sổ của bạn
      </h2>
      <p className="flex items-center gap-2 text-sm text-ink">
        <Icon name="calendar" size={16} className="text-muted" />
        Hôm nay:{" "}
        <span className="tabular font-semibold">{state ? formatFullDate(state.today) : "…"}</span>
      </p>
      <PauseButton />
      {!asking && (
        <button
          type="button"
          onClick={() => setAsking(true)}
          aria-expanded={asking}
          className="btn btn-secondary w-full justify-start"
        >
          <Icon name="refresh" size={16} />
          Bắt đầu lại
        </button>
      )}
      {!asking && error && (
        <p role="alert" className="text-xs font-medium text-coral-text">
          {error}
        </p>
      )}
      {asking && (
        <RestartConfirm
          busy={busy}
          error={error}
          onConfirm={() => void restart()}
          onCancel={() => setAsking(false)}
        />
      )}
    </section>
  );
}
