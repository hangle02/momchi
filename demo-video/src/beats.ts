// Nhịp của nhạc nền. Dữ liệu ở src/music.json (sinh bởi scripts/make-music.mjs).
import music from "./music.json";

export const FPS = 30;
export const AUDIO_SECONDS = music.audioSeconds;
/** Độ dài của file nhạc; độ dài video là TOTAL_FRAMES trong timeline.ts (hết cảnh cuối). */
export const AUDIO_FRAMES = Math.round(AUDIO_SECONDS * FPS);

export const MUSIC_FILE = music.file;

/** Mọi phách của nhạc nền, theo giây: phách của bản gốc nằm trong từng đoạn ghép, dời tới vị trí của đoạn. */
export const BEATS: number[] = music.segments.flatMap((seg) =>
  music.src.filter((b) => b >= seg.src[0] - 0.02 && b < seg.src[1] - 0.02).map((b) => seg.at + (b - seg.src[0])),
);

/** Mốc đầu mỗi câu nhạc (8 phách); phần tử cuối là hết nhạc. */
export const PH: number[] = music.ph;

export const sec2f = (s: number) => Math.round(s * FPS);

/** Thời điểm (giây) của phách thứ n tính từ phách gần `start` nhất (n = 0 là phách đó; n lẻ như 1.5 = giữa hai phách). */
export function beatTime(start: number, n: number): number {
  let i = 0;
  let best = Infinity;
  BEATS.forEach((b, k) => {
    const d = Math.abs(b - start);
    if (d < best) {
      best = d;
      i = k;
    }
  });
  const at = (k: number) => (k < BEATS.length ? BEATS[k] : BEATS[BEATS.length - 1] + (k - BEATS.length + 1) * 0.53);
  const lo = Math.floor(n);
  return at(i + lo) + (n - lo) * (at(i + lo + 1) - at(i + lo));
}

/** Khung hình (tính từ đầu cảnh) của phách thứ n trong cảnh bắt đầu ở `start`. */
export const beatFrame = (start: number, n: number) => sec2f(beatTime(start, n)) - sec2f(start);
