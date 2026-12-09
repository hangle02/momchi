// AmpPair: hai cụm chữ hai bên, dấu "&" xám 200px đậm (nhân vật chính) ở giữa, một đường cong mảnh có mũi tên tự vẽ quanh "&".
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import { inOutCubic, outCubic, prog, type KineticProps } from "./common";
import { WordReveal } from "./WordReveal";

export type AmpPairProps = KineticProps & {
  left: string;
  right: string;
  fontSize?: number;
};

// Đường cong (toạ độ quanh tâm "&"): từ trái dưới vòng lên trên, rơi xuống bên phải; mũi tên ở cuối.
const P0 = [-125, 85], P1 = [-215, -235], P2 = [195, -245], P3 = [150, 55];
const CURVE = `M${P0} C${P1} ${P2} ${P3}`;
const HEAD = (() => {
  const back = Math.atan2(P2[1] - P3[1], P2[0] - P3[0]); // hướng ngược lại từ đầu mũi tên
  const wing = (da: number) => `M${P3[0]} ${P3[1]}l${Math.cos(back + da) * 34} ${Math.sin(back + da) * 34}`;
  return [wing(0.5), wing(-0.5)];
})();

export function AmpPair({ bf, at = 0, left, right, fontSize = 150 }: AmpPairProps) {
  const frame = useCurrentFrame();
  const ampP = prog(frame, bf(at + 0.5), bf(at + 0.5) + 10, outCubic);
  const curveP = prog(frame, bf(at + 1.2), bf(at + 3.2), inOutCubic);
  const headP = prog(frame, bf(at + 3.2), bf(at + 3.6));
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 1920 }}>
      <div style={{ width: 640, display: "flex", justifyContent: "flex-end" }}>
        <WordReveal bf={bf} at={at} text={left} fontSize={fontSize} />
      </div>
      <div style={{ width: 640, height: 240, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span
          style={{
            fontFamily: FONT.family, fontSize: 200, fontWeight: FONT.extrabold, lineHeight: 1, color: COLOR.textSoft, opacity: ampP,
            transform: `scale(${0.6 + 0.4 * ampP})`, display: "inline-block",
          }}
        >
          &amp;
        </span>
        <svg width={700} height={560} viewBox="-350 -280 700 560" style={{ position: "absolute", left: "50%", top: "50%", marginLeft: -350, marginTop: -280 }}>
          <path
            d={CURVE} pathLength={1} fill="none" stroke={COLOR.textSoft} strokeWidth={2.5} strokeLinecap="round"
            strokeDasharray={`${curveP} 1.01`} opacity={curveP <= 0.001 ? 0 : 1}
          />
          {HEAD.map((d, i) => (
            <path
              key={i} d={d} pathLength={1} fill="none" stroke={COLOR.textSoft} strokeWidth={2.5} strokeLinecap="round"
              strokeDasharray={`${headP} 1.01`} opacity={headP <= 0.001 ? 0 : 1}
            />
          ))}
        </svg>
      </div>
      <div style={{ width: 640, display: "flex", justifyContent: "flex-start" }}>
        <WordReveal bf={bf} at={at + 1} text={right} fontSize={fontSize} />
      </div>
    </div>
  );
}
