# Video demo Momchi (2:22, giới hạn 3:00)

> Cách chạy và cách sửa: xem `README.md`.

> Yêu cầu cuộc thi: tối đa 3 phút, MP4, quay sản phẩm đang chạy thật. Phần quá 3 phút không được xem.
> Phong cách theo `reference-style-video-demo.mp4`: khung 1920×1080, **app thật bản mobile trong khung điện thoại bên phải**,
> chữ kể chuyện bên trái (tiêu đề + dòng đậm màu magenta + dòng tiếng Anh + chip), màn logo mở và kết.
> Toàn bộ chữ dùng **Be Vietnam Pro** như app (`design.md`); chữ "Momchi" semibold như trong app.
> **Nhịp nhanh**: mỗi tính năng mở bằng thẻ chương magenta 1 ô nhịp (`<cảnh>-0`), rồi 2–4 cú máy 3–4 ô. Thao tác trong app nhanh, không chờ AI trên hình, clip không bao giờ bị làm chậm (<1x).
> Quay trên backend `LLM_PROVIDER=mock` (bản mô phỏng, miễn phí, phản hồi tức thì).
> Không giọng đọc, không lời hát: chỉ nhạc nền không lời.

## Làm từ đầu

```bash
# 1. Bật app (backend mock, miễn phí)
cd backend && LLM_PROVIDER=mock STORE_BACKEND=memory uv run uvicorn app.main:app --port 8020
cd frontend && API_TARGET=http://localhost:8020 npx vite --port 5180 --strictPort

# 2. Quay (~4 phút chạy; mỗi cú máy thành clips/<id>-<n>.mp4)
uv run --no-project --with playwright python docs/video/record.py --base http://localhost:5180

# 3. Dựng → docs/video/out/momchi-demo.mp4
docs/video/ghep-video.sh
```

- Đổi nhạc thì chỉ chạy lại bước 3, không phải quay lại.
- Chỉ quay lại một cảnh: `record.py --only 06-hoi-momchi`. Lệnh này vẫn chạy cả luồng (cần trạng thái của các bước trước), nhưng chỉ ghi đè clip của cảnh đó.

## Tệp

| Tệp | Dùng để |
|---|---|
| `stage.html` | Sân khấu 1920×1080: nền, khối chữ, khung điện thoại (iframe app 390×830), màn logo, hiệu ứng phóng to |
| `copy.json` | Chữ bên trái cho từng cú máy (sửa câu chữ ở đây) |
| `record.py` | Kịch bản bấm trong app, quay sân khấu qua CDP screencast, dựng `clips/` |
| `scenes.tsv` | Tua tối đa từng cảnh (1.15: kịch bản đã nhanh sẵn) |
| `do_bpm.py` → `nhac.conf` | BPM, `OFFSET` (giây tới phách mạnh đầu), `MUSIC`. Nhạc hiện tại: All I Want for Christmas Is You (instrumental), 150 BPM, OFFSET 52.193 (đo tay, bỏ đoạn hát tự do đầu bài) |
| `timeline.py` | Mỗi cú máy dài số ô nhịp nguyên, đủ thời gian đọc chữ, tua đều cho tổng < 180 giây |
| `ghep-video.sh` | Tua và nối các cú đúng phách, trộn nhạc, xuất MP4 |

`clips/`, `out/` và file nhạc nằm trong `.gitignore`.

## Câu chuyện (Bình: chương 1–7, An: cảnh chuyển tiền cho người lạ) · ~2:22

Mỗi chương mở bằng thẻ magenta `<cảnh>-0` (1 ô nhịp).

| Chương | Cú máy | Trên màn |
|---|---|---|
| Mở đầu | `01-mo-dau-1..2` | "Bạn chia tiền vào nhiều Quỹ, rồi tự giữ luật bằng tay." → logo "Chi tiêu thông minh như mẹ" |
| 01 Hiểu bạn | `02-hieu-ban-1..2` | Điều Momchi thấy, thu nhập Biến động, đi chợ thứ 7, tiền trọ ngày 5 |
| 02 Kế hoạch Quỹ | `03-ke-hoach-1..5` | Thẻ Quỹ, "Vì sao?" (phóng to Sinh lời), Mô phỏng 30 ngày, Duyệt, Tổng quan "An tâm đến ngày…" + lịch tiền |
| 03 Quỹ có luật | `03b-quy-luat-1..2` | Mỗi Quỹ một câu luật, Quỹ Sinh lời; chi tiết Quỹ Nhà: Đang bật Sinh lời, phần gạch chân sửa được, phóng to "111% nhu cầu" |
| 04 Trừ đúng Quỹ | `04-tru-dung-quy-1..3` | Quét QR Phở Thìn 60k → Quỹ Chi tiêu; GrabFood 85k + ví đệm nạp lại; Lịch sử "Theo Quỹ" |
| 05 Cần tiền gấp | `05-tien-gap-1..3` | Vỡ màn hình 1,5tr → phương án, phóng to "Quỹ Nhà & Hóa đơn (ứng tạm)", Lịch hoàn trả → "Xong rồi!" |
| 06 Hỏi Momchi | `06-hoi-momchi-1..3` | "Tháng sau đi Đà Lạt 3 triệu" → Lời dặn → Duyệt; "Cơm trưa 55k" ghi tiền mặt |
| 07 Bạn là chủ | `07-an-toan-1..3` | Chat "Zalo nhắn mượn tiền gấp" → câu soạn sẵn; An chuyển 1,5tr cho người lạ → "Kiểm trước, tin sau"; Quyền: chọn mức tự động, "không bao giờ tự vay" |
| Kết | `08-ket` | Logo, "All we want for Christmas is Momchi.", "Bản mô phỏng…" |

## Trước khi nộp

- [ ] Log backend lúc quay **không có** `ExpiredTokenException` / `LLMLimitReached` (nếu có, AI đã rơi về dự phòng).
- [ ] `record.py` không in `! Momchi không tạo Lời dặn`.
- [ ] Nhạc là bản **không lời** và nhóm có quyền dùng. Ghi nguồn vào `nhac-nguon.txt`.
- [ ] `ghep-video.sh` báo dưới 180 giây. Xem hết một lượt có tiếng: điểm cắt khớp phách. Lệch đều thì chỉnh `OFFSET`, lệch dần thì sửa `BPM`.
