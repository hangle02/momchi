import { useState } from "react";
import { Link } from "react-router-dom";
import { dismiss, isDismissed } from "../../lib/homeDismiss";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";

export const guideKey = (user: string) => `momchi:guide-done:${user}`;

/** Mỗi chỗ trong app làm gì: ngắn gọn 1 dòng để người mới dễ nhìn. */
export const GUIDE_STEPS: { to: string; icon: IconName; title: string; body: string }[] = [
  { to: "/funds", icon: "funds", title: "Quỹ", body: "Tiền chia sẵn theo mục đích." },
  {
    to: "/rules",
    icon: "sliders",
    title: "Quy tắc",
    body: "Tự chia lương, cất tiền thừa. Chạm số để sửa.",
  },
  { to: "/pay", icon: "qr", title: "Thanh toán", body: "Quét mã hay chuyển tiền, trừ đúng Quỹ." },
  {
    to: "/chat",
    icon: "chat",
    title: "Hỏi Momchi",
    body: "Ghi chi tiêu, chỉnh kế hoạch bằng chat.",
  },
  { to: "/rescue", icon: "siren", title: "Cần tiền gấp", body: "Gom từ các Quỹ khi có việc gấp." },
  {
    to: "/actions",
    icon: "inbox",
    title: "Cần duyệt",
    body: "Tiền chỉ đi khi bạn bấm Duyệt.",
  },
];

/** Dải "Mới dùng Momchi?" trên Tổng quan: mặc định thu gọn 1 dòng để không đẩy Các Quỹ xuống dưới.
 *  Ẩn hẳn khi bấm × hoặc "Mình biết rồi". */
export default function AppGuide({
  user,
  defaultOpen = false,
}: {
  user: string;
  defaultOpen?: boolean;
}) {
  const [hidden, setHidden] = useState(() => isDismissed(guideKey(user)));
  const [open, setOpen] = useState(defaultOpen);
  if (hidden) return null;
  const close = () => {
    dismiss(guideKey(user));
    setHidden(true);
  };
  return (
    <section aria-labelledby="app-guide-title" className="card flex flex-col gap-3 !p-3.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="app-guide-list"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/10 text-brand-text">
            <Icon name="sparkle" size={16} />
          </span>
          <span id="app-guide-title" className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
            Mới dùng Momchi? Xem nhanh các mục
          </span>
          <Icon
            name="chevron-down"
            size={16}
            className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        <button
          type="button"
          aria-label="Ẩn hướng dẫn"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised"
          onClick={close}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      {open && (
        <div id="app-guide-list" className="flex flex-col gap-3 border-t border-rule pt-3">
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {GUIDE_STEPS.map((s) => (
              <li key={s.to}>
                <Link
                  to={s.to}
                  className="flex min-h-12 items-center gap-2.5 rounded-xl bg-raised px-3 py-2 hover:bg-active"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-brand-text">
                    <Icon name={s.icon} size={16} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold text-ink">{s.title}</span>
                    <span className="line-clamp-1 text-xs text-muted">{s.body}</span>
                  </span>
                  <Icon name="chevron-right" size={14} className="shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-secondary min-h-10 self-start text-sm" onClick={close}>
            Mình biết rồi
          </button>
        </div>
      )}
    </section>
  );
}
