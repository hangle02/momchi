import type { ReactNode } from "react";
import MomchiMark from "./MomchiMark";

interface MomchiBubbleProps {
  children: ReactNode;
  /** Buttons / proposal cards that come with the message (e.g. in chat). */
  actions?: ReactNode;
  className?: string;
}

/** A message from Momchi (mark + bubble) for insights and chat (design.md §8). */
export default function MomchiBubble({ children, actions, className = "" }: MomchiBubbleProps) {
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <MomchiMark size={28} className="mt-0.5" />
      <div className="min-w-0 max-w-[85%] flex-1">
        <p className="sr-only">Momchi nói:</p>
        <div className="rounded-2xl rounded-tl-md bg-raised px-4 py-3 text-sm leading-6 text-ink">
          {children}
        </div>
        {actions && <div className="mt-3 flex flex-col gap-3">{actions}</div>}
      </div>
    </div>
  );
}
