import { useState } from "react";
import type { Child } from "../../lib/family";
import type { FamilyMeta } from "../../lib/familyStore";
import type { FamilyMemberView } from "../../lib/types";
import CopyMessage from "../ui/CopyMessage";
import { Avatar, Section } from "./parts";

const ROLE_TEXT = { owner: "Ba mẹ, người tạo nhà", parent: "Ba mẹ, cùng quản lý", child: "Con" } as const;

/** Ai gỡ được ai: ba mẹ gỡ được con; chỉ người tạo nhà gỡ được ba/mẹ cùng quản lý. Không gỡ chính mình. */
export function canRemove(viewer: FamilyMeta["role"], m: FamilyMemberView): boolean {
  if (m.is_me || m.role === "owner" || viewer === "child") return false;
  return m.role === "child" || viewer === "owner";
}

/** Ai đang ở trong Nhà Mình, mã mời ba/mẹ còn lại (chỉ ba mẹ thấy), gỡ khỏi nhà, rời nhà. */
export default function FamilyMembers({
  meta,
  children,
  onLeave,
  onRemove,
}: {
  meta: FamilyMeta;
  children: Child[];
  onLeave?: () => Promise<void>;
  /** Trả câu lỗi, null khi gỡ được. */
  onRemove?: (memberId: string) => Promise<string | null>;
}) {
  const [ask, setAsk] = useState(false);
  const nameOf = (id: string | null) => children.find((c) => c.id === id)?.name;
  return (
    <Section title="Thành viên">
      <ul className="flex flex-col divide-y divide-rule">
        {meta.members.map((m, i) => (
          <MemberRow
            key={m.id}
            m={m}
            index={i}
            childName={m.role === "child" ? nameOf(m.child_id) : undefined}
            onRemove={onRemove && canRemove(meta.role, m) ? () => onRemove(m.id) : undefined}
          />
        ))}
      </ul>
      {meta.parent_code && (
        <div className="flex flex-col gap-2 rounded-tile bg-raised px-3 py-3">
          <p className="text-sm text-ink">
            Mời ba/mẹ còn lại cùng quản lý:{" "}
            <span className="tabular font-semibold tracking-wide">{meta.parent_code}</span>
          </p>
          <CopyMessage
            title="Lời mời gửi ba/mẹ"
            text={`Mình mời bạn cùng quản lý Nhà Mình trên Momchi nha. Bạn vào Nhà Mình, bấm "Nhập mã cùng quản lý" rồi nhập mã ${meta.parent_code}.`}
          />
        </div>
      )}
      {onLeave &&
        (ask ? (
          <p className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted">Rời rồi bạn quay về Nhà Mình của riêng bạn.</span>
            <button
              type="button"
              onClick={() => void onLeave().finally(() => setAsk(false))}
              className="font-semibold text-coral-text hover:underline"
            >
              Rời luôn
            </button>
            <button type="button" onClick={() => setAsk(false)} className="text-muted hover:underline">
              Thôi
            </button>
          </p>
        ) : (
          <button type="button" onClick={() => setAsk(true)} className="btn-text self-start text-sm">
            Rời Nhà Mình này
          </button>
        ))}
    </Section>
  );
}

function MemberRow({
  m,
  index,
  childName,
  onRemove,
}: {
  m: FamilyMemberView;
  index: number;
  childName?: string;
  onRemove?: () => Promise<string | null>;
}) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="flex flex-col gap-2 py-2.5">
      <div className="flex items-center gap-3">
        <Avatar name={m.name} index={index} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {m.name}
            {m.is_me && <span className="font-normal text-muted"> (bạn)</span>}
          </p>
          <p className="text-xs text-muted">
            {ROLE_TEXT[m.role]}
            {childName ? ` · là ${childName} trong nhà` : ""}
          </p>
        </div>
        {onRemove && !ask && (
          <button type="button" onClick={() => setAsk(true)} className="btn-text shrink-0 text-sm">
            Gỡ khỏi nhà
          </button>
        )}
      </div>
      {onRemove && ask && (
        <div className="flex flex-col gap-2 rounded-tile bg-raised px-3 py-2.5 text-sm">
          <p className="text-ink">
            {m.role === "child"
              ? `Gỡ ${m.name} khỏi nhà? Tiền và lịch sử của ${childName ?? "con"} vẫn giữ nguyên, ${childName ?? "con"} có mã mới để gửi lại đúng người.`
              : `Gỡ ${m.name} khỏi nhà? ${m.name} sẽ không thấy Nhà Mình này nữa.`}
          </p>
          {error && (
            <p role="alert" className="text-coral-text">
              {error}
            </p>
          )}
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const err = await onRemove();
                setBusy(false);
                if (err) setError(err);
                else setAsk(false);
              }}
              className="font-semibold text-coral-text hover:underline"
            >
              {busy ? "Đang gỡ…" : "Gỡ luôn"}
            </button>
            <button type="button" onClick={() => setAsk(false)} className="text-muted hover:underline">
              Thôi
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
