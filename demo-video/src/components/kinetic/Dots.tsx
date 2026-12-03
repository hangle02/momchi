// Dots: ba chấm trắng nảy theo phách (mỗi chấm trễ vài khung so với chấm trước).
import { interpolate, useCurrentFrame } from "remotion";
import { COLOR } from "../../theme";
import { beatIndexAt, clamp, inOutCubic, outCubic, prog, type KineticProps } from "./common";

export type DotsProps = KineticProps & {
  count?: number;
  size?: number;
};

const LAG = 2; // khung hình trễ giữa hai chấm
const HOP = 10; // khung hình từ lúc nảy tới lúc chạm lại

export function Dots({ bf, at = 0, count = 3, size = 30 }: DotsProps) {
  const frame = useCurrentFrame();
  return (
    <div style={{ display: "flex", gap: size * 0.8, height: size * 3, alignItems: "flex-end" }}>
      {Array.from({ length: count }, (_, i) => {
        const f = frame - i * LAG;
        const k = beatIndexAt(bf, f);
        const born = prog(frame, bf(at) + i * LAG, bf(at) + i * LAG + 6, outCubic);
        const local = k >= at ? f - bf(k) : HOP;
        const hump = interpolate(local, [0, HOP / 2, HOP], [0, 1, 0], { ...clamp, easing: inOutCubic });
        return (
          <div
            key={i}
            style={{
              width: size, height: size, borderRadius: size / 2, background: COLOR.text,
              transform: `translateY(${-hump * size * 1.6}px) scale(${born})`,
            }}
          />
        );
      })}
    </div>
  );
}
