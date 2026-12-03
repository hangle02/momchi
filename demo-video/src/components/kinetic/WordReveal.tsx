// WordReveal: mỗi chữ trồi từ dưới lên sau mặt nạ cắt ngang, nhả nhanh như ref.MP4 (~0,1 s mỗi chữ); chữ nhấn có màu brand ngay khi hiện.
// Chữ vào: trồi + mờ → rõ (blur 6px → 0) + scale 0.9 → 1 + nghiêng 4° → 0, 7 khung.
// Chữ sống: cả khối trôi chậm suốt cảnh; cụm nhấn có vệt tô (bút highlight) chạy trái → phải sau khi hiện xong,
// (đã bỏ trôi và nảy theo phách: chữ hiện xong thì đứng yên). Chữ ra: 5 khung cuối cảnh, từng chữ bay lên + mờ đi, lệch nhau 1 khung.
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import {
  DRIFT_SCALE, MASK_PAD, driftTransform, exitProgress, inAccent, inOutQuad, outCubic, prog, splitLines,
  useSceneFrames, type KineticProps,
} from "./common";

export type WordRevealProps = KineticProps & {
  text: string;
  /** Cụm chữ nhấn (màu brand), nằm nguyên văn trong `text`. */
  accent?: string;
  fontSize?: number;
  weight?: number;
  color?: string;
  align?: "left" | "center";
  /** Số phách giữa hai chữ liên tiếp (mặc định WORD_GAP). */
  gap?: number;
  /** Scale cuối cảnh của khối trôi chậm (mặc định DRIFT_SCALE); `false` khi bên ngoài đã bọc khối trôi chung. */
  drift?: number | false;
  /** Số khung của cảnh (cho chữ ra và khối trôi); bên gọi truyền từ timeline. */
  sceneFrames?: number;
};

/** Phách giữa hai chữ: 0,2 phách ≈ 0,1 s ở 115 BPM, như nhịp nhả chữ của ref.MP4. */
export const WORD_GAP = 0.2;
/** Số khung mỗi chữ để vào xong. */
export const RISE_FRAMES = 7;
const HIGHLIGHT_FRAMES = 8;

type Item = { w: string; line: number; k: number; accent: boolean; rank: number };

export function WordReveal({
  bf, at = 0, text, accent, fontSize = 64, weight = FONT.extrabold, color = COLOR.text, align = "left", gap = WORD_GAP,
  drift = DRIFT_SCALE, sceneFrames: sceneFramesProp,
}: WordRevealProps) {
  const frame = useCurrentFrame();
  const sceneFrames = useSceneFrames(sceneFramesProp);
  const lines = splitLines(text, accent);

  // Gom chữ trước: biết chữ nào thuộc cụm nhấn để tính lúc cụm hiện xong (bắt đầu vệt tô).
  const items: Item[] = [];
  let cursor = 0; // vị trí ký tự trong `text` gốc
  let rank = 0;
  lines.forEach((line, li) => {
    const lineStart = text.indexOf(line, cursor);
    let col = 0;
    for (const w of line.split(/\s+/).filter(Boolean)) {
      const ws = lineStart + line.indexOf(w, col);
      col = ws - lineStart + w.length;
      cursor = ws + w.length;
      const isAccent = inAccent(text, accent, ws, ws + w.length);
      items.push({ w, line: li, k: items.length, accent: isAccent, rank: isAccent ? rank++ : -1 });
    }
  });
  const count = items.length;
  const accentCount = rank;
  const lastAccent = items.filter((it) => it.accent).pop();
  const sweepFrom = lastAccent ? bf(at + lastAccent.k * gap) + RISE_FRAMES : 0;
  const sweep = lastAccent ? prog(frame, sweepFrom, sweepFrom + HIGHLIGHT_FRAMES, inOutQuad) : 0;


  return (
    <div
      style={{
        fontFamily: FONT.family, fontSize, fontWeight: weight, lineHeight: 1.18, color,
        textAlign: align, display: "flex", flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start",
        transform: drift === false ? undefined : driftTransform(frame, sceneFrames, drift),
        transformOrigin: align === "center" ? "50% 50%" : "0% 50%",
      }}
    >
      {lines.map((_, li) => (
        <div key={li} style={{ display: "flex", flexWrap: "wrap", justifyContent: align === "center" ? "center" : "flex-start", columnGap: "0.28em" }}>
          {items.filter((it) => it.line === li).map((it) => {
            const start = bf(at + it.k * gap);
            const p = prog(frame, start, start + RISE_FRAMES, outCubic);
            const q = exitProgress(frame, sceneFrames, it.k, count);
            const settled = p >= 1;
            const pop = 1; // bỏ nảy theo phách (2/12/2026): chữ hiện xong thì đứng yên
            // Vệt tô: mỗi chữ nhấn nhận một đoạn của đường quét 0..1, theo thứ tự trái → phải.
            const hl = it.accent && accentCount > 0 ? Math.min(1, Math.max(0, sweep * accentCount - it.rank)) : 0;
            return (
              <span key={it.k} style={{ position: "relative", display: "inline-block" }}>
                {hl > 0 && (
                  <span
                    style={{
                      position: "absolute", left: "-0.16em", right: "-0.16em", top: "0.1em", bottom: "0.02em",
                      borderRadius: "0.06em", background: COLOR.surfaceSoft, opacity: 1 - q,
                      transform: `scaleX(${hl})`, transformOrigin: "0% 50%",
                    }}
                  />
                )}
                <span
                  style={{
                    position: "relative", display: "inline-block", padding: `${MASK_PAD} 0`, margin: `-${MASK_PAD} 0`,
                    overflow: settled ? "visible" : "hidden", // mặt nạ chỉ cần lúc trồi lên
                  }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      transformOrigin: settled ? "50% 60%" : "0% 100%",
                      transform: settled
                        ? `translateY(${-30 * q}%) scale(${pop})`
                        : `translateY(${(1 - p) * 110}%) scale(${0.9 + 0.1 * p}) rotate(${(1 - p) * 4}deg)`,
                      filter: settled ? undefined : `blur(${(1 - p) * 6}px)`,
                      opacity: settled ? 1 - q : Math.min(1, p * 3),
                      color: it.accent ? COLOR.brand : color, // nhấn có màu ngay
                    }}
                  >
                    {it.w}
                  </span>
                </span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Pha hai màu hex theo t (0..1). */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hex(a);
  const [r2, g2, b2] = hex(b);
  const f = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `rgb(${f(r1, r2)},${f(g1, g2)},${f(b1, b2)})`;
}
