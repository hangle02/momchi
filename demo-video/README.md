# Video demo Momchi bằng Remotion

Nội dung cảnh (ai làm gì trong app): [docs/video/kich-ban-video.md](../docs/video/kich-ban-video.md).
File này quy định **cách dựng**: nhạc, phong cách chữ động theo `ref.MP4`, cấu trúc code, và thứ tự việc.
Việc code giao cho Kiro theo các đề bài **VD-1 … VD-6** trong [docs/kiro-prompts.md](../docs/kiro-prompts.md).

Khung code lấy theo video Lyris (`~/nora/demo-video`): Remotion 4, `music.json` chứa phách, `timeline.ts` là kịch bản dạng
dữ liệu, `recorder/` quay app thật qua CDP, `scripts/scan-clips.mjs` sinh `clips.generated.ts`.
Khác Lyris ở một điểm: **màn app là clip quay app thật**, không dựng lại bằng code, vì cuộc thi yêu cầu quay sản phẩm đang chạy.

## 1. Nguyên tắc: app là chính

- **Khung điện thoại có app thật chiếm ≥ 75% thời lượng.** Chữ động kiểu `ref.MP4` chỉ dùng cho mở đầu, 4 thẻ hồi và kết (~25 giây).
- Trong cảnh app:
  - chữ động chỉ ở khối chữ bên trái;
  - không vẽ đè lên giao diện app, trừ hiệu ứng phóng to, vòng chạm và huy hiệu "Trọ của Minh".
- Mỗi cảnh app dài **một câu nhạc = 8 phách** (~4,3 giây). Cảnh nhiều thao tác được 12 phách. Thẻ hồi dài 4 phách.

## 2. Nhạc

- **Bài đang dùng (2/12/2026, nhóm chọn):** *Uptown Funk* (Mark Ronson ft. Bruno Mars),
  https://www.youtube.com/watch?v=OPf0YbXqDm0. File gốc tải bằng `uvx yt-dlp -x --audio-format wav`, đặt ở
  `public/music/song-source.wav` (không commit).
- **Cách làm:** `npm run music` chạy `scripts/make-music-song.mjs --start 42`.
  - Cắt **một đoạn liền, không lặp**, từ phách đầu ô nhịp gần 0:42 (ra 42,008 s), đủ số phách của bảng cảnh cộng 2 câu dư, fade out 1,5 s.
  - Lưới phách khớp từ phách aubio: 0,5217 s/phách = 115,0 BPM, 277/287 phách nằm trong ±30 ms.
  - Ghi `src/music.json`, cùng định dạng cũ.
  - Đổi điểm bắt đầu: `node scripts/make-music-song.mjs --start <giây>`.
- **Bản cũ** lặp nhạc của `ref.MP4` (`npm run music:ref`, `scripts/make-music.mjs`) không dùng nữa: bị lặp lời hát và dính tiếng TikTok.
- **Bản quyền:** bài hát có bản quyền. Dùng được cho bản demo nội bộ. Nếu video được đăng công khai hoặc nộp ở nơi kiểm bản quyền,
  cần đổi sang nhạc miễn phí bản quyền. Chỉ cần đổi file nguồn và `--start`, cảnh không phải sửa.

## 3. Phong cách: chữ động kiểu `ref.MP4`, màu Momchi

**Màu lấy đúng `design.md` §3, giao diện sáng của app** (không dùng Warm Dark, không nền đen như `ref.MP4`).
Magenta chỉ là điểm nhấn, mint là màu an tâm. Bo góc và viền theo `.taste-skill/app/momchi-ui-spec.md`.

| Token | Giá trị (`design.md`) | Dùng cho |
|---|---|---|
| Nền | `blush-50` `#FFF5F8` | Nền toàn video |
| Bề mặt | trắng `#FFFFFF`, `blush-100` `#FCE7F0`, viền `#EFE6EA` | Chip, khung điện thoại, nền phụ |
| Chữ | `ink` `#2B2126`; chữ phụ `muted` `#7A6B72` | Câu kể chuyện |
| Nhấn | `brand` `#D82D8B` | Chữ được nhấn (chữ ≥ 32px), tường chữ, khối màu lớn, logo |
| An tâm | `mint` `#1E9E6A` (fill), `mint-text` `#177A55`, `mint-soft` `#E8F7F0` | Huy hiệu "đủ", chấm con trỏ |
| Lưu ý | `amber` `#E69B3A` (fill), `amber-text` `#A8650F` | Huy hiệu "thiếu" (luôn kèm chữ), khối tròn hồi 3 |
| Font | Be Vietnam Pro 400/600/800 (`@fontsource/be-vietnam-pro`) | Toàn bộ chữ |

- Khung điện thoại: thân trắng, viền 1px `#EFE6EA`, bo 48px. Riêng khung điện thoại được một bóng mềm
  `0 24px 60px rgba(43,33,38,0.10)` (vật nổi). Ngoài khung điện thoại, các khối khác không có bóng.
- Chip: nền trắng, viền `#EFE6EA`, bo tròn hẳn, chữ `ink` 600.

**Bộ hiệu ứng** (`src/components/kinetic/`). Mỗi hiệu ứng là một component nhận `bf(n)`, tức khung hình của phách n:

| Tên | Trong `ref.MP4` | Chuyển động | Dùng ở |
|---|---|---|---|
| `WordReveal` | "with powerful features like" | Mỗi chữ trồi từ dưới lên sau mặt nạ cắt ngang (translateY 100% → 0, 6 khung, easing out-cubic), cách nhau nửa phách. Chữ nhấn màu `brand` | Câu kể chuyện mọi cảnh |
| `TinyLabel` | "INTRODUCING" | Chữ hoa nhỏ 22px giãn chữ 0.2em, hiện 1 phách, tắt cắt gọn | Mở đầu |
| `MarkDraw` | Logo Alight vẽ nét | Vẽ nét `MomchiMark` (stroke-dashoffset), xoay 90°, rồi tên "Momchi" trồi lên bên dưới | Mở đầu, kết |
| `AmpPair` | "Motion Graphics & Video Editing app" | Hai cụm chữ hai bên, dấu "&" 200px màu `muted` weight 800 ở giữa (to gấp ~2 lần chữ hai bên), một đường cong mảnh có mũi tên tự vẽ quanh "&" | Thẻ hồi 02 "Mẹ & con" |
| `WordWall` | Tường chữ ANIMATION / VISUAL / EFFECTS | 4–5 hàng chữ 180px, dấu không chạm hàng kề. Hàng chẵn chạy trái, hàng lẻ chạy phải. Hàng giữa `ink`, các hàng khác `brand`; cuối thẻ nền lóe `brand` 3 khung, chữ lúc đó trắng | Thẻ hồi 01 "HIỂU MẸ" |
| `SphereWipe` | Khối tròn vàng lăn vào | Hình tròn trơn gradient amber lăn từ phải vào giữa, phóng to phủ nửa màn, chữ cũ bị đẩy sang trái | Thẻ hồi 03 "Tuần căng nhất" |
| `BoxZoom` | Chữ đóng khung "seamless workflow." | Chữ trong khung viền 2px, khung viền 2px `ink`, phóng to tràn màn rồi thu về giữa (thẻ hồi) hoặc lên góc trên (câu kết), có chấm `mint` chạy theo viền | Thẻ hồi 04, câu kết |
| `GlitchSlice` | Chữ "Graphics" bị cắt lát | Chữ `ink` khổng lồ cắt 6 lát (lát lệch để lộ bóng `brand`) ngang lệch nhau, nhảy 3 lần trong 1 phách rồi khớp lại | Cảnh lừa đảo 3-6 (chữ "Con đổi số?") |
| `Dots` | Ba chấm | Ba chấm `ink` nảy theo phách | Lúc chuyển từ chữ vào điện thoại |

**Cảnh app:**
- Điện thoại bên phải: khung bo 48px, màn 390 × 844, phóng lên ~1,15 lần.
- Khối chữ bên trái gồm số hồi + tên hồi nhỏ, rồi câu kể chuyện (`WordReveal`, 64px, tối đa 2 dòng), rồi tối đa 1 chip.
- Hiệu ứng trong cảnh, kiểu Lyris:
  - `zoom`: phóng vào chi tiết rồi thu về;
  - `tap`: vòng chạm;
  - `punch`: điện thoại nảy nhẹ đúng phách mạnh.
- Cảnh có cả mẹ và con: hai điện thoại, mẹ trái, con phải, chữ chuyển lên trên. Mỗi điện thoại có nhãn nhỏ "Mẹ" / "Minh".
- Huy hiệu **"Trọ của Minh 5/12"** ở góc trên phải khung con. Xuất hiện từ cảnh 2-4, màu theo trạng thái: mint "đủ", amber "thiếu 400k".

## 4. Dàn cảnh theo phách

**Nguồn duy nhất: `docs/video/kich-ban-video.md` mục "Câu chuyện"** (bản 2/12/2026: người dùng là cá nhân,
mở bằng nỗi khổ quản lý chi tiêu, rồi tính năng cho bản thân, rồi chuyển sang Nhà Mình). Bảng ở đó có đủ id, số phách,
loại cảnh, hiệu ứng, câu chữ và chip. Tổng 280 phách, khoảng 2:26 ở 115 BPM. `src/timeline.ts` chép đúng bảng đó.

## 5. Cấu trúc thư mục

```
demo-video/
  ref.MP4                  video mẫu (không commit)
  package.json, tsconfig.json
  public/music/            nhạc (không commit)
  public/clips/            clip app thật <id>.mp4 + <id>.fx.json (không commit)
  recorder/                quay app thật (VD-5)
  scripts/scan-clips.mjs   sinh src/clips.generated.ts
  src/
    index.ts, Root.tsx, Main.tsx
    beats.ts, music.json   phách
    timeline.ts            bảng ở §4 dạng dữ liệu (một nguồn sự thật)
    theme.ts, fonts.ts
    components/kinetic/    bộ hiệu ứng §3
    components/PhoneLayer.tsx, Caption.tsx, RentBadge.tsx
```

Lệnh: `npm run studio` (xem), `npm run render` → `out/momchi-demo.mp4`.

## 6. Thứ tự việc

| Việc | Ai | Ghi chú |
|---|---|---|
| Phong cách, dàn cảnh theo phách (file này) | Claude | Xong |
| VD-1 Khung Remotion + nhạc | Kiro | Xong (140,6 s, 114,4 BPM) |
| VD-2 Bộ hiệu ứng chữ (+2b sửa, +2c giao diện sáng) | Kiro | Xong |
| VD-3 Lớp điện thoại, chữ cảnh app, huy hiệu (dùng màn giữ chỗ) | Kiro | Xong (out/draft.mp4) |
| VD-4 `?viewer=` cho Nhà Mình | (stella) | Đã xong: `/family?viewer=parent` + `/con?code=…` cho con |
| VD-7 Dàn cảnh theo kịch bản mới, bản nháp màn giữ chỗ | Kiro | Xong |
| VD-8 Chữ chuyển động nhiều hơn (chuyển cảnh giữ mượt) | Kiro | Xong: out/draft.mp4 (2:26) |
| VD-5 Quay clip app thật | Kiro | Tạm dừng: chờ duyệt bản nháp. Đã quay 11 cảnh theo kịch bản cũ, giữ ở `public/clips-old/` |
| VD-6 Ghép clip, căn hiệu ứng theo toạ độ thật, render | Kiro | Sau VD-5 |
| Xem bản render, sửa nhịp và chữ | Claude + nhóm | Sau mỗi bước |
