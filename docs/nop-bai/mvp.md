# MVP: Trải nghiệm cốt lõi của Momchi

> Phần 2 của bài nộp theo đề Fulbright × MoMo: phạm vi MVP, luồng trải nghiệm, sản phẩm để trải nghiệm, kế hoạch phát
> triển. Concept và các lựa chọn thiết kế: `docs/nop-bai/huong-giai-phap.md`.
> Bản mô phỏng, không phải sản phẩm chính thức của MoMo. Không có tiền thật; dữ liệu giao dịch của hồ sơ demo là dữ liệu tổng hợp.

## 1. Phạm vi MVP

### 1.1 Giả định cần kiểm chứng

MVP được dựng để trả lời một câu hỏi cốt lõi: **người dùng có dám trao cho một trợ lý AI quyền giữ quy tắc trên tiền của chính họ không?** Câu hỏi đó được tách thành bảy giả thuyết, với tiêu chí thành công xác định trước khi thử nghiệm (`docs/kich-ban-test.md`):

| # | Giả thuyết | Đo bằng | Thành công nếu |
|---|---|---|---|
| H1 | Người dùng tin kế hoạch Momchi đề xuất | % duyệt kế hoạch mà sửa tối đa 1 thẻ Quỹ | ≥ 60% |
| H2 | Trừ đúng Quỹ là giá trị người dùng muốn | % bật "Cho Momchi tự trừ đúng Quỹ" khi duyệt | ≥ 70% |
| H3 | Người dùng hiểu và tin việc ứng tạm từ Quỹ Nhà | % giải thích lại đúng **và** nói sẽ dùng | ≥ 60% |
| H4 | Momchi không làm mất cảm giác kiểm soát | Điểm "tôi nắm tiền của mình" (1–5) trước và sau; mức tự động chọn | Điểm sau ≥ trước ở đa số người |
| H5 | "Như mẹ" tạo cảm giác được chăm sóc, không bị quản lý | % chọn "được chăm sóc" | ≥ 60% |
| H6 | Thẻ "Kiểm trước, tin sau" hữu ích, không phiền | % chấm 4–5/5 | ≥ 60% |
| H7 | Người dùng sẽ bật Momchi nếu có trong MoMo | % chấm 4–5/5 | Ghi lại con số để định hướng (ý định luôn cao hơn hành vi thật) |

### 1.2 Trải nghiệm được chọn để kiểm chứng

MVP tập trung vào **một tháng tiền** của người trẻ dùng nhiều Quỹ, từ lúc lập kế hoạch tới lúc gặp sự cố:

1. **Lập kế hoạch** (H1, H2, H4): Momchi đọc 6 tháng lịch sử, đề xuất Quỹ và quy tắc, mô phỏng, người dùng duyệt.
2. **Thanh toán hằng ngày** (H2): trả GrabFood, GrabMart, quét QR; Momchi trừ đúng Quỹ.
3. **Cần tiền gấp** (H3): vỡ màn hình điện thoại 1,5 triệu, ứng nội bộ từ các Quỹ, tự hoàn khi tiền về.
4. **Chuyển tiền cho người lạ** (H6): thẻ "Kiểm trước, tin sau" trước khi tiền rời Quỹ.

Ba hồ sơ demo phủ ba nhịp thu nhập: Bình (sinh viên, tiền mẹ chuyển hằng tháng), An (nhân viên văn phòng, lương đều),
Chi (freelancer, thu nhập dồn cục).

### 1.3 Tính năng ưu tiên

| Ưu tiên | Tính năng | Lý do |
|---|---|---|
| **P0, lõi** | Momchi hiểu bạn · Kế hoạch Quỹ + 8 loại quy tắc · Mô phỏng · Duyệt kế hoạch | Kiểm H1, H4: không có kế hoạch được tin thì không có gì chạy |
| **P0, lõi** | Trừ đúng Quỹ + tiền sẵn trong ví (ví đệm) · Hỏi một lần, nhớ mãi | Kiểm H2; là chỉ số North Star |
| **P0, lõi** | Cần tiền gấp, ứng cứu 2 lớp | Kiểm H3; khác biệt lớn nhất so với chia hũ |
| **P0, an toàn** | Quyền của Momchi (3 mức, hạn mức, Tạm dừng) · Việc cần duyệt · Nhật ký + hoàn tác 24 giờ · Kiểm trước khi chuyển · Khóa tiết kiệm | Kiểm H4, H6; điều kiện để người dùng dám trao quyền |
| **P1** | Chat "Hỏi Momchi" · Nhịp chi và chu kỳ mua đồ dùng · Lịch tiền · Nhìn lại tháng · Ghi tiền mặt (ảnh hóa đơn) | Làm trải nghiệm trọn vẹn hơn, không phải giả thuyết chính |
| **P2, bản thử** | Nhà Mình (ba mẹ và con) | Nối sang Quỹ chung; khảo sát phụ huynh mới 13 phản hồi nên đo riêng |

### 1.4 Capability có sẵn của Quỹ và phần nhóm bổ sung

| Trong MVP | Capability Quỹ MoMo có sẵn (MVP mô phỏng lại) | Phần nhóm đề xuất bổ sung |
|---|---|---|
| Quỹ | Số dư riêng, tên, mục tiêu, Sinh lời, chuyển giữa các Quỹ | Bộ Quỹ do AI đề xuất kèm lý do; Sinh lời tự bật cho mọi Quỹ |
| Quy tắc | Lời nhắc góp định kỳ (người dùng tự làm) | 8 loại quy tắc tự chạy theo mức tự động người dùng chọn, chạy mỗi tối 21:00 |
| Thanh toán | Quỹ làm nguồn thanh toán; ví liên kết trừ từ ví | Trừ đúng Quỹ theo loại chi tiêu; tiền sẵn trong ví nạp lại từ đúng Quỹ; *đề xuất MoMo:* nạp tức thì trước khi ví bị trừ |
| Thiếu tiền | Rút tiền, chuyển giữa Quỹ, Quỹ nhóm, QR, link mời | Ứng nội bộ có lịch hoàn trả; Quỹ nhóm tạm nhờ gia đình; tin nhắn soạn sẵn có dòng nhắc chống giả mạo |
| Theo dõi | Thống kê thu chi, lịch sử, Action Center | Phân tích nhịp chi, chu kỳ mua; Việc cần duyệt; nhật ký và hoàn tác |
| An toàn | Khóa hoặc đóng Quỹ (khi việc chung kết thúc) | Khóa với Momchi; khóa tiết kiệm theo ngày hẹn (mở sớm chờ 24 giờ); Kiểm trước khi chuyển |

## 2. Luồng trải nghiệm (core journey)

Ảnh chụp từ bản đang chạy ngày 13/12/2026, khổ điện thoại, chế độ AI giả lập (phần code tính giống bản thật). Ảnh 1–7
và 9–10 là hồ sơ An (nhân viên văn phòng, lương đều), ảnh 8 là hồ sơ Bình (sinh viên). "Hôm nay" của hồ sơ demo là
2/11/2026.

```mermaid
flowchart LR
    I["1 · Momchi hiểu bạn"] --> P["2 · Kế hoạch Quỹ<br/>3 · Thử tháng trước"]
    P --> A(("Dùng kế hoạch này"))
    A --> H["4 · Tổng quan"]
    H --> T{"Thanh toán"}
    T -- "đúng loại chi" --> R["5–6 · Trừ đúng Quỹ<br/>hỏi một lần nếu mơ hồ"]
    T -- "người nhận lạ, số lớn" --> K["7 · Kiểm trước, tin sau"]
    T -- "không đủ tiền" --> G["8 · Cần tiền gấp"]
    H --> V["9 · Việc cần duyệt<br/>10 · Hỏi Momchi"]
```

**Lập kế hoạch: từ lịch sử tới một chạm duyệt**

| | |
|---|---|
| <img src="anh-mvp/01-momchi-hieu-ban.jpg" width="260" alt="Màn Momchi hiểu bạn"> | <img src="anh-mvp/02-ke-hoach-quy.jpg" width="260" alt="Màn Kế hoạch Quỹ"> |
| **1. Momchi hiểu bạn.** Code đọc 6 tháng lịch sử: thu nhập về đều ~15tr, đi chợ chủ nhật ~602k còn các ngày khác ~52k, Watsons ~1 tháng/lần ~513k, 6 khoản cố định 8tr (~53% thu nhập). Người dùng không phải nhập gì. | **2. Kế hoạch Quỹ.** 6 Quỹ, mỗi thẻ có quy tắc và nút Sửa; "Vì sao chia vậy?" trích số của chính người dùng; mọi Quỹ bật Sinh lời. Một nút chính "Dùng kế hoạch này", ngay dưới là cam kết "Momchi luôn hỏi bạn trước khi làm". |
| <img src="anh-mvp/03-thu-thang-truoc.jpg" width="260" alt="Màn Thử tháng trước"> | <img src="anh-mvp/04-tong-quan.jpg" width="260" alt="Màn Tổng quan sau khi duyệt"> |
| **3. Thử tháng trước.** Chạy kế hoạch trên 30 ngày vừa qua: tiền nhà luôn đủ trước hạn, để riêng được 838k vào Dự phòng, 2/30 ngày tiền căng. Đây là lúc người dùng thấy kế hoạch hợp với mình trước khi giao tiền. | **4. Tổng quan sau khi duyệt.** Tổng tiền trong các Quỹ, ví giữ sẵn 100k để trả qua ví liên kết, "An tâm đến ngày 5/11, lúc có tiền về". Bên dưới là các Quỹ, mỗi Quỹ ghi đủ đến ngày nào, rồi thẻ "Hôm nay Momchi đã lập 6 Quỹ…" có nút Xem lại. |

**Hằng ngày: trả tiền, Momchi trừ đúng Quỹ và gác cửa**

| | |
|---|---|
| <img src="anh-mvp/05-tru-dung-quy-grabfood.jpg" width="260" alt="Thanh toán GrabFood trừ Quỹ Ăn uống"> | <img src="anh-mvp/06-hoi-mot-lan-grabmart.jpg" width="260" alt="GrabMart hỏi tính vào Quỹ nào"> |
| **5. Trừ đúng Quỹ.** GrabFood 85k trả qua ví liên kết: tiền sẵn trong ví trả trước, Momchi nạp lại 85.000đ từ Quỹ Ăn uống. Việc B làm tay mỗi sáng nay tự chạy. | **6. Hỏi một lần, nhớ mãi.** GrabMart 156k lớn hơn tiền sẵn trong ví: Momchi nạp ngay 55.000đ từ Quỹ Ăn uống trước khi trừ (năng lực đề xuất MoMo bổ sung, đang mô phỏng). Cửa hàng mơ hồ nên Momchi hỏi tính vào Quỹ nào, kèm "Lần sau GrabMart cũng vậy". |
| <img src="anh-mvp/07-kiem-truoc-tin-sau.jpg" width="260" alt="Thẻ Kiểm trước, tin sau"> | <img src="anh-mvp/08-can-tien-gap.jpg" width="260" alt="Phương án Cần tiền gấp"> |
| **7. Kiểm trước, tin sau.** Chuyển 1,5tr cho Nguyễn Văn Hùng: Momchi nêu dấu hiệu (người nhận mới, khoản lớn bất thường) và ba câu tự kiểm. Nút chính là "Để mai chuyển", nhưng người dùng vẫn chuyển được: Momchi chỉ cảnh báo, không chặn. | **8. Cần tiền gấp (Bình).** Vỡ màn hình 1,5tr: Momchi gom đúng 1,5tr từ Dự phòng, Đồ dùng cá nhân, Vui chơi, rồi ứng tạm 419k từ Quỹ Nhà & Hóa đơn. Mỗi Quỹ có thanh cho thấy lấy bao nhiêu, còn bao nhiêu. Tiền ăn tới 2/11 có thể hụt khoảng 328k: Momchi báo trước một dòng, không gom thêm. Mẹ chuyển tiền 2/11 thì Momchi tự hoàn Quỹ Nhà trước 3/11, kịp hạn trọ 5/11. Tiền chỉ đi khi người dùng bấm "Gom về Ví MoMo". |

**Người dùng luôn là người quyết**

| | |
|---|---|
| <img src="anh-mvp/09-viec-can-duyet.jpg" width="260" alt="Màn Việc cần duyệt"> | <img src="anh-mvp/10-hoi-momchi.jpg" width="260" alt="Màn Hỏi Momchi"> |
| **9. Việc cần duyệt.** Momchi thấy đồ dùng ở Watsons sắp hết (7/11), Quỹ đã đủ 745k/513k, sale gần nhất 11/11. Mỗi đề xuất có làm gì, vì sao, nếu không làm thì sao; nút Duyệt / Sửa / Bỏ qua. Mức mặc định: Hỏi trước. | **10. Hỏi Momchi.** Nhắn "Ăn trưa 55k" là Momchi ghi khoản tiền mặt. Câu gợi ý sẵn được code trả lời ngay: "Tháng sau mình đi Đà Lạt 3 triệu" thành đề xuất Quỹ Đà Lạt chờ duyệt, tin "Zalo mượn tiền gấp" nhận lời nhắc chống lừa đảo. Câu tự do khác cần AI thật. |

## 3. Sản phẩm để trải nghiệm

### 3.1 Truy cập

| | |
|---|---|
| **Link** | <https://momchi.everus.pro> (dùng trên trình duyệt điện thoại hoặc máy tính, không cần cài đặt) |
| **Tài khoản demo** | `demo_an`, `demo_binh`, `demo_chi`, mật khẩu chung `momchi2026` |
| **Không cần đăng nhập** | Màn hình đầu có ba thẻ hồ sơ Bình / An / Chi |
| **Hướng dẫn một trang** | `docs/nop-bai/huong-dan-su-dung.pdf` |

- Mỗi trình duyệt có phiên riêng, nhiều người dùng chung một tài khoản demo không ghi đè nhau.
- "Hôm nay" của hồ sơ demo là **2/11/2026**. Nút **Đặt lại demo** (menu hồ sơ) bắt đầu lại từ đầu.
- **Tự tạo tài khoản:** trả lời vài câu về thu nhập, tiền trọ, chi tiêu. Momchi lập kế hoạch từ câu trả lời, chạy theo
  giờ Việt Nam thật, quy tắc tự chạy mỗi tối 21:00.
- **Nhà Mình:** đăng nhập → Quỹ → thẻ **Quỹ Nhà Mình** → thêm con để lấy mã mời. Con dùng tài khoản khác, bấm "Mình là
  con" rồi nhập mã.

**Thử trong một phút (`demo_an`):** Xem kế hoạch → Mô phỏng → Duyệt. Bấm **Thanh toán** → GrabFood 85k (trừ Quỹ Ăn
uống). Quét QR → Nguyễn Văn Hùng 1,5 triệu từ Quỹ Nhà & Hóa đơn → thẻ "Kiểm trước, tin sau" hiện ra.

| Tài khoản | Hồ sơ | Nên thử |
|---|---|---|
| `demo_an` | An, lương đều | Kế hoạch Quỹ, trừ đúng Quỹ, kiểm trước khi chuyển, chat |
| `demo_binh` | Bình, sinh viên | Cần tiền gấp: vỡ màn hình 1,5 triệu, ứng nội bộ, tự hoàn khi mẹ chuyển tiền |
| `demo_chi` | Chi, freelancer | Thu nhập không chắc chắn, giữ đủ tiền trọ khi khách trả chậm |

### 3.2 Phần hoạt động thật, phần mô phỏng

| Hoạt động thật | Mô phỏng |
|---|---|
| Phân tích giao dịch, nhịp chi, chu kỳ mua (code) | Quỹ, số dư, thanh toán, chuyển tiền: một sổ cái riêng, không nối với MoMo |
| AI đề xuất Quỹ và quy tắc, validator, kế hoạch dự phòng bằng code | Dữ liệu giao dịch 6 tháng của ba hồ sơ (tổng hợp) |
| Rule engine chạy quy tắc, mô phỏng 30 ngày, bảo toàn tiền | Quỹ nhóm và việc nhắn tin cho người khác |
| Trừ đúng Quỹ (từ khóa + AI + quy tắc người dùng dạy) | Năng lực "nạp tức thì trước khi ví liên kết bị trừ" |
| Ứng cứu 2 lớp, chat có tool, Việc cần duyệt, quyền, nhật ký, hoàn tác | Lịch sale (chỉ để tham khảo) |
| Lớp an toàn: Kiểm trước khi chuyển, khóa tiết kiệm, phát hiện tin lừa đảo trong chat | |
| Lịch chạy quy tắc mỗi tối cho tài khoản thật | |
| Ghi nhận hành vi và khảo sát trong app để đo H1–H7 (tự host, không dùng dịch vụ ngoài) | |

**AI chạy thế nào:** model mở tự host (không gọi API trả phí), chỉ nhận số liệu tóm tắt do code tính, không nhận danh
sách giao dịch thô. Mọi chỗ gọi AI đều có đường lui bằng code: AI lỗi hay chậm thì kế hoạch dùng bản do code lập, ứng
cứu dùng câu soạn sẵn, chat báo tạm gián đoạn.

**Kết quả đo AI (eval 9/12/2026, model tự host, `docs/eval/2026-12-09-momchi-local.md`):**

| Việc của AI | Kết quả |
|---|---|
| Chat "Hỏi Momchi" (54 tình huống: số liệu, khái niệm, hành động, ngoài phạm vi) | 47/54 đạt (87%); p95 10,7 giây mỗi lượt |
| Phân loại 150 mô tả giao dịch khó (VD `SPay*BUNCHAHN`) | Từ khóa nhận đúng 7%, thêm AI lên 77% |
| Lập kế hoạch Quỹ (12 lượt) | 9 lượt dùng kế hoạch AI đã lưu sẵn (plan cache); 3 lượt gọi model trực tiếp đều qua validator sau 1–2 lần thử, mất 37–78 giây; 0 lượt phải rơi về kế hoạch do code lập |

Logic tiền có 1.635 kiểm thử backend và 872 kiểm thử frontend (13/12/2026), gồm kiểm thử bảo toàn tiền cho mọi quy tắc.

### 3.3 Giới hạn của phiên bản

- **Không nối MoMo thật.** Số dư và Quỹ là sổ cái do app giữ. Tài khoản tự tạo phải tự ghi chi tiêu và thu nhập.
- **Dữ liệu chỉ có cửa hàng và số tiền**, không có từng món, nên chu kỳ mua đồ dùng được dự đoán theo cửa hàng.
- **AI lập kế hoạch chậm** trên model tự host: một lượt gọi trực tiếp mất khoảng 30–50 giây (trung vị 13–15/12 là 49 giây, khoảng 30 giây khi AI làm đúng ngay lần đầu), có lúc hơn một phút khi phải thử lại. Hồ sơ đã có kế hoạch
  trong plan cache thì hiện ngay; nếu AI không đạt hoặc quá thời gian, code lập kế hoạch thay.
- **Phân loại giao dịch lạ chưa chắc chắn:** khoản chưa rõ được hỏi một lần và nhớ, người dùng luôn đổi Quỹ được.
- **Nhà Mình là bản thử.** Logic tiền của Nhà Mình chạy ở frontend, backend kiểm sổ từng con và các lần ba mẹ chuyển
  tiền. Tiền tháng, tiền tuần tự nạp và khoản đầu khi tạo con chưa trừ Quỹ thật của ba mẹ. Chưa có đổi sao lấy tiền và
  chuyển flow khi con tròn 15 tuổi.
- **Chưa có bước xin đồng ý đọc lịch sử thanh toán**; bản thật cần có.
- **Năng lực máy chủ nhỏ:** phù hợp cho vài chục người thử cùng lúc, không phải tải thật.

## 4. Kế hoạch phát triển

### 4.1 User stories quan trọng

| # | Là… | Tôi muốn… | Để… | Trạng thái MVP |
|---|---|---|---|---|
| US1 | người trẻ dùng nhiều Quỹ | Momchi đề xuất bộ Quỹ và quy tắc từ lịch sử của tôi | không phải tự ngồi tính ngân sách | Có |
| US2 | người dùng | thấy kế hoạch chạy thử trên tháng trước trước khi duyệt | tin kế hoạch trước khi giao tiền | Có |
| US3 | người hay đặt Grab | mỗi lần thanh toán tự trừ đúng Quỹ | không phải rút tay về ví mỗi sáng như B | Có (ví liên kết qua tiền sẵn trong ví) |
| US4 | người vừa gặp sự cố | có kế hoạch gom tiền từ chính các Quỹ của mình trong vài giây | không phải vay | Có |
| US5 | người cẩn thận | chọn Momchi được tự làm việc gì, và hoàn tác được | vẫn là người quyết | Có |
| US6 | người sắp chuyển tiền | được nhắc khi khoản này bất thường so với kế hoạch | tránh bị lừa lúc vội | Có (chỉ cảnh báo) |
| US7 | người nhận lương ở ngân hàng | được gợi ý chuyển đúng số tiền các Quỹ cần vào ngày lương | không phải chuyển cả lương sang MoMo | Chưa |
| US8 | người có gói dùng thử | được nhắc trước khi gói tự gia hạn | không phải trả tay như B | Chưa |
| US9 | ba mẹ có con học xa | đặt tiền tháng tự chia vào các ngăn của con | con tự xoay mà mình vẫn yên tâm | Bản thử |

### 4.2 Backlog ưu tiên

| Ưu tiên | Hạng mục | Vì sao |
|---|---|---|
| 1 | Chạy test người dùng 5–8 người theo `docs/kich-ban-test.md`, đọc dữ liệu tracking H1–H7 | Có bằng chứng thật trước khi làm thêm |
| 2 | Rút gọn màn hình mô phỏng thành một câu kết luận dễ hiểu; rút ngắn tin nhắn soạn sẵn | Góp ý từ vòng dùng thử nội bộ |
| 3 | Giảm độ trễ lập kế hoạch trên model tự host; đo tỉ lệ qua validator trên nhiều lượt gọi trực tiếp hơn | Một lượt mất tới 78 giây; mới có 3 lượt gọi trực tiếp được đo |
| 4 | Bước xin đồng ý đọc lịch sử thanh toán | Điều kiện bắt buộc cho bản thật |
| 5 | Coi "tự chuyển từ ngân hàng sang MoMo" là thu nhập; gợi ý số tiền chuyển vào ngày lương | Giảm rủi ro lớn nhất: lương về ngân hàng (G6) |
| 6 | Nhắc trước khi gói dùng thử tự gia hạn | Lý do B còn trả tay |
| 7 | Nhà Mình: trừ Quỹ ba mẹ cho tiền tháng tự nạp; đổi sao lấy tiền; chuyển flow khi con tròn 15 | Đóng các chỗ còn hở về tiền |
| 8 | Lớp an toàn: thời gian chờ cho Quỹ không khóa, người giữ chìa khóa | Mở rộng sau khi có số liệu H6 |

### 4.3 Roadmap và phụ thuộc

```mermaid
flowchart LR
    P0["Giai đoạn 0 · MVP (đã xong)<br/>lõi cá nhân + lớp an toàn<br/>Nhà Mình bản thử"]
    G1{{"Cổng: H1, H2, H4 đạt"}}
    P1["Giai đoạn 1 · Thí điểm<br/>chủ Quỹ đa ngăn<br/>nối Quỹ MoMo thật"]
    G2{{"Cổng: North Star + giữ chân D30"}}
    P2["Giai đoạn 2 · Quỹ chung có quy tắc<br/>Nhà Mình thật, Quỹ cặp đôi,<br/>Phó quỹ theo quy tắc"]
    P3["Giai đoạn 3 · Phân khúc mới<br/>tài xế, tiểu thương:<br/>tách vốn và tiền sống"]
    P0 --> G1 --> P1 --> G2 --> P2 --> P3
```

| Giai đoạn | Phạm vi | Phụ thuộc chính |
|---|---|---|
| **0 · MVP** (đã xong) | Phân tích, kế hoạch, 8 loại quy tắc, mô phỏng, trừ đúng Quỹ + tiền sẵn trong ví, ứng cứu 2 lớp, chat, lớp an toàn, quyền + nhật ký + hoàn tác; Nhà Mình bản thử | (không) |
| **1 · Thí điểm 3 tháng** với chủ Quỹ đa ngăn | Nối Quỹ MoMo thật; nạp tức thì trước khi ví liên kết bị trừ; nhắc gói dùng thử; gợi ý ngày lương; xin đồng ý dữ liệu | Kết quả test người dùng (H1, H2, H4); API Quỹ và dữ liệu cửa hàng của MoMo; thay đổi phía MoMo cho nạp tức thì |
| **2 · Quỹ chung có quy tắc** | Nhà Mình chạy trên Quỹ thật, con dùng thiết bị riêng; quy tắc cho Quỹ cặp đôi; Phó quỹ có hạn mức theo quy tắc | Rule engine đã ổn định ở giai đoạn 1; khảo sát phụ huynh mở rộng từ 13 phản hồi, tách được nhóm con dưới 15 tuổi |
| **3 · Phân khúc mới** | Người thu nhập theo ngày (tài xế, tiểu thương): làm mượt thu nhập, tách vốn kinh doanh và tiền sống | Cùng lõi quy tắc và nhịp chi; dữ liệu thu nhập theo ngày |

**Vì sao thứ tự này:** lõi cá nhân phải được tin trước (giai đoạn 0–1), vì Quỹ chung và phân khúc mới đều dùng lại cùng
rule engine và cùng lớp quyền. Nối Quỹ thật đứng trước Nhà Mình thật vì tiền của trẻ em cần mức an toàn cao nhất, chỉ
nên chạy khi lõi đã được kiểm trên người lớn.

**Chỉ số khi triển khai:** North Star là **% chi tiêu qua MoMo được trừ đúng Quỹ mà người dùng không phải sửa**. Chỉ số
phụ: % chủ Quỹ đa ngăn duyệt kế hoạch; số ngày một Quỹ chi tiêu về 0; % khoản ứng hoàn đúng hạn; % Việc cần duyệt được đồng ý /
sửa / bỏ qua; tỉ lệ hoàn tác và Tạm dừng; số dư trung bình trong Quỹ; số lần thanh toán qua MoMo mỗi người mỗi tháng;
giữ chân D30, D90.
