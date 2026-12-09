import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Icon from "../components/ui/icons";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { categoryLabel } from "../lib/categories";
import { decisionFailure, friendlyError, isAlreadyUndone } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { imageToJpegBase64 } from "../lib/receipt";
import {
  canSplitTx,
  capWarnings,
  draftFromPreview,
  eligibleFunds,
  groupDraft,
  groupLine,
  isSplit,
  mismatchNote,
  plannedMoves,
  reassign,
  scaleItems,
  splitPath,
  splitRequest,
  summaryLines,
  tooFarOff,
  txHeadline,
} from "../lib/receiptSplit";
import type { DraftItem } from "../lib/receiptSplit";
import type {
  Fund,
  ReceiptItemsRead,
  ReceiptSplitPreview,
  ReceiptSplitResult,
  RouteResult,
  Transaction,
  UserState,
} from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, setUserState, useUserState } from "../lib/userState";

/* Chia hóa đơn nhiều món (VD vừa đi siêu thị): chụp hóa đơn → AI đọc từng món → code gợi ý Quỹ cho
 * mỗi món → người dùng xem lại, đổi Quỹ từng món → bấm "Chia vào Quỹ". Có ?tx=<id>: chia khoản đã
 * trả qua MoMo (các Quỹ khác trả lại Quỹ đã trả, hoàn tác được). Không có: ghi tiền mặt theo Quỹ.
 * Tiền chỉ đi khi người dùng bấm. */

export default function ReceiptSplit() {
  const user = getCurrentUser()!;
  const [params] = useSearchParams();
  const txId = params.get("tx");
  const { state, error, loading, reload } = useUserState(user);
  const txs = useAsync(
    () => (txId ? api.transactions(user) : Promise.resolve([] as Transaction[])),
    [user, txId],
  );
  if ((!state && loading) || (!txs.data && txs.loading)) {
    return <SkeletonCards count={2} label="Momchi đang mở hóa đơn…" />;
  }
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (txId && !txs.data) return <ErrorState {...friendlyError(txs.error)} onRetry={txs.reload} />;
  const tx = txId ? (txs.data ?? []).find((t) => t.id === txId) ?? null : null;
  if (txId && !tx) {
    return <NotSplittable message="Momchi không tìm thấy khoản này. Bạn mở lại từ Lịch sử giao dịch nha." />;
  }
  return <ReceiptSplitScreen key={txId ?? "cash"} user={user} state={state} tx={tx} />;
}

/** Vì sao khoản này không chia được (xét một lần lúc mở màn, để màn "đã chia" không tự đổi). */
function blockedReason(tx: Transaction | null, state: UserState): string | null {
  if (!tx) return null;
  if (isSplit(tx.id, state.receipt_splits)) {
    return "Khoản này đã chia theo hóa đơn rồi. Muốn chia lại, bạn hoàn tác trong Nhật ký trước nha.";
  }
  if (tx.direction === "out" && tx.channel !== "cash" && !tx.fund_id) {
    return "Khoản này chưa trừ vào Quỹ nào (ví trả hoặc trước khi có kế hoạch), nên chưa chia giữa các Quỹ được.";
  }
  if (!canSplitTx(tx, state.receipt_splits)) {
    return "Khoản này chưa chia theo hóa đơn được: chỉ chia được khoản chi qua MoMo từ 50k.";
  }
  return null;
}

type Phase = "pick" | "reading" | "review" | "unreadable" | "done";

function ReceiptSplitScreen({ user, state, tx }: { user: string; state: UserState; tx: Transaction | null }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const [read, setRead] = useState<ReceiptItemsRead | null>(null);
  const [draft, setDraft] = useState<DraftItem[]>([]);
  const [paidFrom, setPaidFrom] = useState<string | null>(tx?.fund_id ?? null);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReceiptSplitResult | null>(null);
  const [undone, setUndone] = useState(false);
  const [blocked] = useState(() => blockedReason(tx, state));
  const funds = eligibleFunds(state.funds, state.today, paidFrom);
  const fallback = tx?.fund_id ?? funds.find((f) => f.type === "spending")?.id ?? funds[0]?.id ?? "";

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setPhase("reading");
    setError(null);
    try {
      const image_base64 = await imageToJpegBase64(file);
      const r = await api.readReceiptItems(user, {
        image_base64,
        media_type: "image/jpeg",
        expected_total: tx?.amount ?? null,
      });
      setRead(r);
      if (r.source === "none" || r.items.length === 0) {
        setPhase("unreadable");
        return;
      }
      if (tx && tooFarOff(r.items, tx.amount)) {
        // Lệch quá nhiều: có lẽ chụp nhầm hóa đơn, nhờ chụp lại thay vì co giãn âm thầm.
        setRead({
          ...r,
          note: "Hóa đơn này lệch nhiều so với khoản đã trả. Bạn kiểm tra đúng hóa đơn rồi chụp lại giúp Momchi nha.",
        });
        setPhase("unreadable");
        return;
      }
      const items = tx ? scaleItems(r.items, tx.amount) : r.items;
      if (items.length === 0) {
        setPhase("unreadable");
        return;
      }
      let preview: ReceiptSplitPreview | null = null;
      try {
        preview = await api.receiptSplitPreview(user, { tx_id: tx?.id, items });
      } catch {
        preview = null; // Gợi ý lỗi: để cả hóa đơn ở Quỹ đã trả, người dùng tự đổi từng món.
      }
      const pf = tx ? (preview?.paid_from ?? tx.fund_id ?? null) : null;
      let next: DraftItem[];
      try {
        next = draftFromPreview(items, preview ?? { groups: [], paid_from: pf }, pf ?? fallback);
      } catch {
        next = draftFromPreview(items, { groups: [], paid_from: pf }, pf ?? fallback);
      }
      setPaidFrom(pf);
      setDraft(next);
      setPreviewWarnings(preview?.warnings ?? []);
      setEdited(false);
      setPhase("review");
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa đọc được ảnh này, bạn chụp lại giúp nha.").message);
      setPhase("pick");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.splitReceipt(user, splitRequest(draft, tx?.id ?? null, read?.merchant ?? null));
      setUserState(user, res.state);
      setResult(res);
      setUndone(false);
      setPhase("done");
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa chia được, bạn bấm lại giúp nha.").message);
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    const aid = result?.action?.id;
    if (!aid) return;
    setBusy(true);
    setError(null);
    try {
      await api.undoAction(user, aid);
      setUndone(true);
    } catch (e) {
      if (isAlreadyUndone(e)) setUndone(true);
      else setError(decisionFailure(e, "Momchi chưa hoàn tác được, bạn bấm lại giúp nha.").message);
    } finally {
      setBusy(false);
      void refreshState(user);
    }
  };

  const retake = () => {
    setRead(null);
    setError(null);
    setPhase("pick");
    fileRef.current?.click();
  };

  if (blocked) return <NotSplittable message={blocked} />;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Chọn ảnh hóa đơn"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {phase === "pick" && <PickView tx={tx} error={error} onPick={() => fileRef.current?.click()} />}
      {phase === "reading" && <ReadingView />}
      {phase === "unreadable" && <UnreadableView note={read?.note ?? ""} cash={!tx} onRetake={retake} />}
      {phase === "review" && read && (
        <ReviewView
          read={read}
          tx={tx}
          draft={draft}
          funds={funds}
          allFunds={state.funds}
          paidFrom={paidFrom}
          warnings={edited ? null : previewWarnings}
          error={error}
          busy={busy}
          onReassign={(i, fid) => {
            setDraft((d) => reassign(d, i, fid));
            setEdited(true);
          }}
          onApply={() => void apply()}
          onRetake={retake}
        />
      )}
      {phase === "done" && result && (
        <DoneView
          result={result}
          cash={!tx}
          undone={undone}
          busy={busy}
          error={error}
          onUndo={() => void undo()}
          onAgain={retake}
        />
      )}
    </div>
  );
}

function NotSplittable({ message }: { message: string }) {
  return (
    <section className="card mx-auto flex w-full max-w-xl flex-col gap-3">
      <p className="text-sm text-ink">{message}</p>
      <Link to="/history" className="btn-text inline-flex items-center self-start text-sm">
        Về Lịch sử giao dịch
      </Link>
    </section>
  );
}

/** Bước 1: chụp hóa đơn. */
export function PickView({ tx, error, onPick }: { tx: Transaction | null; error: string | null; onPick: () => void }) {
  return (
    <section aria-labelledby="rs-pick" className="card flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="rs-pick" className="card-title">
          Chụp hóa đơn
        </h2>
        {tx && <p className="text-sm font-medium text-ink">{txHeadline(tx)}</p>}
        <p className="text-sm text-muted">
          {tx
            ? "Momchi đọc từng món rồi chia khoản này vào đúng Quỹ. Bạn xem lại trước khi chia."
            : "Trả tiền mặt cho hóa đơn nhiều món? Momchi đọc từng món rồi ghi vào đúng Quỹ."}
        </p>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      <button type="button" onClick={onPick} className="btn btn-primary w-full">
        <Icon name="image" size={18} />
        Chụp hóa đơn
      </button>
      <p className="text-xs text-muted">Momchi không lưu ảnh của bạn.</p>
    </section>
  );
}

export function ReadingView() {
  return (
    <p role="status" className="well text-sm text-muted">
      Momchi đang đọc hóa đơn…
    </p>
  );
}

/** Không đọc được: câu thân thiện + chụp lại / ghi tay. */
export function UnreadableView({ note, cash, onRetake }: { note: string; cash: boolean; onRetake: () => void }) {
  return (
    <section className="card flex flex-col gap-3">
      <p className="flex items-start gap-2 text-sm text-ink">
        <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-muted" />
        <span>{note || "Momchi chưa đọc rõ hóa đơn này. Bạn chụp lại thẳng, đủ sáng giúp Momchi nha."}</span>
      </p>
      <div className="flex flex-wrap gap-x-4">
        <button type="button" onClick={onRetake} className="btn-text text-sm">
          Chụp lại
        </button>
        <Link to={cash ? "/cash" : "/history"} className="btn-text inline-flex items-center text-sm">
          {cash ? "Ghi tay một khoản" : "Về Lịch sử giao dịch"}
        </Link>
      </div>
    </section>
  );
}

/** Bước 2: xem lại, đổi Quỹ từng món, rồi chia. */
export function ReviewView({
  read,
  tx,
  draft,
  funds,
  allFunds,
  paidFrom,
  warnings,
  error,
  busy,
  onReassign,
  onApply,
  onRetake,
  openItem: initialOpen = null,
}: {
  read: ReceiptItemsRead;
  tx: Transaction | null;
  draft: DraftItem[];
  /** Quỹ nhận được món (đã bỏ Dự phòng, Quỹ khóa). */
  funds: Fund[];
  allFunds: Fund[];
  paidFrom: string | null;
  /** Cảnh báo của bản gợi ý; null = người dùng đã đổi, tính lại tại chỗ. */
  warnings: string[] | null;
  error: string | null;
  busy: boolean;
  onReassign: (index: number, fundId: string) => void;
  onApply: () => void;
  onRetake: () => void;
  /** Món đang mở bảng chọn Quỹ (để test). */
  openItem?: number | null;
}) {
  const [open, setOpen] = useState<number | null>(initialOpen);
  const groups = groupDraft(draft, allFunds);
  const total = draft.reduce((s, i) => s + i.amount, 0);
  const lines = summaryLines(draft, paidFrom, allFunds);
  const shownWarnings = warnings ?? capWarnings(plannedMoves(draft, paidFrom, allFunds).capped, allFunds);
  const mismatch = tx ? mismatchNote(read.total, tx.amount) : null;
  // Khoản MoMo: không có Quỹ đã trả hoặc không có gì để chuyển thì backend từ chối, khỏi bấm.
  const nothingToMove = !!tx && (!paidFrom || plannedMoves(draft, paidFrom, allFunds).moves.length === 0);
  const noPayer = !!tx && !paidFrom;

  return (
    <section aria-labelledby="rs-review" className="card flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <h2 id="rs-review" className="card-title truncate">
            {read.merchant ?? "Hóa đơn"}
          </h2>
          <span className="text-xs text-muted">{draft.length} món</span>
        </div>
        <Money amount={total} className="text-base font-semibold text-ink" />
      </div>

      {read.source === "demo" && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-soft px-3 py-2.5 text-sm text-amber-text">
          <Icon name="sparkle" size={16} className="mt-0.5 shrink-0" />
          <span>{read.note || "Bản demo: đây là hóa đơn mẫu, không phải ảnh bạn chụp."}</span>
        </p>
      )}
      {mismatch && <p className="text-xs text-muted">{mismatch}</p>}

      <ul className="flex flex-col gap-2">
        {groups.map((g) => (
          <li key={g.fund_id}>
            <details className="rounded-xl bg-raised" open={g.indexes.includes(open ?? -1) || undefined}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{groupLine(g)}</span>
                <Icon name="chevron-down" size={16} className="shrink-0 text-muted" />
              </summary>
              <ul className="flex flex-col divide-y divide-rule px-3 pb-2">
                {g.indexes.map((i) => {
                  const it = draft[i];
                  return (
                    <li key={i} className="flex flex-col">
                      <button
                        type="button"
                        aria-expanded={open === i}
                        onClick={() => setOpen(open === i ? null : i)}
                        className="flex min-h-11 w-full items-center gap-2 py-1.5 text-left"
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm text-ink">{it.name}</span>
                          <span className="text-xs text-muted">{categoryLabel(it.category)}</span>
                        </span>
                        <Money amount={it.amount} format="short" className="text-sm text-ink" />
                        <span className="text-xs font-semibold text-brand-text">Đổi Quỹ</span>
                      </button>
                      {open === i && (
                        <div role="group" aria-label={`Chọn Quỹ cho ${it.name}`} className="flex flex-wrap gap-2 pb-2">
                          {funds.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              aria-pressed={f.id === it.fund_id}
                              onClick={() => {
                                onReassign(i, f.id);
                                setOpen(null);
                              }}
                              className={`min-h-9 rounded-full border px-3 text-xs font-medium ${
                                f.id === it.fund_id
                                  ? "border-brand bg-blush-100 text-brand-text"
                                  : "border-line bg-surface text-ink hover:border-control"
                              }`}
                            >
                              {f.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          </li>
        ))}
      </ul>

      <div className="well flex flex-col gap-1 text-sm text-ink">
        {noPayer ? (
          <p>Khoản này do ví trả, chưa tính vào Quỹ nào nên chưa chia được.</p>
        ) : (
          lines.map((l) => <p key={l}>{l}</p>)
        )}
        {!tx && <p className="text-xs text-muted">Tiền mặt chỉ ghi để theo dõi, không trừ ví hay Quỹ.</p>}
      </div>
      {shownWarnings.length > 0 && (
        <ul className="flex flex-col gap-1">
          {shownWarnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5 text-xs text-amber-text">
              <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-coral-text">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      {nothingToMove ? (
        <Link to="/history" className="btn-text inline-flex items-center self-center text-sm">
          Về Lịch sử giao dịch
        </Link>
      ) : (
        <button type="button" disabled={busy || draft.length === 0} onClick={onApply} className="btn btn-primary w-full">
          {busy ? "Đang chia…" : "Chia vào Quỹ"}
        </button>
      )}
      <button type="button" onClick={onRetake} className="btn-text self-center text-sm">
        Chụp lại
      </button>
    </section>
  );
}

/** Bước 3: đã chia, kèm Hoàn tác. */
export function DoneView({
  result,
  cash,
  undone,
  busy,
  error,
  onUndo,
  onAgain,
}: {
  result: ReceiptSplitResult;
  cash: boolean;
  undone: boolean;
  busy: boolean;
  error: string | null;
  onUndo: () => void;
  onAgain: () => void;
}) {
  const line = undone
    ? "Đã hoàn tác. Tiền về lại như trước khi chia."
    : result.message ||
      result.action?.description ||
      (cash ? "Momchi đã ghi hóa đơn vào các Quỹ." : "Momchi đã chia hóa đơn vào các Quỹ.");
  return (
    <section role="status" className="card flex flex-col gap-3">
      <p className="flex items-start gap-2 text-sm text-ink">
        <Icon name="check" size={16} className="mt-0.5 shrink-0 text-mint-text" />
        <span>{line}</span>
      </p>
      {!undone &&
        result.warnings.map((w) => (
          <p key={w} className="text-xs text-amber-text">
            {w}
          </p>
        ))}
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-x-4">
        {!undone && result.action && (
          <button type="button" disabled={busy} onClick={onUndo} className="btn-text inline-flex items-center gap-1 text-sm">
            <Icon name="undo" size={16} />
            Hoàn tác
          </button>
        )}
        {undone && !cash && (
          <button type="button" onClick={onAgain} className="btn-text text-sm">
            Chia lại
          </button>
        )}
        <Link to={cash ? "/cash" : "/history"} className="btn-text inline-flex items-center text-sm">
          {cash ? "Về ví tiền mặt" : "Về Lịch sử giao dịch"}
        </Link>
      </div>
    </section>
  );
}

/** Lối vào sau khi thanh toán: "Chụp hóa đơn để chia đúng Quỹ" (nút chữ, không phải nút chính). */
export function SplitEntryLink({ result, state }: { result: RouteResult; state: UserState }) {
  const tx = result.transaction;
  // "pending" = ví đã trả, chờ duyệt nạp lại từ Quỹ: chưa Quỹ nào chịu nên backend chưa cho chia
  // (409/NOT_CHARGED); chỉ hiện khi đã trừ vào một Quỹ (canSplitTx cần fund_id).
  if (result.status === "failed" || result.status === "pending" || !tx ||
      !canSplitTx(tx, state.receipt_splits)) return null;
  return (
    <Link to={splitPath(tx.id)} className="btn-text inline-flex items-center gap-1 self-start text-sm">
      <Icon name="image" size={16} />
      Chụp hóa đơn để chia đúng Quỹ
    </Link>
  );
}
