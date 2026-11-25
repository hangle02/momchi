import type { FundStatus } from "../../lib/types";
import Icon from "./icons";
import type { IconName } from "./icons";

/** Status by coverage (design.md §5): a pale pill with dark text of the same hue and a glyph —
 *  never colour alone, never emoji. */
export const STATUS_META: Record<FundStatus, { label: string; icon: IconName; box: string }> = {
  ok: { label: "Ổn", icon: "check", box: "bg-mint-soft text-mint-text" },
  watch: { label: "Cần lưu ý", icon: "alert", box: "bg-amber-soft text-amber-text" },
  tight: { label: "Cần vun vén", icon: "heart", box: "bg-coral-soft text-coral-text" },
};

export default function StatusBadge({
  status,
  className = "",
}: {
  status: FundStatus;
  className?: string;
}) {
  const m = STATUS_META[status];
  return (
    <span
      data-status={status}
      className={`inline-flex h-6 flex-none items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${m.box} ${className}`}
    >
      <Icon name={m.icon} size={12} />
      {m.label}
    </span>
  );
}
