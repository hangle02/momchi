import type { FundCoverId } from "../../lib/fundCovers";

/** Tiny pink square MoMo mark placed next to fund balances (matches MoMo Quỹ UI). */
export function MoMoMiniBadge({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden
      focusable="false"
      className="shrink-0 rounded-[5px] shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
    >
      <rect width="20" height="20" rx="5" fill="#D82D8B" />
      <text
        x="10"
        y="9.2"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="6.4"
        fontWeight="800"
        fontFamily="system-ui, sans-serif"
        letterSpacing="-0.2"
      >
        mo
      </text>
      <text
        x="10"
        y="15.8"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="6.4"
        fontWeight="800"
        fontFamily="system-ui, sans-serif"
        letterSpacing="-0.2"
      >
        mo
      </text>
    </svg>
  );
}

/** Bespoke pastel vector artwork anchored on the right of a MoMo-style fund banner card. */
export default function FundCoverArt({
  coverId,
  className = "inset-y-0 right-0 w-[68%] sm:w-[58%]",
}: {
  coverId: FundCoverId;
  /** Vị trí và cỡ khung hình (mặc định: nửa phải thẻ ở màn Quỹ). */
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute overflow-hidden select-none ${className}`}
    >
      <svg
        viewBox="0 0 260 150"
        fill="none"
        preserveAspectRatio="xMaxYMid slice"
        className="h-full w-full"
      >
        {coverId === "reward" && <RewardArt />}
        {coverId === "food" && <FoodArt />}
        {coverId === "saving" && <SavingArt />}
        {coverId === "bills" && <BillsArt />}
        {coverId === "transport" && <TransportArt />}
        {coverId === "fun" && <FunArt />}
        {coverId === "sprout" && <SproutArt />}
      </svg>
    </div>
  );
}

function RewardArt() {
  return (
    <g>
      {/* Sparkles */}
      <path d="M58 48l5 14 14 5-14 5-5 14-5-14-14-5 14-5Z" stroke="#EAB308" strokeWidth="2.2" fill="#FEF08A" fillOpacity="0.45" />
      <path d="M225 84l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" stroke="#EAB308" strokeWidth="2" fill="#FEF08A" fillOpacity="0.45" />
      <path d="M88 94l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" stroke="#F59E0B" strokeWidth="1.6" />
      {/* Phone frame */}
      <rect x="112" y="14" width="92" height="132" rx="14" fill="#F472B6" stroke="#9D174D" strokeWidth="2.4" />
      <rect x="120" y="24" width="76" height="114" rx="8" fill="#FCE7F3" stroke="#9D174D" strokeWidth="1.8" />
      {/* Burst */}
      <path d="M98 62c12-16 32-18 46-6l-8 42-40-8c-8-8-8-18 2-28Z" fill="#FFFFFF" fillOpacity="0.88" stroke="#E9D5FF" strokeWidth="2" />
      {/* Banknote */}
      <path d="M126 52c24-12 46 6 54 32l-30 14c-8-22-24-32-38-28Z" fill="#F9A8D4" stroke="#9D174D" strokeWidth="2" />
      <circle cx="152" cy="70" r="8" fill="#FCE7F3" stroke="#9D174D" strokeWidth="1.6" />
      {/* Gift box */}
      <path d="M108 92l54-18 32 38-54 22Z" fill="#FBCFE8" stroke="#9D174D" strokeWidth="2" />
      <path d="M108 92l32 42 54-22" stroke="#9D174D" strokeWidth="1.8" />
      {/* Coins */}
      <circle cx="144" cy="30" r="11" fill="#FACC15" stroke="#A16207" strokeWidth="2" />
      <circle cx="164" cy="40" r="9" fill="#FDE047" stroke="#A16207" strokeWidth="1.8" />
      <circle cx="168" cy="59" r="9.5" fill="#FACC15" stroke="#A16207" strokeWidth="1.8" />
    </g>
  );
}

function FoodArt() {
  return (
    <g>
      {/* Fluffy clouds */}
      <path
        d="M15 150c0-24 18-44 42-44 10 0 19 3 27 9 8-19 27-32 49-32 23 0 42 14 50 34 8-5 18-8 28-8 25 0 46 18 49 41H15Z"
        fill="#FFFFFF"
        fillOpacity="0.65"
      />
      <circle cx="165" cy="94" r="34" fill="#FFFFFF" fillOpacity="0.45" />
      {/* Sparkles */}
      <path d="M105 34l3.5 9.5 9.5 3.5-9.5 3.5-3.5 9.5-3.5-9.5-9.5-3.5 9.5-3.5Z" stroke="#EA580C" strokeWidth="1.6" strokeOpacity="0.7" />
      <path d="M64 62l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5Z" stroke="#EA580C" strokeWidth="1.5" strokeOpacity="0.65" />
      {/* Spiral ribbon */}
      <path d="M172 30c8 12 4 28-8 32-12 4-20-6-14-14 6-8 22 0 26 18 4 14-4 28-14 34" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      {/* Confetti tickets / vouchers */}
      <g transform="translate(46 72) rotate(-18)">
        <rect width="38" height="24" rx="4" fill="#FDBA74" fillOpacity="0.45" stroke="#C2410C" strokeWidth="1.6" />
        <circle cx="19" cy="12" r="5" stroke="#C2410C" strokeWidth="1.4" />
      </g>
      <g transform="translate(198 62) rotate(22)">
        <rect width="34" height="22" rx="4" fill="#FED7AA" fillOpacity="0.6" stroke="#C2410C" strokeWidth="1.6" />
        <path d="M9 11h16" stroke="#C2410C" strokeWidth="1.4" strokeLinecap="round" />
      </g>
      {/* Stylized noodle bowl */}
      <path d="M138 102h52a26 26 0 0 1-52 0Z" fill="#FB923C" fillOpacity="0.8" stroke="#9A3412" strokeWidth="2" />
      <path d="M150 128h28M156 80c0 6 4 6 4 12s-4 6-4 10M168 78c0 6 4 6 4 12s-4 6-4 10" stroke="#9A3412" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M175 76l22-14M180 82l24-10" stroke="#9A3412" strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

function SavingArt() {
  return (
    <g>
      {/* Subtle coin pillars in background */}
      <ellipse cx="222" cy="100" rx="28" ry="12" fill="#93C5FD" fillOpacity="0.3" />
      <rect x="194" y="100" width="56" height="44" fill="#93C5FD" fillOpacity="0.2" />
      {/* Upward chart */}
      <path d="M52 84l18-16 14 10 22-26" stroke="#DB2777" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M96 52h10v10" stroke="#DB2777" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* Jar */}
      <rect x="128" y="48" width="52" height="72" rx="14" fill="#FFFFFF" fillOpacity="0.72" stroke="#BE185D" strokeWidth="2.2" />
      <rect x="132" y="40" width="44" height="10" rx="4" fill="#FBCFE8" stroke="#BE185D" strokeWidth="2" />
      {/* Coins inside jar */}
      <ellipse cx="154" cy="108" rx="18" ry="6" fill="#F472B6" stroke="#9D174D" strokeWidth="1.6" />
      <ellipse cx="146" cy="99" rx="12" ry="4.5" fill="#EC4899" stroke="#9D174D" strokeWidth="1.5" />
      <ellipse cx="163" cy="95" rx="11" ry="4.5" fill="#F9A8D4" stroke="#9D174D" strokeWidth="1.5" />
      {/* Falling coins */}
      <circle cx="154" cy="24" r="9" fill="#EC4899" stroke="#9D174D" strokeWidth="1.8" />
      <circle cx="162" cy="44" r="8" fill="#F472B6" stroke="#9D174D" strokeWidth="1.8" />
      <circle cx="148" cy="64" r="7.5" fill="#EC4899" stroke="#9D174D" strokeWidth="1.6" />
      {/* Isometric receipt / note */}
      <path d="M84 114l36-16 26 16-36 16Z" fill="#FFFFFF" fillOpacity="0.9" stroke="#BE185D" strokeWidth="1.6" />
      <path d="M188 106l32-12 24 14-32 14Z" fill="#FCE7F3" fillOpacity="0.9" stroke="#BE185D" strokeWidth="1.6" />
    </g>
  );
}

function BillsArt() {
  return (
    <g>
      <circle cx="195" cy="95" r="56" fill="#FFFFFF" fillOpacity="0.45" />
      {/* House */}
      <path d="M138 66l42-32 42 32v56h-84Z" fill="#FFFFFF" fillOpacity="0.88" stroke="#1D4ED8" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M128 72l52-40 52 40" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="166" y="88" width="28" height="34" rx="4" fill="#93C5FD" stroke="#1D4ED8" strokeWidth="1.8" />
      {/* Receipt badge */}
      <rect x="96" y="76" width="38" height="48" rx="6" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="1.8" />
      <path d="M105 90h20M105 100h20M105 110h12" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" />
      {/* Sparkle */}
      <path d="M98 42l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" stroke="#3B82F6" strokeWidth="1.6" />
    </g>
  );
}

function TransportArt() {
  return (
    <g>
      {/* Curved road */}
      <path d="M40 142c35-42 85-16 128-56 26-24 56-34 86-22" stroke="#0F766E" strokeOpacity="0.25" strokeWidth="22" strokeLinecap="round" fill="none" />
      <path d="M40 142c35-42 85-16 128-56 26-24 56-34 86-22" stroke="#FFFFFF" strokeWidth="2.2" strokeDasharray="7 7" strokeLinecap="round" fill="none" />
      {/* Stylized scooter */}
      <circle cx="136" cy="108" r="13" fill="#FFFFFF" stroke="#0D5C55" strokeWidth="2.4" />
      <circle cx="192" cy="108" r="13" fill="#FFFFFF" stroke="#0D5C55" strokeWidth="2.4" />
      <path d="M136 108h36l12-34h-18M174 60h12l8 48M124 84h30l8 16" stroke="#0D5C55" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="130" y="74" width="24" height="10" rx="5" fill="#5EEAD4" stroke="#0D5C55" strokeWidth="1.8" />
      {/* Speed lines */}
      <path d="M74 72h26M64 84h22" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.6" />
    </g>
  );
}

function FunArt() {
  return (
    <g>
      <circle cx="190" cy="78" r="54" fill="#FFFFFF" fillOpacity="0.5" />
      {/* Mountain / Flag */}
      <path d="M108 130l44-58 32 42 20-24 34 40Z" fill="#FBCFE8" stroke="#9D174D" strokeWidth="2" strokeLinejoin="round" />
      <path d="M152 72V38M152 38h28l-6 10 6 10h-28" fill="#F472B6" stroke="#9D174D" strokeWidth="2" strokeLinejoin="round" />
      {/* Ticket */}
      <g transform="translate(86 58) rotate(-14)">
        <rect width="48" height="28" rx="6" fill="#FFFFFF" stroke="#BE185D" strokeWidth="2" />
        <path d="M32 4v20" stroke="#BE185D" strokeWidth="1.6" strokeDasharray="3 3" />
        <path d="M10 14h14" stroke="#F472B6" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <path d="M214 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" stroke="#DB2777" strokeWidth="1.6" />
    </g>
  );
}

function SproutArt() {
  return (
    <g>
      <circle cx="182" cy="84" r="52" fill="#FFFFFF" fillOpacity="0.55" />
      {/* Coin pot */}
      <ellipse cx="174" cy="116" rx="34" ry="11" fill="#86EFAC" stroke="#166534" strokeWidth="2" />
      <path d="M140 116v14c0 6 15 11 34 11s34-5 34-11v-14" fill="#4ADE80" fillOpacity="0.6" stroke="#166534" strokeWidth="2" />
      {/* Sprout */}
      <path d="M174 116V62" stroke="#166534" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M174 78c-22 0-34-14-34-30 22 0 34 14 34 30Z" fill="#86EFAC" stroke="#166534" strokeWidth="2" strokeLinejoin="round" />
      <path d="M174 90c20 0 32-12 32-26-20 0-32 12-32 26Z" fill="#4ADE80" stroke="#166534" strokeWidth="2" strokeLinejoin="round" />
      {/* Coins */}
      <circle cx="118" cy="76" r="10" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.8" />
      <circle cx="222" cy="60" r="8" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.8" />
    </g>
  );
}
