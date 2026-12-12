import { useState } from "react";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import Icon from "../ui/icons";

/** "Mình là con": nhập mã ba mẹ gửi để vào Nhà Mình của cả nhà (mã của ba mẹ thì vào cùng quản lý).
 *  `onJoin` trả câu lỗi (null khi vào được). */
export default function JoinFamily({
  initialCode = "",
  asParent = false,
  onJoin,
}: {
  initialCode?: string;
  /** Ba/mẹ thứ hai vào cùng quản lý (câu chữ khác, cùng một ô nhập mã). */
  asParent?: boolean;
  onJoin: (code: string) => Promise<string | null>;
}) {
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setError(await onJoin(code.trim()));
    setBusy(false);
  };

  return (
    <section aria-labelledby="join-title" className="card flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-coral-soft text-coral-text">
          <Icon name="family" size={28} />
        </span>
        <div>
          <h2 id="join-title" className="text-xl font-semibold text-ink">
            {asParent ? "Cùng quản lý Nhà Mình" : "Mình là con"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {asParent
              ? "Nhập mã ba/mẹ kia gửi để cùng chăm các con trong một Nhà Mình."
              : "Nhập mã ba mẹ gửi để vào Nhà Mình của cả nhà. Vào rồi bạn tự chọn ba mẹ được thấy đến đâu."}
          </p>
        </div>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className={FIELD_LABEL}>
          {asParent ? "Mã mời cùng quản lý" : "Mã ba mẹ gửi"}
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            placeholder="VD: NM-AB3K9P"
            autoCapitalize="characters"
            autoComplete="off"
            className={`${FIELD} tabular tracking-wide uppercase`}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-coral-text">
            {error}
          </p>
        )}
        <button type="submit" disabled={!code.trim() || busy} className="btn btn-primary w-full">
          {busy ? "Đang vào…" : "Vào Nhà Mình"}
        </button>
      </form>
    </section>
  );
}
