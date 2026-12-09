// Huy hiệu "Trọ của Minh 5/12" ở góc trên phải khung của con (demo-video/README.md §3 "Cảnh app").
// Sợi chỉ của câu chuyện: mint "đủ" → amber "thiếu 400k" (chủ trọ báo giá mới, cảnh 4-1) → mint lại (bạn gửi tiền, 4-4).
// Trạng thái đọc từ trường `badge` của cảnh trong timeline.ts; PhoneLayer đặt huy hiệu vào khung của con.
import { interpolate, useCurrentFrame } from "remotion";
import { COLOR, FONT } from "../theme";
import { SCENES, type Badge, type Scene, type SceneDef } from "../timeline";
import { mix } from "./kinetic/WordReveal";
import { clamp, outCubic, prog, type BeatFrame } from "./kinetic/common";

/** Phách (tính từ đầu cảnh) mà huy hiệu hiện lần đầu (3-3) hoặc đổi trạng thái (4-1, 4-4). */
export const BADGE_BEAT = 2;

// Đủ: nền mint-soft, chữ mint-text. Thiếu: nền amber-soft, chữ amber-text. Viền dùng sắc fill. Luôn có chữ + icon.
const TONE: Record<Badge, { line: string; bg: string; text: string; label: string }> = {
  ok: { line: COLOR.mint, bg: COLOR.mintSoft, text: COLOR.mintText, label: "đủ" },
  short: { line: COLOR.amber, bg: COLOR.amberSoft, text: COLOR.amberText, label: "thiếu 400k" },
};

/** Trạng thái huy hiệu của cảnh gần nhất trước `scene` có ghi `badge`; null nếu đây là lần đầu huy hiệu xuất hiện. */
export function previousBadge(scene: Pick<SceneDef, "id">): Badge | null {
  const i = SCENES.findIndex((s: Scene) => s.id === scene.id);
  for (let k = i - 1; k >= 0; k--) {
    const b = SCENES[k].badge;
    if (b) return b;
  }
  return null;
}

function StatusIcon({ status, color }: { status: Badge; color: string }) {
  // Icon đi kèm màu: dấu tích cho "đủ", tam giác chấm than cho "thiếu" (không chỉ dựa vào màu).
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      {status === "ok" ? (
        <>
          <circle cx={12} cy={12} r={9.5} />
          <path d="M7.8 12.4l3 3 5.4-6" />
        </>
      ) : (
        <>
          <path d="M12 3.2l9.2 16H2.8z" />
          <path d="M12 9.6v4.4" />
          <path d="M12 17.2v.1" />
        </>
      )}
    </svg>
  );
}

export type RentBadgeProps = {
  bf: BeatFrame;
  status: Badge;
  /** Trạng thái của cảnh trước (previousBadge). null: huy hiệu hiện lần đầu, nảy vào ở phách `at`. Khác `status`: đổi màu và nảy ở phách `at`. */
  prev: Badge | null;
  at?: number;
};

export function RentBadge({ bf, status, prev, at = BADGE_BEAT }: RentBadgeProps) {
  const frame = useCurrentFrame();
  const start = bf(at);
  const beatLen = Math.max(1, bf(at + 1) - start);
  const changing = prev !== null && prev !== status;

  // Trạng thái đang hiện: giữ `prev` tới phách `at`, rồi chuyển sang `status`.
  const shown: Badge = changing && frame < start ? prev : status;
  const t = changing ? prog(frame, start, start + 8) : 1;
  const tone = (k: "line" | "bg" | "text") => (changing ? mix(TONE[prev][k], TONE[status][k], t) : TONE[status][k]);
  const [line, bg, text] = [tone("line"), tone("bg"), tone("text")];

  let scale = 1;
  let opacity = 1;
  if (prev === null) {
    // Lần đầu: nảy vào trong 1 phách (0.6 → 1.08 → 1).
    const p = prog(frame, start, start + beatLen, outCubic);
    opacity = interpolate(frame, [start, start + 6], [0, 1], clamp);
    scale = 0.6 + 0.4 * p + 0.08 * Math.sin(Math.PI * p);
  } else if (changing) {
    // Đổi trạng thái: nảy nhẹ đúng 1 phách.
    const p = prog(frame, start, start + beatLen);
    scale = 1 + 0.14 * Math.sin(Math.PI * p);
  }
  if (opacity <= 0) return null;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "9px 20px 9px 14px",
        borderRadius: 999,
        background: bg,
        border: `2px solid ${line}`,
        fontFamily: FONT.family,
        fontSize: 22,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: "100% 0%",
      }}
    >
      <StatusIcon status={shown} color={text} />
      <span style={{ color: text, fontWeight: FONT.semibold }}>Trọ của Minh 5/12</span>
      <span style={{ color: text, fontWeight: FONT.extrabold }}>{TONE[shown].label}</span>
    </div>
  );
}
