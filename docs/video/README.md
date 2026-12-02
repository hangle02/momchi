# Bàn giao: video demo Momchi

Bản hiện tại: `out/momchi-demo.mp4`, **2:22**, 1920×1080, 31 cú máy, nhạc nền "All I Want for Christmas Is You" (instrumental), cắt đúng phách 150 BPM.
Câu chuyện từng chương: xem `kich-ban-video.md`.

Toàn bộ video do code tạo ra: script bấm app thật (bản mobile) trong khung điện thoại, quay lại, rồi ghép với nhạc.
Không ai quay tay, nên muốn đổi gì thì sửa file rồi chạy lại.

## Yêu cầu cuộc thi và các quyết định đã chốt

- Tối đa **3 phút**, MP4. Phần quá 3 phút ban tổ chức không xem. `ghep-video.sh` báo lỗi nếu ≥ 180 giây.
- **Không giọng đọc AI**, không lời hát. Chỉ có nhạc nền và chữ trên màn.
- Nhịp **dồn dập**. Thao tác trong app phải nhanh, không được trông như quay chậm. Clip không bao giờ bị làm chậm dưới 1×.
- Chữ chỉ dùng **Be Vietnam Pro** như app (`design.md`). Chữ "Momchi" để semibold.
- Câu chữ bên trái phải **khớp đúng** cái đang hiện trên màn. Ví dụ app gọi là "Quỹ Chi tiêu" thì không viết "Quỹ Ăn uống".
- Quay trên backend **mock**: miễn phí, phản hồi tức thì. Nhóm chấp nhận đây là bản mô phỏng, và màn kết có dòng "Bản mô phỏng, không phải sản phẩm chính thức của MoMo".
- Câu kết: "All we want for Christmas is Momchi."
- Video chỉ nộp ban tổ chức, không đăng công khai.

## Cài một lần

```bash
brew install ffmpeg                                              # cần cả ffmpeg và ffprobe
uv run --no-project --with playwright playwright install chromium
```

## Chạy toàn bộ (~5 phút)

Mở 3 terminal ở gốc repo:

```bash
# 1. Backend mock (không tốn tiền). STORE_BACKEND=memory để mỗi lần quay là dữ liệu sạch.
cd backend && LLM_PROVIDER=mock STORE_BACKEND=memory uv run uvicorn app.main:app --port 8020

# 2. Frontend trỏ vào backend đó
cd frontend && API_TARGET=http://localhost:8020 npx vite --port 5180 --strictPort

# 3. Quay rồi dựng
uv run --no-project --with playwright python docs/video/record.py --base http://localhost:5180
docs/video/ghep-video.sh                       # → docs/video/out/momchi-demo.mp4
```

- Cổng nào cũng được, miễn `--base` trỏ đúng frontend. Nhớ truyền `--base`, vì mặc định của script là 5181.
- `record.py --headed` mở cửa sổ trình duyệt để xem script bấm (dùng khi gỡ lỗi).
- Khi xem kết quả, mở bằng **QuickTime**. Khung xem trước trong VS Code/Cursor thường không phát được tiếng AAC, nên trông như "video không có tiếng".

## Muốn sửa gì thì sửa ở đâu

| Muốn | Sửa | Chạy lại |
|---|---|---|
| Đổi câu chữ bên trái, chip, câu tiếng Anh, thẻ chương, màn logo | `copy.json` (key = tên cú máy) | `record.py` rồi `ghep-video.sh`. Chữ được **quay vào hình**, nên sửa chữ là phải quay lại |
| Đổi thao tác trong app: bấm gì, hover gì, dừng bao lâu | `record.py`, các hàm `binh_*`, `an_safety`, `ending` | `record.py` (hoặc `--only <cảnh>`) rồi `ghep-video.sh` |
| Đổi giao diện sân khấu: màu, cỡ chữ, vị trí điện thoại, thẻ chương, hiệu ứng zoom | `stage.html` | `record.py` rồi `ghep-video.sh` |
| Đổi nhạc | thay `music.mp3`, sửa `BPM` và `OFFSET` trong `nhac.conf` (đo bằng `do_bpm.py` hoặc đo tay) | chỉ `ghep-video.sh` |
| Cảnh dài hay ngắn hơn, tua nhanh hơn | `scenes.tsv` (cột 3 = tua tối đa) và `timeline.py` (`TARGET`, `CPS` tốc độ đọc) | chỉ `ghep-video.sh` |
| Bỏ một cảnh | xóa dòng cảnh đó trong `scenes.tsv` | chỉ `ghep-video.sh` |

`--only 06-hoi-momchi` vẫn chạy cả luồng, vì các cảnh sau cần trạng thái của cảnh trước (đã duyệt kế hoạch, v.v.). Nó chỉ ghi đè clip của cảnh đó.

### Thêm một cú máy

1. Trong `record.py`, ở chỗ muốn cắt, gọi `await r.shot("05-tien-gap-4")`. Từ đó tới `shot` kế tiếp (hoặc `r.end()`) là một clip.
2. Thêm key `"05-tien-gap-4"` vào `copy.json` với `num`, `name`, `l1`, `l2` (dòng magenta), `en`, `chips`.
3. Thêm cảnh mới (tiền tố mới) thì thêm một dòng vào `scenes.tsv`: `<tiền tố><TAB><giây mong muốn><TAB><tua tối đa>`. Các cú `-0`, `-1`, ... tự được tìm theo tiền tố.
4. Thẻ chương magenta: key có `"chapter": true` và gọi `await chapter(r, "<cảnh>-0", <việc đổi trang>)`. Thẻ che kín màn hình, nên đổi trang hay chờ tải nên làm trong lúc thẻ đang hiện.

### Các hàm thao tác trong `record.py`

| Hàm | Làm gì |
|---|---|
| `r.shot(name)` | Bắt đầu cú máy mới, đặt chữ trên sân khấu theo `copy.json` |
| `r.hover(locator, dur, pause)` | Di chấm chạm tới phần tử (dur giây), dừng pause giây |
| `r.tap(locator, pause)` | Di tới, ấn, dừng |
| `r.scroll(px)` | Cuộn màn app |
| `r.zoom(locator, scale, hold)` | Phóng to sân khấu vào một phần tử rồi trả về |
| `r.goto(url)` / `r.end()` | Đổi trang / kết thúc cú máy (thao tác sau `end()` không vào clip) |
| `soft(coro, note)` | Bước phụ: lỗi hay quá 5 giây thì in `! bỏ qua bước ...` rồi quay tiếp |
| `text(fr, s, exact)` / `btn(fr, name)` | Tìm phần tử theo chữ / theo nút hoặc link |

Mẹo:
- Nhịp nhạc 150 BPM nên 1 ô nhịp = 1,6 giây. Mỗi cú máy được làm tròn thành số ô nguyên, và cú ngắn thì giữ khung cuối. Cú nội dung nên dài khoảng 3–4 ô (5–6,5 giây clip).
- `pause` sau mỗi thao tác nên giữ 0,3–1,0 giây. Dài hơn sẽ thấy "cà rề".
- Script in `! bỏ qua bước ...` nghĩa là không tìm thấy chữ đó trên màn. Thường do app đổi câu chữ, sửa chuỗi trong `record.py`.
- Phải kiểm tra từng cú sau khi quay. Nhanh nhất là xuất ảnh mỗi clip một khung: `for f in clips/*.mp4; do ffmpeg -loglevel error -y -sseof -0.5 -i $f -frames:v 1 out/$(basename $f .mp4).jpg; done`.

## Tệp

| Tệp | Dùng để |
|---|---|
| `README.md` | File này |
| `kich-ban-video.md` | Câu chuyện từng chương, checklist trước khi nộp |
| `copy.json` | Chữ bên trái cho từng cú máy |
| `record.py` | Kịch bản bấm app + quay (Playwright, CDP screencast) → `clips/<cảnh>-<n>.mp4` |
| `stage.html` | Sân khấu 1920×1080: chữ, khung điện thoại (iframe app 390×830), thẻ chương, logo, zoom |
| `scenes.tsv` | Danh sách cảnh theo thứ tự, giây mong muốn, tua tối đa |
| `timeline.py` | Chia mỗi cú thành số ô nhịp nguyên, giữ tổng < 180 giây → `out/timeline.tsv` |
| `ghep-video.sh` | Tua, nối, trộn nhạc (bắt đầu ở `OFFSET`, fade 2 ô cuối, loudnorm) → `out/momchi-demo.mp4` |
| `nhac.conf` | `BPM=150`, `OFFSET=52.193` (bỏ đoạn hát tự do đầu bài, vào đúng phách cả ban nhạc), `MUSIC` |
| `do_bpm.py` | Ước lượng BPM/OFFSET cho nhạc mới |
| `music.mp3` | Nhạc nền hiện tại |
| `clips/` | Clip đã quay của bản hiện tại. Đổi nhạc hay nhịp thì dựng lại được ngay, không cần quay |

`clips/`, `out/` và file nhạc đang nằm trong `.gitignore`.

## Lưu ý

- **Chat ở bản mock:** chỉ các câu đã có trong kịch bản (Đà Lạt, "Cơm trưa 55k", tin lừa đảo Zalo) chắc chắn ra kết quả. Câu tự do như "Sao quỹ ăn uống hết nhanh vậy?" sẽ nhận câu dự phòng, phải chạy AI thật (Bedrock) mới trả lời được.
- **Quay bằng AI thật (Bedrock):** tốn tiền từ ngân sách 20$, nên hỏi nhóm trước. Chạy backend với `LLM_PROVIDER=bedrock BEDROCK_MODEL_ID=apac.amazon.nova-pro-v1:0`, khóa AWS tạm thời để ở `~/.aws/credentials`. Sau khi quay, xem log backend: không được có `ExpiredTokenException` hay `LLMLimitReached`.
- **Tua ngày (`/clock`)** không sinh khoản tiền về hay Lời dặn trên bản demo, nên đã bỏ khỏi kịch bản.
- Còn khoảng **35 giây** trước giới hạn 3 phút. Ý tưởng còn bỏ ngỏ: đổi sang hồ sơ An/Chi để thấy nhiều kiểu người dùng; tạo tài khoản mới, trả lời vài câu hỏi rồi có lịch sử 6 tháng.
