// Màn "Lời dặn của Momchi" (spec rescue-chat-permissions R3): đề xuất chờ duyệt, Duyệt / Sửa / Bỏ qua.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
import ProposalList from "../components/rules/ProposalList";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { levelLabel } from "../lib/autonomyView";
import { friendlyError } from "../lib/errors";
import { getCurrentUser } from "../lib/format";
import { splitProposals } from "../lib/proposalView";
import type { Proposal, UserState } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useUserState } from "../lib/userState";

type Tab = "pending" | "done";

export default function Actions() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  const list = useAsync(() => api.proposals(user), [user]);
  if ((!state && loading) || (list.loading && !list.data)) {
    return <SkeletonCards count={2} label="Momchi đang xem các Lời dặn…" />;
  }
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!list.data) return <ErrorState {...friendlyError(list.error)} onRetry={list.reload} />;
  return <ActionsView user={user} state={state} initial={list.data} reload={list.reload} />;
}

export function ActionsView({
  user,
  state,
  initial,
  reload,
}: {
  user: string;
  state: UserState;
  initial: Proposal[];
  reload: () => void;
}) {
  const [items, setItems] = useState<Proposal[]>(initial);
  const [tab, setTab] = useState<Tab>("pending");
  const [flash, setFlash] = useState("");
  useEffect(() => {
    setItems(initial);
  }, [initial]);

  const { pending, done } = splitProposals(items);
  const shown = tab === "pending" ? pending : done;

  const onDecided = (next: Proposal, note: string) => {
    setItems((all) => all.map((p) => (p.id === next.id ? next : p)));
    setFlash(note);
  };

  // Một cột ≤ 760 (spec §6): các Lời dặn đọc từ trên xuống, mỗi thẻ một việc. Desktop ≥1280 thêm cột 320
  // "Duyệt / Sửa / Bỏ qua làm gì" (1120 = 784 + 16 + 320); dưới 1280 cột này nằm dưới danh sách.
  return (
    <div className="flex flex-col gap-4">
      <p className="-mt-2 text-sm text-muted">
        Momchi đề nghị, bạn quyết. Mỗi Lời dặn có làm gì, vì sao và nếu không làm thì sao.
      </p>
      <div
        role="tablist"
        aria-label="Lọc Lời dặn"
        className="flex w-full max-w-[760px] gap-6 border-b border-line"
      >
        <TabButton active={tab === "pending"} onClick={() => setTab("pending")}>
          Đang chờ ({pending.length})
        </TabButton>
        <TabButton active={tab === "done"} onClick={() => setTab("done")}>
          Đã xử lý ({done.length})
        </TabButton>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex w-full max-w-[760px] flex-col gap-4">
          {flash && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-xl bg-mint-soft px-4 py-3 text-sm font-medium text-mint-text"
            >
              <Icon name="check" size={16} className="mt-0.5" />
              {flash}
            </p>
          )}

          {shown.length === 0 ? (
            tab === "pending" ? (
              <EmptyState
                icon="check"
                title="Không có Lời dặn nào đang chờ"
                message="Mọi thứ đang ổn nha. Khi có việc cần bạn quyết, Momchi để ở đây."
              />
            ) : (
              <EmptyState
                title="Chưa có Lời dặn nào đã xử lý"
                message="Lời dặn bạn duyệt hoặc bỏ qua sẽ nằm ở đây."
              />
            )
          ) : (
            <ProposalList
              user={user}
              state={state}
              proposals={shown}
              onDecided={onDecided}
              onStale={reload}
            />
          )}
        </div>
        <HowItWorks state={state} />
      </div>
    </div>
  );
}

/** Cột phải: mỗi nút làm gì, mức tự động hiện tại, lối sang Quyền của Momchi. */
function HowItWorks({ state }: { state: UserState }) {
  const days = state.autonomy.snooze_days;
  const rows: { icon: IconName; title: string; text: string }[] = [
    {
      icon: "check",
      title: "Duyệt",
      text: "Momchi làm ngay. Việc chuyển tiền hoàn tác được trong Nhật ký 24 giờ.",
    },
    {
      icon: "swap",
      title: "Sửa",
      text: "Chọn Quỹ khác ngay trên thẻ, hoặc nhờ Momchi soạn lại trong Hỏi Momchi.",
    },
    {
      icon: "clock",
      title: "Bỏ qua",
      text: days > 0 ? `Momchi không hỏi lại việc này trong ${days} ngày.` : "Momchi bỏ qua việc này.",
    },
  ];
  return (
    <aside
      aria-labelledby="how-title"
      className="flex w-full max-w-[760px] flex-col gap-4 border-t border-line pt-6 xl:sticky xl:top-8 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6"
    >
      <h2 id="how-title" className="card-title">
        Mỗi nút làm gì
      </h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.title} className="flex items-start gap-3">
            <Icon name={r.icon} size={16} className="mt-0.5 text-muted" />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-ink">{r.title}</span>
              <span className="text-xs text-muted">{r.text}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1 border-t border-rule pt-4">
        <p className="text-sm text-ink">
          Mức mặc định: <span className="font-semibold">{levelLabel(state.autonomy.default_level)}</span>
        </p>
        <p className="text-xs text-muted">
          {state.autonomy.paused
            ? "Momchi đang tạm dừng: mọi việc chỉ là gợi ý."
            : "Việc nào bạn chưa cho phép thì Momchi chỉ hỏi ở đây."}
        </p>
        <Link to="/permissions" className="btn-text flex min-h-11 items-center gap-1 self-start text-sm">
          Đổi ở Quyền của Momchi
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
    </aside>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`tabular -mb-px min-h-11 border-b-2 text-sm ${
        active ? "border-ink font-semibold text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
