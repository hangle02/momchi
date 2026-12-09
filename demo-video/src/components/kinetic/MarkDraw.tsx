// MarkDraw: vẽ nét MomchiMark (stroke-dashoffset) trong lúc xoay 90°, rồi tên "Momchi" trồi lên bên dưới.
// Path SVG chép từ frontend/src/components/ui/MomchiMark.tsx (viewBox 28 × 28).
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import { MASK_PAD, inOutCubic, outCubic, prog, type KineticProps } from "./common";

const TILE = { width: 28, height: 28, rx: 9 };
const M_PATH = "M7.5 19.5v-6.2a3.1 3.1 0 0 1 6.2 0v6.2M13.7 13.3a3.1 3.1 0 0 1 6.2 0v6.2";
const TILE_PATH = `M${TILE.rx} 0H${28 - TILE.rx}a${TILE.rx} ${TILE.rx} 0 0 1 ${TILE.rx} ${TILE.rx}V${28 - TILE.rx}a${TILE.rx} ${TILE.rx} 0 0 1 -${TILE.rx} ${TILE.rx}H${TILE.rx}a${TILE.rx} ${TILE.rx} 0 0 1 -${TILE.rx} -${TILE.rx}V${TILE.rx}a${TILE.rx} ${TILE.rx} 0 0 1 ${TILE.rx} -${TILE.rx}Z`;

export type MarkDrawProps = KineticProps & {
  /** Cạnh của biểu tượng, px. */
  size?: number;
  name?: string;
  nameSize?: number;
};

/** Nét vẽ theo độ dài đã chuẩn hoá (pathLength = 1). Tiến độ 0 thì ẩn hẳn để đầu nét tròn không hiện chấm. */
function Stroke({ d, p, color, width }: { d: string; p: number; color: string; width: number }) {
  return (
    <path
      d={d} pathLength={1} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"
      strokeDasharray={`${p} 1.01`} strokeDashoffset={0} opacity={p <= 0.001 ? 0 : 1}
    />
  );
}

export function MarkDraw({ bf, at = 0, size = 280, name = "Momchi", nameSize = Math.round(size * 0.42) }: MarkDrawProps) {
  const frame = useCurrentFrame();
  const tileP = prog(frame, bf(at), bf(at + 1.2), inOutCubic);
  const fillP = prog(frame, bf(at + 1), bf(at + 1.6));
  const mP = prog(frame, bf(at + 1), bf(at + 2.2), inOutCubic);
  const spin = -90 * (1 - prog(frame, bf(at), bf(at + 2.2), outCubic));
  const nameP = prog(frame, bf(at + 2.2), bf(at + 2.2) + 8, outCubic);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: Math.round(size * 0.12) }}>
      <svg width={size} height={size} viewBox="0 0 28 28" style={{ transform: `rotate(${spin}deg)`, overflow: "visible" }}>
        <path d={TILE_PATH} fill={COLOR.brand} opacity={fillP} />
        <Stroke d={TILE_PATH} p={tileP} color={COLOR.brand} width={0.5} />
        <Stroke d={M_PATH} p={mP} color={COLOR.onBrand} width={2.3} />
      </svg>
      <span style={{ display: "inline-block", overflow: "hidden", padding: `${MASK_PAD} 0.1em`, margin: `-${MASK_PAD} 0` }}>
        <span
          style={{
            display: "inline-block", fontFamily: FONT.family, fontSize: nameSize, fontWeight: FONT.semibold, color: COLOR.text,
            transform: `translateY(${(1 - nameP) * 110}%)`,
          }}
        >
          {name}
        </span>
      </span>
    </div>
  );
}
