/** Momchi's mark (spec §3): a magenta rounded tile with a drawn lowercase "m" of two arches —
 *  two pockets side by side, money kept in its place. Used in the shell and as Momchi's avatar. */
export default function MomchiMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      aria-hidden
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <rect width="28" height="28" rx="9" fill="var(--color-brand)" />
      <path
        d="M7.5 19.5v-6.2a3.1 3.1 0 0 1 6.2 0v6.2M13.7 13.3a3.1 3.1 0 0 1 6.2 0v6.2"
        fill="none"
        stroke="#fff"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
