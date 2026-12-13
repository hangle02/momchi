# Kịch bản test người dùng Momchi (30 phút / người)

> Dùng để có số liệu thật cho slide 9 ("Chúng mình đã kiểm chứng gì") và kiểm chứng các giả định trong README
> (mục 2 "Nghịch lý của nhóm ra mắt", mục 7 "Quy mô", mục 10 "Đo lường").
> **Quy tắc vàng:** viết giả thuyết và tiêu chí thành công TRƯỚC khi test (bảng dưới); không sửa tiêu chí sau khi thấy kết quả.

## 1. Tuyển người

- **Số người:** 5–8 người (đủ để thấy vấn đề lớn; chưa đủ để kết luận thống kê, slide phải ghi rõ số người).
- **Tiêu chí bắt buộc:** 18–30 tuổi, dùng MoMo để chi tiêu ít nhất vài lần mỗi tuần.
- **Ưu tiên:** đang dùng **từ 2 Quỹ trở lên** cho việc riêng (nhóm ra mắt). Cố gắng có ít nhất 3 người như vậy.
- **Trộn nhịp thu nhập:** có người được gia đình chuyển tiền, có người đi làm lương đều, có người làm tự do.
- **Câu hỏi sàng lọc:** "Bạn đang có mấy Quỹ MoMo dùng cho việc riêng?" · "Thu nhập chính của bạn về MoMo hay về ngân hàng?"
- Ghi lại cho mỗi người: mã (P1, P2…), số Quỹ đang dùng, nhịp thu nhập, thu nhập về đâu. **Không ghi tên thật vào bảng kết quả.**

## 2. Chuẩn bị

- App chạy ở link deploy (hoặc local), mỗi người một phiên riêng: `?session=p1`, `?session=p2`…
- Người tham gia chọn **hồ sơ demo gần mình nhất** (Bình / An / Chi) và đóng vai người đó.
- Một người dẫn, một người ghi. Xin phép ghi âm. Nói trước: "Không có câu trả lời đúng sai, mình đang test sản phẩm, không test bạn."
- In sẵn bảng ghi ở mục 6.

## 3. Giả thuyết và tiêu chí thành công (viết trước khi test)

| # | Giả thuyết | Đo bằng | Thành công nếu |
|---|---|---|---|
| H1 | Người dùng tin kế hoạch Momchi đề xuất | % người duyệt kế hoạch mà sửa tối đa 1 thẻ Quỹ | ≥ 60% |
| H2 | Trừ đúng Quỹ là giá trị người dùng muốn | % người bật "Cho Momchi tự trừ đúng Quỹ" ở bước duyệt | ≥ 70% |
| H3 | Người dùng hiểu và tin việc ứng từ Quỹ Nhà | % người giải thích lại đúng "ứng tạm, tự hoàn, tiền trọ vẫn đủ" **và** nói sẽ dùng | ≥ 60% |
| H4 | Momchi không làm mất cảm giác kiểm soát (nghịch lý nhóm ra mắt) | Điểm "Tôi kiểm soát tiền của mình" (1–5) sau không thấp hơn trước; mức tự động người dùng chọn | Điểm sau ≥ trước ở đa số người |
| H5 | "Như mẹ" tạo cảm giác được chăm sóc, không bị quản lý | % người chọn "được chăm sóc" | ≥ 60% |
| H6 | Chốt chặn chuyển tiền hữu ích, không phiền | % người nói thẻ "Kiểm trước, tin sau" hữu ích (4–5/5) | ≥ 60% |
| H7 | Người dùng sẽ bật Momchi nếu có trong MoMo (tỉ lệ kích hoạt) | % người chấm 4–5/5 câu "Nếu có trong MoMo, mình sẽ bật" | Ghi lại con số; so với giả định 10% ở mục Quy mô |

H7 không phải tỉ lệ kích hoạt thật, vì người nói "sẽ bật" luôn nhiều hơn người bật thật. Dùng để thấy hướng, ghi rõ giới hạn này.

## 4. Kịch bản (30 phút)

**0–3 phút · Mở đầu và câu hỏi trước**
- "Hiện bạn quản lý tiền tiêu hằng ngày thế nào? Có dùng Quỹ không, dùng ra sao?"
- "Có việc gì bạn đang làm tay mà thấy mất công?" (nghe xem có giống B không: rút tiền mỗi sáng, ghi nợ, tự trả gói đăng ký)
- Chấm điểm **trước**: "Tôi cảm thấy mình kiểm soát được tiền của mình" (1–5).

**3–10 phút · Nhiệm vụ 1: lập kế hoạch** (H1, H2, H4)
- "Chọn hồ sơ giống bạn nhất, xem Momchi hiểu bạn thế nào, rồi đi tới khi duyệt xong kế hoạch."
- Không gợi ý. Ghi lại: thẻ nào sửa, thẻ nào xóa, có mở "Vì sao?" không, mức tự động chọn gì, có bật tự trừ đúng Quỹ không.
- Hỏi sau: "Màn nào làm bạn tin (hoặc không tin) kế hoạch này?" · "Vì sao bạn chọn mức tự động đó?"
- Hỏi thêm (kiểm tra việc gộp Sinh lời vào Dự phòng): "Tiền thừa trong ví cuối tháng của bạn đi đâu? Phần vượt mức dự phòng bạn
  có rút ra được không?" Ghi lại người dùng có tìm Quỹ Sinh lời riêng không.

**10–15 phút · Nhiệm vụ 2: thanh toán** (H2)
- "Ở Tổng quan, thử thanh toán GrabFood, rồi GrabMart."
- Ghi lại: có hiểu vì sao bị trừ Quỹ đó không; với GrabMart có chọn Quỹ và tick "Lần sau cũng vậy" không.
- Hỏi: "Ví đệm là gì, theo bạn?" (kiểm tra có hiểu không)

**15–22 phút · Nhiệm vụ 3: cần tiền gấp** (H3)
- Hồ sơ Bình: "Điện thoại bạn vừa vỡ màn hình, sửa hết 1,5tr. Bấm Cần tiền gấp, dùng tình huống mẫu."
- Hỏi: "Bạn giải thích lại giúp mình Momchi vừa làm gì với Quỹ Nhà?" (ghi nguyên văn) · "Bạn có dám dùng cách này với tiền trọ thật không? Vì sao?"

**22–26 phút · Nhiệm vụ 4: chuyển tiền cho người lạ** (H6)
- Hồ sơ An: "Ở Thử thanh toán, chuyển 1,5tr cho Nguyễn Văn Hùng, lấy từ Quỹ Nhà."
- Hỏi: "Thẻ này giúp hay làm phiền bạn?" (1–5) · "Lúc đang vội bạn có đọc nó không?"

**26–30 phút · Câu hỏi sau** (H4, H5, H7 và quy mô)
- Chấm điểm **sau**: "Tôi cảm thấy mình kiểm soát được tiền của mình" (1–5).
- "Nghe 'Chi tiêu thông minh như mẹ', bạn thấy **được chăm sóc** hay **bị quản lý**?" Bạn thích Momchi xưng "Momchi – bạn" hay "mẹ – con"?
- "Nếu Momchi có trong MoMo, bạn sẽ bật không?" (1–5) · "Điều gì khiến bạn KHÔNG bật?"
- "Lương hoặc thu nhập chính của bạn về đâu? Nếu Momchi gợi ý chuyển đúng số tiền các Quỹ cần vào ngày lương, bạn có làm không?"
- "Nếu chỉ giữ một tính năng, bạn giữ cái nào?"

## 5. Cách tính chỉ số cho slide 9

| Ô trên slide 9 | Cách tính |
|---|---|
| `[__] người tham gia` | Số người đã làm xong ít nhất nhiệm vụ 1 |
| `[__]% chấp nhận kế hoạch không sửa` | Số người sửa tối đa 1 thẻ ÷ số người làm nhiệm vụ 1 (ghi rõ "tối đa 1 thẻ") |
| `[__]% hiểu và tin việc ứng từ Quỹ Nhà` | Số người giải thích lại đúng **và** nói sẽ dùng ÷ số người làm nhiệm vụ 3 |
| `[_]→[_] /5 "Tôi kiểm soát tiền của mình"` | Trung bình điểm trước → trung bình điểm sau |
| Câu nói thật | Chọn 1 câu ngắn, đúng nguyên văn, ghi mã người (P3), không ghi tên |

**Ghi kèm trên slide:** số người, cách tuyển, và "kết quả định tính, chưa đủ để kết luận thống kê".

## 6. Bảng ghi (mỗi người một dòng)

| Mã | Số Quỹ | Nhịp thu nhập | Thu nhập về | Kiểm soát trước | Thẻ sửa | Mức tự động | Bật trừ đúng Quỹ | Hiểu ví đệm | Giải thích ứng Quỹ Nhà đúng | Dám dùng | Chốt chặn (1–5) | Kiểm soát sau | Chăm sóc / Quản lý | Sẽ bật (1–5) | Giữ tính năng nào | Câu nói đáng nhớ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | | | | | | | | | | | | | | | | |
| P2 | | | | | | | | | | | | | | | | |
| P3 | | | | | | | | | | | | | | | | |
| P4 | | | | | | | | | | | | | | | | |
| P5 | | | | | | | | | | | | | | | | |

## 7. Sau khi test

1. Điền slide 9 theo mục 5. Không đủ số liệu thì bỏ khối kết quả, giữ phần điểm yếu, **không dùng số giả**.
2. Ghi 1–2 thay đổi đã làm từ kết quả test (trước và sau). Đề case chấm cả phần "cải tiến sau thử nghiệm".
3. Cập nhật giả định ở README mục 7 nếu H7 khác xa 10%, hoặc nếu nhiều người có thu nhập về ngân hàng.
4. Nếu H5 cho thấy "như mẹ" bị hiểu là quản lý: đổi câu phụ trên bìa sang "Bạn đặt luật chơi, Momchi giữ luật giúp bạn" làm thông điệp chính.
