// Phần dùng chung của bộ hiệu ứng chữ (demo-video/README.md §3).
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Easing, continueRender, delayRender, interpolate, useVideoConfig } from "remotion";
import { sec2f } from "../../beats";
import { loadFonts } from "../../fonts";

/** `bf(n)` = khung hình (tính từ đầu cảnh) của phách n; n lẻ như 1.5 là giữa hai phách. */
export type BeatFrame = (n: number) => number;

/** Props chung: khung hình của phách + phách bắt đầu của hiệu ứng trong cảnh (mặc định 0). */
export type KineticProps = { bf: BeatFrame; at?: number };

/** Lệch cho chữ có dấu tiếng Việt không bị mặt nạ cắt mất dấu. */
export const MASK_PAD = "0.16em";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const outCubic = Easing.out(Easing.cubic);
export const inOutCubic = Easing.inOut(Easing.cubic);
export const inQuad = Easing.in(Easing.quad);
export const inOutQuad = Easing.inOut(Easing.quad);

/** Chữ ra: mỗi chữ bay lên + mờ đi trong EXIT_FRAMES khung, lệch nhau 1 khung; chữ cuối kết thúc đúng khi hết cảnh. */
export const EXIT_FRAMES = 5;
/** Khối chữ trôi chậm suốt cảnh (cảm giác máy quay đẩy vào): lên tối đa DRIFT_RISE px, scale tới `scaleEnd`. */
export const DRIFT_RISE = 8;
export const DRIFT_SCALE = 1.03;

/** Số khung của cảnh: bên gọi truyền vào từ timeline (sec2f(to) - sec2f(from)), vì useVideoConfig() trong Sequence chỉ cho
 *  độ dài cả video. Không truyền (xem riêng trong gallery) thì lấy độ dài composition. */
export function useSceneFrames(given?: number): number {
  const config = useVideoConfig();
  return given ?? config.durationInFrames;
}

/** Số khung của một cảnh trong timeline. */
export const sceneFramesOf = (scene: { from: number; to: number }) => sec2f(scene.to) - sec2f(scene.from);

/** Transform của khối chữ trôi chậm: tuyến tính từ đầu tới hết cảnh. */
export function driftTransform(_frame: number, _sceneFrames: number, _scaleEnd: number = DRIFT_SCALE): string | undefined {
  // Đã tắt (2/12/2026): người dùng thấy chữ "rung rung" sau khi hiện. Chữ hiện xong thì đứng yên tới lúc ra.
  return undefined;
}

/** Tiến độ chữ ra (0..1) của chữ thứ `index` trong `count` chữ; lệch 1 khung mỗi chữ (dồn lại nếu câu rất dài). */
export function exitProgress(frame: number, sceneFrames: number, index = 0, count = 1): number {
  const step = count > 1 ? Math.min(1, 8 / (count - 1)) : 0;
  const start = sceneFrames - EXIT_FRAMES - (count - 1 - index) * step;
  return prog(frame, start, start + EXIT_FRAMES, inQuad);
}

/** Tiến độ 0..1 giữa hai khung hình. */
export function prog(frame: number, from: number, to: number, easing: (t: number) => number = (t) => t): number {
  return interpolate(frame, [from, Math.max(to, from + 0.001)], [0, 1], { ...clamp, easing });
}

/** Phách (số nguyên) đang chạy ở khung `frame`; -1 nếu chưa tới phách 0. */
export function beatIndexAt(bf: BeatFrame, frame: number, max = 96): number {
  let cur = -1;
  for (let n = 0; n <= max; n++) {
    if (frame >= bf(n)) cur = n;
    else break;
  }
  return cur;
}

/** Tách câu thành các dòng; nếu có cụm nhấn đứng sau dấu chấm/phẩy thì xuống dòng trước cụm đó. */
export function splitLines(text: string, accent?: string): string[] {
  if (text.includes("\n")) return text.split("\n");
  const i = accent ? text.indexOf(accent) : -1;
  if (accent && i > 0 && /[.,]\s$/.test(text.slice(0, i))) return [text.slice(0, i).trimEnd(), text.slice(i)];
  return [text];
}

/** Một đoạn chữ [start, end) trong câu có thuộc cụm nhấn không. */
export function inAccent(text: string, accent: string | undefined, start: number, end: number): boolean {
  if (!accent) return false;
  const i = text.indexOf(accent);
  return i >= 0 && start < i + accent.length && end > i;
}

/** Nạp font trước khi vẽ (dùng cho composition riêng như KineticGallery; Main tự nạp). */
export function useLoadFonts(): void {
  const [handle] = useState(() => delayRender("Nạp font"));
  useEffect(() => {
    loadFonts().then(() => continueRender(handle));
  }, [handle]);
}

/** Đo kích thước thật của một phần tử (offsetWidth/Height, không bị transform ảnh hưởng).
 *  Đo lại sau khi font nạp xong, và giữ khung hình chờ tới lúc đó để số đo là của font thật. */
export function useMeasure<T extends HTMLElement>(): { ref: RefObject<T>; w: number; h: number } {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [handle] = useState(() => delayRender("Đo chữ"));
  const measure = () => {
    const el = ref.current;
    if (el && (el.offsetWidth !== size.w || el.offsetHeight !== size.h)) setSize({ w: el.offsetWidth, h: el.offsetHeight });
  };
  useLayoutEffect(measure);
  useEffect(() => {
    let alive = true;
    loadFonts().then(() => {
      if (!alive) return;
      measure();
      // Cho React áp số đo mới rồi mới nhả khung hình.
      requestAnimationFrame(() => continueRender(handle));
    });
    return () => {
      alive = false;
      continueRender(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ref, w: size.w, h: size.h };
}
