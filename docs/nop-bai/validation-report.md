# Validation report: Momchi đã kiểm chứng được gì

> Phần 3 của bài nộp theo đề Fulbright × MoMo. Concept: `docs/nop-bai/huong-giai-phap.md`. MVP: `docs/nop-bai/mvp.md`.
> Tài liệu gốc cho từng con số nằm ở `docs/nop-bai/phu-luc.md`.
> Bản mô phỏng, không phải sản phẩm chính thức của MoMo. Không có tiền thật.

**Tóm tắt.**
- Về vấn đề, bằng chứng tương đối rõ: 13 buổi phỏng vấn người trẻ và 13 phụ huynh trả lời khảo sát. 9/13 người được phỏng vấn kể đã lố hoặc hụt tiền cuối tháng. 8/13 thấy nhập tay, chia tay là gánh nặng, và nhiều người đã bỏ dở cách ghi chép đang dùng.
- Về giải pháp, mới có tín hiệu sớm, chưa đủ để kết luận.
  - Bản beta công khai chạy 6 ngày (10–15/12/2026, số liệu chốt lúc 10:52 ngày 15/12), có 66 trình duyệt mở app, trong đó có cả thành viên nhóm.
  - 22 trình duyệt duyệt kế hoạch. 12/14 người mở "Cần tiền gấp" đã xác nhận gom tiền.
  - H1 đạt sơ bộ: 9/9 lượt duyệt kiểm được bằng dữ liệu bấm nút đều sửa tối đa 1 thẻ. H2 chưa đo được vì màn duyệt chưa có lựa chọn bật hay tắt.
  - 7 người trả lời khảo sát cuối: điểm kiểm soát trung bình 4,3/5, 6/7 chọn "được chăm sóc", 1 chọn "bị quản lý". Mẫu còn nhỏ, chưa đủ để kết luận.
- Buổi test có người dẫn với 5–8 người theo `docs/kich-ban-test.md` **chưa có kết quả ghi lại**. Vì vậy H3 (giải thích lại đúng), H4 (so sánh trước và sau) và H6 (chấm điểm) chưa đo đúng như thiết kế.
- **Quyết định:** đi tiếp, có điều chỉnh. Lõi "lập kế hoạch rồi trừ đúng Quỹ" và luồng ứng cứu được giữ. Hai việc làm trước tiên: chạy buổi test có người dẫn, và thêm lựa chọn bật hay tắt tự trừ đúng Quỹ lúc duyệt để đo được H2. Bộ đếm H1 đã sửa ngày 15/12.

---

## 1. Thiết kế thử nghiệm

### 1.1 Câu hỏi cốt lõi và giả thuyết

Câu hỏi cốt lõi: **người dùng có dám trao cho một trợ lý AI quyền giữ quy tắc trên tiền của chính họ không?**

Bảy giả thuyết và ngưỡng thành công được viết vào `docs/kich-ban-test.md`, đưa vào repo ngày 29/11/2026. Đó là trước khi bản beta mở (10/12) và trước khi có số liệu nào. Tài liệu ghi rõ quy tắc: "không sửa tiêu chí sau khi thấy kết quả". Báo cáo này giữ nguyên các ngưỡng đó.

| # | Giả thuyết | Đo bằng | Thành công nếu | Giả định trong báo cáo |
|---|---|---|---|---|
| H1 | Người dùng tin kế hoạch Momchi đề xuất | % lượt duyệt kế hoạch mà sửa tối đa 1 thẻ Quỹ | ≥ 60% | G1 |
| H2 | Trừ đúng Quỹ là giá trị người dùng muốn | % bật "Cho Momchi tự trừ đúng Quỹ" khi duyệt | ≥ 70% | G2 |
| H3 | Người dùng hiểu và tin việc ứng tạm từ Quỹ Nhà | % giải thích lại đúng **và** nói sẽ dùng | ≥ 60% | G4 |
| H4 | Momchi không làm mất cảm giác kiểm soát | Điểm "Tôi kiểm soát tiền của mình" (1–5) trước và sau | Điểm sau ≥ trước ở đa số người | G3 |
| H5 | "Như mẹ" tạo cảm giác được chăm sóc, không bị quản lý | % chọn "được chăm sóc" | ≥ 60% | G5 |
| H6 | Thẻ "Kiểm trước, tin sau" hữu ích, không phiền | % chấm 4–5/5 | ≥ 60% | (lớp an toàn) |
| H7 | Người dùng sẽ bật Momchi nếu có trong MoMo | % chấm 4–5/5 | Chỉ ghi lại con số. Ý định luôn cao hơn hành vi thật | G8 |

### 1.2 Bốn vòng kiểm chứng

| Vòng | Kiểm gì | Đối tượng, số lượng | Phương pháp | Thời gian | Trạng thái |
|---|---|---|---|---|---|
| **0. Khám phá vấn đề** | Người trẻ quản lý tiền thế nào, vì sao bỏ cách đang dùng; ba mẹ cần gì | 13 người trẻ (sinh viên, người mới đi làm); 13 phụ huynh | Phỏng vấn bán cấu trúc qua gọi video hoặc gặp mặt, ghi âm, gỡ băng, mã hóa theo chủ đề; khảo sát Google Form 16 câu | Phỏng vấn 07–09/12; khảo sát 10–13/12 | Đã hoàn thành |
| **1. Kiểm logic, chưa có người dùng** | Quy tắc tiền có chạy đúng, có bảo toàn tiền; AI có trả lời đúng, có bịa số | 10 hồ sơ mô phỏng; 150 mô tả giao dịch khó; 54 câu chat mẫu | Mô phỏng 30 ngày bằng code; eval AI tự động với model local | 03/12 và 09/12 | Đã hoàn thành |
| **2. Beta công khai, không có người dẫn** | Người dùng có đi hết luồng, dừng ở đâu, AI có kịp và đúng không | Ai có link momchi.everus.pro (chia sẻ trong nhóm bạn bè, lớp học); 66 trình duyệt | Tracking sự kiện trong app, khảo sát cuối 4 câu, nút góp ý | 10–15/12 | Đã hoàn thành (số liệu ở mục 2) |
| **3. Test có người dẫn** | H1–H7 đúng như thiết kế, nhất là H3, H4, H6 cần hỏi trực tiếp | 5–8 người, 18–30 tuổi, dùng MoMo vài lần mỗi tuần, ưu tiên người đang có từ 2 Quỹ | Kịch bản 30 phút, 4 nhiệm vụ, một người dẫn và một người ghi | Chưa chạy | **Chưa có kết quả** |

Vòng 2 không có trong kế hoạch ban đầu. Nhóm bổ sung vòng này để ưu tiên thu tín hiệu sớm trên diện rộng trước khi tổ chức vòng test có người dẫn. Bộ sự kiện tracking (`docs/tracking-plan.md`) được thiết kế để đo H1, H2, H3, H6 từ hành vi, và H4, H5, H7 qua khảo sát cuối trong app. Đổi lại, vòng 2 không đo được những gì cần hỏi trực tiếp, như "giải thích lại giúp mình Momchi vừa làm gì".

### 1.3 Nhiệm vụ

Vòng 3 và khung đo của vòng 2 dùng cùng bốn nhiệm vụ, trải qua một tháng tiền:

| Nhiệm vụ | Người dùng làm | Đo |
|---|---|---|
| 1. Lập kế hoạch | Chọn hồ sơ gần mình (hoặc tạo tài khoản, nhập thu nhập), xem Momchi phân tích, duyệt kế hoạch | H1 (số thẻ sửa), H2 (mức tự động), H4 |
| 2. Thanh toán | Trả GrabFood, GrabMart, quét QR | H2 (có hiểu vì sao bị trừ Quỹ đó không) |
| 3. Cần tiền gấp | Bình vỡ màn hình điện thoại, sửa hết 1,5 triệu, bấm "Cần tiền gấp" | H3 |
| 4. Chuyển tiền cho người lạ | Chuyển cho một tài khoản lạ có dấu hiệu lừa đảo | H6 |

Sau bốn nhiệm vụ là khảo sát: chấm điểm kiểm soát (H4), chọn "được chăm sóc" hay "bị quản lý" (H5), chấm ý định bật (H7).

### 1.4 Đo trong app như thế nào

| Giả thuyết | Sự kiện tracking | Cách tính |
|---|---|---|
| H1 | Kế hoạch đề xuất (`/plan`) và kế hoạch đã duyệt (`/plan/approve`), từ 14/12 thêm từng lần bấm nút | Đếm theo thẻ Quỹ. Một thẻ tính là "sửa" khi bị thêm, xóa, đổi tên, mục tiêu, danh mục, số tiền mỗi tháng hoặc quy tắc trên thẻ. Trước 15/12 sự kiện chưa ghi quy tắc, nên bộ đếm cũ bỏ sót lượt sửa quy tắc (mục 2.3) |
| H2 | Mức tự động lúc duyệt | `payment_routing = auto_notify` và không tạm dừng. Màn duyệt hiện chưa có lựa chọn này: app luôn gửi "bật" (mục 2.3) |
| H3 | Mở và xác nhận "Cần tiền gấp" | Số người xác nhận / số người mở |
| H6 | Thẻ cảnh báo chuyển tiền hiện ra | Người dùng vẫn chuyển hay quay lại trong 10 phút |
| H4, H5, H7 | Khảo sát cuối trong app | Hiện sau khi người dùng đi qua lõi sản phẩm |

Tracking không ghi tên hay số điện thoại. Mỗi trình duyệt có một mã ngẫu nhiên. Script tính số liệu: `scripts/tracking_report.py`.

---

## 2. Kết quả thực tế

### 2.1 Bao nhiêu người, đếm thế nào

- **Đơn vị đếm là trình duyệt, không phải người.** Một người mở trên hai thiết bị sẽ bị đếm hai lần. Thành viên nhóm cũng nằm trong số này và không tách ra được, vì tracking không lưu danh tính.
- 66 trình duyệt: 36 tạo tài khoản thật, 9 dùng thử bằng hồ sơ demo, 21 chưa chọn gì.
- Theo ngày: 10/12 có 12 trình duyệt, 11/12 có 7, 12/12 có 29, 13/12 có 15, 14/12 có 30, 15/12 (tới 10:52) có 7. 18/66 (27%) quay lại vào một ngày khác.
- Tổng cộng 10.216 sự kiện.

### 2.2 Phễu

| Bước | Số trình duyệt | Tỉ lệ trên 66 |
|---|---|---|
| Mở app | 66 | 100% |
| Có kế hoạch | 37 | 56% |
| Duyệt kế hoạch | 22 | 33% |
| Hỏi Momchi (chat) | 15 | 23% |
| Mở "Cần tiền gấp" | 14 | 21% |
| Thanh toán thử | 9 | 14% |
| Kiểm trước khi chuyển | 5 | 8% |

Phễu rơi mạnh ở hai chỗ:
1. **Từ mở app tới có kế hoạch (56%).** Màn hình dừng lâu nhất là `/start` (trung vị 80 giây), rồi `/signup` (21 giây). Phần lớn người rời đi chưa từng bấm tạo kế hoạch: 21 trình duyệt mở app rồi không làm gì ở màn đầu (đa số ở lại khoảng 10 giây), vài người bỏ dở lúc đăng ký hoặc điền thông tin ở `/start` (80 giây ở đây là thời gian điền, không phải chờ AI). Thời gian chờ AI (trung vị 56 giây, mục 2.4) không phải chỗ rơi chính: 24/26 trình duyệt đã chờ AI vẫn ở lại đến khi có kế hoạch, và tỉ lệ duyệt giữa người phải chờ (16/26) và người có kế hoạch ngay (6/10) gần như nhau. Kiểm lại bằng log ngày 15/12.
2. **Từ có kế hoạch tới duyệt (22/37).** Không biết chắc vì sao, vì vòng 2 không hỏi được người dùng. Hai khả năng: người xem thử không có ý định đi tiếp, hoặc kế hoạch không thuyết phục. Vòng 3 cần hỏi đúng câu này.

Các bước sau duyệt (thanh toán, chuyển tiền) có rất ít người đi tới, nên con số ở đó chỉ mang tính minh họa.

### 2.3 Kết quả theo giả thuyết

| # | Ngưỡng | Đo được | Đánh giá |
|---|---|---|---|
| H1 | ≥ 60% sửa ≤ 1 thẻ | Bộ đếm cũ: 31/31 lượt duyệt (22 trình duyệt) không sửa thẻ nào. Kiểm bằng dữ liệu bấm nút (có từ tối 14/12): 9/9 lượt duyệt của 7 trình duyệt sửa ≤ 1 thẻ (8 lượt không sửa, 1 lượt sửa quy tắc của đúng 1 thẻ) | **Đạt sơ bộ.** Dữ liệu bấm nút cho thấy bộ đếm cũ bỏ sót lượt sửa quy tắc (lượt sửa ở trên bị đếm là 0), nhưng kết quả vẫn qua ngưỡng. Mẫu nhỏ, có thể lẫn thành viên nhóm, và 22 lượt duyệt trước 14/12 không kiểm được. Bộ đếm đã sửa và deploy ngày 15/12; vòng 3 xác nhận và hỏi trực tiếp người dùng có đọc kế hoạch không |
| H2 | ≥ 70% bật tự trừ đúng Quỹ | 31/31 | **Chưa đo được.** Nút "Dùng kế hoạch này" luôn gửi "tự trừ và báo" (`oneTapApproval`), màn duyệt không có lựa chọn bật hay tắt. Con số này chỉ là mức mặc định, không đo "chủ động muốn". Cần thêm lựa chọn lúc duyệt, hoặc đo tỉ lệ người tắt và bấm "Đổi Quỹ" sau khi duyệt |
| H3 | ≥ 60% giải thích đúng và sẽ dùng | 12/14 người mở "Cần tiền gấp" đã xác nhận gom tiền (29 lượt mở, 14 lượt xác nhận) | **Tín hiệu tốt, chưa đo đúng tiêu chí.** Xác nhận là hành vi, nhưng chưa ai được hỏi để giải thích lại "ứng tạm, tự hoàn, tiền trọ vẫn đủ" |
| H4 | Điểm sau ≥ trước | 7 người trả lời: 3 người chấm 5, 3 người chấm 4, 1 người chấm 3 (trung bình 4,3) | **Tín hiệu tốt, chưa đo đúng tiêu chí.** Không có điểm trước, n = 7 |
| H5 | ≥ 60% "được chăm sóc" | 6/7, 1 người chọn "bị quản lý" | **Tín hiệu tốt, mẫu nhỏ** (n = 7) |
| H6 | ≥ 60% chấm 4–5/5 | Thẻ cảnh báo hiện 4 lần, 3 lần vẫn chuyển | **Chưa đủ dữ liệu.** Vẫn chuyển không có nghĩa thẻ vô ích, vì kịch bản demo không có hậu quả thật |
| H7 | Ghi lại | 6/7 chấm 4–5/5 (người còn lại chấm 2) | Ghi lại, n = 7 |

Khảo sát cuối hiện cho 14 người, 7 người trả lời (50%). Câu trả lời thứ 7 (sáng 15/12) là tín hiệu trái chiều: kiểm soát 3/5, "bị quản lý", ý định bật 2/5. Với 7 câu trả lời, H4, H5, H7 mới là tín hiệu, chưa dùng để kết luận được.

### 2.4 AI và hiệu năng (model local tự host)

| Việc | Số lượt | Kết quả |
|---|---|---|
| Trò chuyện | 73 | Trung vị 3,3 giây |
| Lời giải thích khi cần tiền gấp | 31 | Trung vị 5,3 giây |
| Câu hỏi gợi ý trong chat | — | Code trả lời ngay, không phải chờ AI |
| Kế hoạch đến tay người dùng | 106 | Không request nào lỗi với người dùng: khi kế hoạch AI chưa qua kiểm tra, code dựng thay một kế hoạch hợp lệ |

- Lập kế hoạch đầy đủ bằng AI mất khoảng một phút, vì model chạy trên phần cứng tự host của nhóm (trung vị cả beta 56 giây). Cuối beta nhanh hơn: 13–15/12 trung vị 49 giây (17 lượt), khoảng 30 giây khi AI làm đúng ngay lần đầu (7 lượt); 10–12/12 là 57 giây và 39 giây. Nhóm đã thêm thanh tiến trình và sẽ cho người dùng thấy ngay kế hoạch dựng bằng code (mục 4.2).
- Eval offline ngày 09/12 (`docs/eval/2026-12-09-momchi-local.md`):
  - Lập kế hoạch: cả 3 lượt gọi model trực tiếp đều qua kiểm tra sau 1–2 lần thử, 0 lượt phải rơi về bản dựng bằng code.
  - Chat đạt 47/54 câu mẫu (87%); các câu hỏi về con số đạt 8/8.
  - Phân loại 150 mô tả giao dịch khó: dùng từ khóa đúng 7%, thêm AI đúng 77%.
- Câu hỏi lừa đảo do code chặn trước khi tới AI, nên luôn trả đúng câu soạn sẵn.

### 2.5 Góp ý và nội dung trò chuyện

Có 7 lượt góp ý (trong đó lượt a nêu 3 ý riêng biệt, tách thành a1–a3) và 53 tin nhắn chat. Nội dung chat không công bố vì là dữ liệu người dùng. Dưới đây chỉ tóm tắt.

| Góp ý | Điểm |
|---|---|
| (a1) Gõ chữ vào ô nhập tiền mà không có báo lỗi | 5/5 |
| (a2) Câu hỏi gợi ý trong chat không nên phải chờ AI nghĩ | 5/5 |
| (a3) Đổi đường link thì mất dữ liệu đang nhập | 5/5 |
| (b) Thu nhập không đều nên cho nhập khoảng "từ bao nhiêu đến bao nhiêu" | 4/5 |
| (c) Hình nền khó nhìn, dễ rối | không chấm |
| (d) "Phần gom tiền rất ổn" | 5/5 |
| (e) Lời cảm ơn | 5/5 |
| (f) Nhiều tính năng, các tính năng đều hoạt động tốt; chưa hài lòng với câu trả lời của AI | 4/5 |
| (g) Không ghi nội dung | 3/5 |

Trong khảo sát cuối, một người ghi lý do chưa bật: "nhiều tính năng quá, hơi ngộp, nếu có hướng dẫn làm quen thì oke hơn".

Những gì thấy được trong chat:
- **Người dùng dùng chat cho việc thật:** đặt mục tiêu đi Đà Lạt, ghi khoản tiền mặt, hỏi vì sao Quỹ Dự phòng còn ít, nhờ hoàn tác. Có một người hỏi thử một tin nhắn Zalo mượn tiền gấp.
- **Có yêu cầu Momchi chưa làm được:** "chuyển toàn bộ quỹ di chuyển vào ăn uống" chỉ nhận được câu "chưa làm được".
- **Thu nhập nhập vào không khớp mức chi:** ở vài tài khoản thật, Quỹ có số dư 0đ và mức chi lớn hơn thu nhập đã nhập. Lý do có thể là người dùng nhập thu nhập thấp cho nhanh, hoặc thật sự đang chi quá thu.

### 2.6 Vòng 0 và vòng 1: bằng chứng cho nhu cầu và bài toán

| Phát hiện | Số liệu | Nguồn |
|---|---|---|
| Không có gì giữ quy tắc chi tiêu | 9/13 kể đã lố hoặc hụt cuối tháng | Phỏng vấn |
| Tự làm tay thì bỏ | 8/13 thấy nhập tay, chia tay là gánh nặng. 3/13 đang ghi bằng MISA, Excel hoặc Sheets và đều kể tốn công. 2 người đã bỏ | Phỏng vấn |
| Lương thường về ngân hàng | Khoảng 8/13 người, MoMo chỉ là kênh trả | Phỏng vấn |
| Ba mẹ không biết con còn bao nhiêu tiền | 8/13 không biết số dư của con. 8/13 từng biết muộn khi con hết tiền | Khảo sát phụ huynh |
| Ba mẹ không muốn bị làm phiền | 11/13 muốn tối đa 3 thông báo mỗi tuần. 8/13 muốn xem theo nhóm chi tiêu, chỉ 2 muốn xem từng giao dịch | Khảo sát phụ huynh |
| Quy tắc tiền chạy đúng | Bảo toàn tiền ở mọi kịch bản kiểm thử (1.635 kiểm thử backend đạt). Mô phỏng 30 ngày cho 10 hồ sơ chạy hết | `backend/tests/`, `docs/eval/2026-12-03-ho-so-mo-phong.json` |
| Ví vẫn có ngày âm trong mô phỏng | Số ngày ví âm trong 30 ngày, ở 10 hồ sơ: 2 đến 28 ngày (trung vị khoảng 13). Đây là những ngày Momchi sẽ gợi ý "Cần tiền gấp" | `docs/eval/2026-12-03-ho-so-mo-phong.json` |

Dòng cuối cho thấy kế hoạch mặc định chưa đủ để giữ ví không âm với các hồ sơ chi sát thu nhập. Đó là lý do luồng ứng cứu là một phần của lõi, không phải tính năng phụ. Đây cũng là chỗ cần chỉnh khi có dữ liệu thật.

### 2.7 Giới hạn

1. **Mẫu nhỏ và thiên lệch.** Người được phỏng vấn, người trả lời khảo sát và người dùng beta chủ yếu là bạn bè, người quen của nhóm. Không ai trong 13 người được phỏng vấn thuộc nhóm thí điểm chính (chủ từ 2 Quỹ cá nhân trở lên). Kết quả không đại diện cho người dùng MoMo nói chung.
2. **Beta không tách được thành viên nhóm.** Nhóm đã dùng app để kiểm thử trong cùng những ngày đó. Số lượt duyệt và số lượt chat có thể bị đẩy lên bởi lượt dùng nội bộ.
3. **Không có tiền thật.** Người dùng ra quyết định trên số dư giả. Những hành vi như dám ứng tạm tiền trọ, hay vẫn chuyển cho người lạ, có thể khác khi tiền là thật.
4. **H1 và H2 đang đo chưa sạch** (mục 2.3).
5. **Thời gian ngắn.** 5 ngày không đủ để đo việc dùng lặp lại hằng tháng. Đó mới là giá trị thật của quy tắc.
6. **Phân biệt rõ đã đo và kỳ vọng.** Mọi con số trong mục 2 là số đã đo. Các mức tác động trong `report.vi.md` mục 5 (số dư Quỹ, tỉ lệ quay lại) là kỳ vọng chưa đo.

---

## 3. Cải tiến sau thử nghiệm

Thay đổi chia làm hai đợt: trước beta (từ phỏng vấn) và trong beta (từ tracking và góp ý). Mỗi dòng có bằng chứng trong git.

| Phát hiện | Thay đổi | Trước → sau | Bằng chứng |
|---|---|---|---|
| Phỏng vấn: chia hũ "mệt", tính năng "nhiều quá" (P01, P02) | Gộp ba màn hình khởi đầu thành một; Tổng quan chỉ trả lời "Mình ổn không?" | Phải đọc khoảng 1.640 chữ và đi qua 68 nút mới tới nút Duyệt → 472 chữ, 12 nút. Tổng quan 624 chữ, 60 nút → 251 chữ, 12 nút | `plan.md` mục "Kết quả đợt 1" (08/12) |
| Phỏng vấn: chia hũ "mệt", muốn thật nhanh gọn (P01); kế hoạch đề xuất tới 6 Quỹ | Gộp Quỹ Sinh lời vào Quỹ Dự phòng bằng code cho mọi kế hoạch mới | Hồ sơ Bình 6 Quỹ → 5 Quỹ | `backend/app/planner/merge_saving.py` |
| Dữ liệu chi tiêu: người dùng chi theo đợt (đi chợ cuối tuần), không đều theo ngày, nên tối nào ví cũng còn tiền thừa "giả" | Cất tiền thừa trong ví vào cuối tháng thay vì mỗi tối | Cất mỗi ngày → mặc định cuối tháng; người dùng vẫn đổi được | `backend/app/planner/sweep_period.py` |
| Góp ý (a1): gõ chữ vào ô tiền không báo lỗi | Có dòng nhắc nhỏ khi gõ ký tự không phải số | Không phản hồi → có câu nhắc | commit `f8e4ceb` (12/12), `useMoneyInput` |
| Góp ý (a2): câu gợi ý phải chờ AI | Câu hỏi gợi ý được code trả lời ngay, không gọi AI | Chờ 3–27 giây → trả lời tức thì | `backend/app/agent/suggested.py` |
| Góp ý (a3): đổi link mất dữ liệu | Lưu nháp phần đang nhập | Mất khi đổi link → giữ lại | `startDraft` trong commit `f8e4ceb` |
| Góp ý (b): thu nhập không đều | Cho nhập khoảng thu nhập (thấp nhất, cao nhất) | Một con số → khoảng | `income_min/income_max`, `backend/tests/test_income_range.py` |
| Tracking: chờ kế hoạch khoảng một phút (sau kiểm lại: 24/26 người chờ vẫn ở lại) | Thanh tiến trình cho biết Momchi đang làm bước nào | Màn hình trắng chờ → các bước hiện dần | `PlanProgress`, commit `f8e4ceb` |
| Chat: người dùng bảo "tăng quỹ ăn uống thêm 300k" thì bị từ chối hoặc hỏi lại | Không nói nguồn thì Momchi tự lấy từ ví, rồi tới Quỹ Dự phòng. Thêm việc ghi khoản dự định chi vào Lịch tiền | Từ chối → soạn đề xuất ngay | `backend/app/agent/prompt.py`, `tools.py` (commit `f8e4ceb`) |
| Góp ý (c): hình nền khó nhìn | Chưa sửa | — | Đưa vào backlog |
| Góp ý (f) và khảo sát cuối: nhiều tính năng, hơi ngộp | Chưa sửa | — | Đưa vào backlog: hướng dẫn làm quen ở lần mở đầu |

Các thay đổi trong beta mới lên bản deploy từ tối 12/12, nên 3 ngày tracking sau đó (13–15/12) chưa đủ để so trước và sau trên cùng chỉ số. Việc này để cho vòng sau.

---

## 4. Đánh giá và quyết định tiếp theo

### 4.1 Đã biết gì, chưa biết gì

| Mức | Nội dung |
|---|---|
| **Có bằng chứng** | Người trẻ khó giữ quy tắc chi tiêu và bỏ việc ghi chép tay (phỏng vấn). Ba mẹ muốn biết con có ổn không mà không phải xem từng món (khảo sát). Quy tắc tiền chạy đúng và bảo toàn tiền (test, mô phỏng). Khi AI lỗi, code luôn đưa được kế hoạch về cho người dùng (beta) |
| **Tín hiệu sớm, cần xác nhận** | Người dùng chịu dùng "Cần tiền gấp" (12/14) và khen phần gom tiền trong góp ý. 6/7 người trả lời khảo sát thấy "được chăm sóc", điểm kiểm soát trung bình 4,3/5. Người dùng dùng chat cho việc tiền thật. Người duyệt kế hoạch sửa tối đa 1 thẻ (H1 đạt sơ bộ, 9/9 lượt kiểm được) |
| **Chưa biết** | H1 trên mẫu lớn hơn, và người duyệt có đọc kế hoạch hay chỉ bấm cho qua. Có chủ động muốn tự trừ đúng Quỹ không (H2). Có mất cảm giác làm chủ không (H4). Thẻ cảnh báo chuyển tiền có ích không (H6). Người đang có từ 2 Quỹ có phản ứng giống nhóm đã thử không |
| **Có vấn đề cần sửa** | Chờ kế hoạch đầu tiên còn lâu (trung vị 49 giây cuối beta trên model tự host). Người mới thấy nhiều tính năng, cần hướng dẫn làm quen. Kế hoạch mặc định vẫn để ví âm nhiều ngày với hồ sơ chi sát thu |

### 4.2 Quyết định

**Đi tiếp với lõi hiện tại, điều chỉnh bốn điểm:**

1. **Giữ** lõi lập kế hoạch rồi trừ đúng Quỹ, và luồng "Cần tiền gấp". Chưa có bằng chứng nào bác bỏ hai phần này, và các phát hiện về nhu cầu người dùng đều ủng hộ.
2. **Sửa màn đầu và rút ngắn thời gian tới kế hoạch đầu tiên:** chỗ rơi chính là màn đầu (21 trình duyệt không bấm gì), nên màn đầu cần nói rõ Momchi làm gì và có một nút bắt đầu rõ ràng. Thời gian chờ AI không làm người dùng bỏ đi nhiều (24/26 vẫn ở lại) nhưng vẫn chậm: cho thấy ngay kế hoạch dựng bằng code (nhanh, luôn qua kiểm tra), để AI tinh chỉnh sau.
3. **Sửa cách đo H1, H2 trước vòng sau:**
   - H1: đã xong ngày 15/12. Sự kiện giờ ghi cả quy tắc, bộ đếm tính theo thẻ Quỹ (gồm sửa quy tắc).
   - H2: thêm lựa chọn bật hay tắt tự trừ đúng Quỹ ở màn duyệt (hiện nút duyệt luôn gửi "bật"), và đo tỉ lệ tắt, bấm "Đổi Quỹ" sau khi duyệt.
4. **Chưa làm chiến dịch "như mẹ"** khi H5 mới có 7 câu trả lời. Thông điệp chính giữ ở "Bạn đặt luật chơi, Momchi giữ luật giúp bạn".

### 4.3 Việc kiểm chứng tiếp theo

| Việc | Để trả lời | Khi nào |
|---|---|---|
| Chạy vòng 3 với 5–8 người theo `docs/kich-ban-test.md`, ít nhất 3 người đang có từ 2 Quỹ cá nhân | H3, H4, H6 đúng như thiết kế; vì sao người dùng dừng giữa lúc có kế hoạch và lúc duyệt | Giai đoạn kế tiếp (trước khi chốt phạm vi thí điểm với MoMo) |
| Hoàn thiện bảng ghi P1–P5 trong kịch bản test, ghi rõ số người | Có dữ liệu định tính và định lượng đầy đủ cho vòng đánh giá tiếp theo | Cùng vòng 3 |
| Chạy lại beta sau khi thêm lựa chọn H2 và rút ngắn thời gian chờ; so phễu trước và sau | Cải tiến ở mục 3 có làm tăng tỉ lệ có kế hoạch và tỉ lệ duyệt không | 1–2 tuần sau vòng 3 |
| Phỏng vấn 3–5 phụ huynh (hiện chỉ có khảo sát) | Ba mẹ có chấp nhận để con chọn mức chia sẻ không (điểm đồng ý trung bình mới 3,15/5) | Trước Giai đoạn 2 |

### 4.4 Chỉ số và tracking khi triển khai thật

Khi thí điểm với chủ nhiều Quỹ (`report.vi.md` mục 6.1), đo so với nhóm đối chứng cùng đặc điểm:

| Nhóm | Chỉ số | Đã có tracking? |
|---|---|---|
| North Star | Tỉ lệ (%) chi tiêu qua MoMo được trừ đúng Quỹ mà người dùng không phải sửa (kèm số giao dịch/người/tháng) | Có sự kiện thanh toán; cần thêm "Đổi Quỹ" |
| Kích hoạt | Mở → có kế hoạch → duyệt → thanh toán đầu tiên trừ đúng Quỹ → quay lại sau 7 ngày | Có (phễu mục 2.2), trừ mốc 7 ngày |
| Tin tưởng | Tỉ lệ sửa ≤ 1 thẻ (H1), tỉ lệ chủ động bật tự trừ (H2), tỉ lệ hoàn tác | Có; H1 đã sửa (15/12), H2 cần thêm lựa chọn lúc duyệt |
| Làm chủ | Điểm "tôi làm chủ tiền của mình" trước và sau (H4); mức tự động chọn | Khảo sát trong app; cần thêm điểm trước |
| An toàn | Tỉ lệ dừng lại sau thẻ cảnh báo chuyển tiền | Có |
| Chất lượng AI | Tỉ lệ kế hoạch AI qua kiểm tra, độ trễ p95, tỉ lệ rơi về code | Có |
| Giá trị cho MoMo | Số dư Quỹ, số giao dịch MoMo, tỉ lệ quay lại sau 7 và 90 ngày | Cần dữ liệu MoMo, chưa đo được |

**Đã đo:** mọi số ở mục 2. **Kỳ vọng, chưa đo:** tác động lên số dư Quỹ, giao dịch và tỉ lệ giữ chân của MoMo. Không có con số tác động nào trong bài nộp được trình bày như đã đo.
