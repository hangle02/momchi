// WordWall: 4 hàng một chữ cỡ 180px (đủ chỗ cho dấu tiếng Việt, hàng cách nhau ≥ 16px); hàng chẵn chạy trái, hàng lẻ chạy phải. Hàng giữa màu ink,
// các hàng khác chuyển dần sang brand; 3 khung cuối thẻ nền lóe brand, chữ lúc đó trắng.
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import { mix } from "./WordReveal";
import { prog, useMeasure, type KineticProps } from "./common";

export type WordWallProps = KineticProps & {
  word: string;
  /** Số phách của thẻ (để biết lúc lóe nền ở cuối thẻ). */
  beats?: number;
  fontSize?: number;
};

const ROWS = 4;
const SPEED = 9; // px mỗi khung hình
const GAP = 0.5; // khoảng giữa hai chữ, theo em

export function WordWall({ bf, at = 0, word, beats = 4, fontSize = 180 }: WordWallProps) {
  const frame = useCurrentFrame();
  const probe = useMeasure<HTMLSpanElement>();
  const unit = probe.w > 0 ? probe.w : word.length * fontSize * 0.7;
  const period = unit + GAP * fontSize;
  const copies = Math.ceil((1920 + 2 * period) / period) + 1;
  const pitch = 274; // 4 hàng phủ kín chiều cao màn, khoảng trống giữa dấu hàng trên và dấu hàng dưới ≥ 16px
  const top = (1080 - pitch * ROWS) / 2 + 14;
  const t = Math.max(0, frame - bf(at));
  const pink = prog(frame, bf(at + 0.5), bf(at + 2));
  const flash = frame >= bf(at + beats) - 3 && frame < bf(at + beats);
  const rowStyle = { fontFamily: FONT.family, fontSize, fontWeight: FONT.extrabold, lineHeight: 1, whiteSpace: "nowrap" } as const;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: flash ? COLOR.brand : COLOR.bg }}>
      <span ref={probe.ref} style={{ ...rowStyle, position: "absolute", visibility: "hidden" }}>{word}</span>
      {Array.from({ length: ROWS }, (_, i) => {
        const toLeft = i % 2 === 0;
        const shift = (t * SPEED + i * period * 0.37) % period;
        const x = toLeft ? -shift - period : shift - 2 * period;
        const middle = i === Math.floor(ROWS / 2);
        const color = flash ? COLOR.onBrand : middle ? COLOR.text : mix(COLOR.textSoft, COLOR.brand, pink);
        return (
          <div
            key={i}
            style={{
              ...rowStyle, position: "absolute", left: 0, top: top + i * pitch, height: pitch, display: "flex", alignItems: "center",
              columnGap: GAP * fontSize, transform: `translateX(${x}px)`, color, opacity: middle || flash ? 1 : 0.55 + 0.45 * pink,
            }}
          >
            {Array.from({ length: copies }, (_, k) => (
              <span key={k}>{word}</span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
