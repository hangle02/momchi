import { useState } from "react";
import { Link } from "react-router-dom";
import { dismiss, isDismissed } from "../../lib/homeDismiss";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";

export const guideKey = (user: string) => `momchi:guide-done:${user}`;

/** Mỗi chỗ trong app làm gì: người mới vào hay không biết quy tắc ở đâu, Cần duyệt là gì. */
export const GUIDE_STEPS: { to: string; icon: IconName; title: string; body: string }[] = [
  { to: "/funds", icon: "funds", title: "Quỹ", body: "Tiền chia sẵn theo việc: ăn uống, nhà, dự phòng…" },
  {
    to: "/rules",
    icon: "sliders",
    title: "Quy tắc",
    body: "Việc Momchi tự làm mỗi ngày (chia lương, giữ hạn mức). Chạm số gạch chân để sửa.",
  },
  { to: "/pay", icon: "qr", title: "Thanh toán", body: "Quét mã hay chuyển tiền, Momchi trừ đúng Quỹ." },
  {
    to: "/chat",
    icon: "chat",
    title: "Hỏi Momchi",
    body: "Nhắn như với bạn: ghi khoản chi, thêm tiền vào Quỹ, hỏi còn tiêu được bao nhiêu.",
  },
  { to: "/rescue", icon: "siren", title: "Cần tiền gấp", body: "Gom tiền từ các Quỹ, nhờ người thân khi cần." },
  {
    to: "/actions",
    icon: "inbox",
    title: "Cần duyệt",
    body: "Momchi chỉ soạn Lời dặn, tiền chỉ đi khi bạn bấm Duyệt.",
  },
];

/** Thẻ "Momchi có gì?" trên Tổng quan cho người mới. Ẩn hẳn khi bấm "Mình biết rồi". */
export default function AppGuide({ user }: { user: string }) {
  const [hidden, setHidden] = useState(() => isDismissed(guideKey(user)));
  if (hidden) return null;
  const close = () => {
    dismiss(guideKey(user));
    setHidden(true);
  };
  return (
    <section aria-labelledby="app-guide-title" className="card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="app-guide-title" className="card-title">
            Mới dùng Momchi? Xem nhanh mỗi chỗ làm gì nha
          </h2>
          <p className="text-sm text-muted">Chạm vào mục nào để mở mục đó.</p>
        </div>
        <button type="button" aria-label="Ẩn hướng dẫn" className="btn-text p-1" onClick={close}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <ul className="flex flex-col divide-y divide-rule">
        {GUIDE_STEPS.map((s) => (
          <li key={s.to}>
            <Link to={s.to} className="flex min-h-14 items-center gap-3 py-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/10 text-brand-text">
                <Icon name={s.icon} size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold text-ink">{s.title}</span>
                <span className="text-xs text-muted">{s.body}</span>
              </span>
              <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-secondary self-start" onClick={close}>
        Mình biết rồi
      </button>
    </section>
  );
}
