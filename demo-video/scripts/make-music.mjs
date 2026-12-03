// Dựng nhạc nền từ ref.MP4 (README §2) và ghi src/music.json.
//   node scripts/make-music.mjs            → số phách lấy từ bảng cảnh trong src/timeline.ts, cộng 2 câu dư
//   node scripts/make-music.mjs --beats 300 → ghi đè số phách cần phủ (chưa tính câu dư)
// Bước: ffmpeg tách ref.MP4 → public/music/ref-source.wav (mono 44,1k) · `aubio beat` đo phách ·
// khớp lưới phách đều trong đoạn 8,3–21 s · lặp đoạn đó theo câu 8 phách (atrim + acrossfade d=0.04) →
// public/music/momchi-loop.wav. Phụ thuộc: ffmpeg, ffprobe, aubio trong PATH.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const REF = join(root, "ref.MP4");
const SOURCE = join(root, "public", "music", "ref-source.wav");
const LOOP = join(root, "public", "music", "momchi-loop.wav");
const LOOP_REL = "music/momchi-loop.wav";
const SOURCE_REL = "music/ref-source.wav";

const REGION = [8.3, 19.9]; // đoạn phách đều của ref.MP4 (README §2). Logo và tiếng TikTok bắt đầu ở ~20,1 s (đo bằng khung hình), nên dừng ở 19,9 s để không dính tiếng TikTok
const XFADE = 0.04; // nối chéo 40 ms
const PHRASE = 8; // phách mỗi câu
const SPARE_PHRASES = 2; // câu dư để về sau kéo dài cảnh mà nhạc không hết
const MAX_UNIT = 24; // đoạn lặp tối đa 3 câu

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26, ...opts });
const dur = (f) => parseFloat(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]));
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;

// ── Số phách cần phủ: tổng `beats` của các cảnh trong src/timeline.ts (dòng `id: "…", beats: N`) ──
function sceneBeats() {
  const i = process.argv.indexOf("--beats");
  if (i > 0) return { total: parseInt(process.argv[i + 1], 10), n: 0 };
  const ts = readFileSync(join(root, "src", "timeline.ts"), "utf8");
  const ms = [...ts.matchAll(/\bid:\s*"[^"]+",\s*beats:\s*(\d+)/g)];
  if (!ms.length) throw new Error("Không đọc được bảng cảnh trong src/timeline.ts (cần --beats N)");
  return { total: ms.reduce((s, m) => s + parseInt(m[1], 10), 0), n: ms.length };
}

// ── 1. Tách âm thanh ──
if (!existsSync(REF)) throw new Error(`Thiếu ${REF}`);
run("ffmpeg", ["-y", "-loglevel", "error", "-i", REF, "-vn", "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", SOURCE]);
console.log(`ref-source.wav: ${dur(SOURCE).toFixed(2)} s`);

// ── 2. aubio beat ──
const raw = run("aubio", ["beat", SOURCE])
  .split("\n")
  .map((l) => parseFloat(l))
  .filter((x) => Number.isFinite(x));
const pts = raw.filter((t) => t >= REGION[0] - 0.3 && t <= REGION[1] + 0.4);
console.log(`aubio: ${raw.length} phách, ${pts.length} phách trong ${REGION[0]}–${REGION[1]} s`);

// ── 3 + 4. Lưới phách đều và điểm lặp ──
// aubio beat lệch ±100 ms ở giữa đoạn (có chỗ sót, chỗ thừa), không đủ để cắt lặp sạch. Nên dùng aubio cho nhịp
// thô (BPM), rồi tinh chỉnh chu kỳ + pha trên đường bao năng lượng của ref-source.wav: chọn (chu kỳ, pha) mà
// lưới trùng nhiều xung nhất, đồng thời nhịp quanh điểm đầu và điểm cuối đoạn lặp giống nhau (để chỗ nối không vấp).
const coarse = (() => {
  const d = pts.slice(1).map((t, i) => t - pts[i]).filter((x) => x > 0.45 && x < 0.62).sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)];
})();
console.log(`aubio: nhịp thô ${coarse.toFixed(4)} s/phách = ${(60 / coarse).toFixed(1)} BPM`);

function readWav(file) {
  const buf = readFileSync(file);
  let p = 12;
  while (p + 8 <= buf.length) {
    const id = buf.toString("ascii", p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === "data") return Int16Array.from({ length: Math.floor(Math.min(size, buf.length - p - 8) / 2) }, (_, i) => buf.readInt16LE(p + 8 + 2 * i));
    p += 8 + size + (size % 2);
  }
  throw new Error("WAV không có chunk data");
}
const HOP = 0.005;
const pcm = readWav(SOURCE);
const hopN = Math.round(44100 * HOP);
const logE = [];
for (let f = 0; (f + 1) * hopN <= pcm.length; f++) {
  let e = 0;
  for (let i = f * hopN; i < (f + 1) * hopN; i++) {
    const d = (pcm[i] - (i ? pcm[i - 1] : 0)) / 32768; // đạo hàm: nhấn tiếng gõ, bỏ tiếng trầm kéo dài
    e += d * d;
  }
  logE.push(Math.log(1e-4 + Math.sqrt(e / hopN)));
}
const flux = logE.map((v, i) => (i >= 4 ? Math.max(0, v - logE[i - 4]) : 0));
const fx = (t) => flux[Math.round(t / HOP)] ?? 0;

const [R0, R1] = REGION;
const comb = (T, o, n) => {
  let s = 0;
  for (let k = 0; k < n; k++) for (let d = -3; d <= 3; d++) s += (flux[Math.round((o + k * T) / HOP) + d] ?? 0) * Math.exp(-(((d * HOP) / 0.012) ** 2));
  return s;
};
const seam = (t0, t1) => {
  let sxy = 0, sxx = 0, syy = 0;
  for (let d = -60; d <= 60; d++) {
    const x = fx(t0 + d * HOP), y = fx(t1 + d * HOP);
    sxy += x * y; sxx += x * x; syy += y * y;
  }
  return sxy / Math.sqrt(sxx * syy + 1e-9);
};
let unit = MAX_UNIT;
let best = null;
for (; unit >= PHRASE && !best; unit -= PHRASE) {
  const cands = [];
  for (let T = coarse * 0.96; T <= coarse * 1.015; T += 0.0005) {
    for (let o = R0 - 0.1; o <= R0 + 0.3; o += HOP) {
      if (o + unit * T > R1 + 0.05) continue;
      cands.push({ T, o, c: comb(T, o, unit) });
    }
  }
  if (!cands.length) continue;
  const cMax = Math.max(...cands.map((x) => x.c));
  for (const x of cands) x.score = x.c / cMax + seam(x.o, x.o + unit * x.T);
  best = { ...cands.sort((a, b) => b.score - a.score)[0], unit };
}
if (!best) throw new Error("Đoạn phách đều quá ngắn cho một câu 8 phách");
unit = best.unit;
const period = best.T;
const t0 = best.o;
const t1 = t0 + unit * period;
console.log(
  `Lưới phách: ${period.toFixed(4)} s/phách = ${(60 / period).toFixed(1)} BPM · điểm nối tương đồng ${seam(t0, t1).toFixed(2)}`,
);
console.log(`Đoạn lặp: ${t0.toFixed(3)}–${t1.toFixed(3)} s (${unit} phách = ${unit / PHRASE} câu)`);
const srcBeats = Array.from({ length: unit }, (_, i) => r3(t0 + i * period));

// ── 5. Số lần lặp ──
const { total, n: nScenes } = sceneBeats();
const phrases = Math.ceil(total / PHRASE) + SPARE_PHRASES;
const reps = Math.ceil((phrases * PHRASE) / unit);
console.log(`Bảng cảnh: ${total} phách${nScenes ? ` (${nScenes} cảnh)` : ""} + ${SPARE_PHRASES} câu dư → ${phrases} câu, lặp ${reps} lần`);

// ── 6. ffmpeg: atrim + acrossfade ──
// Đoạn sau lùi đầu 40 ms để phần nối chéo ăn vào 40 ms trước phách, nên phách đầu đoạn sau rơi đúng lưới.
const parts = [];
for (let r = 0; r < reps; r++) {
  const a = r === 0 ? t0 : t0 - XFADE;
  const fadeIn = r === 0 ? ",afade=t=in:st=0:d=0.015" : "";
  parts.push(`[s${r}]atrim=start=${a.toFixed(5)}:end=${t1.toFixed(5)},asetpts=PTS-STARTPTS${fadeIn}[a${r}]`);
}
const chain = [];
let last = "a0";
for (let r = 1; r < reps; r++) {
  const out = r === reps - 1 ? "out" : `x${r}`;
  chain.push(`[${last}][a${r}]acrossfade=d=${XFADE}:c1=tri:c2=tri[${out}]`);
  last = out;
}
if (reps === 1) chain.push("[a0]anull[out]");
const split = `[0:a]asplit=${reps}${Array.from({ length: reps }, (_, r) => `[s${r}]`).join("")}`;
run("ffmpeg", [
  "-y", "-loglevel", "error", "-i", SOURCE,
  "-filter_complex", [split, ...parts, ...chain].join(";"),
  "-map", "[out]", "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", LOOP,
]);

// ── 7. Tính lại `at` từng đoạn, `ph`, thời lượng ──
let pos = 0;
const segments = [];
const beats = []; // vị trí phách trong nhạc nền
for (let r = 0; r < reps; r++) {
  const a = r === 0 ? t0 : t0 - XFADE;
  segments.push({ src: [r3(a), r3(t1)], at: r3(pos) });
  for (let i = 0; i < unit; i++) beats.push(pos + (t0 + i * period - a));
  pos += t1 - a - (r === reps - 1 ? 0 : XFADE);
}
const audioSeconds = r2(pos);
const measured = dur(LOOP);
if (Math.abs(measured - pos) > 0.05) console.warn(`Cảnh báo: nhạc dài ${measured.toFixed(3)} s, tính ra ${pos.toFixed(3)} s`);
const ph = beats.filter((_, i) => i % PHRASE === 0).map(r2);
ph.push(audioSeconds);

const music = {
  _note:
    `Nhạc nền public/${LOOP_REL}, ghép từ public/${SOURCE_REL} (tách từ ref.MP4, đoạn phách đều ${REGION[0]}–${REGION[1]} s, ` +
    `~${(60 / period).toFixed(0)} BPM, phách đo bằng aubio rồi khớp lưới đều ${period.toFixed(4)} s/phách) bằng ffmpeg atrim + acrossfade d=${XFADE}. ` +
    `segments: mỗi đoạn [src từ, src tới] của bản gốc đặt ở giây \`at\` của nhạc nền (nối chéo ${XFADE * 1000}ms; đoạn sau lùi đầu ${XFADE * 1000}ms nên phách rơi đúng lưới). ` +
    `src = phách của bản gốc trong đoạn lặp. ph = đầu mỗi câu nhạc 8 phách (phần tử cuối là hết nhạc). ` +
    `Đoạn lặp ${unit} phách × ${reps} lần = ${phrases} câu = ${total} phách của bảng cảnh + ${SPARE_PHRASES} câu dư. ` +
    `Sinh bởi scripts/make-music.mjs, đừng sửa tay. Nhạc của ref.MP4 có bản quyền, cần thay trước khi nộp (README §2).`,
  file: LOOP_REL,
  audioSeconds,
  segments,
  src: srcBeats,
  ph,
};
// In gọn như music.json của Lyris: mỗi segment một dòng, src và ph xuống dòng theo hàng.
const rows = (a, n) => a.map((x, i) => (i % n === 0 ? "\n    " : " ") + x + ",").join("").replace(/,$/, "");
const json =
  "{\n" +
  `  "_note": ${JSON.stringify(music._note)},\n` +
  `  "file": ${JSON.stringify(music.file)},\n` +
  `  "audioSeconds": ${music.audioSeconds},\n` +
  `  "segments": [\n${segments.map((s) => `    { "src": [${s.src.join(", ")}], "at": ${s.at} }`).join(",\n")}\n  ],\n` +
  `  "src": [${rows(srcBeats, 12)}\n  ],\n` +
  `  "ph": [${rows(ph, 9)}\n  ]\n}\n`;
JSON.parse(json);
writeFileSync(join(root, "src", "music.json"), json);
console.log(`Xong: ${LOOP_REL} ${measured.toFixed(2)} s · ${beats.length} phách · ${ph.length - 1} câu · ghi src/music.json`);
