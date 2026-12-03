// Cảnh kind "text": hiệu ứng chữ (components/kinetic, theo cột hiệu ứng README §4).
// Cảnh app/two: khối chữ (Caption) + một hoặc hai điện thoại (PhoneLayer, clip thật hoặc màn giữ chỗ) + huy hiệu trọ.
// Cảnh có hiệu ứng chữ mở đầu (2-5: GlitchSlice trong `effectBeats` phách) chạy hiệu ứng trước, rồi mới hiện chữ và điện thoại.
import { useEffect, useState } from "react";
import { AbsoluteFill, Html5Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { SceneEffects } from "./components/kinetic/SceneEffects";
import { FPS, MUSIC_FILE, beatFrame, sec2f } from "./beats";
import { Caption } from "./components/Caption";
import { PhoneLayer } from "./components/PhoneLayer";
import { loadFonts } from "./fonts";
import { COLOR } from "./theme";
import { SCENES, TOTAL_FRAMES, type Scene } from "./timeline";

function TextScene({ s }: { s: Scene }) {
  return <SceneEffects scene={s} bf={(n) => beatFrame(s.from, n)} />;
}

function PhoneScene({ s, prev }: { s: Scene; prev?: Scene }) {
  const bf = (n: number) => beatFrame(s.from, n);
  // Hiệu ứng chữ ở đầu cảnh (nếu có) chiếm `effectBeats` phách; chữ kể chuyện và điện thoại vào sau đó.
  const startAt = s.effect ? s.effectBeats ?? 0 : 0;
  // Máy trượt vào khi cảnh trước là chữ / khác số máy / vừa bị hiệu ứng chữ che; ngược lại máy đứng yên, chỉ đổi màn.
  const enter = startAt > 0 || prev?.kind !== s.kind;
  return (
    <>
      <SceneEffects scene={s} bf={bf} />
      <Caption scene={s} bf={bf} at={startAt} />
      <PhoneLayer scene={s} bf={bf} startAt={startAt} enter={enter} />
    </>
  );
}

export function Main() {
  const frame = useCurrentFrame();
  const [handle] = useState(() => delayRender("Nạp font"));
  useEffect(() => {
    loadFonts().then(() => continueRender(handle));
  }, [handle]);
  // Nhạc nhỏ dần ở giây cuối.
  const volume = interpolate(frame, [TOTAL_FRAMES - FPS, TOTAL_FRAMES], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: COLOR.bg, overflow: "hidden" }}>
      {SCENES.map((s, i) => (
        <Sequence key={s.id} from={sec2f(s.from)} durationInFrames={sec2f(s.to) - sec2f(s.from)} layout="none">
          {s.kind === "text" ? <TextScene s={s} /> : <PhoneScene s={s} prev={SCENES[i - 1]} />}
        </Sequence>
      ))}
      <Html5Audio src={staticFile(MUSIC_FILE)} volume={volume} />
    </AbsoluteFill>
  );
}
