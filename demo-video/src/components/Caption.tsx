// Khối chữ của cảnh app (demo-video/README.md §3 "Cảnh app"): số hồi + tên hồi nhỏ, câu kể chuyện bằng WordReveal 64px
// (tối đa 2 dòng), tối đa 1 chip. Cảnh một máy: khối chữ bên trái. Cảnh hai máy ("two"): khối chữ lên trên giữa.
// Chữ động chỉ nằm ở đây, không vẽ đè lên màn app.
import { interpolate, useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../theme";
import { SCENES, type Act, type Scene } from "../timeline";
import { WORD_GAP, WordReveal } from "./kinetic/WordReveal";
import { clamp, driftTransform, exitProgress, outCubic, prog, sceneFramesOf, type BeatFrame } from "./kinetic/common";

/** Số + tên hồi, lấy từ chữ của thẻ hồi ("02 Nhà Mình"). Mở đầu (0) và kết (6) không có thẻ nên không có nhãn. */
function actLabel(act: Act): { num: string; name: string } | null {
  const card = SCENES.find((s) => s.act === act && s.kind === "text" && /^\d{2}\s/.test(s.caption?.text ?? ""));
  const m = card?.caption?.text.match(/^(\d{2})\s+(.+)$/);
  return m ? { num: m[1], name: m[2] } : null;
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

export type CaptionProps = {
  scene: Scene;
  bf: BeatFrame;
  /** Phách bắt đầu hiện chữ (sau hiệu ứng mở đầu cảnh, vd GlitchSlice ở 2-5). */
  at?: number;
};

/** Nhãn hồi: chữ hiện từng ký tự (0,5 khung mỗi ký tự); ra cùng lúc với chữ cuối của câu. */
const LABEL_CHAR_FRAMES = 0.5;

function ActLabel({ bf, at, act, center, sceneFrames }: { bf: BeatFrame; at: number; act: Act; center?: boolean; sceneFrames: number }) {
  const frame = useCurrentFrame();
  const label = actLabel(act);
  if (!label) return null;
  const start = bf(at);
  const q = exitProgress(frame, sceneFrames);
  const charP = (i: number) => prog(frame, start + i * LABEL_CHAR_FRAMES, start + i * LABEL_CHAR_FRAMES + 1, outCubic);
  // Ký tự thứ i của cả nhãn: số, dấu chấm giữa, tên.
  const chars = (str: string, offset: number, color?: string) =>
    [...str].map((ch, j) => (
      <span key={j} style={{ color, opacity: charP(offset + j), whiteSpace: "pre" }}>
        {ch}
      </span>
    ));
  const numLen = [...label.num].length;
  return (
    <div
      style={{
        fontFamily: FONT.family, fontSize: 24, fontWeight: FONT.semibold, letterSpacing: "0.2em", textTransform: "uppercase",
        color: COLOR.textSoft, whiteSpace: "nowrap", opacity: 1 - q, transform: `translateY(${-30 * q}%)`,
        textAlign: center ? "center" : "left",
      }}
    >
      {chars(label.num, 0, COLOR.brand)}
      <span style={{ margin: "0 0.7em", opacity: charP(numLen) }}>·</span>
      {chars(label.name, numLen + 1)}
    </div>
  );
}

/** Chip: trượt từ trái 16px + mờ → rõ trong 8 khung; ra cùng lúc với chữ cuối. */
function Chip({ bf, at, text, sceneFrames }: { bf: BeatFrame; at: number; text: string; sceneFrames: number }) {
  const frame = useCurrentFrame();
  const p = prog(frame, bf(at), bf(at) + 8, outCubic);
  const q = exitProgress(frame, sceneFrames);
  return (
    <div
      style={{
        display: "inline-block", padding: "9px 24px", borderRadius: 999,
        border: `1px solid ${COLOR.line}`, background: COLOR.surface, color: COLOR.text,
        fontFamily: FONT.family, fontSize: 28, fontWeight: FONT.semibold, lineHeight: 1.25,
        opacity: p * (1 - q), transform: `translateX(${(1 - p) * -16}px) translateY(${-30 * q}%)`,
      }}
    >
      {text}
    </div>
  );
}

export function Caption({ scene, bf, at = 0 }: CaptionProps) {
  const frame = useCurrentFrame();
  const sceneFrames = sceneFramesOf(scene);
  const { caption, tagline, note, chip, kind } = scene;
  if (!caption) return null;
  const top = kind === "two";
  const align = top ? "center" : "left";
  const captionEnd = at + wordCount(caption.text) * WORD_GAP + 0.5; // phách mà chữ cuối đã trồi xong (RISE_FRAMES khung)
  const noteP = note ? interpolate(frame, [bf(captionEnd + 2.5), bf(captionEnd + 2.5) + 10], [0, 1], clamp) : 0;
  const exitQ = exitProgress(frame, sceneFrames);

  // Cả khối (câu, tagline, ghi chú, chip) trôi chậm chung một transform; các WordReveal bên trong tắt trôi riêng.
  const block = (
    <div
      style={{
        display: "flex", flexDirection: "column", alignItems: top ? "center" : "stretch",
        transform: driftTransform(frame, sceneFrames), transformOrigin: top ? "50% 50%" : "0% 50%",
      }}
    >
      <WordReveal bf={bf} at={at} text={caption.text} accent={caption.accent} fontSize={64} align={align} drift={false} sceneFrames={sceneFrames} />
      {tagline && (
        <div style={{ marginTop: 40 }}>
          <WordReveal bf={bf} at={captionEnd} text={tagline.text} accent={tagline.accent} fontSize={48} weight={FONT.semibold} align={align} drift={false} sceneFrames={sceneFrames} />
        </div>
      )}
      {note && (
        <div
          style={{
            marginTop: 14, fontFamily: FONT.family, fontSize: 28, fontWeight: FONT.regular, color: COLOR.textSoft,
            opacity: noteP * (1 - exitQ), transform: `translateY(${-30 * exitQ}%)`,
          }}
        >
          {note}
        </div>
      )}
      {chip && (
        <div style={{ marginTop: top ? 14 : 34, display: "flex", justifyContent: top ? "center" : "flex-start" }}>
          <Chip bf={bf} at={captionEnd} text={chip} sceneFrames={sceneFrames} />
        </div>
      )}
    </div>
  );

  if (top) {
    // Hai máy: nhãn hồi ở trên cùng, câu + chip căn giữa trong dải 64..262; điện thoại nằm dưới dải này.
    return (
      <>
        <div style={{ position: "absolute", left: 0, right: 0, top: 24 }}>
          <ActLabel bf={bf} at={at} act={scene.act} sceneFrames={sceneFrames} center />
        </div>
        <div style={{ position: "absolute", left: 120, right: 120, top: 64, height: 198, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
          {block}
        </div>
      </>
    );
  }
  return (
    <div style={{ position: "absolute", left: 120, top: 0, bottom: 0, width: 1080, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ marginBottom: 22 }}>
        <ActLabel bf={bf} at={at} act={scene.act} sceneFrames={sceneFrames} />
      </div>
      {block}
    </div>
  );
}
