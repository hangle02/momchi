// Quay màn hình qua Chrome DevTools (Page.startScreencast) và dựng clip dài ĐÚNG số phách của cảnh.
//
// - Mỗi trang (một "máy") có một Cam: thu mọi khung hình screencast kèm thời điểm (giây, đồng hồ thật).
// - Scene giữ đồng hồ cảnh (không tính các đoạn `skip`, tức đoạn chờ mạng bị cắt bỏ) và đợi tới đúng phách (`at`).
// - build() lấy khung mới nhất tại từng mốc 1/30 giây của clip, ghép bằng ffmpeg. Không bao giờ làm chậm:
//   thao tác dài hơn cảnh thì tua nhanh nhẹ (≤ 1,3 lần), vượt quá thì cắt đuôi và cảnh báo; ngắn hơn thì giữ khung cuối.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { VIDEO, sleep } from "./cdp.mjs";

export const FPS = 30;
const MUSIC = JSON.parse(readFileSync(path.join(VIDEO, "src", "music.json"), "utf8"));

/** Mọi phách của nhạc nền (giây), giống src/beats.ts. */
export const BEATS = MUSIC.segments.flatMap((seg) =>
  MUSIC.src.filter((b) => b >= seg.src[0] - 0.02 && b < seg.src[1] - 0.02).map((b) => seg.at + (b - seg.src[0])),
);

/** Đọc dàn cảnh từ src/timeline.ts (cùng cách với scripts/scan-clips.mjs). Trả về cảnh kèm from/to/frames. */
export function readTimeline() {
  const ts = readFileSync(path.join(VIDEO, "src", "timeline.ts"), "utf8");
  const start = ts.indexOf("const DEFS");
  const body = ts.slice(start, ts.indexOf("/** Cộng dồn phách"));
  const chunks = body.split(/\n\s*\{\s*id:\s*"/).slice(1);
  let beat = 0;
  return chunks.map((c) => {
    const id = c.slice(0, c.indexOf('"'));
    const beats = Number(c.match(/beats:\s*(\d+)/)[1]);
    const kind = c.match(/kind:\s*"(\w+)"/)[1];
    const child = c.match(/child:\s*"(Minh|Na|Bi)"/)?.[1];
    const sc = { id, beats, kind, child, beat0: beat, from: BEATS[beat], to: BEATS[beat + beats] };
    sc.frames = Math.round(sc.to * FPS) - Math.round(sc.from * FPS);
    beat += beats;
    return sc;
  });
}

/** Thời điểm (giây, tính từ đầu cảnh) của phách n (có thể lẻ) trong cảnh. */
export function beatSec(sc, n) {
  const at = (k) => BEATS[sc.beat0 + k] ?? BEATS[BEATS.length - 1] + (k - (BEATS.length - 1 - sc.beat0)) * 0.5246;
  const lo = Math.floor(n);
  return at(lo) + (n - lo) * (at(lo + 1) - at(lo)) - BEATS[sc.beat0];
}

/** Thu khung hình của một trang. */
export class Cam {
  constructor(page, dir, key) {
    this.page = page;
    this.dir = dir;
    this.key = key; // "" (một máy) | "me" | "con"
    this.frames = [];
    this.on = false;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
  }

  async start() {
    this.on = true;
    this.page.cam = this;
    if (!this.page.camHooked) {
      this.page.camHooked = true;
      this.page.on("Page.screencastFrame", (p) => {
        this.page.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
        const cam = this.page.cam;
        if (!cam?.on) return;
        const file = path.join(cam.dir, `f${String(cam.frames.length).padStart(6, "0")}.jpg`);
        writeFileSync(file, Buffer.from(p.data, "base64"));
        cam.frames.push({ t: p.metadata.timestamp, file });
      });
    }
    await this.page.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
    // Trang tĩnh vẫn gửi một khung đầu; nếu chưa có thì gợi cho trang vẽ lại.
    const until = Date.now() + 2500;
    while (!this.frames.length && Date.now() < until) {
      await sleep(40);
      if (Date.now() - (until - 2500) > 400 && !this.frames.length) {
        await this.page.eval("document.documentElement.style.outline='1px solid transparent'; requestAnimationFrame(()=>{document.documentElement.style.outline=''})").catch(() => {});
      }
    }
    if (!this.frames.length) throw new Error(`[${this.page.label}] screencast không gửi khung hình nào`);
  }

  async stop() {
    this.on = false;
    await this.page.send("Page.stopScreencast").catch(() => {});
  }
}

/** Một cảnh đang quay: đồng hồ cảnh, đợi tới phách, cắt đoạn chờ, đo toạ độ cho fx. */
export class Scene {
  constructor(def, cams, record) {
    this.def = def;
    this.cams = cams;
    this.record = record;
    this.skips = [];
    this.rects = {}; // key → { tên: [x,y,w,h] }
    this.notes = [];
    this.t0 = 0;
    this.wallEnd = 0;
  }

  async begin() {
    if (!this.record) { this.t0 = Date.now() / 1000; return; }
    for (const c of this.cams) await c.start();
    await sleep(120);
    this.t0 = Date.now() / 1000;
  }

  /** Giây trong cảnh (không tính đoạn đã cắt). */
  now() {
    const w = Date.now() / 1000;
    let cut = 0;
    for (const [a, b] of this.skips) cut += Math.min(b, w) - Math.min(a, w);
    return w - this.t0 - cut;
  }

  /** Đợi tới phách n của cảnh (thao tác nhanh rồi đứng chờ cho đúng nhịp). */
  async at(n) {
    if (!this.record) return;
    const target = beatSec(this.def, n);
    const wait = target - this.now();
    if (wait > 0) await sleep(wait * 1000);
  }

  /** Chạy fn, đoạn thời gian này bị cắt khỏi clip (chờ mạng, tải trang). */
  async skip(fn) {
    const a = Date.now() / 1000;
    try {
      return await fn();
    } finally {
      this.skips.push([a, Date.now() / 1000]);
    }
  }

  /** Đo toạ độ phần tử (trong màn 390 × 844) cho hiệu ứng fx của Remotion. */
  async rect(name, page, spec, key = this.cams[0]?.key ?? "") {
    const r = await page.rect(spec);
    if (!r) { this.notes.push(`không đo được rect "${name}"`); return null; }
    (this.rects[key] ??= {})[name] = [r.x, r.y, r.w, r.h].map((n) => Math.round(n));
    return r;
  }

  async finish() {
    await this.at(this.def.beats);
    this.wallEnd = Date.now() / 1000;
    for (const c of this.cams) await c.stop();
  }

  /** Dựng clip cho từng máy. Trả về { out: [...], stats }. */
  build(outDir) {
    const dur = this.def.frames / FPS;
    const used = this.wallEnd - this.t0 - this.skips.reduce((s, [a, b]) => s + (Math.min(b, this.wallEnd) - Math.min(a, this.wallEnd)), 0);
    let speed = 1;
    let note = "";
    if (used > dur + 0.05) {
      const need = used / dur;
      if (need <= 1.3) { speed = need; note = `tua nhanh x${need.toFixed(2)}`; } else note = `thao tác dài ${used.toFixed(1)}s > ${dur.toFixed(1)}s, cắt đuôi`;
    }
    const outs = [];
    for (const cam of this.cams) {
      const name = cam.key ? `${this.def.id}.${cam.key}` : this.def.id;
      const fr = cam.frames;
      if (!fr.length) throw new Error(`Cảnh ${this.def.id}: không có khung hình`);
      // Thời điểm trong cảnh → đồng hồ thật, cộng lại các đoạn đã cắt.
      const wall = (s) => {
        let w = this.t0 + s;
        for (const [a, b] of [...this.skips].sort((x, y) => x[0] - y[0])) if (w >= a) w += b - a;
        return w;
      };
      const lines = [];
      let j = 0;
      let last = fr[0].file;
      for (let i = 0; i < this.def.frames; i++) {
        const w = wall((i / FPS) * speed);
        while (j + 1 < fr.length && fr[j + 1].t <= w) j++;
        last = fr[j].file;
        lines.push(`file '${last}'`, `duration ${(1 / FPS).toFixed(6)}`);
      }
      lines.push(`file '${last}'`);
      const list = path.join(cam.dir, `${name}.txt`);
      writeFileSync(list, lines.join("\n"));
      mkdirSync(outDir, { recursive: true });
      const out = path.join(outDir, `${name}.mp4`);
      const r = spawnSync("ffmpeg", [
        "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list,
        "-vf", "format=yuv420p", "-r", String(FPS), "-frames:v", String(this.def.frames),
        "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-movflags", "+faststart", out,
      ], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`ffmpeg lỗi ở cảnh ${this.def.id}: ${r.stderr}`);
      writeFileSync(path.join(outDir, `${name}.fx.json`), JSON.stringify({ rects: this.rects[cam.key] ?? {} }, null, 2));
      outs.push(out);
      rmSync(cam.dir, { recursive: true, force: true });
    }
    return { outs, used, dur, note };
  }
}
