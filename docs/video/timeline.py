"""Dựng dòng thời gian khớp nhịp nhạc cho các cú máy trong clips/.

Đọc scenes.tsv (giây mong muốn khi chưa quay, tua tối đa), copy.json (chữ trên sân khấu), nhac.conf (BPM)
và độ dài clip thật. Ghi out/timeline.tsv: mỗi dòng một cú máy (clip, giây bắt đầu, độ dài, tua tối đa, -, cảnh).

Quy tắc:
  - Mỗi cú máy dài một số ô nhịp nguyên (1 ô = 4 phách), nên mọi điểm cắt rơi đúng phách mạnh.
  - Cú máy không ngắn hơn thời gian đọc chữ của nó (14 ký tự/giây + 1 giây), tối thiểu 1 ô nhịp.
  - Nếu tổng clip dài hơn TARGET giây, mọi cú được tua nhanh đều nhau (không vượt "tua tối đa" của cảnh).
  - Tổng luôn dưới 180 giây.

Chạy: python3 docs/video/timeline.py   (chưa có nhac.conf thì dùng 100 BPM)
"""
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
TARGET, LIMIT, CPS = 170.0, 179.0, 14.0
VIDEO_EXT = (".mov", ".mp4", ".m4v")


def conf() -> dict[str, str]:
    vals = {"BPM": "100", "OFFSET": "0", "MUSIC": "music.mp3"}
    path = HERE / "nhac.conf"
    if path.exists():
        for line in path.read_text().splitlines():
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                vals[k.strip()] = v.strip()
    else:
        print("Chưa có nhac.conf: tạm dùng 100 BPM (chạy do_bpm.py sau khi có nhạc).")
    return vals


def shots_of(sid: str) -> list[str]:
    clips = HERE / "clips"
    many = sorted(
        (p for p in clips.glob(f"{sid}-*") if p.suffix.lower() in VIDEO_EXT and p.stem[len(sid) + 1 :].isdigit()),
        key=lambda p: int(p.stem[len(sid) + 1 :]),
    )
    if many:
        return [str(p.relative_to(HERE)) for p in many]
    one = [p for p in clips.glob(f"{sid}.*") if p.suffix.lower() in VIDEO_EXT]
    return [str(one[0].relative_to(HERE))] if one else [f"clips/{sid}.mp4"]


def clip_len(rel: str) -> float:
    path = HERE / rel
    if not path.exists() or not shutil.which("ffprobe"):
        return 0.0
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True).stdout.strip()
    return float(out or 0)


def read_need(name: str, copy: dict) -> float:
    c = copy.get(Path(name).stem, {})
    if c.get("logo"):
        return 3.0
    if c.get("chapter"):
        return 1.0
    return max(3.0, (len(c.get("l1", "")) + len(c.get("l2", ""))) / CPS + 1.0)


def main() -> int:
    c = conf()
    bar = 240 / float(c["BPM"])
    copy = json.loads((HERE / "copy.json").read_text())
    shots = []  # [cảnh, clip, độ dài gốc, tua tối đa, số ô tối thiểu]
    for line in (HERE / "scenes.tsv").read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        sid, secs, cap = (line.split("\t") + ["1.3"])[:3]
        files = shots_of(sid)
        lens = [clip_len(f) for f in files]
        if not all(lens):  # chưa quay: chia đều "giây mong muốn"
            lens = [float(secs) / len(files)] * len(files)
        for f, length in zip(files, lens):
            shots.append([sid, f, length, float(cap), max(1, math.ceil(read_need(f, copy) / bar))])

    total = sum(s[2] for s in shots)
    factor = max(1.0, total / TARGET)
    bars = [max(s[4], round(s[2] / min(factor, s[3]) / bar)) for s in shots]
    # Làm tròn xuống mà phải tua quá mức cho phép thì thêm 1 ô (thà giữ khung cuối còn hơn cắt mất thao tác).
    bars = [b + 1 if s[2] / (b * bar) > s[3] * max(1.0, factor) else b for s, b in zip(shots, bars)]
    # Còn dài quá thì bớt ô nhịp ở cú đang được tua ít nhất.
    while sum(bars) * bar > LIMIT:
        cand = [i for i, s in enumerate(shots) if bars[i] > s[4]]
        if not cand:
            print("Không thể vừa 3 phút: rút gọn kịch bản hoặc chữ trong copy.json.")
            return 1
        i = max(cand, key=lambda k: bars[k] * bar / shots[k][2])
        bars[i] -= 1

    out = HERE / "out"
    out.mkdir(exist_ok=True)
    rows, t = [], 0.0
    for s, b in zip(shots, bars):
        dur = b * bar
        speed = s[2] / dur
        warn = "  <-- cần tua quá mức cho phép, phần đuôi bị cắt" if speed > s[3] + 1e-6 else ""
        print(f"{Path(s[1]).stem:22} clip {s[2]:5.1f}s → {b:2} ô = {dur:5.1f}s (x{speed:.2f}){warn}")
        rows.append([s[1], f"{t:.4f}", f"{dur:.4f}", f"{s[3]}", "-", s[0]])
        t += dur
    (out / "timeline.tsv").write_text("\n".join("\t".join(r) for r in rows) + "\n")
    print(f"BPM {c['BPM']} · 1 ô = {bar:.2f}s · {len(rows)} cú máy · tổng {t:.1f}s ({int(t) // 60}:{int(t) % 60:02}), giới hạn 180s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
