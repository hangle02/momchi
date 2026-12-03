// TinyLabel: chữ hoa nhỏ 22px giãn chữ 0.2em, hiện 1 phách rồi tắt cắt gọn.
import { useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../../theme";
import type { KineticProps } from "./common";

export type TinyLabelProps = KineticProps & { text: string };

export function TinyLabel({ bf, at = 0, text }: TinyLabelProps) {
  const frame = useCurrentFrame();
  const start = bf(at);
  const end = bf(at + 1);
  if (frame < start || frame >= end) return null;
  return (
    <div
      style={{
        fontFamily: FONT.family, fontSize: 22, fontWeight: FONT.semibold, letterSpacing: "0.2em", textTransform: "uppercase",
        color: COLOR.text, whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
}
