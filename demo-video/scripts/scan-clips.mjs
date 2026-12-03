// Quét public/clips/ và ghi src/clips.generated.ts.
//   - Cảnh "app": "<id>.mp4" (vd 1-2.mp4). Cảnh "two": "<id>.me.mp4" (máy mẹ, trái) và "<id>.con.mp4" (máy con, phải).
//     Clip do recorder/ xuất, màn 390 × 844, dài đúng số phách của cảnh.
//   - "<id>.fx.json" hoặc "<id>.<máy>.fx.json": { rects: { tên: [x, y, w, h] } } theo màn 390 × 844 (target của zoom/tap).
// Cảnh nào chưa có clip thì video hiện màn giữ chỗ. Danh sách cảnh đọc từ src/timeline.ts
// (dòng `id: "…", beats: N, kind: "app" | "two"`).
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "public", "clips");
const VIDEO = /\.(mp4|mov|webm|m4v)$/i;
const FX = /\.fx\.json$/i;
const files = existsSync(dir) ? readdirSync(dir).sort() : [];
const clips = {};
const fx = {};
for (const f of files) {
  if (VIDEO.test(f)) clips[f.replace(VIDEO, "")] = `clips/${f}`;
  if (FX.test(f)) {
    try {
      fx[f.replace(FX, "")] = JSON.parse(readFileSync(join(dir, f), "utf8"));
    } catch (e) {
      console.warn(`Bỏ qua ${f}: ${e.message}`);
    }
  }
}
const out =
  "// File tự sinh bởi scripts/scan-clips.mjs. Đừng sửa tay.\n" +
  'import type { Rect } from "./timeline";\n\n' +
  `export const CLIPS: Record<string, string> = ${JSON.stringify(clips, null, 2)};\n\n` +
  "export const CLIP_FX: Record<string, { rects?: Record<string, Rect>; ff?: [number, number][]; marks?: unknown }> = " +
  `${JSON.stringify(fx, null, 2)};\n`;
writeFileSync(join(root, "src", "clips.generated.ts"), out);
const ts = readFileSync(join(root, "src", "timeline.ts"), "utf8");
const phoneScenes = [...ts.matchAll(/\bid:\s*"([^"]+)",\s*beats:\s*\d+,\s*kind:\s*"(app|two)"/g)].map((m) => ({ id: m[1], kind: m[2] }));
const need = (sc) => (sc.kind === "two" ? [`${sc.id}.me`, `${sc.id}.con`] : [sc.id]);
const missing = phoneScenes.flatMap((sc) => need(sc).filter((k) => !clips[k]));
console.log(`Clip có: ${Object.keys(clips).join(", ") || "(chưa có)"}`);
console.log(missing.length ? `Cảnh còn dùng bản giữ chỗ (${missing.length} màn): ${missing.join(", ")}` : "Mọi cảnh app đều có clip thật.");
