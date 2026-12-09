// Dựng nhạc nền từ MỘT bài hát liền mạch (không lặp) và ghi src/music.json cùng định dạng với make-music.mjs.
//   node scripts/make-music-song.mjs                         → public/music/song-source.wav, bắt đầu quanh 42 s
//   node scripts/make-music-song.mjs --start 42 --source <file.wav>
// Cách làm: aubio đo phách → khớp lưới phách đều (chu kỳ + pha) cho nhiều phách aubio rơi trong ±30 ms nhất →
// chọn phách mạnh đầu ô nhịp (snare rơi phách 2 và 4) gần mốc --start → cắt một đoạn liền đủ số phách của bảng cảnh
// + 2 câu dư, fade in 15 ms, fade out 1,5 s. Phụ thuộc: ffmpeg, ffprobe, aubio.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : def;
};
const SOURCE = arg("--source", join(root, "public", "music", "song-source.wav"));
const START = parseFloat(arg("--start", "42"));
const OUT_REL = "music/momchi-song.wav";
const OUT = join(root, "public", OUT_REL);
const PHRASE = 8;
const SPARE_PHRASES = 2;
const FADE_OUT = 1.5;

const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26 });
const dur = (f) => parseFloat(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]));
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;
if (!existsSync(SOURCE)) throw new Error(`Thiếu ${SOURCE}`);

// ── Số phách cần phủ (giống make-music.mjs) ──
const ts = readFileSync(join(root, "src", "timeline.ts"), "utf8");
const total = [...ts.matchAll(/\bid:\s*"[^"]+",\s*beats:\s*(\d+)/g)].reduce((s, m) => s + parseInt(m[1], 10), 0);
const phrases = Math.ceil(total / PHRASE) + SPARE_PHRASES;
const nBeats = phrases * PHRASE;

// ── Tách mono + bản lọc cao (để thấy snare) ──
const tmp = (n) => join(tmpdir(), `momchi-music-${process.pid}-${n}.wav`);
const MONO = tmp("mono");
const HIGH = tmp("high");
run("ffmpeg", ["-y", "-loglevel", "error", "-i", SOURCE, "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", MONO]);
run("ffmpeg", ["-y", "-loglevel", "error", "-i", MONO, "-af", "highpass=f=1500", "-c:a", "pcm_s16le", HIGH]);

function readWav(file) {
  const buf = readFileSync(file);
  let p = 12;
  while (p + 8 <= buf.length) {
    const id = buf.toString("ascii", p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === "data") {
      const n = Math.floor(Math.min(size, buf.length - p - 8) / 2);
      const out = new Int16Array(n);
      for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(p + 8 + 2 * i);
      return out;
    }
    p += 8 + size + (size % 2);
  }
  throw new Error("WAV không có chunk data");
}
const HOP = 0.005;
function fluxOf(file) {
  const pcm = readWav(file);
  const hopN = Math.round(44100 * HOP);
  const logE = [];
  for (let f = 0; (f + 1) * hopN <= pcm.length; f++) {
    let e = 0;
    for (let i = f * hopN; i < (f + 1) * hopN; i++) {
      const d = (pcm[i] - (i ? pcm[i - 1] : 0)) / 32768;
      e += d * d;
    }
    logE.push(Math.log(1e-4 + Math.sqrt(e / hopN)));
  }
  return logE.map((v, i) => (i >= 4 ? Math.max(0, v - logE[i - 4]) : 0));
}
const flux = fluxOf(MONO);
const fluxHi = fluxOf(HIGH);
const at = (fl, t) => {
  let s = 0;
  for (let d = -3; d <= 3; d++) s += (fl[Math.round(t / HOP) + d] ?? 0) * Math.exp(-(((d * HOP) / 0.012) ** 2));
  return s;
};

// ── Nhịp thô từ aubio trong đoạn sẽ dùng ──
const span = nBeats * 0.53 + 4;
const raw = run("aubio", ["beat", MONO]).split("\n").map(parseFloat).filter((t) => t >= START - 2 && t <= START + span);
const gaps = raw.slice(1).map((t, i) => t - raw[i]).filter((x) => x > 0.4 && x < 0.7).sort((a, b) => a - b);
const coarse = gaps[Math.floor(gaps.length / 2)];

// ── Lưới đều: chọn (chu kỳ, pha) mà nhiều phách aubio nhất nằm trong ±30 ms ──
// (Khớp trên đường bao năng lượng lệch pha ~80 ms và sai chu kỳ với bài này; aubio từng phách lệch nhưng trung bình đúng.)
const inliers = (T, o) => raw.reduce((n, t) => n + (Math.abs((t - o) - Math.round((t - o) / T) * T) <= 0.03 ? 1 : 0), 0);
let best = { c: -1 };
for (let T = coarse * 0.96; T <= coarse * 1.04; T += 0.0001) {
  for (let o = START - T; o <= START + T; o += 0.002) {
    const c = inliers(T, o);
    if (c > best.c) best = { c, T, o };
  }
}
const T = best.T;
// Phách mạnh đầu ô nhịp: snare (dải cao) rơi phách 2 và 4 → chọn lệch k (0..3) có phách k+1, k+3 mạnh nhất.
const bars = Math.floor(nBeats / 4);
let bestK = 0;
let bestS = -1;
for (let k = 0; k < 4; k++) {
  let s = 0;
  for (let b = 0; b < bars; b++) {
    const base = best.o + (k + 4 * b) * T;
    s += at(fluxHi, base + T) + at(fluxHi, base + 3 * T) - at(fluxHi, base) - at(fluxHi, base + 2 * T);
  }
  if (s > bestS) [bestS, bestK] = [s, k];
}
// Snare ở phách 2 và 4 chỉ cho biết chẵn/lẻ: lệch k và k+2 cho cùng điểm. Trong các phách cùng chẵn/lẻ đó,
// lấy phách gần mốc --start nhất (VD --start 42 ra 42,008 chứ không nhảy sang 43,05).
let t0 = best.o + bestK * T;
for (let m = -4; m <= 4; m++) {
  const c = best.o + (bestK + 2 * m) * T;
  if (Math.abs(c - START) < Math.abs(t0 - START)) t0 = c;
}
const t1 = t0 + nBeats * T;
const srcLen = dur(SOURCE);
if (t1 + FADE_OUT > srcLen) throw new Error(`Bài hát không đủ dài: cần tới ${(t1 + FADE_OUT).toFixed(1)} s, bài dài ${srcLen.toFixed(1)} s`);

// Độ khớp: tỉ lệ phách aubio nằm trong ±40 ms của lưới.
const near = raw.filter((t) => t >= t0 && t <= t1).filter((t) => {
  const k = Math.round((t - t0) / T);
  return Math.abs(t - (t0 + k * T)) <= 0.03;
}).length;
const inside = raw.filter((t) => t >= t0 && t <= t1).length;

// ── Cắt + fade ──
const length = t1 - t0 + FADE_OUT;
run("ffmpeg", [
  "-y", "-loglevel", "error", "-ss", t0.toFixed(5), "-t", length.toFixed(5), "-i", SOURCE,
  "-af", `afade=t=in:st=0:d=0.015,afade=t=out:st=${(length - FADE_OUT).toFixed(3)}:d=${FADE_OUT}`,
  "-ar", "44100", "-c:a", "pcm_s16le", OUT,
]);
for (const f of [MONO, HIGH]) unlinkSync(f);

const srcBeats = Array.from({ length: nBeats }, (_, i) => r3(t0 + i * T));
const audioSeconds = r2(length);
const ph = srcBeats.filter((_, i) => i % PHRASE === 0).map((b) => r2(b - t0));
ph.push(r2(t1 - t0));
const note =
  `Nhạc nền public/${OUT_REL}: một đoạn liền (không lặp) của bài hát nguồn, từ ${t0.toFixed(3)} s (phách đầu ô nhịp gần mốc ${START} s) ` +
  `tới ${t1.toFixed(3)} s + fade out ${FADE_OUT} s. Lưới phách đều ${T.toFixed(4)} s/phách = ${(60 / T).toFixed(1)} BPM (aubio nhịp thô, khớp ` +
  `chu kỳ + pha trên đường bao năng lượng; ${near}/${inside} phách aubio nằm trong ±30 ms của lưới). segments: [src từ, src tới] của bài ` +
  `nguồn đặt ở giây \`at\`. src = phách của bài nguồn. ph = đầu mỗi câu 8 phách (phần tử cuối là hết phách, sau đó là fade out). ` +
  `${phrases} câu = ${total} phách của bảng cảnh + ${SPARE_PHRASES} câu dư. Sinh bởi scripts/make-music-song.mjs, đừng sửa tay. ` +
  `Bài hát có bản quyền: chỉ dùng cho bản demo nội bộ.`;
const rows = (a, n) => a.map((x, i) => (i % n === 0 ? "\n    " : " ") + x + ",").join("").replace(/,$/, "");
const json =
  "{\n" +
  `  "_note": ${JSON.stringify(note)},\n` +
  `  "file": ${JSON.stringify(OUT_REL)},\n` +
  `  "audioSeconds": ${audioSeconds},\n` +
  `  "segments": [\n    { "src": [${r3(t0)}, ${r3(t1)}], "at": 0 }\n  ],\n` +
  `  "src": [${rows(srcBeats, 12)}\n  ],\n` +
  `  "ph": [${rows(ph, 9)}\n  ]\n}\n`;
JSON.parse(json);
writeFileSync(join(root, "src", "music.json"), json);
console.log(`Nhịp thô aubio ${(60 / coarse).toFixed(1)} BPM → lưới ${T.toFixed(4)} s/phách = ${(60 / T).toFixed(1)} BPM`);
console.log(`Đoạn dùng: ${t0.toFixed(3)}–${t1.toFixed(3)} s (${nBeats} phách, ${phrases} câu), khớp lưới ${near}/${inside} phách aubio`);
console.log(`Xong: ${OUT_REL} ${dur(OUT).toFixed(2)} s · ghi src/music.json`);
