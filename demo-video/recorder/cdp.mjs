// Hạ tầng quay app Momchi thật: bật backend (LLM giả, bộ nhớ) + Vite trên cổng riêng, mở Chrome headless,
// điều khiển qua DevTools Protocol (WebSocket có sẵn của Node 22, không cần thư viện ngoài).
// Cổng 8000/5173 (app của chủ dự án) không bao giờ bị đụng.
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { connect as netConnect } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const VIDEO = path.resolve(HERE, "..");
export const ROOT = path.resolve(VIDEO, "..");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const children = [];
const kill = (p, sig = "SIGTERM") => {
  if (p.exitCode !== null || p.signalCode !== null) return;
  try { process.kill(-p.pid, sig); } catch { try { p.kill(sig); } catch { /* đã tắt */ } }
};
/** Tắt mọi tiến trình con (backend, Vite, Chrome). */
export async function stopAll() {
  for (const p of children.splice(0)) kill(p);
  await sleep(500);
}
process.on("exit", () => { for (const p of children) kill(p, "SIGKILL"); });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, async () => { await stopAll(); process.exit(130); });

const portBusy = (port) => new Promise((resolve) => {
  const s = netConnect({ port, host: "127.0.0.1" });
  s.once("connect", () => { s.destroy(); resolve(true); });
  s.once("error", () => resolve(false));
});

async function waitHttp(url, label, proc, timeoutMs = 90000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (proc.exitCode !== null) throw new Error(`${label} đã thoát (mã ${proc.exitCode}). Xem log trong thư mục log.`);
    try { const r = await fetch(url); if (r.status < 500) return; } catch { /* chưa lên */ }
    await sleep(300);
  }
  throw new Error(`${label} không lên sau ${timeoutMs / 1000}s`);
}

function startChild(logDir, name, cmd, args, opts) {
  const log = createWriteStream(path.join(logDir, `${name}.log`));
  const p = spawn(cmd, args, { ...opts, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.pipe(log);
  p.stderr.pipe(log);
  children.push(p);
  return p;
}

/** Bật backend (LLM_PROVIDER=mock, STORE_BACKEND=memory) và Vite. Trả về địa chỉ frontend. */
export async function startServers({ backendPort, frontendPort, logDir }) {
  mkdirSync(logDir, { recursive: true });
  for (const port of [backendPort, frontendPort]) {
    if (await portBusy(port)) throw new Error(`Cổng ${port} đang bận (lsof -nP -iTCP:${port}).`);
  }
  const uvicorn = path.join(ROOT, "backend", ".venv", "bin", "uvicorn");
  const vite = path.join(ROOT, "frontend", "node_modules", "vite", "bin", "vite.js");
  if (!existsSync(uvicorn)) throw new Error(`Không thấy ${uvicorn} (cd backend && uv sync)`);
  if (!existsSync(vite)) throw new Error(`Không thấy ${vite} (cd frontend && npm install)`);
  // Ép LLM giả và store bộ nhớ bằng biến môi trường (thắng cả file .env của backend).
  const backend = startChild(logDir, "backend", uvicorn, ["app.main:app", "--port", String(backendPort), "--host", "127.0.0.1"], {
    cwd: path.join(ROOT, "backend"),
    env: { ...process.env, LLM_PROVIDER: "mock", STORE_BACKEND: "memory", PYTHONDONTWRITEBYTECODE: "1" },
  });
  const frontend = startChild(logDir, "frontend", process.execPath, [vite, "--port", String(frontendPort), "--strictPort", "--host", "127.0.0.1", "--clearScreen", "false"], {
    cwd: path.join(ROOT, "frontend"),
    env: { ...process.env, API_TARGET: `http://127.0.0.1:${backendPort}`, BROWSER: "none" },
  });
  await waitHttp(`http://127.0.0.1:${backendPort}/api/health`, "Backend", backend);
  const base = `http://127.0.0.1:${frontendPort}`;
  await waitHttp(`${base}/`, "Vite", frontend);
  return base;
}

/** Đọc log backend, in cảnh báo nếu AI đã rơi về dự phòng (hết lượt / hết hạn token). */
export function scanBackendLog(logDir) {
  let text = "";
  try { text = readFileSync(path.join(logDir, "backend.log"), "utf8"); } catch { return 0; }
  const bad = text.split("\n").filter((l) => /LLMLimitReached|ExpiredTokenException/.test(l));
  if (bad.length) {
    console.warn(`\n⚠ Log backend có ${bad.length} dòng LLMLimitReached/ExpiredTokenException: AI đã rơi về dự phòng, xem lại clip!`);
    for (const l of bad.slice(0, 5)) console.warn("   " + l.slice(0, 200));
  }
  return bad.length;
}

function findChrome() {
  const c = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ].filter(Boolean);
  const hit = c.find((p) => existsSync(p));
  if (!hit) throw new Error("Không thấy Google Chrome (đặt CHROME_PATH)");
  return hit;
}

export async function launchChrome() {
  const profile = await mkdtemp(path.join(tmpdir(), "momchi-rec-chrome-"));
  const proc = spawn(findChrome(), [
    "--headless=new", "--force-device-scale-factor=2", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio",
    "--disable-extensions", "--lang=vi-VN", "--force-color-profile=srgb", "--font-render-hinting=none",
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=390,844", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"], detached: true });
  children.push(proc);
  return new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome không khởi động sau 15s")), 15000);
    proc.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
  });
}

/** Kết nối CDP: send(method, params, sessionId) và nghe sự kiện. */
export async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("Không kết nối được DevTools")); });
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(`${msg.error.message}`)) : resolve(msg.result);
    } else if (msg.method) {
      for (const l of listeners) l(msg);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { send, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, close: () => ws.close() };
}

export const SCREEN = { w: 390, h: 844, scale: 2 };

// Mã chạy trong trang: tìm phần tử theo chữ / aria-label / css, trả toạ độ. Cài trước mọi script của trang.
const HELPERS = `
(() => {
  if (window.__rec) return;
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    }
    return true;
  };
  const CLICKABLE = 'button, a[href], [role=button], [role=radio], [role=tab], [role=switch], summary, label';
  const ownText = (el) => norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
  // spec: { css, text (chứa), exact (khớp cả chữ), label (aria-label chứa), placeholder, nth, within (css cha), role }
  const all = (spec) => {
    const roots = spec.within ? [...document.querySelectorAll(spec.within)].filter(visible) : [document];
    let out = [];
    for (const root of roots) {
      let list;
      if (spec.placeholder !== undefined) list = [...root.querySelectorAll('input, textarea')].filter((e) => (e.placeholder || '').includes(spec.placeholder));
      else if (spec.fieldLabel !== undefined) {
        list = [...root.querySelectorAll('label')].filter((l) => norm(l.innerText).startsWith(spec.fieldLabel)).map((l) => l.control || l.querySelector('input, select, textarea')).filter(Boolean);
      } else list = [...root.querySelectorAll(spec.css || (spec.text !== undefined && !spec.clickable ? '*' : CLICKABLE))];
      out.push(...list);
    }
    const t = spec.text;
    out = out.filter((el) => {
      if (spec.label !== undefined && !(el.getAttribute('aria-label') || '').includes(spec.label)) return false;
      if (spec.role !== undefined && el.getAttribute('role') !== spec.role) return false;
      if (t !== undefined) {
        const full = norm(el.innerText || el.textContent);
        if (spec.exact ? full !== t : !full.includes(t)) return false;
        // Với truy vấn "mọi phần tử", chỉ lấy phần tử sâu nhất chứa chữ (không lấy cả cha).
        if (!spec.css && !spec.clickable && t !== undefined) {
          const kids = [...el.children].some((c) => norm(c.innerText || c.textContent).includes(t));
          if (kids && !(spec.exact && ownText(el) === t)) return false;
        }
      }
      return true;
    });
    const vis = out.filter(visible);
    return (spec.hidden ? out : vis);
  };
  const find = (spec) => {
    const l = all(spec);
    const el = l[spec.nth ?? 0] ?? null;
    return spec.up && el ? el.closest(spec.up) : el;
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  window.__rec = {
    count: (spec) => all(spec).length,
    exists: (spec) => !!find(spec),
    // Đưa phần tử vào vùng nhìn thấy (chừa header 56px và thanh dưới 96px), trả toạ độ.
    locate: (spec, scroll = true) => {
      const el = find(spec);
      if (!el) return null;
      let r = el.getBoundingClientRect();
      if (scroll && (r.top < 70 || r.bottom > innerHeight - 100)) {
        el.scrollIntoView({ block: spec.block || 'center', behavior: 'instant' });
        r = el.getBoundingClientRect();
      }
      return rectOf(el);
    },
    rect: (spec) => { const el = find(spec); return el ? rectOf(el) : null; },
    text: (spec) => { const el = find(spec); return el ? norm(el.innerText || el.textContent) : null; },
    pageText: () => norm(document.body.innerText),
    focus: (spec) => { const el = find(spec); if (el) el.focus(); return !!el; },
    // Đặt giá trị cho input React (dùng khi cần nhập nhanh, không gõ từng chữ).
    setValue: (spec, v) => {
      const el = find(spec);
      if (!el) return false;
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    info: (spec) => { const el = find(spec); return el ? { min: +el.min, max: +el.max, value: +el.value } : null; },
    scrollTop: () => { const s = document.scrollingElement; return s ? s.scrollTop : 0; },
    // Cuộn mượt tới y (px) trong ms mili giây (ease in-out).
    smoothScroll: (to, ms) => new Promise((res) => {
      const from = window.scrollY;
      const max = document.documentElement.scrollHeight - innerHeight;
      const target = Math.max(0, Math.min(to, max));
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        window.scrollTo(0, from + (target - from) * e);
        k < 1 ? requestAnimationFrame(step) : res(true);
      };
      requestAnimationFrame(step);
    }),
    // Cuộn mượt để phần tử nằm ở vị trí topFrac (0..1) của màn hình, nếu chưa nằm trong vùng nhìn thấy.
    revealSmooth: (spec, topFrac, ms, force) => {
      const el = find(spec);
      if (!el) return Promise.resolve(false);
      const r = el.getBoundingClientRect();
      if (!force && r.top >= 80 && r.bottom <= innerHeight - 110) return Promise.resolve(true);
      return window.__rec.smoothScroll(window.scrollY + r.top - innerHeight * topFrac, ms);
    },
  };
})();
`;

/**
 * Mở một trang điện thoại 390 × 844 (deviceScaleFactor 2) trong cửa sổ riêng, cùng browser context mặc định
 * (chung localStorage với các trang khác: cảnh "two" cần điều này).
 */
export async function openPage(cdp, { label = "page" } = {}) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank", newWindow: true, width: SCREEN.w, height: SCREEN.h });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (m, p) => cdp.send(m, p, sessionId);
  const listeners = [];
  const off = cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    for (const [method, fn] of listeners) if (msg.method === method) fn(msg.params);
  });
  const page = {
    label, targetId, sessionId, send,
    on: (method, fn) => { listeners.push([method, fn]); },
    errors: [],
  };
  await send("Page.enable");
  await send("Runtime.enable");
  page.on("Page.javascriptDialogOpening", () => { send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {}); });
  page.on("Runtime.exceptionThrown", (p) => { page.errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "lỗi trang"); });
  await send("Emulation.setDeviceMetricsOverride", { width: SCREEN.w, height: SCREEN.h, deviceScaleFactor: SCREEN.scale, mobile: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await send("Page.addScriptToEvaluateOnNewDocument", { source: HELPERS });
  await send("Page.bringToFront").catch(() => {});

  page.eval = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`Lỗi chạy trong trang: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const J = JSON.stringify;
  page.goto = async (url) => {
    await send("Page.navigate", { url });
    const until = Date.now() + 30000;
    while (Date.now() < until) {
      await sleep(120);
      try { if (await page.eval("document.readyState === 'complete' && !!window.__rec")) break; } catch { /* đang chuyển trang */ }
    }
    await sleep(250);
  };
  page.has = (spec) => page.eval(`window.__rec.exists(${J(spec)})`);
  page.count = (spec) => page.eval(`window.__rec.count(${J(spec)})`);
  page.textOf = (spec) => page.eval(`window.__rec.text(${J(spec)})`);
  page.pageText = () => page.eval("window.__rec.pageText()");
  page.url = () => page.eval("location.pathname + location.search");
  page.rect = (spec) => page.eval(`window.__rec.rect(${J(spec)})`);
  page.locate = (spec, scroll = true) => page.eval(`window.__rec.locate(${J(spec)}, ${scroll})`);
  page.waitFor = async (spec, timeout = 15000, { gone = false } = {}) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      if ((await page.has(spec)) !== gone) return true;
      await sleep(60);
    }
    throw new Error(`[${label}] Chờ quá ${timeout / 1000}s: ${gone ? "mất " : ""}${J(spec)} (trang: ${await page.url()})`);
  };
  page.waitText = async (text, timeout = 15000) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      if ((await page.pageText()).includes(text)) return true;
      await sleep(60);
    }
    throw new Error(`[${label}] Chờ quá ${timeout / 1000}s chữ "${text}" (trang: ${await page.url()})`);
  };
  const mouse = (type, x, y, extra = {}) =>
    send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1, ...extra });
  /** Bấm giữa phần tử (cuộn vào tầm nhìn trước). */
  page.click = async (spec, { timeout = 15000 } = {}) => {
    await page.waitFor(spec, timeout);
    const r = await page.locate(spec);
    if (!r) throw new Error(`[${label}] Không thấy ${J(spec)}`);
    const x = r.x + Math.min(r.w / 2, 140);
    const y = r.y + r.h / 2;
    await mouse("mouseMoved", x, y);
    await mouse("mousePressed", x, y);
    await sleep(40);
    await mouse("mouseReleased", x, y);
    return r;
  };
  page.clickAt = async (x, y) => {
    await mouse("mouseMoved", x, y);
    await mouse("mousePressed", x, y);
    await sleep(40);
    await mouse("mouseReleased", x, y);
  };
  /** Gõ chữ vào ô (bấm để lấy focus, chèn từng ký tự). */
  page.type = async (spec, text, { delay = 14, clear = false } = {}) => {
    await page.click(spec);
    if (clear) {
      await page.eval("document.activeElement && document.activeElement.select && document.activeElement.select()");
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    }
    for (const ch of text) {
      await send("Input.insertText", { text: ch });
      if (delay) await sleep(delay);
    }
  };
  page.press = async (key, code, vk) => {
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, text: key === "Enter" ? "\r" : undefined });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
  };
  page.enter = () => page.press("Enter", "Enter", 13);
  /** Kéo thanh trượt (input range) tới giá trị bằng chuột thật. */
  page.dragRange = async (spec, to) => {
    await page.waitFor(spec);
    const r = await page.locate(spec);
    const { min, max, value } = await page.eval(`window.__rec.info(${J(spec)})`);
    const pad = 10; // bề rộng thumb ~ 20px
    const xAt = (val) => r.x + pad + ((val - min) / (max - min)) * (r.w - 2 * pad);
    const y = r.y + r.h / 2;
    const x0 = xAt(value);
    const x1 = xAt(to);
    await mouse("mouseMoved", x0, y);
    await mouse("mousePressed", x0, y);
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      await mouse("mouseMoved", x0 + ((x1 - x0) * i) / steps, y, { buttons: 1 });
      await sleep(25);
    }
    await mouse("mouseReleased", x1, y);
  };
  /** Cuộn mượt để thấy phần tử (nếu chưa thấy hoặc force); topFrac: vị trí mép trên theo chiều cao màn. */
  page.reveal = async (spec, { topFrac = 0.28, ms = 500, force = false } = {}) => {
    await page.waitFor(spec);
    await page.eval(`window.__rec.revealSmooth(${J(spec)}, ${topFrac}, ${ms}, ${force})`);
  };
  page.smoothScroll = (y, ms = 600) => page.eval(`window.__rec.smoothScroll(${y}, ${ms})`);
  page.scrollTo = (y) => page.eval(`window.scrollTo({ top: ${y}, behavior: 'instant' })`);
  page.screenshot = async (file) => {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const { writeFileSync } = await import("node:fs");
    writeFileSync(file, Buffer.from(data, "base64"));
  };
  page.close = async () => {
    off();
    await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
  };
  return page;
}
