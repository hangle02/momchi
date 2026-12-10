import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import Icon from "../ui/icons";

/** Bottom sheet như ví thật: điện thoại trượt từ đáy, màn rộng thì nổi giữa. Esc / chạm nền để đóng. */
export default function PaySheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Đóng" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[24px] bg-surface shadow-[0_-8px_24px_rgba(0,0,0,0.12)] outline-none lg:max-w-[480px] lg:rounded-[24px]"
      >
        <span aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-control lg:hidden" />
        <div className="flex items-center justify-between gap-2 px-4 pt-2 pb-1">
          <p className="text-base font-semibold text-ink">{title}</p>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-full hover:bg-raised"
            aria-label="Đóng"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 pb-[max(16px,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
