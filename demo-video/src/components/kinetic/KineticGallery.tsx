// KineticGallery: xếp lần lượt 9 hiệu ứng, mỗi cái 8 phách, để xem trong studio (không thuộc video chính).
import type { ReactNode } from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { COLOR, FONT } from "../../theme";
import { AmpPair } from "./AmpPair";
import { BoxZoom } from "./BoxZoom";
import { Dots } from "./Dots";
import { GlitchSlice } from "./GlitchSlice";
import { MarkDraw } from "./MarkDraw";
import { SphereWipe } from "./SphereWipe";
import { TinyLabel } from "./TinyLabel";
import { WordReveal } from "./WordReveal";
import { WordWall } from "./WordWall";
import { useLoadFonts, type BeatFrame } from "./common";

/** Khung hình mỗi phách của bản xem thử (~114 BPM ở 30 fps). */
export const GALLERY_BEAT = 15.73;
export const GALLERY_BEATS_EACH = 8;
export const galleryBf: BeatFrame = (n) => Math.round(n * GALLERY_BEAT);
/** Số khung hình của một hiệu ứng trong gallery. */
export const GALLERY_EACH = galleryBf(GALLERY_BEATS_EACH);

const center = { alignItems: "center", justifyContent: "center" } as const;

const ITEMS: { name: string; render: (bf: BeatFrame) => ReactNode }[] = [
  {
    name: "WordReveal",
    render: (bf) => (
      <AbsoluteFill style={center}>
        <WordReveal bf={bf} text={"Lương 15 triệu.\nBa đứa con."} accent="Ba đứa con." fontSize={128} align="center" />
      </AbsoluteFill>
    ),
  },
  {
    name: "TinyLabel",
    render: (bf) => (
      <AbsoluteFill style={center}>
        {[0, 2, 4, 6].map((at) => (
          <TinyLabel key={at} bf={bf} at={at} text="Giới thiệu" />
        ))}
      </AbsoluteFill>
    ),
  },
  {
    name: "MarkDraw",
    render: (bf) => (
      <AbsoluteFill style={center}>
        <MarkDraw bf={bf} at={0.5} />
      </AbsoluteFill>
    ),
  },
  {
    name: "AmpPair",
    render: (bf) => (
      <AbsoluteFill style={center}>
        <AmpPair bf={bf} left="Mẹ" right="con" />
      </AbsoluteFill>
    ),
  },
  { name: "WordWall", render: (bf) => <WordWall bf={bf} word="HIỂU MẸ" beats={GALLERY_BEATS_EACH} /> },
  { name: "SphereWipe", render: (bf) => <SphereWipe bf={bf} text="Tuần căng nhất" label="03" /> },
  { name: "BoxZoom", render: (bf) => <BoxZoom bf={bf} text="Tết" dock="center" /> },
  { name: "GlitchSlice", render: (bf) => <GlitchSlice bf={bf} text="Con đổi số?" at={1} /> },
  {
    name: "Dots",
    render: (bf) => (
      <AbsoluteFill style={center}>
        <Dots bf={bf} at={0.5} />
      </AbsoluteFill>
    ),
  },
];

export const GALLERY_FRAMES = ITEMS.length * GALLERY_EACH;
/** Thứ tự và tên hiệu ứng trong gallery (dùng khi chụp still). */
export const GALLERY_ORDER = ITEMS.map((i) => i.name);

export function KineticGallery() {
  useLoadFonts();
  return (
    <AbsoluteFill style={{ background: COLOR.bg, fontFamily: FONT.family }}>
      {ITEMS.map((item, i) => (
        <Sequence key={item.name} name={item.name} from={i * GALLERY_EACH} durationInFrames={GALLERY_EACH} layout="none">
          <AbsoluteFill>{item.render(galleryBf)}</AbsoluteFill>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
