"""Quay video demo Momchi: app thật chạy bản mobile trong khung điện thoại, chữ kể chuyện bên trái.

Chạy (cần ffmpeg; Playwright chỉ tải tạm qua uv, không thêm vào dự án):
    uv run --no-project --with playwright python docs/video/record.py --base http://localhost:5181
    ... --only 06-hoi-momchi     (vẫn chạy cả luồng, nhưng chỉ ghi đè clip của cảnh 6)

Cách quay:
  - Trang sân khấu stage.html (1920x1080) được phục vụ ở <base>/__stage bằng Playwright route, cùng origin với app.
    App chạy trong iframe 390x844 nên hiện đúng bản mobile.
  - Khung hình lấy qua CDP screencast (JPEG, 1920x1080), mỗi cú máy dựng thành clip 30fps trong clips/.
  - Chữ bên trái của từng cú máy nằm ở copy.json. Thao tác ngoài cú máy (chuẩn bị phiên, đổi trang) không vào clip.
Mỗi lần chạy dùng phiên mới (session=video<giờ>). Bình: cảnh 1–6, An: cảnh 7.
"""
import argparse
import asyncio
import base64
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from playwright.async_api import Frame, Locator, Page, async_playwright

HERE = Path(__file__).parent
W, H, SCALE = 1920, 1080, 1.5
# Vùng iframe app trên sân khấu (khớp stage.html: phone-wrap 1205,96 + viền 14 + thanh trạng thái 30).
APP_X, APP_Y, APP_W, APP_H = 1219, 140, 390, 830
COPY = json.loads((HERE / "copy.json").read_text())

# Chấm chạm kiểu ngón tay, chỉ trong iframe app (không vẽ trên sân khấu).
TOUCH_JS = r"""
(() => {
  if (window.top === window) return;
  const install = () => {
    if (document.getElementById('__touch')) return;
    const c = document.createElement('div');
    c.id = '__touch';
    Object.assign(c.style, {position: 'fixed', left: '0', top: '0', width: '38px', height: '38px', marginLeft: '-19px', marginTop: '-19px',
      borderRadius: '50%', background: 'rgba(35,31,32,.18)', border: '2px solid rgba(255,255,255,.95)',
      boxShadow: '0 2px 10px rgba(0,0,0,.18)', zIndex: 2147483647, pointerEvents: 'none',
      transition: 'transform .12s ease, background .12s ease',
      transform: `translate(${window.__cx ?? -80}px, ${window.__cy ?? -80}px)`});
    document.documentElement.appendChild(c);
    const st = document.createElement('style');
    st.textContent = '@keyframes __rip{from{transform:scale(.4);opacity:.6}to{transform:scale(1.9);opacity:0}}';
    document.documentElement.appendChild(st);
  };
  const pos = () => `translate(${window.__cx}px, ${window.__cy}px)`;
  document.addEventListener('mousemove', e => {
    window.__cx = e.clientX; window.__cy = e.clientY; install();
    const c = document.getElementById('__touch'); c.style.transform = pos() + (window.__down ? ' scale(.82)' : '');
  }, true);
  document.addEventListener('mousedown', e => {
    window.__down = true; install();
    const c = document.getElementById('__touch'); c.style.transform = pos() + ' scale(.82)'; c.style.background = 'rgba(216,45,139,.35)';
    const r = document.createElement('div');
    Object.assign(r.style, {position: 'fixed', left: (e.clientX - 26) + 'px', top: (e.clientY - 26) + 'px', width: '52px', height: '52px',
      borderRadius: '50%', background: 'rgba(216,45,139,.35)', zIndex: 2147483646, pointerEvents: 'none', animation: '__rip .5s ease-out forwards'});
    document.documentElement.appendChild(r);
    setTimeout(() => r.remove(), 600);
  }, true);
  document.addEventListener('mouseup', () => {
    window.__down = false; const c = document.getElementById('__touch');
    if (c) { c.style.transform = pos(); c.style.background = 'rgba(35,31,32,.18)'; }
  }, true);
  if (document.readyState !== 'loading') install(); else document.addEventListener('DOMContentLoaded', install);
})();
"""


class Recorder:
    def __init__(self, page: Page, frames_dir: Path):
        self.page = page
        self.fr: Frame | None = None
        self.frames_dir = frames_dir
        self.frames: list[tuple[float, Path]] = []
        self.marks: list[tuple[str, float, float]] = []
        self.x, self.y = APP_X + APP_W * 0.6, APP_Y + APP_H * 0.55
        self._shot: tuple[str, float] | None = None

    async def start(self) -> None:
        self.cdp = await self.page.context.new_cdp_session(self.page)
        self.cdp.on("Page.screencastFrame", lambda ev: asyncio.ensure_future(self._frame(ev)))
        await self.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": W, "maxHeight": H})

    async def _frame(self, ev: dict) -> None:
        path = self.frames_dir / f"{len(self.frames):06}.jpg"
        path.write_bytes(base64.b64decode(ev["data"]))
        self.frames.append((ev["metadata"]["timestamp"], path))
        try:
            await self.cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
        except Exception:
            pass

    # ---- sân khấu -----------------------------------------------------------
    async def shot(self, name: str) -> None:
        """Bắt đầu cú máy: đổi chữ bên trái (hoặc màn logo) theo copy.json."""
        await self.end()
        c = COPY[name]
        if c.get("logo"):
            await self.page.evaluate("(c) => { window.stage.hideChapter(); window.stage.logo(c); }", c)
        elif c.get("chapter"):
            await self.page.evaluate("(c) => window.stage.chapter(c)", c)
        else:
            await self.page.evaluate("(c) => { window.stage.hideChapter(); window.stage.hideLogo(); window.stage.set(c); }", c)
        await self.nudge()
        self._shot = (name, time.time())
        print(f"  ● {name}")
        await asyncio.sleep(0.2)

    async def end(self) -> None:
        if self._shot:
            await asyncio.sleep(0.3)  # quay dư một chút, ghep-video.sh cắt cho vừa nhịp
            self.marks.append((self._shot[0], self._shot[1], time.time()))
            self._shot = None

    async def zoom(self, loc: Locator, scale: float = 1.75, hold: float = 1.4) -> None:
        """Phóng điện thoại vào một vùng (không bấm khi đang phóng), rồi trả về."""
        await self.reveal(loc)
        box = await loc.bounding_box()
        await self.page.evaluate("([b, s]) => window.stage.zoom(b, s)", [box, scale])
        await asyncio.sleep(0.45 + hold)
        await self.page.evaluate("() => window.stage.unzoom()")
        await asyncio.sleep(0.45)

    # ---- thao tác trong app ------------------------------------------------
    async def nudge(self) -> None:
        await self.page.mouse.move(self.x + 1, self.y)
        await self.page.mouse.move(self.x, self.y)

    async def move(self, x: float, y: float, dur: float = 0.2) -> None:
        x = min(max(x, APP_X + 8), APP_X + APP_W - 8)
        y = min(max(y, APP_Y + 8), APP_Y + APP_H - 8)
        steps = max(5, int(dur * 60))
        x0, y0 = self.x, self.y
        for i in range(1, steps + 1):
            t = i / steps
            e = t * t * (3 - 2 * t)
            await self.page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e)
            await asyncio.sleep(dur / steps)
        self.x, self.y = x, y

    async def scroll(self, dy: float, dur: float = 0.4) -> None:
        steps = max(6, int(dur * 40))
        for _ in range(steps):
            await self.page.mouse.wheel(0, dy / steps)
            await asyncio.sleep(dur / steps)
        await asyncio.sleep(0.05)

    async def reveal(self, loc: Locator, top: float = 0.30, dur: float = 0.4) -> None:
        """Cuộn mượt để phần tử nằm trong màn điện thoại (khoảng 30% từ trên xuống)."""
        await loc.wait_for()
        box = await loc.bounding_box()
        if box is None:
            return
        lo, hi = APP_Y + 70, APP_Y + APP_H - 110  # chừa header và thanh điều hướng dưới
        if box["y"] < lo or box["y"] + box["height"] > hi:
            await self.scroll(box["y"] - (APP_Y + APP_H * top), dur)

    async def hover(self, loc: Locator, dur: float = 0.2, pause: float = 0.15) -> None:
        await self.reveal(loc)
        box = await loc.bounding_box()
        await self.move(box["x"] + min(box["width"] / 2, 150), box["y"] + box["height"] / 2, dur)
        await asyncio.sleep(pause)

    async def tap(self, loc: Locator, pause: float = 0.2) -> None:
        await self.hover(loc, pause=0.06)
        await self.page.mouse.down()
        await asyncio.sleep(0.07)
        await self.page.mouse.up()
        await asyncio.sleep(pause)

    async def goto(self, url: str) -> None:
        await self.fr.goto(url)
        await self.fr.wait_for_load_state("networkidle")
        await self.nudge()

    # ---- dựng clip ----------------------------------------------------------
    def render(self, out_dir: Path, fps: int = 30, only: str | None = None) -> None:
        """Mỗi cú máy: lấy khung mới nhất tại từng mốc 1/30 giây, đưa thẳng vào ffmpeg (độ dài chính xác)."""
        stamps = [ts for ts, _ in self.frames]
        for name, t0, t1 in self.marks:
            if only and not name.startswith(only):
                continue
            dst = out_dir / f"{name}.mp4"
            proc = subprocess.Popen(
                ["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                 "-vf", f"scale={W}:{H}:flags=lanczos,format=yuv420p",
                 "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-r", str(fps), str(dst)],
                stdin=subprocess.PIPE,
            )
            j, cache = 0, {}
            for k in range(int((t1 - t0) * fps)):
                t = t0 + k / fps
                while j + 1 < len(stamps) and stamps[j + 1] <= t:
                    j += 1
                path = self.frames[j][1]
                if path not in cache:
                    cache.clear()
                    cache[path] = path.read_bytes()
                proc.stdin.write(cache[path])
            proc.stdin.close()
            if proc.wait() != 0:
                raise RuntimeError(f"ffmpeg lỗi khi dựng {name}")
            print(f"  ✓ clips/{dst.name}  ({t1 - t0:.1f}s)")


def btn(fr: Frame, name: str, exact: bool = False) -> Locator:
    return fr.get_by_role("button", name=name, exact=exact).or_(fr.get_by_role("link", name=name, exact=exact)).first


def text(fr: Frame, s: str, exact: bool = False) -> Locator:
    return fr.get_by_text(s, exact=exact).first


# =============================================================================
# Kịch bản nhịp nhanh (tên cú máy khớp scenes.tsv và copy.json; nhạc 150 BPM, 1 ô = 1,6 giây)
#   - Mỗi tính năng mở bằng thẻ chương <cảnh>-0 (1 ô). Thẻ che kín màn hình, nên đổi trang / chờ tải làm trong lúc đó.
#   - Cú máy nội dung 3–4 ô: thao tác nhanh, dừng ngắn đủ thấy kết quả, không chờ AI trên hình.
# =============================================================================
async def soft(coro, timeout_note: str = "") -> bool:
    """Bước phụ: lỗi thì in cảnh báo rồi quay tiếp (không làm hỏng cả lần quay)."""
    try:
        await asyncio.wait_for(coro, 5)
        return True
    except Exception as exc:  # noqa: BLE001
        print(f"  ! bỏ qua bước {timeout_note}: {type(exc).__name__}")
        return False


async def chapter(r: Recorder, name: str, work=None, secs: float = 1.5) -> None:
    t = time.time()
    await r.shot(name)
    if work:
        await work
    await asyncio.sleep(max(0.0, secs - (time.time() - t)))


async def binh_onboarding(r: Recorder, base: str, sess: str) -> None:
    fr = r.fr
    await r.goto(f"{base}/home?as=sinhvien&session={sess}")
    await text(fr, "Bắt đầu: Momchi hiểu bạn").wait_for()

    await r.shot("01-mo-dau-1")
    await asyncio.sleep(0.4)
    for s in ("Momchi hiểu bạn", "Kế hoạch Quỹ", "Mô phỏng 30 ngày", "Duyệt"):
        await r.hover(text(fr, s, exact=True), 0.18, 0.5)
    await r.hover(btn(fr, "Bắt đầu: Momchi hiểu bạn"), 0.2, 0.6)

    await r.shot("01-mo-dau-2")
    await asyncio.sleep(3.0)

    async def go_insights():
        await btn(fr, "Bắt đầu: Momchi hiểu bạn").click()
        await text(fr, "Điều Momchi thấy").wait_for()
    await chapter(r, "02-hieu-ban-0", go_insights())

    await r.shot("02-hieu-ban-1")
    await asyncio.sleep(0.4)
    await r.hover(text(fr, "Thu nhập của bạn lên xuống"), 0.2, 0.7)
    await r.hover(text(fr, "Biến động", exact=True), 0.2, 0.7)
    await r.hover(text(fr, "Bạn hay đi chợ vào thứ 7"), 0.2, 0.9)

    await r.shot("02-hieu-ban-2")
    await r.hover(text(fr, "Chủ trọ cô Lan"), 0.2, 0.8)
    await r.hover(text(fr, "Nhịp chi & chu kỳ mua"), 0.2, 0.4)
    await r.hover(text(fr, "đi chợ vào thứ 7 ~"), 0.2, 1.0)

    async def go_plan():
        await btn(fr, "Xem kế hoạch").click()
        await fr.get_by_role("button", name="Vì sao?").first.wait_for(timeout=120_000)
        await r.nudge()
    await chapter(r, "03-ke-hoach-0", go_plan())

    await r.shot("03-ke-hoach-1")
    await asyncio.sleep(0.3)
    await r.hover(text(fr, "Quỹ Nhà & Hóa đơn"), 0.2, 0.6)
    await r.hover(text(fr, "Giữ đủ"), 0.2, 0.9)
    await r.scroll(420)
    await asyncio.sleep(0.6)

    await r.shot("03-ke-hoach-2")
    await r.tap(fr.get_by_role("button", name="Vì sao?").first, 0.35)
    await r.zoom(text(fr, "Mọi Quỹ đều bật Sinh lời"), 1.7, 1.5)

    await r.shot("03-ke-hoach-3")
    await r.tap(btn(fr, "Mô phỏng", exact=True))
    await text(fr, "Nếu áp dụng từ tháng trước").wait_for(timeout=60_000)
    await asyncio.sleep(0.3)
    await r.hover(text(fr, "Luôn đủ"), 0.2, 1.0)
    await r.hover(text(fr, "Số dư từng Quỹ theo ngày"), 0.2, 0.9)

    await r.shot("03-ke-hoach-4")
    await r.hover(text(fr, "Bước cuối: Momchi được làm gì?"), 0.2, 0.4)
    await r.hover(text(fr, "Hỏi trước khi làm"), 0.2, 0.5)
    await r.tap(fr.get_by_role("button", name="Duyệt kế hoạch"))
    await fr.wait_for_url("**/home", timeout=60_000)
    await text(fr, "Các Quỹ của bạn").wait_for()
    await r.nudge()
    await asyncio.sleep(0.6)

    await r.shot("03-ke-hoach-5")
    await r.hover(text(fr, "An tâm đến ngày"), 0.2, 1.0)
    await r.hover(text(fr, "Lịch tiền tới ngày lương"), 0.2, 0.4)
    await r.hover(text(fr, "Tiền trọ", exact=True), 0.2, 0.7)
    await r.hover(text(fr, "Tiền điện", exact=True), 0.2, 0.9)


async def binh_funds(r: Recorder, base: str, sess: str) -> None:
    fr = r.fr

    async def go_funds():
        await r.goto(f"{base}/funds")
        await text(fr, "Danh sách quỹ").wait_for()
    await chapter(r, "03b-quy-luat-0", go_funds())

    await r.shot("03b-quy-luat-1")
    await asyncio.sleep(0.2)
    await r.hover(text(fr, "Giữ đủ 2,8tr tiền trọ trước ngày 5"), 0.2, 0.9)
    await r.hover(text(fr, "Luôn giữ 100k trong ví"), 0.2, 0.9)
    await soft(r.hover(text(fr, "tiền thừa trong ví"), 0.2, 1.1), "cất tiền thừa vào Quỹ Dự phòng")

    await r.shot("03b-quy-luat-2")
    await r.tap(fr.get_by_role("link", name="Quỹ Nhà & Hóa đơn").first, 0.2)
    await text(fr, "Quy tắc của Quỹ").wait_for()
    await r.nudge()
    await r.hover(text(fr, "Đang bật Sinh lời"), 0.2, 0.7)
    await r.hover(fr.get_by_role("button", name="Sửa ngày 5").first, 0.2, 0.8)
    await soft(r.zoom(text(fr, "nhu cầu"), 1.6, 1.2), "111% nhu cầu")


async def binh_daily(r: Recorder, base: str, sess: str) -> None:
    fr = r.fr

    async def go_pay():
        await r.goto(f"{base}/pay")
        await text(fr, "Đơn trả bằng ví liên kết").wait_for()
    await chapter(r, "04-tru-dung-quy-0", go_pay())

    await r.shot("04-tru-dung-quy-1")
    await asyncio.sleep(0.2)
    await r.tap(btn(fr, "Quét mã QR"), 0.25)
    await r.tap(text(fr, "Chạm một mã mẫu"), 0.25)
    await r.tap(text(fr, "Phở Thìn"), 0.3)
    await r.hover(fr.get_by_role("combobox").first, 0.2, 0.7)
    await r.tap(fr.locator("section[aria-labelledby=qr-title] button", has_text=re.compile(r"^Thanh toán")).first, 0.3)
    await soft(text(fr, "Đã thanh toán").wait_for(timeout=6000), "QR đã thanh toán")
    await soft(r.hover(text(fr, "Đã thanh toán"), 0.2, 1.2), "QR đã thanh toán")

    await r.shot("04-tru-dung-quy-2")
    await r.tap(fr.get_by_role("button", name="Giả lập đơn GrabFood 85k"), 0.5)
    await text(fr, "Ví đệm trả trước, Momchi nạp lại").wait_for()
    await r.hover(text(fr, "Đã thanh toán"), 0.2, 0.7)
    await r.hover(text(fr, "Ví đệm trả trước, Momchi nạp lại"), 0.2, 1.3)

    await r.end()
    await r.goto(f"{base}/history")
    await fr.get_by_role("tab", name="Theo Quỹ").wait_for()
    await r.shot("04-tru-dung-quy-3")
    await r.hover(text(fr, "Tháng này đã chi"), 0.2, 0.8)
    await r.tap(fr.get_by_role("tab", name="Theo Quỹ"), 0.5)
    await soft(r.hover(text(fr, "Quỹ Chi tiêu"), 0.2, 1.4), "lịch sử Quỹ Chi tiêu")


async def binh_rescue(r: Recorder, base: str, sess: str) -> None:
    fr = r.fr

    async def go_rescue():
        await r.goto(f"{base}/rescue")
        await btn(fr, "Dùng tình huống mẫu").wait_for()
        await r.nudge()
    await chapter(r, "05-tien-gap-0", go_rescue())

    await r.shot("05-tien-gap-1")
    await r.tap(btn(fr, "Dùng tình huống mẫu"), 0.4)
    await r.tap(btn(fr, "Momchi tìm cách giúp"))
    await fr.get_by_role("button", name="Gom về Ví MoMo").wait_for(timeout=120_000)
    await asyncio.sleep(0.3)
    await r.hover(text(fr, "Xoay từ các Quỹ · khoản cần"), 0.2, 1.8)

    await r.shot("05-tien-gap-2")
    more = btn(fr, "Xem chi tiết")  # bản mobile thu gọn phần chi tiết
    if await more.count():
        await r.tap(more, 0.3)
    await r.zoom(text(fr, "Quỹ Nhà & Hóa đơn (ứng tạm)"), 1.7, 1.5)
    await r.hover(text(fr, "Lịch hoàn trả"), 0.2, 1.0)

    await r.shot("05-tien-gap-3")
    await r.tap(fr.get_by_role("button", name="Gom về Ví MoMo"))
    await text(fr, "Xong rồi!").wait_for(timeout=60_000)
    await r.nudge()
    await asyncio.sleep(0.3)
    await r.hover(text(fr, "Quỹ Nhà & Hóa đơn sẽ được hoàn"), 0.2, 1.6)
    await r.end()
    back = btn(fr, "Về ngày demo 2/11")  # ngoài khung: đưa phiên về ngày demo
    if await back.count():
        await back.click()
        await asyncio.sleep(1.0)


async def binh_chat(r: Recorder, base: str, sess: str, question: str) -> None:
    fr = r.fr
    box = fr.get_by_placeholder("VD: Cơm trưa 55k")

    async def go_chat():
        await r.goto(f"{base}/chat")
        await box.wait_for()
    await chapter(r, "06-hoi-momchi-0", go_chat())

    await r.shot("06-hoi-momchi-1")
    await r.tap(box, 0.1)
    await box.press_sequentially(question, delay=22)
    await box.press("Enter")
    approve = fr.get_by_role("button", name="Duyệt", exact=True).first
    try:
        await approve.wait_for(timeout=90_000)
    except Exception:
        print("  ! Momchi không tạo Lời dặn. Xem lại clip 06.")
    await asyncio.sleep(0.3)
    if await approve.count():
        await r.hover(text(fr, "Tạo Quỹ Đà Lạt"), 0.2, 1.4)

    await r.shot("06-hoi-momchi-2")
    if await approve.count():
        await r.hover(approve, 0.2, 0.3)
        await r.tap(approve, 0.5)
        await r.hover(text(fr, "Đã duyệt"), 0.2, 1.2)
    else:
        await asyncio.sleep(2.5)

    await r.shot("06-hoi-momchi-3")
    await r.tap(box, 0.1)
    await box.press_sequentially("Cơm trưa 55k", delay=30)
    await box.press("Enter")
    await soft(text(fr, "Momchi ghi Cơm trưa 55k").wait_for(timeout=15000), "ghi tiền mặt")
    await soft(r.hover(text(fr, "Momchi ghi Cơm trưa 55k"), 0.2, 1.8), "ghi tiền mặt")


async def an_safety(r: Recorder, base: str, sess: str) -> None:
    fr = r.fr
    box = fr.get_by_placeholder("VD: Cơm trưa 55k")
    await chapter(r, "07-an-toan-0")

    await r.shot("07-an-toan-1")
    await r.tap(box, 0.1)
    await box.press_sequentially("Có người nhắn Zalo mượn tiền gấp", delay=18)
    await box.press("Enter")
    await soft(text(fr, "Nghe gấp vậy").wait_for(timeout=15000), "chat lừa đảo")
    await soft(r.hover(text(fr, "Nghe gấp vậy"), 0.2, 2.2), "chat lừa đảo")
    await r.end()
    # Ngoài khung: lập kế hoạch nhanh cho An.
    await r.goto(f"{base}/home?as=vanphong&session={sess}-an")
    await btn(fr, "Bắt đầu: Momchi hiểu bạn").click()
    await btn(fr, "Xem kế hoạch").click()
    await btn(fr, "Mô phỏng", exact=True).wait_for(timeout=120_000)
    await btn(fr, "Mô phỏng", exact=True).click()
    await fr.get_by_role("button", name="Duyệt kế hoạch").click(timeout=60_000)
    await fr.wait_for_url("**/home", timeout=60_000)

    await r.goto(f"{base}/pay")
    await text(fr, "Quét mã QR").wait_for()

    await r.shot("07-an-toan-2")
    await r.tap(text(fr, "Quét mã QR"), 0.3)
    await r.tap(text(fr, "Chạm một mã mẫu"), 0.25)
    await r.tap(text(fr, "Nguyễn Văn Hùng"), 0.3)
    await r.tap(fr.get_by_role("button", name="Thử chuyển tiền cho Nguyễn Văn Hùng"))
    await text(fr, "Kiểm trước, tin sau:").wait_for(timeout=30_000)
    await asyncio.sleep(0.2)
    await r.zoom(text(fr, "Khoan đã, Momchi thấy"), 1.6, 1.8)
    await r.hover(fr.get_by_role("button", name="Để mai chuyển"), 0.2, 0.6)

    await r.end()
    await r.goto(f"{base}/permissions")
    await r.shot("07-an-toan-3")
    await r.hover(text(fr, "Mức tự động theo từng việc"), 0.2, 0.4)
    await r.tap(fr.get_by_text("Tự làm, báo sau", exact=True).first, 0.5)
    await r.tap(fr.get_by_text("Hỏi trước", exact=True).first, 0.5)
    await r.hover(text(fr, "Momchi không bao giờ tự làm"), 0.2, 0.5)
    await r.hover(text(fr, "Bất cứ việc gì liên quan đến vay"), 0.2, 1.0)


async def ending(r: Recorder, base: str, sess: str) -> None:
    await r.shot("08-ket")
    await asyncio.sleep(5.6)


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:5181")
    ap.add_argument("--question", default="Tháng sau mình đi Đà Lạt 3 triệu")
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--only", help="chỉ ghi đè clip có tên bắt đầu bằng chuỗi này, VD 06-hoi-momchi")
    args = ap.parse_args()
    base = args.base.rstrip("/")
    sess = f"video{int(time.time())}"
    frames = HERE / "out" / "frames"
    shutil.rmtree(frames, ignore_errors=True)
    frames.mkdir(parents=True)
    clips = HERE / "clips"
    clips.mkdir(exist_ok=True)
    stage_html = (HERE / "stage.html").read_text()
    print(f"Quay {base} · phiên {sess}")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=not args.headed)
        ctx = await browser.new_context(viewport={"width": W, "height": H}, device_scale_factor=SCALE, locale="vi-VN")
        await ctx.add_init_script(TOUCH_JS)
        await ctx.route(f"{base}/__stage", lambda route: route.fulfill(status=200, content_type="text/html", body=stage_html))
        page = await ctx.new_page()
        page.set_default_timeout(30_000)
        await page.goto(f"{base}/__stage")
        await page.evaluate("document.fonts.ready")
        r = Recorder(page, frames)
        r.fr = page.frame(name="app")
        await r.start()
        try:
            await binh_onboarding(r, base, sess)
            await binh_funds(r, base, sess)
            await binh_daily(r, base, sess)
            await binh_rescue(r, base, sess)
            await binh_chat(r, base, sess, args.question)
            await an_safety(r, base, sess)
            await ending(r, base, sess)
            await r.end()
        except Exception:
            await r.end()
            await page.screenshot(path=str(HERE / "out" / "loi.png"))
            print("Lỗi khi quay, ảnh màn lúc lỗi: docs/video/out/loi.png")
            raise
        finally:
            await browser.close()
    r.render(clips, only=args.only)
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
