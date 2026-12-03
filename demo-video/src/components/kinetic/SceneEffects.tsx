// Gắn hiệu ứng chữ vào một cảnh theo cột "hiệu ứng" của demo-video/README.md §4 (trường effect, effectThen,
// effectText, effectBeats trong timeline.ts). Chỉ Main.tsx dùng; cảnh app 2-5 dùng lại cho GlitchSlice "Mượn gấp?".
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import type { EffectName, Scene } from "../../timeline";
import { AmpPair } from "./AmpPair";
import { BoxZoom } from "./BoxZoom";
import { Dots } from "./Dots";
import { GlitchSlice } from "./GlitchSlice";
import { MarkDraw } from "./MarkDraw";
import { SphereWipe } from "./SphereWipe";
import { TinyLabel } from "./TinyLabel";
import { WordReveal } from "./WordReveal";
import { WordWall } from "./WordWall";
import { driftTransform, sceneFramesOf, type BeatFrame } from "./common";

const center = { alignItems: "center", justifyContent: "center" } as const;

/** Cảnh chữ lớn mở đầu và chuyển cho khối chữ trôi mạnh hơn (scale tới 1,06); các cảnh khác 1,03. */
const STRONG_DRIFT = new Set(["0-1", "B-1"]);

export function SceneEffects({ scene, bf }: { scene: Scene; bf: BeatFrame }) {
  const frame = useCurrentFrame();
  const sceneFrames = sceneFramesOf(scene);
  const { effect, effectThen, caption, effectText, note } = scene;
  if (!effect) return null;

  // GlitchSlice rồi WordReveal nhỏ rồi Dots (0-3: "Phiền quá." → "Thôi, kệ." → ba chấm ở phách dotsAt).
  if (effect === "GlitchSlice" && effectThen === "WordReveal" && scene.effectBeats !== undefined) {
    const next = scene.effectBeats;
    return (
      <>
        {frame < bf(next) && <GlitchSlice bf={bf} text={effectText ?? caption?.text ?? ""} />}
        {frame >= bf(next) && (
          <AbsoluteFill style={{ ...center, flexDirection: "column", transform: driftTransform(frame, sceneFrames) }}>
            <WordReveal bf={bf} at={next} text={scene.thenText ?? ""} fontSize={64} weight={FONT.extrabold} color={COLOR.textSoft} align="center" drift={false} sceneFrames={sceneFrames} />
            <div style={{ marginTop: 70 }}>
              <Dots bf={bf} at={scene.dotsAt ?? next + 2} />
            </div>
          </AbsoluteFill>
        )}
      </>
    );
  }

  // effectBeats: hiệu ứng chỉ chiếm vài phách đầu cảnh (vd GlitchSlice 2 phách ở 2-5).
  if (scene.effectBeats !== undefined && frame >= bf(scene.effectBeats)) return null;

  const text = effectText ?? caption?.text ?? "";
  const accent = effectText ? undefined : caption?.accent;
  const hasThen = (name: EffectName) => effectThen === name;

  switch (effect) {
    case "TinyLabel":
      return (
        <>
          <AbsoluteFill style={center}>
            <TinyLabel bf={bf} at={0} text={text} />
          </AbsoluteFill>
          {hasThen("MarkDraw") && (
            <AbsoluteFill style={{ ...center, flexDirection: "column" }}>
              <MarkDraw bf={bf} at={1} name={caption?.text ?? "Momchi"} />
              {scene.tagline && (
                <div style={{ marginTop: 46 }}>
                  <WordReveal bf={bf} at={4.6} text={scene.tagline.text} accent={scene.tagline.accent} fontSize={56} weight={FONT.semibold} align="center" sceneFrames={sceneFrames} />
                </div>
              )}
            </AbsoluteFill>
          )}
        </>
      );
    case "WordReveal": {
      const size = scene.effectSize ?? 128;
      const gap = scene.effectGap;
      // lineDelay: mỗi dòng (tách bằng "\n") là một WordReveal riêng, dòng sau bắt đầu sau dòng trước `lineDelay` phách.
      const lines = scene.lineDelay !== undefined ? text.split("\n") : [text];
      return (
        <AbsoluteFill style={{ ...center, flexDirection: "column", transform: driftTransform(frame, sceneFrames, STRONG_DRIFT.has(scene.id) ? 1.06 : undefined) }}>
          {lines.map((line, i) => (
            <WordReveal key={i} bf={bf} at={i * (scene.lineDelay ?? 0)} text={line} accent={accent} fontSize={size} gap={gap} align="center" drift={false} sceneFrames={sceneFrames} />
          ))}
          {hasThen("Dots") && (
            <div style={{ marginTop: 90 }}>
              <Dots bf={bf} at={scene.dotsAt ?? 4} />
            </div>
          )}
        </AbsoluteFill>
      );
    }
    case "WordWall":
      return <WordWall bf={bf} word={text} beats={scene.beats} />;
    case "AmpPair": {
      const [left, right] = text.split("&").map((s) => s.trim());
      return (
        <AbsoluteFill style={center}>
          <AmpPair bf={bf} left={left} right={right ?? ""} />
        </AbsoluteFill>
      );
    }
    case "SphereWipe":
      return <SphereWipe bf={bf} text={text} label={caption?.text.match(/^\d+/)?.[0]} />;
    case "BoxZoom": {
      if (!hasThen("MarkDraw")) return <BoxZoom bf={bf} text={text} accent={accent} dock="center" />;
      return (
        <>
          <BoxZoom bf={bf} text={text} accent={accent} fontSize={72} dock="top" />
          <AbsoluteFill style={{ ...center, flexDirection: "column", paddingTop: 150 }}>
            <MarkDraw bf={bf} at={4.2} size={130} />
            {note && (
              <div style={{ marginTop: 80 }}>
                <WordReveal bf={bf} at={5.6} gap={0.12} text={note} fontSize={30} weight={FONT.regular} color={COLOR.textSoft} align="center" sceneFrames={sceneFrames} />
              </div>
            )}
          </AbsoluteFill>
        </>
      );
    }
    case "GlitchSlice":
      return <GlitchSlice bf={bf} text={text} />;
    case "MarkDraw":
      return (
        <AbsoluteFill style={center}>
          <MarkDraw bf={bf} />
        </AbsoluteFill>
      );
    case "Dots":
      return (
        <AbsoluteFill style={center}>
          <Dots bf={bf} />
        </AbsoluteFill>
      );
  }
}
