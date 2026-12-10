import { isFamilyTransfer } from "../../lib/family";
import { useState } from "react";
import { actionGlyph, actionGroup, canUndo, demoNow, loadActivity, saveActivity } from "../../lib/activity";
import type { ActionGroup } from "../../lib/activity";
import { api } from "../../lib/api";
import { decisionFailure, isAlreadyUndone } from "../../lib/errors";
import { formatShortDate } from "../../lib/format";
import { routingChangeOf, spendingCandidates } from "../../lib/payments";
import type { FundTone } from "../../lib/fundStyle";
import type { ActionLog, Fund, Transaction } from "../../lib/types";
import { toneForId, toneStyle } from "../../lib/fundStyle";
import FundMark from "../funds/FundMark";
import FundPicker from "../funds/FundPicker";
import Icon from "../ui/icons";

const FILTERS: { id: "all" | ActionGroup; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "spending", label: "Chi tiêu" },
  { id: "saving", label: "Tiết kiệm" },
];

const PAGE = 6;

function timeOf(at: string): string {
  // `at` có múi giờ +07:00; hiện giờ:phút theo giờ Việt Nam.
  const t = new Date(Date.parse(at) + 7 * 3_600_000);
  const hh = String(t.getUTCHours()).padStart(2, "0");
  const mm = String(t.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

interface ActionLogListProps {
  user: string;
  actions: ActionLog[];
  today: string;
  /** Các Quỹ hiện có: ứng viên cho nút "Đổi Quỹ". */
  funds?: Fund[];
  /** Giao dịch (để biết tên cửa hàng cho "Lần sau … cũng vậy"). */
  transactions?: Transaction[];
  /** Sau khi hoàn tác thành công (hoặc việc đã được hoàn tác từ trước): cha tải lại state. */
  onUndone: (a: ActionLog) => void;
  /** Sau khi đổi Quỹ cho một khoản. */
  onChanged?: () => void;
}

/** Nhật ký vun vén (design.md §4, §7B): việc Momchi đã làm + nút Hoàn tác (24 giờ). */
export default function ActionLogList({
  user,
  actions,
  today,
  funds = [],
  transactions = [],
  onUndone,
  onChanged,
}: ActionLogListProps) {
  const [changing, setChanging] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | ActionGroup>("all");
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const now = demoNow(today);
  const shown = actions.filter((a) => filter === "all" || actionGroup(a) === filter);

  const undo = async (a: ActionLog) => {
    setBusy(a.id);
    setErrors((e) => ({ ...e, [a.id]: "" }));
    const markUndone = () => {
      const act = loadActivity(user);
      saveActivity(user, { ...act, undone: [...new Set([...act.undone, a.id])] });
      onUndone(a);
    };
    try {
      await api.undoAction(user, a.id);
      markUndone();
    } catch (e) {
      if (isAlreadyUndone(e)) {
        markUndone(); // backend đã hoàn tác từ trước: chỉ cần đồng bộ lại
      } else {
        const f = decisionFailure(e, "Momchi chưa hoàn tác được, bạn thử lại giúp Momchi nha.");
        setErrors((x) => ({ ...x, [a.id]: f.message }));
        // 4xx = số dư/hạn đã khác lúc hiển thị: tải lại để Nhật ký khớp backend.
        if (!f.retryable) onUndone(a);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Lọc Nhật ký" className="flex gap-5 border-b border-line">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => {
              setFilter(f.id);
              setLimit(PAGE);
            }}
            className={`-mb-px min-h-10 border-b-2 text-sm ${
              filter === f.id ? "border-ink font-semibold text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="py-3 text-sm text-muted">Chưa có hoạt động nào.</p>
      ) : (
        <ol className="flex flex-col">
          {shown.slice(0, limit).map((a) => {
            const fundId = typeof a.payload?.fund_id === "string" ? a.payload.fund_id : null;
            const change = routingChangeOf(a, transactions);
            const undoable = !a.undone && canUndo(a, now);
            // Nhà Mình: giao dịch ba mẹ gửi con không hoàn tác và đổi Quỹ được (con giữ tiền ở localStorage).
            const isFamilyMoney = isFamilyTransfer(a.description);
            return (
              <li key={a.id} className="flex gap-3 border-b border-rule py-3 last:border-b-0">
                <ActionMark a={a} tone={toneForId(fundId, funds)} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className={`text-sm font-medium ${a.undone ? "text-muted line-through" : "text-ink"}`}>
                      {a.description}
                    </p>
                    <span className="tabular shrink-0 text-xs text-muted">
                      {formatShortDate(a.at.slice(0, 10))} · {timeOf(a.at)}
                    </span>
                  </div>
                  {a.reason && <p className="text-xs leading-5 text-muted">{a.reason}</p>}
                  {isFamilyMoney ? (
                    <p className="px-1 text-xs leading-10 text-muted">Đã gửi cho con, nhờ con gửi lại nếu cần</p>
                  ) : (
                    (undoable || change || a.undone) && (
                      <div className="-ml-1 flex flex-wrap items-center gap-x-4">
                        {a.undone ? (
                          <span className="px-1 text-xs font-medium leading-10 text-muted">Đã hoàn tác</span>
                        ) : (
                          undoable && (
                            <button
                              type="button"
                              disabled={busy === a.id}
                              onClick={() => undo(a)}
                              className="btn-text inline-flex items-center gap-1.5 text-sm disabled:opacity-60"
                            >
                              <Icon name="undo" size={14} />
                              {busy === a.id ? "Đang hoàn tác…" : "Hoàn tác"}
                            </button>
                          )
                        )}
                        {change && (
                          <ChangeFund
                            open={changing === a.id}
                            onToggle={() => setChanging(changing === a.id ? null : a.id)}
                          />
                        )}
                      </div>
                    )
                  )}
                  {changing === a.id && change && (
                    <FundPicker
                      user={user}
                      txId={change.txId}
                      label={change.label}
                      amount={change.amount}
                      current={change.current}
                      candidates={spendingCandidates(funds)}
                      matchKey={change.matchKey}
                      question={`${change.label} nên tính vào Quỹ nào?`}
                      onDone={(_, msg) => {
                        setNotes((x) => ({ ...x, [a.id]: msg }));
                        setChanging(null);
                        onChanged?.();
                      }}
                      onCancel={() => setChanging(null)}
                    />
                  )}
                  {notes[a.id] && (
                    <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-mint-text">
                      <Icon name="check" size={12} />
                      {notes[a.id]}
                    </p>
                  )}
                  {errors[a.id] && (
                    <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-amber-text">
                      <Icon name="alert" size={12} className="mt-0.5" />
                      {errors[a.id]}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="btn-text self-start text-sm">
          Xem thêm {Math.min(PAGE, shown.length - limit)} việc
        </button>
      )}
    </div>
  );
}

/** Dấu hiệu dòng Nhật ký: biểu tượng theo LOẠI việc (cất tiền thừa, chia thu nhập, trừ Quỹ…), màu theo Quỹ. */
function ActionMark({ a, tone }: { a: ActionLog; tone: FundTone }) {
  const glyph = actionGlyph(a);
  if (!glyph) return <FundMark tone={tone} size={32} />;
  return (
    <span
      aria-hidden
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px]"
      style={toneStyle(tone)}
    >
      <Icon name={glyph} size={18} />
    </span>
  );
}

function ChangeFund({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="btn-text inline-flex items-center gap-1.5 text-sm"
    >
      <Icon name="swap" size={14} />
      Đổi Quỹ
    </button>
  );
}
