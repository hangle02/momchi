# Video demo Momchi (~2:22, giới hạn 3:00)

> **Bản dựng mới bằng Remotion** (chữ động kiểu `demo-video/ref.MP4`): cách dựng ở `demo-video/README.md`, việc code
> giao Kiro (VD-1 … VD-6 trong `docs/kiro-prompts.md`). File này vẫn là nguồn **nội dung cảnh**: cột "Trên màn",
> "Chữ", "Chip". Phần "Làm từ đầu" và "Tệp" dưới đây là đường dựng cũ (`docs/video/`, sân khấu HTML).

> Yêu cầu cuộc thi: tối đa 3 phút, MP4, quay sản phẩm đang chạy thật. Phần quá 3 phút không được xem.
> Phong cách theo `reference-style-video-demo.mp4`: khung 1920×1080, **app thật bản mobile trong khung điện thoại bên phải**,
> chữ kể chuyện bên trái, màn logo mở và kết.
> Toàn bộ chữ dùng **Be Vietnam Pro** như app (`design.md`); chữ "Momchi" semibold như trong app.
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
- Chỉ quay lại một cảnh: `record.py --only <id cảnh>`. Lệnh này vẫn chạy cả luồng (cần trạng thái của các bước trước), nhưng chỉ ghi đè clip của cảnh đó.

## Tệp

| Tệp | Dùng để |
|---|---|
| `stage.html` | Sân khấu 1920×1080: nền, khối chữ, khung điện thoại (iframe app 390×830), màn logo, hiệu ứng phóng to |
| `copy.json` | Chữ bên trái cho từng cú máy (sửa câu chữ ở đây) |
| `record.py` | Kịch bản bấm trong app, quay sân khấu qua CDP screencast, dựng `clips/` |
| `scenes.tsv` | Tua tối đa từng cảnh |
| `do_bpm.py` → `nhac.conf` | BPM, `OFFSET` (giây tới phách mạnh đầu), `MUSIC` |
| `timeline.py` | Mỗi cú máy dài số ô nhịp nguyên, đủ thời gian đọc chữ, tua đều cho tổng < 180 giây |
| `ghep-video.sh` | Tua và nối các cú đúng phách, trộn nhạc, xuất MP4 |

`clips/`, `out/` và file nhạc nằm trong `.gitignore`.

---

## Câu chuyện: "Chi tiêu thông minh như mẹ"

**Người dùng Momchi là một cá nhân.** Video đi theo đúng hành trình của người đó:
1. **Nỗi khổ:** tiền chia mỗi nơi một ít, không nhớ khoản nào ở đâu, thấy phiền nên kệ luôn.
2. **Momchi:** trợ lý chi tiêu thông minh như mẹ.
3. **Tính năng cho bản thân:** Momchi hiểu và chia sẵn (ngắn), rồi trọng tâm là sau khi chia Quỹ: lương về tự chia, quản lý Quỹ, tiền ra đúng Quỹ, lịch đóng tiền, nhắc mua đồ dùng, cất phần dư, gom tiền khi cần gấp, chặn lừa đảo.
4. **Chuyển:** không chỉ tiền của bạn, còn những người bạn thương.
5. **Nhà Mình:** lo cho con. Con học xa nhà, tiền tiêu vặt, "Con hơi kẹt" (cao trào cảm xúc), lì xì Tết.
6. **Kết:** bạn an tâm, con tự lập.

**Nhân vật:** người dùng là **bạn** (tài khoản `demo_an`, persona `vanphong`: đi làm, lương 15 triệu về ngày 5,
tự nấu ăn, tháng nào cũng gần hết lương). Câu chữ luôn gọi "bạn", không gọi "mẹ An".
Ở phần Nhà Mình, bạn là phụ huynh của:
- **Minh** (18 tuổi), học xa nhà;
- **Na** (13 tuổi), tiền tiêu vặt;
- **Bi** (7 tuổi), lì xì.

**Sợi chỉ cảm xúc** của phần Nhà Mình: huy hiệu **"Trọ của Minh 5/12"** ở góc máy của Minh, hiện từ cảnh 3-3.
Khi trọ tăng giá, huy hiệu chuyển vàng ("thiếu 400k"); khi bạn gửi tiền kèm lời thương, huy hiệu xanh lại.

### Quy tắc dựng

- Mỗi cú máy có **một câu tiếng Việt, tối đa 8 chữ**, nhả nhanh (~0,1 giây mỗi chữ), thêm tối đa 1 chip.
- Thẻ hồi dài 4 phách. Nhịp 115 BPM: 8 phách ≈ 4,2 giây.
- Cảnh "hai máy": bên trái là bạn (`/family?viewer=parent`), bên phải là con (`/con?code=<mã>`), chữ ở trên.
- Hiệu ứng chữ động xem `demo-video/README.md` §3.

### Mở đầu: nỗi khổ · 32 phách (~17 giây)

| Id | Phách | Loại | Hiệu ứng | Chữ |
|---|---|---|---|---|
| 0-1 | 8 | chữ | `WordReveal` giữa màn | **Lương vừa về, / tiền đã *mỗi nơi một ít.*** |
| 0-2 | 8 | chữ | `WordWall` | **TIỀN ĐÂU RỒI?** |
| 0-3 | 8 | chữ | `GlitchSlice` "Phiền quá." (4 phách) → `WordReveal` nhỏ | **Phiền quá.** → **Thôi, kệ.** → `Dots` |
| 0-4 | 8 | chữ | `TinyLabel` "GIỚI THIỆU" → `MarkDraw` | **Momchi** · Trợ lý chi tiêu thông minh ***như mẹ.*** |

### Hồi 1: Momchi hiểu bạn · 20 phách (ngắn: chỉ nói Momchi hiểu và chia sẵn)

| Id | Phách | Loại | Trên màn | Chữ | Chip |
|---|---|---|---|---|---|
| H1 | 4 | chữ | `BoxZoom` "Hiểu bạn" | | |
| 1-1 | 8 | app | Điều Momchi thấy: lương ngày 5, đi siêu thị chủ nhật, tiền nhà. Phóng vào nhịp chi | **Momchi hiểu nhịp chi của bạn.** | Nhịp chi thật |
| 1-2 | 8 | app | Mô phỏng 30 ngày → **Duyệt** | **Chia sẵn, bạn chỉ duyệt.** | |

### Hồi 2: Tiền vào, tiền ra · 76 phách (trọng tâm: sau khi đã chia Quỹ)

Ít chữ: mỗi cảnh một câu ≤ 7 chữ. Màn app chọn chỗ ít chữ, phóng vào đúng con số hoặc chỗ thay đổi.

| Id | Phách | Loại | Trên màn | Chữ | Chip |
|---|---|---|---|---|---|
| H2 | 4 | chữ | `SphereWipe` "Tiền vào, tiền ra" | | |
| 2-1 | 8 | app | Lương 15 triệu về → Tổng quan: "Hôm nay Momchi đã chia 15tr vào các Quỹ", số dư từng Quỹ tăng. Phóng vào dòng đã chia | **Lương về, tự chia vào Quỹ.** | Hoàn tác một chạm |
| 2-2 | 8 | app | Trang Quỹ: biểu đồ tròn + lưới Quỹ, mỗi Quỹ số dư và trạng thái màu. Chạm Quỹ Ăn uống | **Mỗi Quỹ một việc.** | |
| 2-3 | 8 | app | Quét QR Phở Thìn 60k → trừ Quỹ Ăn uống | **Trả tiền, trừ đúng Quỹ.** | |
| 2-4 | 8 | app | GrabFood 85k trừ ví → ví đệm nạp lại từ Quỹ Ăn uống | **Ví đệm tự nạp lại.** | |
| 2-5 | 8 | app | Lịch tiền tới ngày lương: phóng vào ngày đóng tiền nhà, ngày tiền về | **Biết trước ngày phải đóng.** | Lịch tiền |
| 2-6 | 8 | app | Quỹ Đồ dùng cá nhân: chu kỳ mua (VD Watsons ~31 ngày), đã để dành đủ, nhắc trước 5 ngày kèm ngày sale | **Sắp hết đồ? Tiền đã để sẵn.** | Nhắc trước 5 ngày |
| 2-7 | 8 | app | Nhật ký vun vén (tab Tiết kiệm): "Chuyển 4k phần dư trong ví sang Quỹ Dự phòng" | **Tiền lẻ dư, tự cất vào Quỹ.** | |
| 2-8 | 8 | app | Cần tiền gấp: "Điện thoại vỡ màn hình", 1,5 triệu → Momchi gom từ các Quỹ lâu nữa mới cần, thanh gom đầy | **Cần gấp? Momchi gom giúp.** | Không đụng tiền nhà |
| 2-9 | 8 | app | Mở bằng `GlitchSlice` "Mượn gấp?" (2 phách). Tin nhắn mượn tiền lạ → Momchi nhắc kiểm trước | **Tin nhắn lạ? Kiểm trước.** | |

### Chuyển · 8 phách

| Id | Phách | Loại | Hiệu ứng | Chữ |
|---|---|---|---|---|
| B-1 | 8 | chữ | `WordReveal` giữa màn, hai dòng hiện cách nhau 3 phách | **Không chỉ tiền của bạn. / *Còn những người bạn thương.*** |

### Hồi 3: Nhà Mình · 48 phách

| Id | Phách | Loại | Trên màn | Chữ | Chip |
|---|---|---|---|---|---|
| H3 | 4 | chữ | `AmpPair` "Bạn & con", tên hồi "Nhà Mình" | | |
| 3-1 | 12 | app | Tổng quan có dải "Tính năng mới: Nhà Mình" → "Thêm con" → chọn **Con học xa nhà** cho Minh → sửa tiền tháng, trọ → QR mời | **Chọn tình huống, Momchi điền sẵn.** | Lì xì · Học xa nhà · Tiêu vặt |
| 3-2 | 8 | hai máy | Minh nhận lời mời, chọn **"Chỉ tổng chi tiêu"** | **Con chọn bạn thấy đến đâu.** | Riêng tư theo tuổi |
| 3-3 | 12 | hai máy | Minh: **"Hôm nay còn tiêu được 85k"**. Sang ngày 5: trọ tự trả, bạn nhận biên nhận. Huy hiệu hiện (đủ) | **Con thấy một con số. Trọ tự trả.** | Bạn nhận biên nhận |
| 3-4 | 12 | hai máy (Na) | Na mua sách 300k vượt ngưỡng → bạn duyệt một chạm; Na nạp game bị chặn, gợi ý "Xin ba mẹ?" | **Vượt ngưỡng? Duyệt một chạm.** | Không báo lỗi, gợi ý hỏi |

### Hồi 4: Khi con hơi kẹt (cao trào cảm xúc) · 40 phách

| Id | Phách | Loại | Trên màn | Chữ | Chip |
|---|---|---|---|---|---|
| H4 | 4 | chữ | `WordReveal` giữa màn, chậm hơn thường (0,3 phách mỗi chữ) | **Khi con hơi kẹt** | |
| 4-1 | 8 | máy của Minh | "Chủ trọ báo giá mới" → góc Minh: "Ví có thể thiếu cho tiền trọ". Huy hiệu vàng | **Trọ tăng giá. Con thấy trước.** | Chỉ con thấy bước này |
| 4-2 | 8 | máy của Minh | Chọn "Tháng này con hơi hụt chút ạ", **không kèm số tiền** | **Con tự quyết có nói hay không.** | Con hơi kẹt |
| 4-3 | 8 | hai máy | Bạn nhận "Dạo này con có vẻ bận rộn, ba mẹ gọi hỏi thăm con nhé." Nút chính **Gọi con** | **Nhận lời nhắc, không phải hóa đơn.** | |
| 4-4 | 12 | hai máy | "Gửi chút tiền" kèm lời nhắn và sticker → Minh nhận "Lời nhắn từ ba mẹ". Huy hiệu xanh lại | **Tiền đi kèm lời thương.** | Trừ từ Quỹ của bạn |

### Hồi 5: Tết · 32 phách

| Id | Phách | Loại | Trên màn | Chữ | Chip |
|---|---|---|---|---|---|
| H5 | 4 | chữ | `BoxZoom` "Tết" | | |
| 5-1 | 8 | máy của Bi | Quỹ Lì Xì: họ hàng quét QR vài lần, Quỹ đầy dần kèm lời chúc | **Lì xì vào Quỹ, kèm lời chúc.** | QR riêng |
| 5-2 | 12 | hai máy (Bi) | Bạn và Bi cùng kéo chia 50/30/20 → cả hai chốt → Để dành khóa | **Cùng chia, để dành thì khóa.** | Rút cần ba mẹ duyệt |
| 5-3 | 8 | hai máy | Cuối tháng Minh dư tiền → Tiết kiệm. Bạn bấm "Thưởng thêm": "Con tiêu khéo quá, ba mẹ thưởng thêm nè" | **Tiêu khéo thì được khen.** | |

### Kết · 16 phách

| Id | Phách | Loại | Trên màn | Chữ |
|---|---|---|---|---|
| 6-1 | 8 | app | Tổng quan của bạn: "An tâm đến ngày…", thẻ Nhà Mình "Minh đang ổn" | **Bạn an tâm. *Con tự lập.*** |
| 6-2 | 8 | chữ | `BoxZoom` → `MarkDraw` nhỏ | **Bạn đặt luật chơi, / *Momchi giữ luật giúp bạn.*** · Bản mô phỏng, không phải sản phẩm chính thức của MoMo |

**Tổng: 272 phách, khoảng 2:22.** Cảnh có điện thoại chiếm khoảng 75% thời lượng.

### Tính năng nào nằm ở cảnh nào

| Tính năng | Cảnh |
|---|---|
| Momchi hiểu bạn | 1-1 |
| Kế hoạch Quỹ, mô phỏng, duyệt | 1-2 |
| Lương về tự chia vào Quỹ, hoàn tác | 2-1 |
| Quản lý các Quỹ | 2-2 |
| Trừ đúng Quỹ (QR, ví đệm) | 2-3, 2-4 |
| Lịch tiền: hóa đơn, ngày tiền về | 2-5, 6-1 |
| Nhắc mua đồ dùng cá nhân theo chu kỳ | 2-6 |
| Cất phần dư, sinh lời, giữ tiền hóa đơn | 2-7 |
| Cần tiền gấp: gom tiền | 2-8 |
| Chặn lừa đảo | 2-9 |
| Nhà Mình: chọn tình huống, mời con, riêng tư | 3-1, 3-2 |
| Nhà Mình: học xa nhà, hôm nay tiêu được, trọ tự trả, biên nhận | 3-3 |
| Nhà Mình: tiêu vặt, duyệt một chạm, danh mục bị chặn | 3-4 |
| Nhà Mình: "Con hơi kẹt" | 4-1 → 4-4 |
| Nhà Mình: Quỹ Lì Xì, chia 50/30/20, khóa để dành | 5-1, 5-2 |
| Nhà Mình: dư cuối tháng vào Tiết kiệm, thưởng | 5-3 |

Không có trong video: "Vì sao?" của kế hoạch, câu luật sửa được, ghi tiền mặt qua chat, Quyền của Momchi, Lịch sử theo Quỹ, Tổng kết tháng, Lời dặn qua chat, bản tin tuần.

---

## Việc cần làm trước khi quay (sau khi duyệt bản nháp)

- [ ] **Duyệt bản nháp** dựng bằng màn giữ chỗ (`demo-video/out/draft.mp4`) trước khi quay app thật.
- [ ] Không quay nút Hoàn tác của khoản "Nhà Mình · Minh" trong Nhật ký (lỗi NM-1 chưa sửa).
- [ ] Chỉ quay khoản bạn tự bấm gửi: tiền tháng và tiền tuần nạp tự động chưa trừ Quỹ (NM-2).
- [ ] Cảnh 2-4: thử trước với `vanphong` trên mock xem Cần tiền gấp có ra phương án ứng tạm không.
- [ ] Cảnh Tết: tua đồng hồ demo tới cuối tháng 1/2027, hoặc che dải ngày "Tết còn N ngày".

## Trước khi nộp

- [ ] Log backend lúc quay **không có** `ExpiredTokenException` / `LLMLimitReached` (nếu có, AI đã rơi về dự phòng).
- [ ] Nhạc: đang dùng *Uptown Funk* (có bản quyền, xem `demo-video/README.md` §2). Đăng công khai thì đổi nhạc miễn phí bản quyền.
- [ ] Video dưới 180 giây; xem hết một lượt có tiếng, điểm cắt khớp phách.
