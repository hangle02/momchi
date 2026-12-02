"""Đo nhịp (BPM) và phách mạnh đầu tiên của nhạc nền, ghi vào nhac.conf.

Chạy (cần ffmpeg; numpy chỉ tải tạm, không thêm vào dự án):
    uv run --no-project --with numpy python docs/video/do_bpm.py docs/video/music.mp3

Kết quả là ước lượng. Nếu trang tải nhạc ghi sẵn BPM thì sửa BPM trong nhac.conf theo trang đó.
Nếu cắt cảnh bị lệch phách khi xem lại, chỉnh OFFSET (giây) cho tới khi khớp.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR, HOP = 11025, 256
HERE = Path(__file__).parent


def onset_envelope(path: str) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-t", "120", "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
        capture_output=True, check=True,
    ).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    n = (len(x) - 1024) // HOP
    frames = np.stack([x[i * HOP : i * HOP + 1024] * np.hanning(1024) for i in range(n)])
    spec = np.log1p(np.abs(np.fft.rfft(frames, axis=1)))
    flux = np.maximum(0, np.diff(spec, axis=0)).sum(axis=1)
    return (flux - flux.mean()) / (flux.std() + 1e-9)


def main(path: str) -> None:
    env = onset_envelope(path)
    fps = SR / HOP
    ac = np.correlate(env, env, mode="full")[len(env) - 1 :]
    lags = np.arange(len(ac))
    bpm_of = 60 * fps / np.maximum(lags, 1)
    ok = (bpm_of >= 70) & (bpm_of <= 160)
    # Ưu tiên nhẹ vùng 90–130 BPM để tránh nhận nhầm gấp đôi / một nửa nhịp.
    weight = np.exp(-0.5 * (np.log2(bpm_of / 112) / 0.6) ** 2)
    lag = int(lags[ok][np.argmax((ac * weight)[ok])])
    bpm = round(60 * fps / lag, 1)
    beat = lag
    # Pha của phách: dịch lưới phách để tổng năng lượng onset lớn nhất.
    phase = max(range(beat), key=lambda p: env[p::beat].sum())
    # Phách mạnh: trong 4 phách của ô nhịp, chọn phách có onset trung bình lớn nhất.
    bar = 4 * beat
    down = max((phase + k * beat for k in range(4)), key=lambda p: env[p::bar].mean())
    offset = round(down / fps, 3)
    conf = HERE / "nhac.conf"
    conf.write_text(f"BPM={bpm}\nOFFSET={offset}\nMUSIC=music.mp3\n")
    print(f"BPM ~ {bpm}, phách mạnh đầu tiên ~ {offset}s → đã ghi {conf}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else str(HERE / "music.mp3"))
