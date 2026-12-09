/** Bước xác nhận thứ hai của "Bắt đầu lại" cho tài khoản thật (docs/accounts-spec.md §3.2):
 *  nói rõ những gì sẽ bị xóa trước khi gọi api.reset. Dùng chung cho AccountBar và Simulate. */
export const RESTART_WARNING =
  "Các Quỹ, quy tắc, việc cần duyệt, Nhật ký và các khoản bạn đã tự ghi sẽ được xóa. Tài khoản vẫn giữ, bạn trả lời lại vài câu để Momchi lập kế hoạch mới.";

export default function RestartConfirm({
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="alertdialog" aria-labelledby="restart-title" className="well flex flex-col gap-2 text-sm">
      <p id="restart-title" className="font-semibold text-ink">
        Bắt đầu lại từ đầu?
      </p>
      <p className="text-muted">{RESTART_WARNING}</p>
      {error && (
        <p role="alert" className="font-medium text-coral-text">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onConfirm} className="btn btn-primary flex-1">
          {busy ? "Đang xóa…" : "Bắt đầu lại"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="btn btn-secondary flex-1">
          Thôi
        </button>
      </div>
    </div>
  );
}
