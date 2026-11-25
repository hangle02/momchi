import { useState } from "react";
import { api } from "../../lib/api";
import { togglePaused } from "../../lib/autonomyView";
import { decisionFailure } from "../../lib/errors";
import { getCurrentUser } from "../../lib/format";
import { refreshState, useUserState } from "../../lib/userState";
import Icon from "../ui/icons";

/** "Tạm dừng Momchi" / "Bật lại Momchi" (design.md §4, §7G). Paused = every job becomes a
 *  suggestion (backend: `paused` → `suggest_only`). Lives in the shell's "Bản demo" group. */
export default function PauseButton({ className = "" }: { className?: string }) {
  const user = getCurrentUser();
  const { state } = useUserState(user);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!user || !state) return null;
  const paused = state.autonomy.paused;

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      await api.updateAutonomy(user, togglePaused(state.autonomy));
      await refreshState(user);
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa đổi được, bạn thử lại giúp Momchi nha.").message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className={`btn w-full justify-start ${paused ? "btn-primary" : "btn-secondary"}`}
      >
        <Icon name={paused ? "play" : "pause"} size={16} />
        {paused ? "Bật lại Momchi" : "Tạm dừng Momchi"}
      </button>
      {error && (
        <p role="alert" className="text-xs font-medium text-coral-text">
          {error}
        </p>
      )}
    </div>
  );
}

/** One quiet line at the top of the canvas while Momchi is paused. */
export function PauseNotice() {
  const user = getCurrentUser();
  const { state } = useUserState(user);
  if (!state?.autonomy.paused) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-xl bg-amber-soft px-4 py-2.5 text-sm font-medium text-amber-text"
    >
      <Icon name="pause" size={16} />
      Momchi đang tạm dừng: mọi việc chỉ là gợi ý, Momchi không tự làm gì.
    </p>
  );
}
