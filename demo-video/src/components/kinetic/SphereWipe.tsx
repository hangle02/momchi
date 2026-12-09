// SphereWipe: khối tròn amber lăn từ phải vào giữa, phóng to phủ nửa màn phải, chữ cũ bị đẩy sang trái.
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import { inOutCubic, outCubic, prog, useMeasure, type KineticProps } from "./common";

export type SphereWipeProps = KineticProps & {
  text: string;
  /** Số lớn (vd "03") hiện trên khối tròn khi nó đã phủ nửa màn. */
  label?: string;
  fontSize?: number;
};

const CY = 540;
const R0 = 130;
const R1 = 760;
const ROLL_FROM = 2150;
const ROLL_TO = 1500;
const GROW_TO = 1560;

export function SphereWipe({ bf, at = 0, text, label, fontSize = 124 }: SphereWipeProps) {
  const frame = useCurrentFrame();
  const box = useMeasure<HTMLDivElement>();
  const lines = text.includes("\n") ? text.split("\n") : (() => {
    const words = text.split(" ");
    return words.length >= 3 ? [words[0], words.slice(1).join(" ")] : [text];
  })();

  const roll = prog(frame, bf(at + 0.3), bf(at + 1.7), outCubic);
  const grow = prog(frame, bf(at + 1.7), bf(at + 3), inOutCubic);
  const r = R0 + (R1 - R0) * grow;
  const cx = ROLL_FROM + (ROLL_TO - ROLL_FROM) * roll + (GROW_TO - ROLL_TO) * grow;

  const w = box.w || 700;
  const natural = 960 + w / 2; // cạnh phải của chữ khi đứng giữa màn
  const edge = cx - r; // cạnh trái của khối tròn
  const right = Math.min(natural, edge - 60);
  const labelP = prog(frame, bf(at + 2.6), bf(at + 2.6) + 8, outCubic);

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div
        ref={box.ref}
        style={{
          position: "absolute", right: 1920 - right, top: 0, bottom: 0, display: "flex", flexDirection: "column", justifyContent: "center",
          fontFamily: FONT.family, fontSize, fontWeight: FONT.extrabold, lineHeight: 1.12, color: COLOR.text, whiteSpace: "nowrap",
        }}
      >
        {lines.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <radialGradient id="sphere-amber" cx="0.5" cy="0.5" r="0.5" fx="0.36" fy="0.3">
            <stop offset="0" stopColor={COLOR.amberLight} />
            <stop offset="0.55" stopColor={COLOR.amber} />
            <stop offset="1" stopColor={COLOR.amberDark} />
          </radialGradient>
        </defs>
        <circle cx={cx} cy={CY} r={r} fill="url(#sphere-amber)" />
      </svg>
      {label && (
        <div
          style={{
            position: "absolute", left: 1000, right: 0, top: 0, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: FONT.family, fontSize: 460, fontWeight: FONT.extrabold, color: COLOR.text, opacity: 0.9 * labelP,
            transform: `translateY(${(1 - labelP) * 40}px)`,
          }}
        >
          {label}
        </div>
      )}
    </div>
  );
}
