// Lớp điện thoại của cảnh app / two (demo-video/README.md §3 "Cảnh app").
// - kind "app": một máy bên phải, phóng ~1,15 lần. kind "two": hai máy, bạn trái và con phải, có nhãn "Bạn" / tên con.
// - Khung bo 48px, màn 390 × 844. Có clip trong clips.generated.ts thì phát OffthreadVideo; chưa có thì hiện màn giữ chỗ
//   (nền #FFF5F8, id cảnh + cột "Trên màn" của kịch bản) để duyệt nhịp trước khi quay.
// - Hiệu ứng chép cách của Lyris PhoneLayer: zoom = máy quay tiến lại gần (phóng cả khung, đưa chi tiết vào giữa),
//   tap = vòng chạm, punch = nhấn nhịp. `target` là tên trong public/clips/<id>.fx.json (rects theo màn 390 × 844);
//   màn giữ chỗ tự vẽ khung đứt cho từng target để xem trước nhịp hiệu ứng.
// - Tên clip: cảnh "app" là <id>.mp4; cảnh "two" là <id>.me.mp4 (máy bạn) và <id>.con.mp4 (máy con), kèm <id>.<máy>.fx.json.
//   Clip dài đúng số phách của cảnh (kể cả các phách đầu bị hiệu ứng chữ che, vd GlitchSlice ở 2-5).
import { OffthreadVideo, interpolate, staticFile, useCurrentFrame } from "remotion";
import { CLIPS, CLIP_FX } from "../clips.generated";
import { COLOR, FONT, PHONE_SHADOW, alpha } from "../theme";
import type { Fx, Phone, Rect, SceneDef } from "../timeline";
import { RentBadge, previousBadge } from "./RentBadge";
import { beatIndexAt, clamp, outCubic, prog, type BeatFrame } from "./kinetic/common";

export const SCREEN_W = 390;
export const SCREEN_H = 844;
const BEZEL = 10;
const FRAME_RADIUS = 48;
const SCREEN_RADIUS = FRAME_RADIUS - BEZEL;

type Slot = "single" | Phone;
type Geo = { scale: number; cx: number; top: number };
const SINGLE_SCALE = 1.15;
const GEO: Record<Slot, Geo> = {
  // Một máy: bên phải, giữa chiều cao (khung ~990 px trong 1080).
  single: { scale: SINGLE_SCALE, cx: 1540, top: (1080 - (SCREEN_H * SINGLE_SCALE + 2 * BEZEL)) / 2 },
  // Hai máy: dưới dải chữ (cao tới ~262 px), bạn trái, con phải; nhãn nằm dưới khung.
  me: { scale: 0.81, cx: 730, top: 298 },
  con: { scale: 0.81, cx: 1190, top: 298 },
};
/** Điểm trên khung hình mà chi tiết được đưa tới khi zoom. */
const ZOOM_TARGET: Record<"app" | "two", { x: number; y: number }> = { app: { x: 1600, y: 540 }, two: { x: 960, y: 640 } };

const frameSize = (g: Geo) => ({ w: SCREEN_W * g.scale + 2 * BEZEL, h: SCREEN_H * g.scale + 2 * BEZEL });

// ───── clip, toạ độ hiệu ứng ─────

export const clipKey = (scene: SceneDef, slot: Slot): string | null => {
  const key = slot === "single" ? scene.id : `${scene.id}.${slot}`;
  return CLIPS[key] ? key : null;
};

const slotsOf = (scene: SceneDef): Slot[] => (scene.kind === "two" ? ["me", "con"] : ["single"]);
const fxSlots = (scene: SceneDef, fx: Extract<Fx, { type: "zoom" | "tap" }>): Slot[] =>
  fx.phone ? [fx.phone] : slotsOf(scene);

/** Tên target của các hiệu ứng, theo máy mà nó thuộc về (máy đầu tiên trong danh sách nếu cảnh hai máy không ghi `phone`). */
function placeholderTargets(scene: SceneDef, slot: Slot): string[] {
  const names: string[] = [];
  for (const fx of scene.fx ?? []) {
    if (fx.type === "punch" || !fx.target) continue;
    if (fxSlots(scene, fx)[0] === slot && !names.includes(fx.target)) names.push(fx.target);
  }
  return names;
}

/** Toạ độ target của màn giữ chỗ: xếp dọc, đủ lớn để thấy vòng chạm và phóng to. */
const placeholderRect = (i: number): Rect => [24, 330 + i * 150, 342, 110];

function slotRects(scene: SceneDef, slot: Slot): Record<string, Rect> {
  const key = clipKey(scene, slot);
  if (key) return CLIP_FX[key]?.rects ?? {};
  return Object.fromEntries(placeholderTargets(scene, slot).map((n, i) => [n, placeholderRect(i)]));
}

/** Máy và khung chữ nhật (toạ độ màn 390 × 844) mà hiệu ứng nhắm tới; null nếu không tìm ra target. */
function resolveFx(scene: SceneDef, fx: Extract<Fx, { type: "zoom" | "tap" }>): { slot: Slot; rect: Rect } | null {
  for (const slot of fxSlots(scene, fx)) {
    const r = fx.target ? slotRects(scene, slot)[fx.target] : undefined;
    if (r) return { slot, rect: r };
  }
  if (fx.x !== undefined && fx.y !== undefined) return { slot: fxSlots(scene, fx)[0], rect: [fx.x - 1, fx.y - 1, 2, 2] };
  return null;
}

/** Hệ số 0..1 của hiệu ứng kéo dài [beat, beat + beats): vào và ra trong 10 khung hình. */
function amount(frame: number, bf: BeatFrame, beat: number, beats: number): number {
  const a = bf(beat);
  const b = bf(beat + beats);
  return Math.min(prog(frame, a, a + 10, outCubic), 1 - prog(frame, b - 10, b, outCubic));
}

/** Nhấn nhịp: phóng 1 → 1 + amount rồi về, trong khoảng 8 khung hình quanh `at`. */
const punchScale = (frame: number, at: number, amt = 0.03) =>
  1 + amt * interpolate(frame, [at - 1, at + 1, at + 7], [0, 1, 0], clamp);

// ───── nội dung màn ─────

function Tap({ frame, bf, fx, rect }: { frame: number; bf: BeatFrame; fx: Extract<Fx, { type: "tap" }>; rect: Rect }) {
  const at = bf(fx.beat) - 2;
  const p = interpolate(frame, [at, at + 14], [0, 1], clamp);
  if (frame < at || p >= 1) return null;
  const x = rect[0] + rect[2] / 2;
  const y = rect[1] + rect[3] / 2;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 0, height: 0, zIndex: 50 }}>
      <div style={{ position: "absolute", left: -8 - 26 * p, top: -8 - 26 * p, width: 16 + 52 * p, height: 16 + 52 * p, borderRadius: 999, border: `3px solid ${COLOR.brand}`, opacity: 1 - p }} />
      <div style={{ position: "absolute", left: -10, top: -10, width: 20, height: 20, borderRadius: 999, background: alpha(COLOR.text, 0.7), opacity: 1 - p }} />
    </div>
  );
}

function Placeholder({ scene, slot, bf }: { scene: SceneDef; slot: Slot; bf: BeatFrame }) {
  const frame = useCurrentFrame();
  const who = slot === "me" ? "Bạn" : scene.child ?? "Bạn (An)";
  const isChild = slot === "con" || (slot === "single" && Boolean(scene.child));
  const route = slot === "me" ? "/family?viewer=parent" : isChild ? "/con" : "app của bạn (demo_an)";
  const s = scene.screen;
  const text = !s ? "" : typeof s === "string" ? s : slot === "me" ? s.me : s.con;
  const targets = placeholderTargets(scene, slot);
  const beat = Math.max(0, beatIndexAt(bf, frame, scene.beats));
  return (
    <div style={{ position: "absolute", inset: 0, background: COLOR.bg, fontFamily: FONT.family, color: COLOR.text, overflow: "hidden" }}>
      <div style={{ padding: "28px 24px 0", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ padding: "6px 16px", borderRadius: 999, background: isChild ? COLOR.surfaceSoft : COLOR.brand, color: isChild ? COLOR.text : COLOR.onBrand, fontSize: 22, fontWeight: FONT.extrabold }}>
          {who}
        </div>
        <div style={{ fontSize: 15, color: COLOR.textSoft }}>{route}</div>
      </div>
      <div style={{ padding: "18px 24px 0", fontSize: 96, fontWeight: FONT.extrabold, lineHeight: 1.05, color: COLOR.brand }}>{scene.id}</div>
      <div style={{ padding: "14px 24px 0", fontSize: 13, fontWeight: FONT.semibold, letterSpacing: "0.2em", color: COLOR.textSoft }}>TRÊN MÀN</div>
      <div style={{ padding: "6px 24px 0", fontSize: 22, fontWeight: FONT.regular, lineHeight: 1.4 }}>{text}</div>
      {targets.map((name, i) => {
        const [x, y, w, h] = placeholderRect(i);
        return (
          <div key={name} style={{ position: "absolute", left: x, top: y, width: w, height: h, borderRadius: 18, border: `2px dashed ${COLOR.brand}`, background: alpha(COLOR.brand, 0.06), padding: "8px 14px", fontSize: 15, fontWeight: FONT.semibold, color: COLOR.textSoft }}>
            target: {name}
          </div>
        );
      })}
      <div style={{ position: "absolute", left: 24, right: 24, bottom: 28 }}>
        <div style={{ fontSize: 14, fontWeight: FONT.semibold, color: COLOR.textSoft, marginBottom: 10 }}>
          Chưa có clip · phách {beat + 1}/{scene.beats}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {Array.from({ length: scene.beats }, (_, n) => (
            <div key={n} style={{ flex: 1, height: 8, borderRadius: 4, background: n <= beat ? COLOR.brand : COLOR.surfaceSoft }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Screen({ scene, slot, frame, bf }: { scene: SceneDef; slot: Slot; frame: number; bf: BeatFrame }) {
  const key = clipKey(scene, slot);
  const taps = (scene.fx ?? []).flatMap((fx, i) => {
    if (fx.type !== "tap") return [];
    const r = resolveFx(scene, fx);
    return r && r.slot === slot ? [<Tap key={i} frame={frame} bf={bf} fx={fx} rect={r.rect} />] : [];
  });
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: SCREEN_H }}>
      {key ? (
        <OffthreadVideo src={staticFile(CLIPS[key])} muted style={{ width: SCREEN_W, height: SCREEN_H, objectFit: "cover" }} />
      ) : (
        <Placeholder scene={scene} slot={slot} bf={bf} />
      )}
      {taps}
    </div>
  );
}

// ───── khung điện thoại ─────

type PhoneFrameProps = {
  scene: SceneDef;
  slot: Slot;
  frame: number;
  bf: BeatFrame;
  startAt: number;
  enter: boolean;
  punch: number;
};

function PhoneFrame({ scene, slot, frame, bf, startAt, enter, punch }: PhoneFrameProps) {
  const g = GEO[slot];
  const { w, h } = frameSize(g);
  const f0 = bf(startAt);
  const inP = frame < f0 ? 0 : enter ? prog(frame, f0, f0 + 12, outCubic) : 1;
  if (inP <= 0) return null;
  const dir = slot === "me" ? -1 : 1;
  const label = slot === "me" ? "Bạn" : slot === "con" ? scene.child ?? "Con" : null;
  const showBadge = Boolean(scene.badge) && (slot === "con" || (slot === "single" && Boolean(scene.child)));
  return (
    <div
      style={{
        position: "absolute", left: g.cx - w / 2, top: g.top, width: w, height: h,
        opacity: inP, filter: inP < 1 ? `blur(${(1 - inP) * 10}px)` : undefined,
        transform: `translateX(${dir * (1 - inP) * 160}px) scale(${punch})`,
      }}
    >
      <div
        style={{
          position: "absolute", inset: 0, borderRadius: FRAME_RADIUS, background: COLOR.surface, border: `1px solid ${COLOR.line}`, boxSizing: "border-box",
          boxShadow: PHONE_SHADOW,
        }}
      >
        <div style={{ position: "absolute", left: BEZEL - 1, top: BEZEL - 1, width: SCREEN_W * g.scale, height: SCREEN_H * g.scale, borderRadius: SCREEN_RADIUS, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: SCREEN_H, transformOrigin: "0 0", transform: `scale(${g.scale})` }}>
            <Screen scene={scene} slot={slot} frame={frame} bf={bf} />
          </div>
        </div>
      </div>
      {label && scene.kind === "two" && (
        <div style={{ position: "absolute", left: 0, right: 0, top: h + 8, textAlign: "center", fontFamily: FONT.family, fontSize: 30, fontWeight: FONT.semibold, color: COLOR.text }}>
          {label}
        </div>
      )}
      {showBadge && scene.badge && (
        <div style={{ position: "absolute", right: -20, top: -46, zIndex: 5 }}>
          <RentBadge bf={bf} status={scene.badge} prev={previousBadge(scene)} />
        </div>
      )}
    </div>
  );
}

export type PhoneLayerProps = {
  scene: SceneDef;
  bf: BeatFrame;
  /** Phách mà điện thoại bắt đầu hiện (sau hiệu ứng chữ mở đầu cảnh, vd GlitchSlice ở 2-5). */
  startAt?: number;
  /** true: điện thoại trượt vào (cảnh trước là chữ, hoặc khác số máy). false: máy đã ở đó từ cảnh trước, chỉ đổi nội dung. */
  enter?: boolean;
};

export function PhoneLayer({ scene, bf, startAt = 0, enter = true }: PhoneLayerProps) {
  const frame = useCurrentFrame();
  const slots = slotsOf(scene);
  const fxs = scene.fx ?? [];

  let punch = 1;
  for (const x of fxs) if (x.type === "punch") punch *= punchScale(frame, bf(x.beat));

  // Máy quay tiến lại gần: phóng cả lớp quanh chi tiết, đưa chi tiết về điểm đích.
  let cam = { k: 0, scale: 1, px: 0, py: 0 };
  for (const z of fxs) {
    if (z.type !== "zoom") continue;
    const k = amount(frame, bf, z.beat, z.beats);
    const r = k > 0 ? resolveFx(scene, z) : null;
    if (!r) continue;
    const g = GEO[r.slot];
    const { w } = frameSize(g);
    cam = {
      k,
      scale: 1 + (z.scale - 1) * k,
      px: g.cx - w / 2 + BEZEL + (r.rect[0] + r.rect[2] / 2) * g.scale,
      py: g.top + BEZEL + (r.rect[1] + r.rect[3] / 2) * g.scale,
    };
  }
  const target = ZOOM_TARGET[scene.kind === "two" ? "two" : "app"];
  const camStyle =
    cam.k > 0
      ? { transformOrigin: `${cam.px}px ${cam.py}px`, transform: `translate(${(target.x - cam.px) * cam.k}px, ${(target.y - cam.py) * cam.k}px) scale(${cam.scale})` }
      : undefined;

  return (
    <div style={{ position: "absolute", inset: 0, ...camStyle }}>
      {slots.map((slot) => (
        <PhoneFrame key={slot} scene={scene} slot={slot} frame={frame} bf={bf} startAt={startAt} enter={enter} punch={punch} />
      ))}
    </div>
  );
}
