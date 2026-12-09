// GlitchSlice: chữ ink khổng lồ cắt 6 lát ngang lệch nhau, nhảy 3 lần trong 1 phách rồi khớp lại.
// Mỗi lát lệch để lộ một bóng brand lệch ngược phía sau.
import { random, useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import { useMeasure, type KineticProps } from "./common";

export type GlitchSliceProps = KineticProps & {
  text: string;
  /** Hạt giống cho random(); đổi để có kiểu lệch khác. */
  seed?: string;
};

const SLICES = 6;
const JUMPS = 3;
const MAX_SHIFT = 170;

export function GlitchSlice({ bf, at = 0, text, seed = "glitch" }: GlitchSliceProps) {
  const frame = useCurrentFrame();
  const probe = useMeasure<HTMLSpanElement>();
  const fit = probe.w > 0 ? Math.min(340, (1760 / probe.w) * 100) : 200;
  const height = fit * 1.3;
  const start = bf(at);
  const jumpLen = (bf(at + 1) - start) / JUMPS;
  const j = Math.floor((frame - start) / jumpLen);
  const jumping = frame >= start && j >= 0 && j < JUMPS;

  const textStyle = { fontFamily: FONT.family, fontWeight: FONT.extrabold, color: COLOR.text, whiteSpace: "nowrap", lineHeight: `${height}px` } as const;
  const SHADOW_SHIFT = 0.45; // bóng brand lệch ngược chiều lát, bằng chừng ấy lần độ lệch
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <span ref={probe.ref} style={{ ...textStyle, position: "absolute", visibility: "hidden", fontSize: 100 }}>{text}</span>
      {frame >= start && (
        <div style={{ position: "absolute", left: 0, right: 0, top: (1080 - height) / 2, height }}>
          {Array.from({ length: SLICES }, (_, i) => {
            const mag = 0.25 + 0.75 * random(`${seed}-m-${j}-${i}`);
            const sign = random(`${seed}-s-${j}-${i}`) > 0.5 ? 1 : -1;
            const shift = jumping ? sign * mag * MAX_SHIFT : 0;
            const top = (i / SLICES) * 100;
            const bottom = 100 - ((i + 1) / SLICES) * 100 - (i < SLICES - 1 ? 0.3 : 0); // chồng nhẹ để không hở khe
            return (
              <div key={i} style={{ position: "absolute", inset: 0, clipPath: `inset(${top}% 0 ${Math.max(0, bottom)}% 0)` }}>
                {jumping && (
                  <div style={{ ...textStyle, color: COLOR.brand, fontSize: fit, textAlign: "center", position: "absolute", inset: 0, transform: `translateX(${-shift * SHADOW_SHIFT}px)` }}>{text}</div>
                )}
                <div style={{ ...textStyle, fontSize: fit, textAlign: "center", transform: `translateX(${shift}px)` }}>{text}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
