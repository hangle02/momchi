#!/usr/bin/env bash
# Dựng video demo khớp nhịp nhạc → out/momchi-demo.mp4 (1920x1080, 30fps, H.264 + AAC).
#
# Đầu vào: clips/*.mp4 (record.py quay, đã có chữ sân khấu trong hình), music.mp3 + nhac.conf (do_bpm.py).
# Các bước:
#   1. timeline.py: mỗi cú máy dài số ô nhịp nguyên, tua đều cho vừa 3 phút.
#   2. Mỗi cú máy: tua cho vừa phần được chia, zoom rất nhẹ khi vào cú (nhấn phách).
#   3. Nối các cú, trộn nhạc bắt đầu đúng phách mạnh, fade ra ở 2 ô nhịp cuối.
set -euo pipefail
cd "$(dirname "$0")"
command -v ffmpeg >/dev/null || { echo "Chưa có ffmpeg: brew install ffmpeg"; exit 1; }
BPM=100; OFFSET=0; MUSIC=music.mp3
# shellcheck disable=SC1091
[[ -f nhac.conf ]] && source nhac.conf
python3 timeline.py

BAR=$(awk -v b="$BPM" 'BEGIN{printf "%.4f", 240/b}')
mkdir -p out/seg
rm -f out/seg/*.mp4
: > out/list.txt
n=0
while IFS=$'\t' read -r clip start dur cap _ scene; do
  [[ -f "$clip" ]] || { echo "Thiếu clip: $clip (chạy record.py trước)"; exit 1; }
  n=$((n + 1))
  seg=$(printf "out/seg/%03d.mp4" "$n")
  len=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$clip" </dev/null)
  # Tốc độ để clip vừa đúng phần được chia: không nhanh quá "tua tối đa", không bao giờ chậm hơn 1x (thiếu thì giữ khung cuối).
  speed=$(awk -v l="$len" -v d="$dur" -v c="$cap" 'BEGIN{s=l/d; if (s>c) s=c; if (s<1) s=1; printf "%.4f", s}')
  vf="setpts=PTS/$speed,fps=30,scale=1920:1080,"
  vf+="tpad=stop_mode=clone:stop_duration=$dur,trim=duration=$dur,setpts=PTS-STARTPTS,"
  vf+="scale=w='trunc(1920*(1+0.018*max(0,1-t/0.3))/2)*2':h='trunc(1080*(1+0.018*max(0,1-t/0.3))/2)*2':eval=frame,crop=1920:1080,format=yuv420p"
  ffmpeg -nostdin -loglevel error -y -i "$clip" -vf "$vf" -an -c:v libx264 -preset medium -crf 17 -r 30 "$seg"
  echo "file 'seg/$(basename "$seg")'" >> out/list.txt
done < out/timeline.tsv
ffmpeg -nostdin -loglevel error -y -f concat -safe 0 -i out/list.txt -c copy out/joined.mp4

TOTAL=$(awk -F'\t' '{e=$2+$3} END{printf "%.3f", e}' out/timeline.tsv)
FADE_ST=$(awk -v t="$TOTAL" -v b="$BAR" 'BEGIN{printf "%.3f", t-2*b}')
FADE_D=$(awk -v b="$BAR" 'BEGIN{printf "%.3f", 2*b}')
if [[ -f "$MUSIC" ]]; then
  # Bắt đầu nhạc đúng phách mạnh đầu tiên để lưới phách của video trùng nhạc; lặp nếu bài ngắn hơn video.
  AUDIO=(-stream_loop -1 -ss "$OFFSET" -i "$MUSIC")
  AF="afade=t=in:st=0:d=0.05,afade=t=out:st=$FADE_ST:d=$FADE_D,loudnorm=I=-16:TP=-1.5"
else
  echo "Không thấy $MUSIC: dựng tạm với track im lặng."
  AUDIO=(-f lavfi -t "$TOTAL" -i anullsrc=r=48000:cl=stereo)
  AF="anull"
fi
ffmpeg -nostdin -loglevel error -y -i out/joined.mp4 "${AUDIO[@]}" -map 0:v -map 1:a -af "$AF" -t "$TOTAL" \
  -c:v copy -c:a aac -b:a 192k -ar 48000 -movflags +faststart out/momchi-demo.mp4
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 out/momchi-demo.mp4)
echo "out/momchi-demo.mp4: ${dur}s"
awk -v d="$dur" 'BEGIN{ if (d >= 180) { print "QUÁ 3 PHÚT: rút gọn kịch bản"; exit 1 } }'
