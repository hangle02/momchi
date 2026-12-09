// BoxZoom: chữ trong khung viền 2px, phóng to tràn màn rồi thu nhỏ (về góc trên, giữa phía trên, hoặc giữa màn ~40%); chấm mint chạy theo viền.
// Viền luôn 2px: phóng to bằng cỡ chữ + đệm, không dùng transform scale.
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import { inOutCubic, outCubic, prog, splitLines, useMeasure, type KineticProps } from "./common";

export type BoxZoomProps = KineticProps & {
  text: string;
  accent?: string;
  /** Cỡ chữ lúc khung còn nhỏ. */
  fontSize?: number;
  /** "corner": thu về góc trên trái, nhỏ lại · "top": thu về giữa phía trên, giữ cỡ gốc ·
   *  "center": thu về giữa màn ở ~40% cỡ lúc phóng to nhất (thẻ hồi). */
  dock?: "corner" | "top" | "center";
};

const BORDER = 2;
const MARGIN = 80;

export function BoxZoom({ bf, at = 0, text, accent, fontSize = 88, dock = "corner" }: BoxZoomProps) {
  const frame = useCurrentFrame();
  const probe = useMeasure<HTMLDivElement>();
  const lines = splitLines(text, accent);
  const i = accent ? text.indexOf(accent) : -1;

  const w0 = probe.w;
  const h0 = probe.h;
  const content = (fs: number) => (
    <div style={{ fontFamily: FONT.family, fontSize: fs, fontWeight: FONT.extrabold, lineHeight: 1.18, color: COLOR.text, textAlign: "center", whiteSpace: "nowrap" }}>
      {lines.map((l, li) => {
        const start = text.indexOf(l);
        const accIn = i >= 0 ? [Math.max(i, start), Math.min(i + (accent?.length ?? 0), start + l.length)] : null;
        return (
          <div key={li}>
            {accIn && accIn[0] < accIn[1] ? (
              <>
                {text.slice(start, accIn[0])}
                <span style={{ color: COLOR.brand }}>{text.slice(accIn[0], accIn[1])}</span>
                {text.slice(accIn[1], start + l.length)}
              </>
            ) : (
              l
            )}
          </div>
        );
      })}
    </div>
  );
  const boxStyle = (fs: number) => ({
    border: `${BORDER}px solid ${COLOR.text}`, borderRadius: 8, padding: `${fs * 0.28}px ${fs * 0.6}px`, boxSizing: "border-box",
  }) as const;

  const probeEl = (
    <div ref={probe.ref} style={{ ...boxStyle(fontSize), position: "absolute", left: 0, top: 0, visibility: "hidden", display: "inline-block" }}>
      {content(fontSize)}
    </div>
  );
  if (!w0 || !h0) return <div style={{ position: "absolute", inset: 0 }}>{probeEl}</div>;

  // Kích thước khung ở hệ số phóng s (viền cố định nên chỉ phần còn lại tỉ lệ theo s).
  const dim = (s: number) => ({ w: (w0 - 2 * BORDER) * s + 2 * BORDER, h: (h0 - 2 * BORDER) * s + 2 * BORDER });
  const sFill = Math.min((1920 - 2 * MARGIN - 2 * BORDER) / (w0 - 2 * BORDER), (1080 - 2 * MARGIN - 2 * BORDER) / (h0 - 2 * BORDER));
  const sDock = dock === "corner" ? 0.6 : dock === "center" ? 0.4 * sFill : 1;

  const pop = prog(frame, bf(at), bf(at) + 8, outCubic);
  const fill = prog(frame, bf(at + 0.8), bf(at + 1.8), inOutCubic);
  const back = prog(frame, bf(at + 2.6), bf(at + 3.6), inOutCubic);
  const s = 0.85 + 0.15 * pop + (sFill - 1) * fill + (sDock - sFill) * back;
  const d = dim(s);
  const dd = dim(sDock);
  const dockCx = dock === "corner" ? MARGIN + dd.w / 2 : 960;
  const dockCy = dock === "center" ? 540 : (dock === "corner" ? MARGIN : 110) + dd.h / 2;
  const cx = 960 + (dockCx - 960) * back;
  const cy = 540 + (dockCy - 540) * back;

  // Chấm mint chạy một vòng quanh viền, 14px mỗi khung hình.
  const perim = 2 * (d.w + d.h);
  const run = (Math.max(0, frame - bf(at)) * 14) % perim;
  const inset = BORDER / 2;
  const [W, H] = [d.w - BORDER, d.h - BORDER];
  let dx: number, dy: number;
  if (run < W) [dx, dy] = [run, 0];
  else if (run < W + H) [dx, dy] = [W, run - W];
  else if (run < 2 * W + H) [dx, dy] = [W - (run - W - H), H];
  else [dx, dy] = [0, H - (run - 2 * W - H)];

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      {probeEl}
      <div style={{ position: "absolute", left: cx - d.w / 2, top: cy - d.h / 2, width: d.w, height: d.h, opacity: pop }}>
        <div style={{ ...boxStyle(fontSize * s), width: d.w, height: d.h, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {content(fontSize * s)}
        </div>
        <div
          style={{
            position: "absolute", left: inset + dx - 8, top: inset + dy - 8, width: 16, height: 16, borderRadius: 8,
            background: COLOR.mint,
          }}
        />
      </div>
    </div>
  );
}
