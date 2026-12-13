# Plan: làm UI/UX Momchi đơn giản, ít chữ

Ngày lập: 8/12/2026. Trạng thái: **đang làm**. Câu hỏi 1 ở mục 5 đã quyết (gộp Sinh lời vào Dự phòng), còn 2 câu chờ quyết.

Nguồn đã đọc:
- `interview/script-phong-van-UG24.md`
- `interview/script-phong-van-Kinh-Ngoc.md`
- `docs/case-qlct/case-qlct-phan-tich.md`
- Ảnh chụp 11 màn của app (hồ sơ `vanphong`, khổ điện thoại).

## 1. Người dùng nói gì, app đang ra sao

| Điều người dùng nói | Nguồn | App hiện tại |
|---|---|---|
| Chia hũ "mệt": tạo hũ, đặt tên, chia tiền. Muốn thật nhanh gọn | UG24 | Kế hoạch đề xuất 6 Quỹ, mỗi thẻ có 3–5 câu quy tắc với ô sửa gạch chân. (Đã gộp Quỹ Sinh lời vào Dự phòng: Bình còn 5 Quỹ, An và Chi vẫn 6 vì kế hoạch của họ vốn không có Quỹ Sinh lời riêng) |
| Không biết Quỹ tạo được nhiều hũ. Tính năng chi tiêu "nhiều quá", không biết là có | chị Ngọc | Tổng quan có khoảng 10 khối, 60 nút |
| Đau nhất là không biết tháng trước tiêu bao nhiêu, nên không có mức để theo | chị Ngọc, case (Aha là "so với tháng trước") | Phần so sánh tháng có, nhưng nằm ở khối thứ 7 trên Tổng quan, dưới một đoạn văn dài |
| Quỹ chỉ để cất, không có bước chặn lại khi tiêu lố | chị Ngọc | Trừ đúng Quỹ có, nhưng không có câu nhắc nhẹ trước khi trả |
| Quay lại MoMo vì lãi: tiêu hũ này thì các hũ khác vẫn sinh lời | UG24 | Lãi chỉ có trong Mô phỏng. Khi dùng hằng ngày chỉ có cờ `interest_on` (`backend/app/models.py:130`), engine không cộng lãi |
| Không đọc sao kê dài, muốn thống kê trực quan theo nhóm | UG24, case (76% rời trang sau 3 giây) | Nhìn lại là các đoạn văn, không phải con số kèm so sánh |
| UI MoMo "như nồi cám", tính năng chính khó tìm | UG24 | Cùng một chức năng có 3–4 lối vào (Lời dặn, Hỏi Momchi, Kế hoạch...) |

**Số đo trước khi sửa** (đếm chữ và nút trong `<main>` từ DOM của app đang chạy, khổ 500px):

| Màn | Chữ | Nút |
|---|---|---|
| Momchi hiểu bạn | 369 | 4 |
| Kế hoạch | 689 | 52 |
| Mô phỏng | 585 | 12 |
| Tổng quan (đã duyệt) | 624 | 60 |
| Quyền của Momchi | 472 | 38 |
| Lịch sử | 611 | 24 |
| Quỹ | 215 | 15 |
| Cần tiền gấp | 123 | 4 |

Người dùng phải đọc khoảng **1.640 chữ** mới tới được nút Duyệt kế hoạch.

## 2. Nguyên tắc cho đợt sửa

1. **Mỗi màn chỉ trả lời 1 câu hỏi.** Tổng quan trả lời "Mình ổn không?", Quỹ trả lời "Tiền đang ở đâu?".
2. **Mỗi khối gồm 1 câu, 1 con số, tối đa 1 nút.** Lý do, chi tiết và bảng chuyển vào "Xem thêm".
3. **Màn chính dưới 150 chữ và dưới 15 nút.** Đo lại bằng script ở mục 6.
4. **Dùng từ đời thường, bỏ từ nội bộ** (bảng ở P1).
5. **Mặc định là xong.** Người dùng chỉ cần bấm "Dùng kế hoạch này", muốn sửa thì mới mở ra (S2 trong case).

## 3. Việc cần làm theo ưu tiên

### P0. Onboarding: 3 màn gộp còn 1 màn
- [x] Gộp Momchi hiểu bạn thành 3 dòng nhận xét ở đầu màn Kế hoạch. Phần chi tiết theo danh mục thu vào "Xem Momchi đọc được gì".
- [x] Thẻ Quỹ chỉ còn tên, số tiền mỗi tháng và 1 dòng lý do. Câu quy tắc có ô gạch chân chuyển vào sheet "Sửa".
- [x] Mô phỏng chỉ còn 1 câu kết quả nằm trên nút. Biểu đồ và danh sách sự kiện vào "Xem mô phỏng".
- [x] Bỏ phần chọn mức tự động khỏi onboarding: mặc định "Hỏi trước", chỉ giữ công tắc "Tự trừ đúng Quỹ khi thanh toán".
- **Xong khi:** một màn, nhiều nhất 2 lần cuộn, khoảng 150 chữ trước nút "Dùng kế hoạch này".

### P0. Tổng quan: thấy mình ổn hay không trong 3 giây
Thứ tự từ trên xuống:
- [x] 1. "An tâm đến 5/11" và tổng tiền.
- [x] 2. Một dòng so với tháng trước (Aha), chạm vào thì mở màn Nhìn lại.
- [ ] 3. Một dòng lãi: "Các Quỹ đã sinh lời X đ tháng này". Phụ thuộc P2 hoặc quyết định 3.
- [x] 4. Cần bạn duyệt: chỉ 1 thẻ, viết 1 dòng, kèm nút Duyệt. (1 thẻ; thẻ vẫn dạng bảng, chưa rút còn 1 dòng)
- [x] 5. 3 khoản sắp trả, dạng danh sách thay cho lưới lịch cả tháng.
- [ ] 6. Danh sách Quỹ, mỗi Quỹ 1 dòng: tên, số dư, nhãn "đủ đến 5/11".

Bỏ hoặc chuyển chỗ:
- [x] Hàng 5 phím tắt: trùng với thanh điều hướng dưới.
- [x] Banner Nhà Mình: chuyển sang màn Quỹ.
- [ ] Banner "đã lập 6 Quỹ": đổi thành toast. (giữ dạng 1 dòng, không đổi thành toast)
- [x] Tổng kết tháng: tách thành màn Nhìn lại riêng.
- **Xong khi:** dưới 150 chữ, dưới 15 nút.

### P1. Đổi tên các từ nội bộ

| Đang dùng | Đổi thành |
|---|---|
| Lời dặn | Cần bạn duyệt |
| Ví đệm / tiền lẻ trong ví | Tiền sẵn trong ví |
| Quét phần dư (sweep_leftover) | Cất tiền thừa (mặc định cuối tháng) |
| Hoàn khoản ứng | Trả lại Quỹ đã mượn |
| Chuyển hạn mức ngày về ví | Nạp tiền tiêu hôm nay |
| Nhật ký vun vén | Momchi đã làm gì |

Đổi xong thì cập nhật luôn `design.md`.
- [x] Đã đổi chữ người dùng thấy (frontend, câu trả lời / thông báo của backend, `design.md` §8 có bảng từ). Còn giữ từ cũ: prompt LLM và wiki `backend/data/help/` (đổi thì cassette phát lại hết khớp, cần ghi lại bằng Bedrock).

### P1. Quyền của Momchi: 27 lựa chọn còn 3
- [x] Chỉ cần chọn 1 trong 3 mức có sẵn: Chỉ gợi ý / Hỏi trước / Tự làm việc nhỏ. "Tùy chỉnh từng việc" thu gọn lại.
- [x] Danh sách "Momchi không bao giờ tự làm" rút còn 1 dòng kèm "Xem".

### P1. Điều hướng: mỗi chức năng một lối vào
- [x] Màn Tôi bỏ các lối vào trùng (Hỏi Momchi, Kế hoạch, Momchi hiểu bạn), chỉ giữ Cài đặt và Bản demo. (mới bỏ Hỏi Momchi)
- [ ] Chốt nút giữa thanh dưới (quyết định 2).

### P2. Bù tính năng người phỏng vấn cần
- [ ] **Lãi Sinh lời khi dùng thật:**
  - thêm phần cộng lãi theo ngày vào `rules/engine.py`, có bản phản chiếu ở frontend;
  - giữ bảo toàn tiền: tổng sau = tổng trước + lãi;
  - thêm test.
  - Đây là sửa logic tiền, nên **model chính làm**.
- [ ] **Nhắc nhẹ trước khi trả** khi Quỹ tiêu nhanh hơn nhịp, chỉ hỏi chứ không chặn. Ví dụ: "Quỹ Ăn uống còn 200k cho 4 ngày. Vẫn trả từ đây?". Đây là "mức tham khảo, không phải giới hạn" (S2 trong case).
- [ ] **Ô hỏi Momchi ngay trên Tổng quan:** UG24 muốn "chỉ bấm và chat".

### Không làm
Gom dữ liệu từ ZaloPay, ngân hàng, thẻ tín dụng: Momchi chỉ thấy MoMo, và case cũng kết luận không giải được trong 6 tháng. Momchi dành cho người đã để tiền trong Quỹ (giống chị Ngọc). Người kiểu UG24 thì kéo về bằng lãi cộng với kế hoạch 1 chạm.

## Kết quả đợt 1 (8/12/2026)

Đo lại (chữ / nút trong `<main>`, khổ 500px, hồ sơ vanphong):

| Màn | Trước | Sau |
|---|---|---|
| Onboarding (3 màn → 1 màn /plan) | ~1.640 / 68 | 472 / 12 |
| Tổng quan | 624 / 60 | 251 / 12 |
| Quyền của Momchi | 472 / 38 | 274 / 16 |

Chưa đạt mục tiêu <150 chữ: phần lớn chữ còn lại là lý do 2 dòng trên mỗi thẻ Quỹ (Kế hoạch) và thẻ Việc cần duyệt dạng bảng (Tổng quan).

## 4. Chia việc
- **P0 và P1:** chủ yếu frontend và câu chữ, không đụng logic tiền. Có thể giao `sonnet-implementer` theo từng mục ở trên. Model chính đọc diff và chạy `/check`.
- **P2 (lãi, nhắc trước khi trả):** model chính làm.

## 5. Câu hỏi đang chờ người dùng quyết
1. ~~**Kế hoạch mặc định có bao nhiêu Quỹ?**~~ **Đã quyết (cách 1): Dự phòng gộp Sinh lời, áp bằng code cho mọi kế hoạch, không ghi lại plan_cache.**
   - [x] `backend/app/planner/merge_saving.py` chạy sau validator và `apply_interest_policy` cho kế hoạch LLM, bản mẫu và plan cache:
     bỏ Quỹ Sinh lời, dồn tỉ lệ chia và quy tắc cất tiền thừa vào Quỹ Dự phòng (vẫn bật Sinh lời). Prompt và plan cache giữ nguyên.
   - [x] Bản mẫu (`fallback.py`) không tạo Quỹ Sinh lời nữa. Trạng thái đã duyệt từ trước còn Quỹ Sinh lời vẫn chạy.
   - [x] Thẻ / chi tiết Quỹ Dự phòng: vượt mức thì hiện "Đủ mức dự phòng 6tr · phần dư 1,2tr vẫn sinh lời, rút lúc nào cũng được".
   - [x] Kịch bản demo, README, design.md, slide, video: Bình còn 5 Quỹ.
   - [ ] Wiki trợ giúp `backend/data/help/` và prompt vẫn nhắc Quỹ Sinh lời (đổi thì cassette eval hết khớp, phải ghi lại bằng Bedrock).
   - Đề xuất cũ "tối đa 4 Quỹ + nút Chia nhỏ hơn" chưa làm: cần đổi planner và ghi lại plan_cache, **tốn tiền, hỏi trước**.
2. **Nút giữa thanh dưới là Thanh toán (như hiện tại) hay Cần tiền gấp (như design.md)?**
3. **Lãi:** làm lãi hằng ngày thật (P2) hay chỉ hiện số ước tính từ mô phỏng?

## 6. Cách kiểm tra
- Đếm chữ và nút mỗi màn: chụp DOM bằng Chrome headless rồi đếm chữ, đếm `<button>` trong `<main>`:
  ```sh
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --window-size=500,1400 \
    --virtual-time-budget=8000 --dump-dom "http://localhost:5173/home?as=vanphong&session=<id>"
  ```
- Cần một phiên đã duyệt kế hoạch:
  - `POST /api/users/vanphong/plan`
  - rồi `POST .../plan/approve` với body `{"plan": <kết quả>}` và header `X-Demo-Session`.
- Ở khổ 390px, ảnh headless bị cắt mép phải; ở 500px thì bình thường. Cần thử lại trên máy thật.
- Test 5 giây với 3–5 người: "Tiền của bạn ổn không? Cần làm gì?".
- Test nhiệm vụ "tạo kế hoạch Quỹ": đo thời gian, mục tiêu dưới 60 giây.
