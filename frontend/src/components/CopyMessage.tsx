import { useRef, useState } from "react";
import Icon from "./icons";

interface CopyMessageProps {
  text: string;
  /** Tiêu đề nhỏ phía trên (VD "Tin nhắn Momchi soạn sẵn"). */
  title?: string;
}

/** Tin Momchi soạn sẵn để người dùng TỰ copy và gửi (Momchi không gửi thay, design.md §7D).
 *  Một well (không viền) chứa ô chỉ đọc và nút "Sao chép" phụ. */
export default function CopyMessage({
  text,
  title = "Tin Momchi soạn sẵn, bạn tự gửi nha",
}: CopyMessageProps) {
  const [copied, setCopied] = useState<"yes" | "manual" | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      // Trình duyệt chặn clipboard: chọn sẵn chữ để bạn tự sao chép.
      area.current?.focus();
      area.current?.select();
      setCopied("manual");
    }
  };

  return (
    <div className="well flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <Icon name="chat" size={14} />
        {title}
      </p>
      <textarea
        ref={area}
        readOnly
        value={text}
        rows={Math.min(8, Math.max(2, Math.ceil(text.length / 56)))}
        aria-label={title}
        onFocus={(e) => e.currentTarget.select()}
        className="max-h-60 w-full resize-none rounded-xl border [field-sizing:content] border-line bg-surface px-3 py-2 text-sm leading-5 text-ink"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className="btn btn-secondary min-h-11 lg:min-h-9">
          <Icon name="copy" size={16} />
          Sao chép
        </button>
        {copied && (
          <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-mint-text">
            {copied === "yes" && <Icon name="check" size={14} />}
            {copied === "yes"
              ? "Đã sao chép, bạn dán vào tin nhắn nha."
              : "Bạn nhấn giữ rồi chọn Sao chép giúp Momchi nha."}
          </p>
        )}
      </div>
    </div>
  );
}
