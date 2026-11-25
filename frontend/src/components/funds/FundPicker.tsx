import { useState } from "react";
import { loadActivity, saveActivity } from "../../lib/activity";
import { api } from "../../lib/api";
import { apiDetailLines } from "../../lib/errors";
import { formatShortVND } from "../../lib/format";
import { approveWithFund, rememberedForRetry } from "../../lib/payments";
import type { Fund } from "../../lib/types";
import { refreshState } from "../../lib/userState";
import { fundTone, toneStyle } from "../../lib/fundStyle";
import FundMark from "./FundMark";
import Icon from "../ui/icons";

interface FundPickerProps {
  user: string;
  txId: string;
  /** Tên ngắn của khoản chi (VD "GrabMart"). */
  label: string;
  amount: number;
  /** Quỹ hiện tại của giao dịch (null = ví đã trả). */
  current: string | null;
  candidates: Fund[];
  /** Từ khóa lưu cho "Lần sau … cũng vậy". */
  matchKey: string;
  /** Cách viết từ khóa trên UI (VD "GrabMart" cho "grabmart"). */
  matchLabel?: string;
  question?: string;
  /** Proposal routing_confirm đang trả lời (để đánh dấu đã duyệt). */
  proposalId?: string;
  /** Sau khi chọn: Quỹ đã chọn + câu kết quả (để màn cha hiện lại nếu thẻ biến mất). */
  onDone?: (fundId: string, message: string) => void;
  onCancel?: () => void;
  /** Đã duyệt Lời dặn thành công ở backend (tiền đã chuyển đúng Quỹ): màn cha tải lại Lời dặn / Nhật ký. */
  onApproved?: () => void;
  /** Thanh toán THẤT BẠI (chưa có giao dịch, chưa chuyển tiền): chọn Quỹ chỉ để Momchi nhớ cho lần
   *  thử lại; hiện nút thử lại gửi lại đúng thanh toán đó. */
  failed?: boolean;
  onRetry?: () => void;
  retrying?: boolean;
}

/** Thẻ hỏi 1 chạm "tính vào Quỹ nào?" + "Lần sau … cũng vậy" (design.md §7F). Dùng cho
 *  Lời dặn `routing_confirm` và nút "Đổi Quỹ". */
export default function FundPicker({
  user,
  txId,
  label,
  amount,
  current,
  candidates,
  matchKey,
  matchLabel,
  question,
  proposalId,
  onDone,
  onCancel,
  onApproved,
  failed = false,
  onRetry,
  retrying = false,
}: FundPickerProps) {
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [failNote, setFailNote] = useState<string | null>(null);
  // Backend đã duyệt Lời dặn (và chạy lại thanh toán nếu trước đó thất bại): không cần "Thử lại".
  const [approved, setApproved] = useState(false);

  const shown = matchLabel ?? matchKey;
  const pickForRetry = async (f: Fund) => {
    setBusy(true);
    setFailNote(null);
    try {
      await api.addRoutingOverride(user, { match: matchKey, fund_id: f.id });
    } catch (e) {
      const lines = apiDetailLines(e);
      setFailNote(
        `Momchi chưa nhớ được${lines.length ? `: ${lines.join(" ")}` : ", bạn chọn lại giúp Momchi nha."}`,
      );
      setBusy(false);
      return;
    }
    const msg = rememberedForRetry(shown, f);
    setDone(msg);
    setBusy(false);
    onDone?.(f.id, msg);
  };

  // Có Lời dặn: backend lưu override (remember), chuyển tiền đúng Quỹ, hoặc chạy lại thanh toán gốc
  // nếu lần trước thất bại. 409/422 (VD Quỹ không đủ) thì hiện đúng lý do, tiền chưa chuyển.
  const pickViaProposal = async (f: Fund, pid: string) => {
    setBusy(true);
    setFailNote(null);
    const keep = failed || remember;
    const res = await approveWithFund(
      pid,
      { fund_id: f.id, remember: keep },
      { approve: (id, body) => api.approveProposal(user, id, body), refresh: () => refreshState(user) },
    );
    if (!res.ok) {
      setFailNote(res.message);
      setBusy(false);
      return;
    }
    const act = loadActivity(user);
    saveActivity(user, {
      ...act,
      relabels: { ...act.relabels, [txId]: f.id },
      decided: { ...act.decided, [pid]: "approved" },
    });
    const amt = formatShortVND(amount);
    const msg =
      (failed
        ? `Momchi đã thanh toán ${label} ${amt} từ ${f.name}.`
        : f.id === current
          ? `Đúng rồi, ${label} ${amt} vẫn tính vào ${f.name}.`
          : `Momchi đã tính ${label} ${amt} vào ${f.name}, tiền chuyển đúng Quỹ rồi.`) +
      (keep ? ` Lần sau ${shown} Momchi cũng tính vào đây.` : "");
    setApproved(true);
    setDone(msg);
    setBusy(false);
    onDone?.(f.id, msg);
    onApproved?.();
  };

  const pick = async (f: Fund) => {
    if (proposalId) return pickViaProposal(f, proposalId);
    if (failed) return pickForRetry(f);
    setBusy(true);
    let rememberNote = "";
    if (remember) {
      try {
        await api.addRoutingOverride(user, { match: matchKey, fund_id: f.id });
        rememberNote = ` Lần sau ${shown} Momchi cũng tính vào đây.`;
      } catch (e) {
        const lines = apiDetailLines(e);
        rememberNote = ` Momchi chưa nhớ được cho lần sau${lines.length ? `: ${lines.join(" ")}` : "."}`;
      }
    }
    const act = loadActivity(user);
    saveActivity(user, {
      ...act,
      relabels: { ...act.relabels, [txId]: f.id },
    });

    const amt = formatShortVND(amount);
    // Không có Lời dặn (đổi nhãn trên giao dịch cũ): chỉ nhãn và quy tắc cho lần sau, không chuyển tiền.
    const moved =
      f.id === current
        ? `Đúng rồi, ${label} ${amt} vẫn tính vào ${f.name}.`
        : `Momchi ghi nhãn ${label} ${amt} là ${f.name}, tiền các Quỹ giữ nguyên.`;
    setDone(moved + rememberNote);
    setBusy(false);
    onDone?.(f.id, moved + rememberNote);
  };

  if (done) {
    return (
      <div className="flex flex-col gap-2">
        <p role="status" className="flex items-start gap-2 rounded-xl bg-mint-soft px-3 py-2.5 text-sm font-medium text-mint-text">
          <Icon name="check" size={16} className="mt-0.5" />
          {done}
        </p>
        {failed && onRetry && !approved && (
          <button
            type="button"
            disabled={retrying}
            onClick={onRetry}
            className="btn btn-primary self-start"
          >
            <Icon name="refresh" size={16} />
            {retrying ? "Đang thanh toán…" : "Thử lại thanh toán"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="well flex flex-col gap-3">
      <p className="text-sm font-semibold text-ink">
        {question ?? `Đơn ${label} ${formatShortVND(amount)} tính vào Quỹ nào nhỉ?`}
      </p>
      <div className="flex flex-wrap gap-2">
        {candidates.map((f) => (
          <button
            key={f.id}
            type="button"
            disabled={busy}
            onClick={() => pick(f)}
            aria-pressed={f.id === current}
            style={f.id === current ? toneStyle(fundTone(f)) : undefined}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pr-4 pl-1.5 text-sm font-medium disabled:opacity-60 ${
              f.id === current ? "border-transparent" : "border-control bg-surface text-ink hover:border-muted"
            }`}
          >
            <FundMark fund={f} size={32} className="!rounded-full" />
            {f.name.replace(/^Quỹ\s+/, "")}
          </button>
        ))}
      </div>
      {failed ? (
        <p className="text-xs text-muted">
          Chưa có tiền nào được chuyển.{" "}
          {proposalId
            ? `Bạn chọn Quỹ thì Momchi thanh toán lại từ Quỹ đó, và lần sau ${shown} tính vào đây.`
            : `Momchi sẽ nhớ để lần sau ${shown} tính vào Quỹ bạn chọn.`}
        </p>
      ) : (
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="size-5 accent-brand"
          />
          Lần sau {shown} cũng vậy
        </label>
      )}
      {failNote && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-amber-text">
          <Icon name="alert" size={12} className="mt-0.5" />
          {failNote}
        </p>
      )}
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="btn-text self-start text-sm text-muted"
        >
          Thôi
        </button>
      )}
    </div>
  );
}
