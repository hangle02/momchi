# Quỹ MoMo theo cách của bạn: hướng phát triển Quỹ cho việc riêng

**Đề xuất sản phẩm** · Tháng 12/2026 · Trợ lý AI trong Quỹ: **Momchi**

---

## Tóm tắt

**Câu hỏi của đề:** Quỹ cần mang lại điều gì để trở thành một phần trong cách người dùng chăm lo cho những điều quan trọng của mình và của nhau?

**Người dùng đã đi trước sản phẩm.** Quỹ được xây cho tiền chung, nhưng ngày càng nhiều người tự "thuê" Quỹ để tách tiền riêng: tỉ lệ chủ Quỹ một người dùng từ hai Quỹ trở lên tăng từ 19,6% (1/2025) lên 26,2% (9/2026), khoảng 103.000 người. 13 buổi phỏng vấn cho thấy hai điều. Thứ nhất, **mỗi người lo tiền một kiểu**: 13 người kể ra tám cách chia tiền khác nhau (40/60, chia lương làm hai, 500k mỗi tuần…), còn người dùng B trong case tự rút đúng 280.000đ mỗi ngày. Thứ hai, **cách nào cũng phải tự giữ bằng tay**, nên phần lớn vẫn lố hoặc hụt tuần cuối tháng ("hấp hối"). Một người nói: *"Quỹ giống chỗ để cất, chưa limit được chi tiêu."*

**Hướng đi đề xuất: Quỹ chăm lo tiền theo nhu cầu của từng người.** Quỹ chuyển từ một chỗ cất tiền giống nhau cho mọi người sang một bộ Quỹ **hiểu từng người** và **tự lo** cho họ:

- **Hiểu từng người (cá nhân hóa):** Quỹ đọc nhịp thu chi thật (tiền về khi nào, hóa đơn cố định, thói quen chi), rồi đề xuất bộ Quỹ và quy tắc riêng. Sinh viên, người đi làm lương tháng và người làm tự do thu nhập không đều nhận ba kế hoạch khác nhau.
- **Tự lo suốt tháng (chăm lo):** chia tiền khi tiền về, trừ đúng Quỹ khi thanh toán, cất tiền thừa cuối tháng, báo trước "An tâm đến ngày …", và gom đủ bằng một nút khi cần tiền gấp.
- **Người dùng luôn là chủ:** không đồng nào đi khi người dùng chưa gật đầu; mặc định hỏi trước, hoàn tác trong 24 giờ.

AI là thành phần lõi: trợ lý **Momchi** trong Quỹ đọc lịch sử để lập kế hoạch riêng cho từng người, nhận ra merchant để trừ đúng Quỹ, và trò chuyện bằng số của chính người dùng. Mọi con số do code tính và bảo toàn tổng tiền; AI chỉ đề xuất và giải thích.

**Vì sao người dùng chọn Quỹ thay vì cách đang dùng?** Các lựa chọn hiện nay đưa cho mọi người **cùng một khuôn rồi chờ họ tự làm**: app ghi chép chia tiền trên giấy và bắt nhập tay, hũ ngân hàng chia theo tỉ lệ cố định và không biết người dùng đang trả cho ai, Moni nhìn lại tiền đã đi. Quỹ là nơi duy nhất ghép được **tiền thật tách theo mục đích**, **có mặt ngay lúc thanh toán** (kể cả đơn qua ví liên kết như Grab, Shopee) và **kế hoạch riêng theo nhịp tiền của từng người**.

**Mở rộng từ nền tảng Quỹ chung: chăm lo cho mình và cho nhau.** Hướng đi giữ nguyên mọi giá trị của Quỹ nhóm (cùng góp, minh bạch, phân quyền Chủ quỹ – Phó quỹ) và đưa cùng một lõi chăm lo trở lại việc chung: Quỹ nhóm tạm thời khi cần gia đình hỗ trợ lúc gặp sự cố, và **Nhà Mình** cho ba mẹ và con, mỗi con một kiểu theo độ tuổi, theo hướng đồng hành thay vì kiểm soát.

**Với MoMo**, khi Quỹ trở thành nơi người dùng muốn giữ và dùng tiền cho ưu tiên hằng ngày, tiền ở lại trong Quỹ lâu hơn, nhiều thanh toán đi qua MoMo hơn (vì đó là cách để kế hoạch tự cập nhật), Quỹ nhóm và Nhà Mình kéo thêm người dùng mới. Hướng đi miễn phí cho người dùng và chạy trên năng lực Quỹ hiện có. Chúng tôi đề xuất **thí điểm ba tháng có nhóm đối chứng** với nhóm sẵn sàng nhất: chủ từ hai Quỹ đã thanh toán hằng ngày qua MoMo.

| Yêu cầu của đề (Product proposal)            | Nội dung chính                                                                                                                                       | Mục  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Người dùng và cơ hội ưu tiên                 | Người đã có cách chia tiền riêng nhưng không giữ được; JTBD; lựa chọn thay thế; căn cứ chọn cơ hội; kỹ năng để dành bắt đầu từ nhỏ (khảo sát phụ huynh) | 1, 2 |
| Value prop và định vị                         | Quỹ chăm lo theo nhu cầu từng người; vì sao chọn Quỹ; mở rộng từ nền tảng Quỹ chung                                                                  | 3    |
| Hướng giải pháp                               | Concept và feature set (tách năng lực Quỹ đã có với phần đề xuất thêm); phương án đã cân nhắc; giả định và trade-off                                  | 4    |
| Giá trị cho MoMo và cách tiếp cận thị trường  | Cơ chế tạo giá trị, tính khả thi, lợi thế cạnh tranh; nhóm ra mắt, thông điệp, điểm tiếp cận, kích hoạt                                               | 5    |
| Bổ sung: thí điểm, lộ trình, rủi ro           | Chỉ số, giả thuyết cần kiểm, các giai đoạn, rủi ro chính                                                                                              | 6, 7 |

---

## 1. Bối cảnh: Quỹ đang được dùng khác với thiết kế ban đầu

Quỹ MoMo được xây cho **tiền nhóm**: góp tiền nhà, tiền đi chơi, quỹ cặp đôi, quỹ gia đình. Hơn nửa triệu Quỹ nhiều người hoạt động mỗi tháng, tăng gần 78% so với đầu năm 2025. Song song đó, người dùng đã đi trước sản phẩm và dùng nhiều Quỹ cho **tiền của riêng mình**.

| Tín hiệu (số liệu case Quỹ MoMo)                                 | 1/2025 | 9/2026                                  |
| --------------------------------------------------------------------- | ------ | --------------------------------------- |
| Người dùng Quỹ một người có từ 2 Quỹ trở lên trong tháng | 19,6%  | **26,2%**                         |
| Người dùng Quỹ một người có từ 3 Quỹ trở lên trong tháng | 5,6%   | **10,7%**                         |
| Số người có ít nhất hai Quỹ                                    | —     | **~103.000**                      |
| Cặp Quỹ phổ biến nhất                                            | —     | **Chi tiêu + Mục tiêu** (~42%) |

*Lưu ý: theo đề bài, số liệu case Quỹ MoMo đã được điều chỉnh và chỉ mang tính tham khảo cho bối cảnh bài toán.*

Người dùng coi Quỹ như những phong bì có nhãn để mục đích này không lấn sang mục đích khác. Nhưng phong bì giống nhau cho mọi người và không tự giữ quy tắc. Người dùng B trong case, một sinh viên có sáu Quỹ, cho thấy cả hai điều. B có một cách lo tiền rất riêng: mỗi sáng rút đúng 280.000đ từ Quỹ chi tiêu ra ví, mỗi tối chuyển phần dư sang Quỹ sinh lời, ghi khoản bạn nợ và ngân sách ngày trong Apple Notes, và cố ý trả Netflix bằng tay để không quên hủy gói dùng thử. Và B phải tự làm tất cả bằng tay, không phải vì thích, mà vì Quỹ chưa hiểu cách của B và đó là cách duy nhất để vẫn là người quyết định.

**Câu hỏi sản phẩm** vì vậy không phải là "làm sao để người dùng tạo thêm Quỹ", mà là **làm sao để Quỹ hiểu cách lo tiền của từng người và tự lo theo đúng cách đó, mà người dùng vẫn giữ quyền quyết định.**

---

## 2. Người dùng và cơ hội ưu tiên

### 2.1 Phương pháp

| Nguồn                 | Phạm vi                                                                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phỏng vấn sâu       | 13 người, 07–09/12/2026, khoảng 3 giờ ghi âm; chủ yếu sinh viên và người mới đi làm                                                                                                                |
| Khảo sát phụ huynh  | 13 phản hồi (10–13/12/2026), 16 câu: cách cho tiền, mức hiểu chi tiêu của con, cách muốn được báo, mức chia sẻ, thông báo, lì xì, khó khăn khi dạy con để dành                                                                                                          |
| Nghiên cứu thứ cấp | Khảo sát UOB 2025, Sun Life 2026, Trinh & Pham 2025 (mẫu thuận tiện); Decision Lab, Mibrand 2026, Khảo sát mức sống dân cư 2024; trang sản phẩm của các đối thủ; nghiên cứu về giáo dục tài chính cho trẻ (Bucciol & Veronesi 2014, Whitebread & Bingham 2013) |
| Số liệu case         | Số liệu Quỹ MoMo 9/2026 do đề bài cung cấp                                                                                                                                                                 |
| Dữ liệu mô phỏng   | 10 hồ sơ thu nhập 5,1–30 triệu đồng chạy qua bản mẫu Momchi                                                                                                                                             |

Mẫu phỏng vấn nhỏ và câu hỏi không giống hệt nhau giữa các buổi. Vì vậy các con số dạng "x/13" trong đề xuất này là số người **có nhắc tới** một ý, không phải tỉ lệ khảo sát. Chúng tôi dùng phỏng vấn để hiểu hành vi và động cơ, và dùng số liệu case để ước lượng quy mô.

### 2.2 Phát hiện chính

| # | Phát hiện                                                                     | Mức độ                                                                                       | Biểu hiện                                                                                                                  |
| - | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1 | Tiền chính nằm ở ngân hàng; MoMo là kênh thanh toán và săn ưu đãi | ~8/13                                                                                           | Một người trả qua 4–5 kênh và thấy thống kê từng ví "gần như không có ý nghĩa"                             |
| 2 | Không biết tiền đã đi đâu; lố hoặc hụt cuối tháng                  | ~9/13                                                                                           | Một người nghĩ mình tiêu 11 triệu, sao kê ra 18–19 triệu; tuần cuối tháng được gọi là "hấp hối"          |
| 3 | Có quy tắc trong đầu nhưng không có gì giữ                             | 8 quy tắc khác nhau                                                                           | 40/60; chia lương làm hai; 500k/tuần nhưng để chung một chỗ                                                         |
| 4 | Ngại thao tác tay; công cụ ghi chép đều bị bỏ dở                      | ~8/13                                                                                           | "Quên nhập một lần là lệch"; chia hũ "mệt"                                                                           |
| 5 | Muốn tự động, nhưng phải được hỏi trước                             | Nhiều người                                                                                  | "Nó phải hỏi tao có đồng ý không"                                                                                    |
| 6 | Không biết hết tính năng đã có; giao diện quá tải                    | ~8/13                                                                                           | Không biết một người có thể tạo nhiều Quỹ cho riêng mình; giao diện MoMo nhiều mục phụ (một người dùng ví "như một nồi cám") |
| 7 | Tiền nằm nhiều nơi thì phải gom tay, nên người ta quay về một chỗ   | 3 người kể chi tiết                                                                         | Từ 7–8 ví về 1–2; trả 525k khi MoMo có 500k và ngân hàng có 30k                                                   |
| 8 | Quỹ nhóm được dùng nhiều; khó ở quyền chi và theo dõi               | 4 đang dùng Quỹ nhóm MoMo, 7/13 đang hoặc từng quản lý quỹ chung (kể cả ngoài app) | "Không track được ai mua cái gì"; quên đóng, đóng thiếu                                                          |
| 9 | Lãi và ưu đãi kéo người dùng mạnh hơn tính năng quản lý          | 3 người                                                                                       | Rời một sản phẩm tích lũy khi lãi giảm; thích ý "rút một ngăn, các ngăn khác vẫn sinh lời"                 |

Có một nhóm khoảng 4/13 người chi ít, đều, tự nhớ được, và cho rằng tiết kiệm "là do ý thức". Nhóm này không có nhu cầu rõ và nằm ngoài phạm vi ra mắt.

Nghiên cứu thứ cấp củng cố cùng hướng: 77,3% người dùng app tài chính dùng chủ yếu để theo dõi, 52,4% lo thói quen chi tiêu không cải thiện, và 42,9% lo về bảo mật (Trinh & Pham 2025; khảo sát thuận tiện 255 người trẻ, nhưng các tỉ lệ này chỉ tính trên khoảng 21–22 người trả lời phần xu hướng, nên chỉ là tín hiệu). Theo dõi đã có nhiều sản phẩm làm; **bước từ thông tin sang hành động trên tiền thật** thì chưa.

**Quy mô và tín hiệu thị trường quản lý tài chính cá nhân (PFM) tại Việt Nam** cho thấy đây là nhu cầu đại chúng đang tăng tốc, không phải một ngách nhỏ:

| Nhóm sản phẩm | Tín hiệu thị trường (nguồn công khai) | Gợi mở cho Momchi |
|---|---|---|
| **App ghi chép kỳ cựu** *(Sổ Thu Chi MISA, Money Lover)* | Sổ Thu Chi MISA hơn 2,5 triệu lượt tải; Money Lover được 18,2% đáp viên đang dùng (Mibrand 5/2026) | Nhu cầu theo dõi thu chi đã ở quy mô hàng triệu, nhưng rào cản chung vẫn là bỏ app vì nhập tay |
| **QLCT ngay trong MoMo** *(Quản lý chi tiêu / Moni)* | >3 triệu người dùng/tháng (trên nền >30 triệu người dùng MoMo) | Hàng triệu người dùng MoMo đã quen xem chi tiêu, chỉ còn thiếu bước giữ quy tắc trên tiền thật |
| **PFM tích hợp trong app ngân hàng** *(Techcombank, MB Bank)* | Techcombank–Personetics: >4 triệu khách nhận >52 triệu lời khuyên AI; MB BeeRich: 23,5% đáp viên đang dùng (5/2026) | Ngân hàng đang đầu tư mạnh vào AI tư vấn + hũ tiền để giữ dòng tiền — xác nhận tầm quan trọng chiến lược của bài toán |
| **Làn sóng app mới** *(Rolly, Monii)* | **Rolly** (chat AI ghi chi tiêu): từng là app tài chính được tải nhiều nhất trên App Store Việt Nam (11/2024), hiện 4,8★ với khoảng 13.000 lượt xếp hạng; **Monii** (lịch tiền + hạn mức chi an toàn mỗi ngày, iOS): 4,9★ với 288 lượt xếp hạng, hạng 73 Tài chính miễn phí (12/2026). App Store không công khai lượt tải | Người trẻ cực chuộng công cụ gọn, riêng tư, giảm nhập tay bằng AI và cho thấy rõ mỗi ngày còn tiêu được bao nhiêu — nhưng app độc lập vẫn kẹt ở nhập tay và chia tiền trên giấy |

### 2.3 Phân khúc

Chúng tôi phân khúc theo **cách người dùng đối xử với tiền và với Quỹ**, không theo tuổi hay nghề nghiệp.

| Phân khúc | Đặc điểm | Thiếu gì | Ưu tiên |
|---|---|---|---|
| **A. Chủ ≥2 Quỹ cá nhân, chi tiêu hằng ngày qua MoMo** | Đã tách tiền thành nhiều Quỹ (phổ biến nhất là Chi tiêu + Mục tiêu); thanh toán hằng ngày bằng MoMo; có quy tắc nhưng không giữ được | Người giữ quy tắc và gom tiền giữa các Quỹ | **Thí điểm (3 tháng)** |
| **B. Người đang dùng 1 Quỹ hoặc Quản lý chi tiêu / Moni trên MoMo** | Đã có lịch sử chi tiêu và thói quen xem báo cáo trên MoMo nhưng chưa tạo nhiều Quỹ; tiền vẫn chung một ví nên xem báo cáo xong vẫn lố | Kế hoạch gợi ý sẵn từ lịch sử để chuyển từ "xem lại" sang "giữ mức trên tiền thật" | **Mở rộng đợt 1** *(trong MoMo, CAC ≈ 0)* |
| **C. Người dùng Quỹ nhóm MoMo** | Quen Quỹ qua tiền nhà, đi chơi, gia đình (>500.000 Quỹ nhóm hoạt động); tiền riêng vẫn để chung trong ví | Một chỗ và một quy tắc cho tiền riêng nối từ Quỹ chung | **Mở rộng đợt 1–2** *(lan truyền tự nhiên)* |
| **D. Người đang ghi chép ở app khác hoặc bảng tính** *(MISA, Money Lover, Excel, Sheets, Notes)* | Đã có nhu cầu và kỷ luật rõ (3/13 người phỏng vấn đang ghi chép bằng MISA, Excel hoặc Google Sheets và đều kể nhập tay tốn công; 2 người khác đã bỏ); tiền chỉ chia trên giấy; MoMo là ví phổ biến nhất (61% đáp viên đang dùng, Decision Lab Q4/2024) | Cách tách tiền thật và tự trừ đúng Quỹ mà không phải nhập tay | **Mở rộng đợt 2** *(nhóm nhu cầu cao)* |
| **E. Người giữ tiền chính hoặc dùng hũ ở ngân hàng** *(Timo, Techcombank, Cake, VPBank NEO)* | Lương về ngân hàng, dùng nhiều kênh trả; hũ ngân hàng có lãi nhưng không đọc được merchant ví liên kết và không gom một nút khi thiếu | Chính sách Sinh lời đủ hấp dẫn trên Quỹ + gợi ý chuyển đúng phần tiền tiêu hằng ngày vào ngày lương | **Mở rộng đợt 3** *(khi có Sinh lời cạnh tranh)* |

Trong mỗi phân khúc, nhu cầu còn khác nhau theo **nhịp thu nhập**: tiền gia đình chuyển đều kèm việc làm thêm thất thường, lương cố định, hoặc thu nhập tự do không đều. Đây là lý do Quỹ phải cá nhân hóa thay vì đưa một khuôn chung: cùng là "để dành", người lương tháng cần chia ngay ngày lương, còn người làm tự do cần giữ đệm cho tháng ít việc. Với thu nhập không chắc chắn, Quỹ không coi khoản tiền chưa về là tiền đã có.

### 2.4 Việc người dùng cần làm (JTBD)

| Khi…                                   | Tôi muốn…                                                                     | Để…                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| tiền về (lương, gia đình chuyển) | tiền tự chia theo quy tắc tôi đã có                                       | không phải nhớ và chuyển tay mỗi lần             |
| thanh toán                             | khoản đó trừ đúng ngăn, và được nhắc nếu ngăn sắp cạn            | biết thật sự còn bao nhiêu cho ăn uống, đi lại |
| cần tiền gấp                         | biết ngay lấy từ đâu mà không đụng tiền nhà, rồi trả lại một lần | khỏi mở từng nơi chuyển từng khoản               |
| cuối tháng                            | thấy tháng này so với tháng trước và vì sao lệch                       | điều chỉnh được tháng sau                        |
| góp tiền chung                        | tiền riêng của tôi cũng có chỗ và có quy tắc                           | tiền chung và tiền riêng không lẫn vào nhau      |
| trong mọi trường hợp                | không đồng nào đi khi tôi chưa đồng ý                                  | không lo AI tiêu tiền thay tôi                      |

**JTBD cốt lõi:** *Khi tiền về, khi trả tiền và khi bất ngờ thiếu tiền, tôi muốn tiền của mình tự đi theo đúng cách tôi đã định, để tôi yên tâm sống tới lần có tiền sau mà không phải tự tính, tự chuyển, và không đồng nào đi khi tôi chưa đồng ý.*

**Kết quả khiến người dùng chọn Quỹ:** biết chắc mình ổn tới ngày nào ("An tâm đến ngày …"), trả tiền xong là đúng ngăn, thiếu tiền thì một nút là đủ, và kế hoạch đúng với cách sống của mình chứ không phải một mẫu chung.

**Vấn đề trọng tâm:** mỗi người có một quy tắc chia tiền riêng trong đầu, nhưng không có gì hiểu quy tắc đó và giữ nó trên tiền thật; việc gom tiền giữa các ngăn đang làm hoàn toàn bằng tay. Đây cũng là nghịch lý của phân khúc A: những người chia tiền ra nhiều nơi nhất lại là những người thấy phiền nhất. Nhiều Quỹ chỉ bền khi Quỹ **hiểu người dùng và lo thay phần việc tay**.

### 2.5 Các lựa chọn thay thế hiện nay

| Cách người dùng đang làm               | Điểm mạnh                                               | Hạn chế                                                        |
| -------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| Để chung một chỗ (ví hoặc ngân hàng) | Đơn giản                                                | Quy tắc chỉ nằm trong đầu, không giữ được              |
| App ghi chép và lịch tiền (MISA, Money Lover, MoneyOi, Rolly, Monii) | Phân loại, lịch chi tiêu, hạn mức ngày, chat AI | Chia tiền trên giấy; vẫn phải nhập tay/nhắn tay; không tự trừ tiền thật |
| MoMo Quản lý chi tiêu và Moni            | Tự phân loại bằng AI, ngân sách, cảnh báo          | Tiền vẫn chung một ví; không chia, không trừ đúng ngăn |
| Hũ và quỹ ngân hàng (Timo, Techcombank Quỹ cá nhân, VPBank NEO) | Tách tiền thật, có lãi; một số chi thẳng từ hũ bằng QR hoặc chuyển khoản | Người dùng tự chọn hũ khi trả, không tự trừ đúng hũ theo merchant; không thấy chi tiết khi trả qua ví; không gom khi thiếu |
| Quỹ MoMo hiện nay                          | Tách tiền thật, làm nguồn thanh toán, có Quỹ nhóm | Chia, gom, cất đều làm tay                                   |
| Nhiều ví, nhiều app                       | Tận dụng ưu đãi                                       | Phải gom tay; người dùng bỏ dần về một chỗ              |

### 2.6 Căn cứ lựa chọn cơ hội

Ba nguồn dữ liệu độc lập cùng chỉ về một cơ hội:

1. **Số liệu case** cho thấy hành vi đã có và đang tăng nhanh: tỉ lệ dùng từ ba Quỹ gần như tăng gấp đôi trong 20 tháng. Quỹ không cần dạy hành vi mới, chỉ cần hiểu cách người dùng đang làm và thay phần việc tay.
2. **Phỏng vấn** cho thấy nỗi đau nằm ở khâu giữ quy tắc và gom tiền, không nằm ở khâu theo dõi: 7/13 người có quy tắc nhưng không giữ được, và tám quy tắc khác nhau cho thấy một khuôn chung không đủ.
3. **Nghiên cứu thứ cấp và phân tích đối thủ** cho thấy khoảng trống: chưa sản phẩm nào vừa giữ tiền thật, vừa lập quy tắc riêng theo nhịp tiền của từng người và giữ quy tắc đó trên tiền thật, vừa hỏi người dùng trước khi làm.

Cơ hội này cũng đúng với yêu cầu của đề: giúp Quỹ hữu ích cho nhiều việc riêng hơn, đồng thời giữ những giá trị người dùng đã tìm đến ở Quỹ chung (mục 3.3).

Các cơ hội khác đã được cân nhắc và để lại sau:

| Cơ hội                                    | Lý do chưa chọn                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Thêm báo cáo, phân tích chi tiêu      | Moni và Quản lý chi tiêu đã làm tốt; người dùng theo dõi nhiều mà không đổi được hành vi |
| Kéo tiền lương từ ngân hàng về MoMo | Cần lãi thật và lý do đủ mạnh; chưa có dữ liệu về mức lãi đủ để người dùng chuyển      |
| Quản lý Quỹ nhóm bạn bè               | Nỗi đau rõ nhưng là bài toán khác với tiền riêng; dùng làm cửa vào ở giai đoạn sau          |
| Gom số dư từ ngân hàng và ví khác   | Cần tích hợp bên ngoài; không khả thi trong 6 tháng                                                   |

### 2.7 Kỹ năng bắt đầu từ nhỏ: góc nhìn phụ huynh

Phát hiện số 3 cho thấy người trẻ có quy tắc nhưng không giữ được. Câu hỏi tiếp theo là kỹ năng giữ quy tắc hình thành từ khi nào. Một báo cáo tổng quan viết cho Money Advice Service (Anh) cho rằng nhiều năng lực nền của thói quen với tiền, như lập kế hoạch, biết chờ và tự kiểm soát, hình thành sớm, phần lớn trước 7 tuổi (Whitebread & Bingham 2013). Một nghiên cứu trên dữ liệu hộ gia đình Hà Lan thấy người trưởng thành nhớ lại mình từng được ông bà, ba mẹ dạy để dành thì có khả năng để dành cao hơn khoảng 16% và để dành nhiều hơn khoảng 30% (Bucciol & Veronesi 2014). Đây là tương quan từ dữ liệu hồi tưởng, chính tác giả lưu ý không thể coi là nhân quả. Liên hệ mạnh nhất khi ba mẹ vừa cho tiền tiêu vặt vừa cùng con quyết định cách tiêu (8–12 tuổi), rồi khuyên con lập ngân sách và để dành (12–16 tuổi); riêng tiền tiêu vặt không làm tăng khả năng để dành. Cả hai nghiên cứu đều ở nước ngoài, nên với Việt Nam chỉ là tham khảo.

Khảo sát phụ huynh của nhóm (13 phản hồi; chi tiết ở `docs/research/bao-cao-nguoi-dung.md` mục 4.1) cho cùng một tín hiệu:

| Phản hồi cho câu hỏi "dạy con để dành khó ở đâu?" | Số phụ huynh |
| ------------------------------------------------------------- | -------------- |
| Nêu một khó khăn cụ thể                                 | 8/13           |
| Thấy không khó                                             | 2/13           |
| Bỏ trống hoặc chưa rõ ý                                  | 3/13           |

Các khó khăn được nêu: "các bạn ko quý giá trị tiền", "con chưa tự kiếm ra tiền", "khi con cần sẽ hỏi xin và ba mẹ ít khi từ chối", "con không biết tiết kiệm", "nhu cầu giới trẻ bây giờ cao về mọi mặt", "khó nói chuyện với cháu". Mẫu nhỏ và thuận tiện nên chưa nói được về tỉ lệ, nhưng phần lớn chung một gốc: **tiền đến với con không cần công sức và không cần chờ, nên con chưa có lý do để giữ.**

Khảo sát cũng cho thấy ba mẹ thiếu thông tin hơn là thiếu kiểm soát, và muốn đồng hành nhẹ nhàng:

| Phát hiện (n=13)                                                                          | Ý nghĩa cho Nhà Mình                                                                                     |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 8 người hoàn toàn không biết con còn bao nhiêu tiền giữa tháng (1/5 điểm)                | Ba mẹ cần thấy con có đang ổn không, không cần thấy từng khoản                                          |
| 8 người từng biết muộn khi con hết tiền; nhà có con sống xa: 5/6                         | "Con hơi kẹt" giúp con báo sớm, khỏi ngại mở lời ("trước đó có xin mẹ rồi nên ngại ko dám xin thêm") |
| 8 muốn xem theo nhóm chi tiêu, 3 chỉ xem tổng, 2 xem từng giao dịch                       | Khớp với mức chia sẻ theo danh mục                                                                      |
| 11 muốn tối đa 3 thông báo mỗi tuần                                                       | Khớp với trần 2 thông báo thường lệ mỗi tuần                                                           |
| 8 muốn con tự nhắn kèm số tiền; chỉ 1 muốn app tự báo                                     | Ba mẹ muốn con chủ động (khớp), nhưng muốn biết số tiền: khi con nhờ ba mẹ, nên mặc định kèm số tiền |
| Cho con tự chọn mức chia sẻ: trung bình 3,15/5; 3 người hoàn toàn không đồng ý            | Cần giải thích cho ba mẹ vì sao con giữ quyền chia sẻ                                                  |
| Chỉ 3 cho tiền định kỳ; 7 dùng tiền mặt, 2 dùng MoMo                                      | Cần luồng "gửi khi con cần" bên cạnh lịch định kỳ; ghi khoản tiền mặt                                  |
| 10 đã để dành một phần tiền lì xì (ba mẹ giữ, gửi tiết kiệm, chia phần)                    | Quỹ Lì xì chia phần giữ và phần con tiêu làm việc này minh bạch hơn                                    |

| Khó khăn                             | Quỹ làm gì trong Nhà Mình (con dưới 15 tuổi)                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Con chưa tự kiếm ra tiền           | Ba mẹ giao việc nhà. Việc thường ngày (dọn giường, soạn cặp) được thưởng sao; "việc thêm" (rửa xe cùng ba) mới được thưởng tiền, có trần mỗi tuần. Không bao giờ trừ tiền hay phạt |
| Cần là xin, ba mẹ ít khi từ chối | Con chọn món muốn mua, ba mẹ đồng ý một lần. Từ đó ba mẹ không phải nói "không", chỉ cần nhắc "đợi đủ tiền"; đủ tiền thì con tự mua, không phải xin lại                                |
| Con chưa quý giá trị tiền         | Thanh tiến độ nói bằng việc làm ("Còn 85.000đ, làm thêm 4 việc là đủ"); màn hình "Con đã tự mua được sau 12 ngày để dành"; tủ đồ con tự mua; sổ lì xì ghi từng Tết                  |

Mốc 15 tuổi đi theo quy định về ví điện tử (Thông tư 40/2024/TT-NHNN, sửa đổi bởi Thông tư 41/2025/TT-NHNN) và chính sách hiện hành của MoMo: người từ đủ 15 đến dưới 18 tuổi tự mở ví MoMo trực tuyến bằng CCCD và eKYC, nhưng chỉ dùng các dịch vụ thanh toán cơ bản; tiết kiệm, tích lũy, đầu tư, vay và mua trước trả sau chỉ dành cho người từ đủ 18 tuổi. Con dưới 15 dùng ví phụ trong Nhà Mình do ba mẹ quản lý; con từ 15 tuổi đi theo luồng tiêu vặt hoặc học xa nhà trên ví riêng. Hai điểm cần MoMo xác nhận về pháp lý trước khi triển khai: ví phụ cho trẻ dưới 15 tuổi là năng lực MoMo chưa có, và Sinh lời trên Quỹ của người dưới 18 tuổi có thể không được phép.

---

## 3. Giá trị đề xuất và định vị

### 3.1 Giá trị Quỹ mang lại: chăm lo tiền theo nhu cầu của từng người

> **Mỗi người một cách lo tiền. Quỹ hiểu cách của bạn, rồi lo theo đúng cách đó, và không đồng nào đi khi bạn chưa gật đầu.**

Giá trị có hai trụ cột, đặt trên một nguyên tắc:

- **Hiểu từng người (cá nhân hóa).** Quỹ đọc nhịp thu chi thật của người dùng (tiền về khi nào, hóa đơn cố định, thói quen chi theo tuần hay theo đợt), rồi đề xuất bộ Quỹ và quy tắc riêng; từ Giai đoạn 1, Quỹ hỏi thêm người dùng đang chia tiền thế nào để dựng kế hoạch quanh quy tắc sẵn có. Người dùng sửa được từng thẻ; khi thu nhập đổi, người dùng chọn giữ mức chi cũ hay tăng theo. Trong bản mẫu, ba hồ sơ nhận ba kế hoạch khác nhau từ chính lịch sử của họ: sinh viên được gộp ăn uống và đi lại vào một Quỹ Chi tiêu, nhân viên văn phòng và người làm tự do được tách riêng; mức Quỹ Nhà và Quỹ Dự phòng theo đúng hóa đơn và nhịp thu nhập của từng người.
- **Tự lo suốt tháng (chăm lo).** Quỹ không chờ người dùng thao tác mà lo trước ở bốn thời điểm: chia tiền khi tiền về, trừ đúng Quỹ khi thanh toán, cất tiền thừa cuối kỳ, gom đủ khi thiếu. Tổng quan cho một câu dễ nhớ: *"An tâm đến ngày …"*.
- **Nguyên tắc: chăm lo, không kiểm soát.** Quỹ đề xuất, người dùng quyết. Mặc định hỏi trước, hoàn tác trong 24 giờ, và có những việc Quỹ không bao giờ tự làm (lấy Quỹ Nhà khi chưa được duyệt, gợi ý vay).

| Hôm nay, Quỹ…                                  | Theo hướng này, Quỹ…                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Giống nhau cho mọi người; ai cũng tự dựng ngăn | Mỗi người một bộ Quỹ và quy tắc theo nhịp tiền của mình, dựng sẵn từ lịch sử thanh toán                                |
| Là chỗ cất tiền có nhãn                         | Là ngăn có quy tắc: tiền về tự chia, thanh toán trừ đúng ngăn, cuối tháng cất tiền thừa                               |
| Chờ người dùng tự chuyển qua lại               | Tự giữ quy tắc cả tháng; người dùng chỉ duyệt                                                                          |
| Không ngăn được chi tiêu                        | Khóa để dành, hạn mức tiêu mỗi ngày (tùy chọn, cho người chi đều như B), cảnh báo trước khi chuyển                    |
| Thiếu tiền thì tự xoay                          | Một nút gom tiền: tiền của chính mình trước, rồi người thân; vay chỉ là phương án cuối                                |
| Nhiều ngăn, nhiều con số                        | Một số tổng và một câu "An tâm đến ngày …"                                                                             |

### 3.2 Vì sao người dùng chọn Quỹ thay vì các cách đang dùng

Các cách người dùng đang dùng đều **đưa cho mọi người cùng một khuôn rồi chờ họ tự làm**. Quỹ **hiểu từng người và lo trước cho họ, ngay tại chỗ tiền được tiêu**:

| Cách đang dùng                                             | Khuôn chung, tự làm ở đâu                                                                                     | Quỹ khác ở chỗ                                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Để chung một chỗ                                           | Quy tắc chỉ nằm trong đầu                                                                                      | Tiền thật được tách, mỗi ngăn có quy tắc riêng của người dùng                                                         |
| App ghi chép và lịch tiền (MISA, Money Lover, Rolly, Monii) | Ngân sách mẫu; phải nhập tay; chia tiền trên giấy                                                              | Kế hoạch dựng từ lịch sử thật, không nhập tay; mỗi giao dịch MoMo tự trừ đúng Quỹ                                    |
| Hũ ngân hàng (Timo, Techcombank, VPBank NEO)               | Chia theo tỉ lệ hoặc lịch cố định; không biết người dùng đang trả cho ai khi trả qua ví; không gom khi thiếu   | Nhận diện merchant ngay lúc trả, kể cả đơn qua ví liên kết như Grab, Shopee; gom đủ bằng một nút                      |
| Quản lý chi tiêu / Moni                                    | Nhìn lại tiền *đã* đi đâu; tiền vẫn chung một ví                                                               | Giữ tiền *sẽ* đi đúng hướng; dùng lại phân loại giao dịch của Quản lý chi tiêu làm đầu vào                            |
| Tự chia nhiều ví, ghi Notes (như B)                        | Đúng cách của mình nhưng phải làm tay mỗi ngày                                                                  | Giữ đúng cách của người dùng, chỉ bỏ phần làm tay; vẫn chỉ nhìn một số tổng                                          |

Ba điều chỉ Quỹ ghép được cùng nhau: **tiền thật tách theo mục đích**, **có mặt ngay lúc thanh toán** với dữ liệu merchant của MoMo, và **kế hoạch riêng theo nhịp tiền của từng người**. Đây là lý do Quỹ tiếp tục được chọn cả khi ngân hàng cũng có hũ.

### 3.3 Mở rộng giá trị từ nền tảng Quỹ chung: chăm lo cho mình và cho nhau

Hướng đi không tạo một sản phẩm tách khỏi Quỹ mà mở rộng trực tiếp giá trị cốt lõi của Quỹ chung (**tách tiền thật theo mục đích, minh bạch và đồng thuận trước khi chi**) theo hai chiều:

- **Từ "nhiều người – một việc" sang "một người – nhiều việc":** cùng năng lực số dư riêng, mục tiêu, Sinh lời và nguồn thanh toán của Quỹ, thêm lớp hiểu và giữ quy tắc để một người điều phối nhiều khoản riêng (tiền nhà, ăn uống, mục tiêu, dự phòng) mà không phải làm tay.
- **Đưa sự chăm lo trở lại việc chung:** mọi giá trị người dùng đã tìm đến ở Quỹ nhóm (cùng góp, minh bạch lịch sử, phân quyền Chủ quỹ – Phó quỹ) được giữ nguyên, và cá nhân hóa mở rộng sang người bên cạnh:
  - **Quỹ nhóm tạm thời** khi một người cần gia đình hỗ trợ lúc gặp sự cố, kèm lời nhắc xác minh chống giả mạo.
  - **Nhà Mình**: ba mẹ và con trên cùng nền Quỹ, mỗi con một kiểu theo độ tuổi (con dưới 15 tuổi tập để dành bằng việc nhà và mục tiêu tự mua; con lớn hơn có tiền tiêu vặt hoặc tiền học xa nhà). Đồng hành thay vì kiểm soát: mỗi người một tài khoản, không xem được Quỹ hay giao dịch cá nhân của nhau.

### 3.4 Định vị

- **Quỹ chuyển từ đâu sang đâu:** từ *"chỗ góp và cất tiền, ai cũng như ai"* sang *"nơi chăm lo tiền, hiểu từng người"*, cho việc của mình và việc của nhau.
- **Câu chiến dịch:** *"Tiền một chỗ. Mỗi đồng một hướng."* (lấy từ lời người dùng trong phỏng vấn), đi kèm lời hứa *"Không đồng nào đi khi bạn chưa gật đầu."*
- **Nguyên tắc định vị:** định vị Quỹ bằng việc nó làm cho tiền của từng người, không bằng nhãn công nghệ. Chữ "AI" không giúp người dùng phân biệt, và còn làm tăng nỗi lo bị tự ý trừ tiền. **Momchi** là tên của trợ lý trong Quỹ, xuất hiện khi Quỹ đề xuất hay trò chuyện, không phải một sản phẩm riêng.

**Câu định vị đầy đủ:**

> Với người trẻ đã tự chia tiền thành nhiều ngăn mà cuối tháng vẫn hấp hối, Quỹ MoMo là nơi chăm lo tiền theo đúng cách sống của từng người. Quỹ hiểu nhịp thu chi của bạn để dựng bộ ngăn và quy tắc riêng, rồi tự giữ quy tắc ấy cả tháng: chia khi tiền về, trừ đúng ngăn khi trả, báo trước khi sắp hụt, gom đủ khi cần gấp. Không đồng nào đi khi bạn chưa gật đầu. Khác những công cụ đưa mọi người cùng một khuôn rồi chờ bạn tự làm, Quỹ hiểu bạn và lo trước cho bạn.

**Kiểm chứng định vị:** chữ "chăm lo" dễ bị đọc thành "quyết thay mình". Vì vậy giả thuyết H5 của thử nghiệm MVP đo trực tiếp người dùng thấy **được chăm sóc** hay **bị quản lý** (mục 4.5, G5), và H4 đo cảm giác làm chủ trước và sau.

---

## 4. Hướng giải pháp

### 4.1 Concept

**Quỹ theo cách của bạn:** mỗi người có một bộ Quỹ và quy tắc dựng từ nhịp tiền của chính mình, và Quỹ tự giữ các quy tắc đó suốt tháng. Phần "hiểu" và "lo" do trợ lý **Momchi** trong Quỹ đảm nhận, gồm bốn lớp; hai lớp đầu tạo ra sự cá nhân hóa, hai lớp sau tạo ra sự chăm lo:

1. **Phân tích (hiểu người dùng):** đọc sáu tháng lịch sử thanh toán, nhận ra thu nhập, khoản cố định, nhịp chi tiêu và chu kỳ mua lặp lại. Tài khoản mới chưa có lịch sử được ước tính theo nhóm người tương tự (Khảo sát mức sống dân cư 2024), rồi trộn dần với số thật khi người dùng đã có từ bảy ngày ghi chép chi tiêu.
2. **Lập kế hoạch (kế hoạch riêng):** đề xuất bộ Quỹ và quy tắc cho từng Quỹ. AI soạn đề xuất; code kiểm tra từng con số; đề xuất không đạt thì code lập bản thay thế. Người dùng duyệt bằng một chạm "Dùng kế hoạch này", hoặc sửa từng thẻ.
3. **Quy tắc (lo suốt tháng):** code chạy quy tắc mỗi ngày, trừ đúng Quỹ khi thanh toán, và ứng cứu khi thiếu tiền. Mọi quy tắc bảo toàn tổng tiền.
4. **Trò chuyện (lo khi người dùng hỏi):** người dùng hỏi Momchi bằng lời; Momchi trả lời bằng số của chính người dùng và chỉ tạo **đề xuất**. Tiền chỉ di chuyển khi người dùng duyệt.

AI là thành phần lõi tạo ra giá trị, không phải tính năng phụ: không có AI, Quỹ không đọc được lịch sử để lập kế hoạch riêng cho từng người, không đoán được Quỹ cho merchant lạ, và không trò chuyện được bằng số của người dùng. Nhưng AI không quyết định tiền: mọi con số do code tính, kiểm và bảo toàn.

### 4.2 Trọng tâm: Quỹ chăm lo ở bốn thời điểm

| Thời điểm                | Nỗi đau                                                     | Quỹ (qua Momchi) làm gì                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lúc tiền về**    | "Nạp vào thì muốn tự trích 20–30%"                     | Chia tiền vào các Quỹ theo quy tắc; nếu người dùng bật, gom phần dư của các Quỹ chi tiêu về Quỹ để dành, giữ mỗi Quỹ đủ dùng tới lần có tiền sau                                                                                                                                                                                                                                                                                                          |
| **Lúc thanh toán**  | Chuyển qua lại giữa các tài khoản để trả một khoản | Trừ đúng Quỹ theo merchant; với đơn qua ví liên kết (như Grab, Shopee), giữ một khoản tiền sẵn trong ví rồi nạp lại từ đúng Quỹ (đơn lớn hơn phần tiền sẵn thì đề xuất MoMo nạp tức thì trước khi trừ); đoán sai thì người dùng đổi Quỹ bằng một chạm                                                                                                                                                                               |
| **Cuối kỳ (mặc định cuối tháng)** | Tiền lẻ trong từng ngăn "rất dễ bị quên" | Cất tiền thừa trong ví (giữ lại đúng mức tiền sẵn trong ví) về Quỹ Dự phòng vào cuối tháng, hoặc đổi sang cuối tuần / cuối ngày tùy người dùng chọn |
| **Lúc thiếu tiền** | "Mở từng app, chuyển từng cái một, phiền vô cùng"    | Một nút gom tiền ("Gom về Ví MoMo", hoặc "Gom & trả …" khi đang trả dở một khoản): lấy từ Quỹ Dự phòng trước (ưu tiên phần vượt mức), rồi Quỹ cần muộn nhất, rồi phần dư của Quỹ thiết yếu (vẫn giữ tiền ăn tối thiểu), Quỹ Nhà sau cùng (chỉ khi thu nhập chắc chắn về trước hạn) và tự trả lại khi có tiền. Nếu vẫn thiếu: đề xuất giảm nhu cầu, tạm dừng gói đăng ký, hoặc nhờ gia đình qua Quỹ nhóm |

Ở cả bốn thời điểm, code tính số tiền, việc chuyển tiền đi qua mức quyền người dùng đã chọn, và tổng tiền không đổi.

**Ranh giới an toàn:**

- Với khoản "muốn" (đi chơi, mua sắm), Momchi chỉ dùng phần vượt mức của Quỹ Dự phòng: không đụng phần Dự phòng chính, không mượn Quỹ Nhà, không mở Quỹ nhóm.
- Khi chạy quy tắc ngầm hoặc khi Quỹ chi tiêu không đủ lúc thanh toán, Momchi không bao giờ tự ý lấy từ Quỹ Nhà, Quỹ Mục tiêu hay Quỹ Dự phòng, và luôn bỏ qua Quỹ đang khóa. Các Quỹ này chỉ được gom trong luồng "Cần tiền gấp" sau khi người dùng xem phương án và chủ động bấm nút gom tiền.
- Với khoản thiết yếu mà mọi nguồn trên vẫn không đủ, Momchi soạn sẵn một tin hỏi mượn người quen (không lãi, kèm ngày trả và lời dặn gọi lại để phân biệt với tin mượn tiền giả); người dùng tự gửi. Vay hoặc trả sau chỉ hiện như phương án cuối, ghi rõ có phí và lãi, và Momchi không tự làm việc này.
- Tin nhắn có dấu hiệu lừa đảo hoặc ý định vay được trả lời bằng câu soạn sẵn, không qua AI.
- Mọi việc Momchi làm đều được ghi lại trong "Momchi đã làm gì" và hoàn tác được trong 24 giờ (đảo ngược các lệnh chuyển tiền nội bộ giữa ví và các Quỹ của chính người dùng khi số dư chưa bị tiêu; không áp dụng cho giao dịch đã thanh toán ra bên ngoài).

**Kết quả trên 10 hồ sơ mô phỏng** (chạy ngày 3/12/2026; thu nhập 5,1–30 triệu đồng, khoản cần gấp 0,8–5 triệu đồng):

| Chỉ số                                                                        | Kết quả                                                        |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Khoản gấp giải được chỉ bằng tiền trong Quỹ của chính người dùng | 10/10                                                            |
| Phải mượn Quỹ Nhà                                                          | 0/10                                                             |
| Số Quỹ phải gom                                                              | 1 Quỹ: 5 hồ sơ · 2 Quỹ: 3 · 4 Quỹ: 1 · 5 Quỹ và ví: 1 |
| Bảo toàn tiền sau 30 ngày                                                   | 10/10                                                            |
| Thanh toán thử trừ đúng Quỹ                                               | 49/50                                                            |

Hồ sơ sinh viên thu nhập 5,1 triệu đồng phải gom từ năm Quỹ và ví để đủ 1,2 triệu đồng. Đó chính là thao tác "chuyển từng cái một" mà Momchi gói thành một nút.

### 4.3 Feature set

Đề yêu cầu phân biệt năng lực Quỹ đã có với phần đề xuất thêm. Mọi tính năng dưới đây chạy trên năng lực Quỹ hiện có; phần đề xuất thêm là lớp hiểu và giữ quy tắc.

| Nhu cầu                                 | Năng lực Quỹ đã có                                   | Phần đề xuất thêm                                                                                                                                                                 | Giai đoạn                                              |
| ---------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Kế hoạch riêng, không phải nhập tay     | Tạo nhiều Quỹ; mục tiêu và thời hạn                   | Bộ Quỹ và quy tắc lập từ lịch sử thanh toán (AI đề xuất, code kiểm); dựng được lịch sử từ tổng chi theo danh mục của Quản lý chi tiêu (bản mẫu: đội nhập bằng script, người dùng chưa tự nhập trong app) | MVP                                                     |
| Biết tháng này so với tháng trước       | Thống kê thu chi (2026)                               | Dòng so sánh trên Tổng quan; màn hình Nhìn lại giải thích theo merchant                                                                                                           | MVP                                                     |
| Không phải gom tay                      | Chuyển tiền giữa Quỹ và ví; Quỹ làm nguồn thanh toán | Chia khi tiền về, trừ đúng Quỹ theo merchant, cất tiền thừa, ứng cứu một nút                                                                                                      | MVP                                                     |
| Không bị trừ khi chưa đồng ý            | Duyệt yêu cầu rút; Action Center                      | Mặc định hỏi trước; Việc cần duyệt; hoàn tác 24 giờ; Tạm dừng Momchi                                                                                                              | MVP                                                     |
| Chặn tiêu lố                            | Khóa Quỹ                                              | Khóa để dành (mở sớm phải chờ 24 giờ); hạn mức tiêu mỗi ngày; kiểm tra trước khi chuyển tiền                                                                                     | MVP                                                     |
| Hỏi bằng lời, trả lời bằng số của mình  | (chưa có)                                             | Trò chuyện với Momchi; chỉ tạo đề xuất, tiền đi khi người dùng duyệt                                                                                                              | MVP                                                     |
| Lương tăng mà không tiêu hết            | (chưa có)                                             | Khi thu nhập đổi: "Chi như cũ, cất phần tăng" (mặc định) hoặc "Tăng chi theo lương mới"                                                                                           | MVP                                                     |
| Biết trước những ngày căng              | Lời nhắc định kỳ (cho việc góp tiền)                  | Lịch tiền tới ngày lương, nhắc hóa đơn, câu "An tâm đến ngày …"                                                                                                                   | MVP                                                     |
| Cần gia đình hỗ trợ lúc gặp sự cố       | Quỹ nhóm, link mời, QR nhận tiền                      | Quỹ nhóm tạm thời mở từ "Cần tiền gấp", kèm lời nhắc xác minh                                                                                                                     | MVP                                                     |
| Giữ quy tắc người dùng đã có            | (chưa có)                                             | Bước hỏi "bạn đang chia thế nào?" khi bắt đầu, dựng kế hoạch quanh quy tắc đó                                                                                                     | Giai đoạn 1                                             |
| Được nhắc ngay lúc trả                  | Quỹ làm nguồn thanh toán                              | "Quỹ Ăn uống còn 200k cho 4 ngày. Vẫn trả từ đây?" Chỉ hỏi, không chặn                                                                                                            | Giai đoạn 1                                             |
| Ít Quỹ, dễ hiểu                         | (chưa có)                                             | Mặc định tối đa 4 Quỹ, kèm tùy chọn "Chia nhỏ hơn"                                                                                                                                 | Giai đoạn 1                                             |
| Lãi thật trên tiền đang chờ             | Sinh lời                                              | Bật Sinh lời cho mọi khoản chưa dùng tới                                                                                                                                          | Giai đoạn 1, cùng MoMo                                  |
| Con học để dành từ nhỏ                  | Mục tiêu; QR nhận tiền                                | Nhà Mình cho con dưới 15 tuổi: việc nhà có thưởng, mục tiêu con tự mua, sổ lì xì từng năm                                                                                         | Đã có trong bản mẫu; chạy trên Quỹ thật ở giai đoạn 2  |
| Quỹ nhóm có quy tắc                     | Phó quỹ; nhắc góp; lịch sử giao dịch chung            | Nhắc đóng đúng hạn, xem ai đã đóng đủ, Phó quỹ chi theo quy tắc; Nhà Mình trên Quỹ thật (kể cả luồng tiêu vặt và học xa nhà cho con từ 15 tuổi)                                   | Giai đoạn 2                                             |

### 4.4 Phương án đã cân nhắc và trade-off

**Hướng sản phẩm đã cân nhắc:**

| Phương án | Ưu điểm | Vì sao không chọn làm hướng chính |
|---|---|---|
| **A. Nâng Quỹ thành công cụ ghi chép, ngân sách và báo cáo** | Quen thuộc, dễ làm | Trùng Quản lý chi tiêu và Moni (vốn nhìn lại tiền *đã* đi đâu); 8/13 người dùng bỏ công cụ nhập tay; báo cáo không giữ được ranh giới trên tiền thật |
| **B. Chia lương tự động theo % cố định** *(kiểu hũ chi tiêu Timo)* | Đơn giản, dễ hiểu | Không xử lý được khoản đột xuất và nhịp chi thật; ngân hàng đã có; người thu nhập biến động không có "lương" cố định để chia đều |
| **C. Số hóa đúng thói quen của B: hạn mức tiêu mỗi ngày** | Bám sát persona trong case | Chia đều theo ngày báo động sai với người chi theo đợt (VD đi chợ chủ nhật ~600k, trong tuần chi ít). Giữ làm **quy tắc tùy chọn**, không làm mặc định |
| **D. App quản lý tiền độc lập ngoài MoMo** | Tự do thiết kế | Tiền không nằm ở đó nên không trừ được đúng Quỹ lúc thanh toán; mất lợi thế dữ liệu merchant của MoMo |
| **E. Chỉ cải thiện Quỹ chung** *(nhóm, gia đình)* | Đúng thế mạnh gốc của Quỹ | Không trả lời tín hiệu chính của case (tỉ lệ chủ Quỹ một người dùng ≥2 Quỹ tăng từ 19,6% lên 26,2%). Giữ ở dạng **Nhà Mình** và Quỹ nhóm giai đoạn 2, nối từ lõi cá nhân |
| **F. Bộ Quỹ mẫu giống nhau cho mọi người** *(ví dụ "Chi tiêu – Mục tiêu – Dự phòng" theo tỉ lệ gợi ý)* | Nhanh, không cần dữ liệu | 13 người phỏng vấn kể ra tám cách chia khác nhau; khuôn chung lặp lại đúng vấn đề của app ghi chép và hũ ngân hàng. Giữ làm **điểm khởi đầu** cho tài khoản mới chưa có lịch sử, rồi trộn dần với số thật |
| **Chọn: Quỹ cá nhân hóa và tự chăm lo, chạy bằng trợ lý Momchi trên Quỹ có sẵn** | Kế hoạch riêng theo nhịp tiền từng người; giữ ranh giới giữa các ngăn không cần nhập tay; hành động ngay lúc thanh toán; dựa trên dữ liệu chỉ MoMo có | Phải giải bài toán niềm tin khi trợ lý chạm vào tiền (bảng trade-off dưới) |

**Các quyết định thiết kế và trade-off quan trọng:**

| Trade-off / Quyết định | Lựa chọn | Đánh đổi | Cách giảm thiểu |
|---|---|---|---|
| **Tự động hóa ↔ quyền kiểm soát** | Mặc định "hỏi trước"; mức tự động theo từng loại việc; hoàn tác 24 giờ | Nhiều bước duyệt hơn; lợi ích tự chạy đến chậm hơn | Khi bật tự động chia thu nhập, không bị chặn bởi trần giao dịch nhỏ (vì chỉ chuyển nội bộ); Momchi chỉ hỏi nâng mức sau nhiều lần duyệt giống nhau |
| **Linh hoạt của AI ↔ độ đúng của tiền** | Code tính và kiểm mọi con số; AI đề xuất và giải thích; model tự host có trần lượt gọi | Kế hoạch ít linh hoạt khi AI không đạt; độ trễ model nội bộ cao hơn | Mọi đề xuất qua bộ kiểm tra và có bản thay thế bằng code; mọi quy tắc có kiểm thử bảo toàn tiền |
| **Nhiều Quỹ ↔ sự phiền phức** | Ít Quỹ mặc định (tối đa 4 Quỹ từ Giai đoạn 1), chia nhỏ khi muốn; Momchi tự trừ và gom | Quy tắc mặc định thô hơn; logic vận hành phức tạp hơn một hũ | Một số dư tổng, không phải chuyển tay; người dùng từng gom 7–8 ví về 1–2 chỗ chỉ ở lại khi không phải tự gom |
| **Phạm vi gom tiền** | Chỉ gom trong MoMo (không gom ngân hàng và ví khác) | Bỏ qua phần tiền đang nằm ở ngân hàng | Không phụ thuộc tích hợp ngoài; gợi ý chuyển đúng phần tiền tiêu hằng ngày từ ngân hàng vào ngày lương |
| **Khi thiếu tiền** | Tiền của chính người dùng trước, rồi gia đình / người quen; vay là phương án cuối cho khoản thiết yếu | Thêm bước trước khi giải quyết xong; có trường hợp vẫn không gom đủ | Giữ lòng tin, tránh đẩy người dùng vào nợ có phí; bộ kiểm tra chặn AI tự gợi ý vay |
| **Cảnh báo ↔ chặn giao dịch** | Cảnh báo, không chặn; chặn cứng chỉ với Khóa để dành | Không ngăn được người cố ý tiêu hoặc đang hoảng | Khóa để dành mở sớm phải chờ 24 giờ — đủ thời gian bình tĩnh và gọi xác minh với người thân |
| **Thanh khoản ↔ lãi suất** | Momchi giữ tiền *sắp tiêu*; bật Sinh lời cho mọi Quỹ và gộp tiền nhàn rỗi vào Dự phòng | Phụ thuộc chính sách lãi MoMo; khoản tiết kiệm dài hạn vẫn có thể ở ngân hàng | Không cạnh tranh lãi dài hạn bằng mọi giá; tiền chờ tiêu ở Quỹ nào cũng vẫn sinh lời |
| **Dữ liệu sâu ↔ riêng tư** | AI chỉ nhận số liệu tóm tắt; dữ liệu chỉ có cửa hàng và số tiền (không có từng món) | Gợi ý kém chi tiết ở mức từng món hàng | Màn hình "Momchi hiểu bạn" minh bạch dữ liệu đang thấy; bản thật có bước xin đồng ý rõ ràng |
| **Phạm vi rộng ↔ chiều sâu** | Ưu tiên lõi cá nhân trước; Nhà Mình xếp sau (chạy Quỹ thật ở Giai đoạn 2) | Nhà Mình còn là bản thử; khảo sát phụ huynh mới 13 phản hồi, mẫu thuận tiện | Kiểm lõi cá nhân trước; Nhà Mình kiểm chứng riêng với nhánh phụ huynh và mở rộng khảo sát theo độ tuổi con |
| **Miễn phí cho người dùng ↔ doanh thu** | Miễn phí; không quảng bá vay, không bán dữ liệu | Không có doanh thu trực tiếp từ phí người dùng | Giá trị cho MoMo đến gián tiếp: tiền ở lại Quỹ lâu hơn, nhiều thanh toán qua MoMo hơn, người dùng mới qua Quỹ nhóm và Nhà Mình |

### 4.5 Giả định quan trọng

Các giả định cốt lõi G1–G8 nối trực tiếp với tiêu chí thành công H1–H7 đã chốt trước cho thử nghiệm MVP (`docs/kich-ban-test.md` và `docs/nop-bai/mvp.md`); G9–G10 dành cho các bước mở rộng tiếp theo:

| # | Giả định | Nếu sai thì | Rủi ro | Cách kiểm chứng |
|---|---|---|---|---|
| **G1** | Người dùng tin kế hoạch AI lập từ lịch sử của họ | Lõi sản phẩm không được chấp nhận | Cao | **H1:** ≥ 60% duyệt kế hoạch mà sửa tối đa 1 thẻ Quỹ |
| **G2** | Người dùng muốn trừ đúng Quỹ tự động | Mất tính năng chủ lực và chỉ số North Star | Cao | **H2:** ≥ 70% bật "tự trừ đúng Quỹ" lúc duyệt; tỉ lệ bấm "Đổi Quỹ" |
| **G3** | Trao quyền cho trợ lý không làm mất cảm giác làm chủ | Nhóm thí điểm (vốn tự làm tay như B) sẽ không bật | Cao | **H4:** điểm "tôi làm chủ tiền của mình" (1–5) sau ≥ trước; mức tự động chọn |
| **G4** | Người dùng hiểu và tin nút gom tiền khi cần gấp, kể cả việc ứng tạm từ Quỹ Nhà (chỉ khi thu nhập chắc chắn về trước hạn, tự hoàn khi tiền về) | Luồng "Cần tiền gấp" không được dùng | Trung bình | **H3:** ≥ 60% giải thích lại đúng và nói sẽ dùng; tỉ lệ dùng nút gom tiền |
| **G5** | Hình ảnh "như mẹ" tạo cảm giác được chăm sóc, không bị quản lý | Không dùng chiến dịch "như mẹ"; giữ trọng tâm ở "Bạn đặt luật chơi…" và "Hết hấp hối cuối tháng" | Trung bình | **H5:** ≥ 60% chọn "được chăm sóc" ở khảo sát cuối đợt |
| **G6** | Đủ phần chi tiêu đi qua MoMo để phân tích và trừ đúng Quỹ có ý nghĩa | Phân tích và dự báo lệch, nhất là nhóm lương về ngân hàng (~8/13 phỏng vấn) | Cao | Tỉ lệ chi tiêu qua MoMo của nhóm thí điểm; tỉ lệ làm theo gợi ý nạp ngày lương |
| **G7** | Dữ liệu cửa hàng đủ để đoán đúng Quỹ | Người dùng phải đổi Quỹ nhiều, mất niềm tin | Trung bình | Tỉ lệ "Đổi Quỹ" (trên 150 mô tả khó, từ khóa 7% → thêm AI đạt 77%; còn lại hỏi một lần rồi nhớ) |
| **G8** | Nhóm thí điểm đủ lớn để kiểm chứng và tạo đà mở rộng | Tác động giai đoạn đầu nhỏ | Thấp | Case: ~103.000 chủ ≥2 Quỹ; **H7** đo ý định bật nếu có trong MoMo |
| **G9** | Thưởng việc nhà gắn mục tiêu tự mua tạo được thói quen để dành cho con dưới 15 tuổi | Cần điều chỉnh cơ chế Nhà Mình trước khi đưa lên Quỹ thật ở Giai đoạn 2 | Trung bình | Khảo sát phụ huynh (8/13 nêu khó khăn cụ thể) + nhánh thí điểm phụ huynh: tỉ lệ mục tiêu con tự mua và đặt mục tiêu thứ hai |
| **G10** | Lãi Sinh lời thật kéo được tiền từ ngân hàng sang Quỹ | Mở rộng sang phân khúc E chậm | Trung bình | Khảo sát mức lãi đủ để chuyển; số dư Quỹ của phân khúc E |

---

## 5. Giá trị cho MoMo và cách tiếp cận thị trường

### 5.1 Cơ chế tạo giá trị cho MoMo

Mục tiêu của case là để Quỹ trở thành nơi người dùng muốn để dành và dùng tiền cho những việc ưu tiên, từ đó có thêm lý do giữ và dùng tiền trong MoMo. Hướng đi này miễn phí cho người dùng; giá trị cho MoMo đến qua bảy cơ chế:

| Cơ chế                                               | Hướng đi tạo ra thế nào                                                                                                                                                                 | Chỉ số                                                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Tiền ở lại MoMo lâu hơn**                 | Tiền về được chia ngay vào Quỹ; tiền nhà, mục tiêu, dự phòng nằm trong Quỹ thay vì chuyển về ngân hàng                                                                | Số dư Quỹ bình quân; tỉ lệ rút Quỹ ra ngân hàng                                           |
| **Nhiều thanh toán qua MoMo hơn**             | Chỉ khi trả bằng MoMo, kế hoạch mới tự cập nhật đúng Quỹ: thêm một lý do chọn MoMo ở mỗi lần thanh toán                                                               | Số giao dịch MoMo mỗi người; tỉ lệ chi tiêu qua MoMo                                         |
| **Số dư sinh lời lớn hơn**                  | Tiền đang chờ trong mọi Quỹ được bật Sinh lời; tiền thừa trong ví được cất vào Dự phòng cuối tháng                                                                             | Số dư đang sinh lời                                                                              |
| **Người dùng mới qua Quỹ nhóm**            | Quỹ nhóm tạm thời khi cần gấp và Nhà Mình đưa gia đình, bạn bè vào MoMo                                                                                                   | Số người dùng mới đến từ lời mời Quỹ nhóm                                                |
| **Giữ chân và tần suất mở app**            | Việc cần duyệt, nhắc hóa đơn, nhắc sắp cạn, Lịch tiền tạo lý do quay lại hằng tuần                                                                                       | Tỉ lệ quay lại sau 7 và 90 ngày                                                                 |
| **Xây thói quen từ sớm, gắn bó dài hạn** | Con dưới 15 tuổi tập để dành trên ví phụ trong Nhà Mình của ba mẹ; đủ 15 tuổi mở ví MoMo riêng, mang theo thói quen, mục tiêu đã mua và sổ lì xì nhiều năm | Số con dưới 15 có mục tiêu đang để dành; tỉ lệ con mở ví MoMo riêng khi đủ 15 tuổi |
| **Khai thác dữ liệu chỉ MoMo có**           | Lịch sử thanh toán theo merchant cho phép trừ đúng Quỹ ngay lúc trả                                                                                                             | Tỉ lệ thanh toán trừ đúng Quỹ không cần sửa                                                |

**Thói quen tài chính từ nhỏ tạo gắn bó dài hạn.** Ví điện tử thường đón người dùng khi họ đã có thu nhập, lúc thói quen tiền đã định hình và đã gắn với một ngân hàng. Nhà Mình đi ngược lại: ba mẹ đã dùng MoMo đưa con vào cùng nền tảng từ nhỏ, như một sự kế thừa trong gia đình. Hành trình của một người dùng có thể là: con 9 tuổi để dành mua bộ Lego trong Nhà Mình; 15 tuổi mở ví riêng và nhận tiền tiêu vặt qua Quỹ; lên đại học dùng Quỹ như người dùng phân khúc A. Ở mỗi bước, người dùng không phải học lại từ đầu. Lì xì Tết là một điểm chạm phụ: họ hàng quét QR của con để gửi lì xì vào Quỹ, nên người thân cũng tiếp xúc với MoMo trong dịp vui của gia đình.

Giá trị này chỉ bền nếu MoMo không khai thác trẻ em: Nhà Mình không có quảng cáo hay khuyến mãi cho con, không biến việc tiêu tiền thành trò chơi, ba mẹ duyệt mục tiêu, và giá trị cho MoMo đến từ việc gia đình ở lại lâu dài, không đến từ chi tiêu của trẻ.

**Chỉ số định hướng (North Star):** tỉ lệ chi tiêu qua MoMo được trừ đúng Quỹ mà người dùng không phải sửa. Một con số phản ánh ba điều: người dùng có thực sự chi theo kế hoạch của Quỹ, Momchi có đoán đúng, và dòng chi tiêu có ở lại MoMo.

Khi đo giá trị, phần tiền Momchi chuyển từ ví vào Quỹ lúc duyệt kế hoạch vốn đã ở trong MoMo nên không được tính là tăng thêm. Giá trị thật là phần tiền lẽ ra nằm ở ngân hàng nay nằm trong Quỹ, và phần thanh toán lẽ ra đi qua kênh khác.

Hướng đi này chủ động **không** kiếm tiền bằng gợi ý vay, đẩy khuyến mãi ngoài chu kỳ mua, hay bán dữ liệu. Đây là điều kiện để người dùng giao quyền tự động: mất lòng tin là mất cả mô hình.

### 5.2 Tính khả thi

**Về sản phẩm.** Hướng đi chạy hoàn toàn trên năng lực Quỹ có sẵn (Quỹ cá nhân, Quỹ nhóm, khóa Quỹ, Sinh lời, Quỹ làm nguồn thanh toán, mã QR nhận tiền), không cần sản phẩm tài chính mới và giữ nguyên mọi hạn mức hiện hành (tối đa 10 Quỹ làm Chủ quỹ với tổng số dư 100 triệu đồng, tối đa 3 Phó quỹ mỗi Quỹ). Momchi chỉ chuyển tiền giữa các Quỹ của chính người dùng, trong phạm vi quyền người dùng cho phép.

**Về kỹ thuật.** Bản mẫu chạy được trọn luồng: phân tích lịch sử, lập kế hoạch, tám loại quy tắc, trừ đúng Quỹ, ứng cứu hai lớp, trò chuyện, lớp quyền và hoàn tác. Bản mẫu có 1.635 kiểm thử backend và 872 kiểm thử frontend; mọi quy tắc đều có kiểm thử bảo toàn tiền, và backend từ chối lưu Nhà Mình khi sổ tiền của con không khớp. Mọi chỗ dùng AI đều có phương án dự phòng bằng code, nên sản phẩm vẫn hoạt động khi AI không phản hồi.

**Về chi phí.** Code đảm nhận phần lớn công việc; AI chỉ chạy khi lập kế hoạch, trò chuyện và phân loại giao dịch lạ (có lưu kết quả để dùng lại). Hệ thống có trần 30 lượt AI mỗi người mỗi ngày. Khi chạy trên dịch vụ AI trả phí, chi phí đo được khoảng 0,016 USD (Amazon Nova Pro, 29/11/2026) cho một phiên gồm một kế hoạch, một lần ứng cứu và năm tin nhắn; với model chạy nội bộ, chi phí theo lượt gần bằng không.

**Phần cần MoMo hỗ trợ:**

| Năng lực                                                         | Vai trò                                                      | Ghi chú                                                                                                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quyền đọc lịch sử thanh toán cho trợ lý                    | Đầu vào cho phân tích và trừ đúng Quỹ               | Trong phạm vi người dùng đồng ý                                                                                                                          |
| Nạp tức thì từ đúng Quỹ trước khi ví liên kết bị trừ | Trừ đúng Quỹ cho đơn lớn hơn số tiền sẵn trong ví | MoMo đã biết merchant và đơn hàng lúc thanh toán; có lợi cho mọi người dùng nhiều Quỹ, kể cả không dùng Momchi. Bản mẫu đang mô phỏng |
| Lãi trên Quỹ                                                    | Lý do để giữ tiền trong Quỹ và kéo phân khúc E      | Bản mẫu bật cờ Sinh lời; mức lãi theo chính sách MoMo                                                                                                  |

### 5.3 Lợi thế cạnh tranh

| Lợi thế                                                                                                                                              | Vì sao khó sao chép                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Thấy merchant ngay lúc thanh toán, kể cả đơn qua ví liên kết                                                                                 | Ngân hàng thấy tên merchant ở giao dịch thẻ nhưng chỉ thấy "nạp ví" khi người dùng trả qua ví, và chưa tự gán giao dịch vào hũ; app ghi chép phải nhập tay hoặc đồng bộ sau                 |
| Nền người dùng Quỹ sẵn có: ~103.000 người có từ hai Quỹ, hơn nửa triệu Quỹ nhóm hoạt động                                          | Không phải đi tìm người dùng trước; Quỹ nhóm là kênh lan truyền tự nhiên                        |
| Lõi quy tắc bảo toàn tiền và lớp quyền (hỏi trước, hoàn tác, những việc không bao giờ tự làm)                                       | Đối thủ có hũ chứa tiền, chưa có lớp giữ quy tắc trên hũ                                          |
| Nhà Mình: ba mẹ và con trên cùng nền Quỹ, mỗi người một tài khoản; con dưới 15 tập để dành bằng việc nhà và mục tiêu tự mua | Cần cả hai phía cùng dùng một nền tảng thanh toán; người dùng vào từ nhỏ ở lại theo gia đình |

| Sản phẩm                        | Chia tiền                          | Cất tiền thừa | Gom khi thiếu | Trừ đúng ngăn lúc trả  | Hỏi trước khi tự làm |
| --------------------------------- | ----------------------------------- | ---------------- | -------------- | ---------------------------- | ------------------------- |
| Timo Hũ chi tiêu                | Có, theo lịch                     | Chưa thấy      | Không         | Qua chuyển khoản hoặc QR  | Không áp dụng          |
| Techcombank Quỹ cá nhân         | Người dùng tự chuyển            | Không thấy       | Không         | Người dùng tự chọn quỹ, chi bằng chuyển khoản hoặc QR | Không áp dụng          |
| VPBank NEO Hũ Mục Tiêu         | Chỉ phần để dành               | Không           | Không         | Không                       | Không áp dụng          |
| Money Lover, MISA, MoneyOi        | Trên giấy                         | Không           | Không         | Nhập tay hoặc đồng bộ giao dịch ngân hàng (Money Lover) | Không áp dụng          |
| MoMo Quản lý chi tiêu và Moni | Không                              | Không           | Không         | Không                       | Không áp dụng          |
| Quỹ MoMo hiện nay               | Làm tay                            | Làm tay         | Làm tay       | Quỹ làm nguồn thanh toán | Không áp dụng          |
| **Quỹ theo hướng đề xuất**  | Khi tiền về, theo nhịp chi thật | Có              | Có, một nút | Có, kể cả ví liên kết  | Có, mặc định          |

So sánh đối thủ dựa trên trang sản phẩm công khai. Thị trường ngân hàng số đang đẩy mạnh cả hũ tách tiền lẫn lời khuyên bằng AI (như Techcombank với Personetics và Quỹ cá nhân, MB BeeRich, Timo Money Pot), trong khi người Việt chỉ có khoảng 24% đạt chuẩn hiểu biết tài chính nên rất cần gợi ý sẵn thay vì tự lập ngân sách. Lợi thế bền nhất của hướng đi nằm ở chỗ ghép được **dữ liệu thanh toán theo merchant ngay lúc trả (kể cả ví liên kết)** với **kế hoạch riêng cho từng người, lớp giữ quy tắc, gom tiền một nút khi thiếu và mạng lưới hơn nửa triệu Quỹ nhóm**, chứ không chỉ dừng ở việc chia hũ hay gửi báo cáo nhìn lại.

### 5.4 Nhóm thí điểm và lộ trình mở rộng

Nhóm **thí điểm ba tháng** (beachhead) được chọn từ khoảng 103.000 người đã có từ hai Quỹ, lọc nhóm **đã thanh toán chi tiêu hằng ngày bằng MoMo** (ưu tiên cặp **Chi tiêu + Mục tiêu**). Họ đã quen tách tiền nên không cần học hành vi mới; chi tiêu đã đi qua MoMo nên Momchi có đủ dữ liệu để trừ đúng Quỹ và đo hiệu quả sạch ngay từ đầu.

Với nhóm thí điểm này, Quỹ bắt đầu bằng những việc họ **không làm được bằng tay** (trừ đúng Quỹ cho đơn qua ví liên kết, gom tiền tức thì khi thiếu), không bắt đầu bằng chuyển tiền tự động. Người dùng giữ nguyên thói quen của mình; Quỹ chỉ thay phần tính toán và nhắc đúng lúc.

Tập thí điểm này chỉ là cửa vào, không phải trần thị trường. Ngay khi các chỉ số lõi đạt ngưỡng, hướng đi mở rộng theo ba nấc:

1. **Mở rộng ngay trong MoMo (chi phí tiếp cận gần bằng không):** chạm tới **phân khúc B** (người đang dùng 1 Quỹ hoặc đang xem báo cáo trên Quản lý chi tiêu / Moni — mời lập kế hoạch ngay lúc tiền về và cuối tháng sau khi xem báo cáo) và **phân khúc C** (hơn nửa triệu Quỹ nhóm — mời tách tiền riêng ngay lúc góp tiền chung). Với nền hơn 30 triệu người dùng MoMo và số lượng giao dịch không tiền mặt 9 tháng đầu 2025 tăng hơn 43% so với cùng kỳ, đây là nguồn tăng trưởng nhanh nhất.
2. **Chuyển đổi nhóm đang mệt vì công cụ ghi chép bên ngoài (phân khúc D):** người dùng MISA, Money Lover, Excel, Google Sheets hay Apple Notes đã tự chứng minh nhu cầu quản lý tiền, nhưng hay bỏ dở vì nhập tay và chia tiền trên giấy. Vì nhiều người trong nhóm này đã dùng MoMo để thanh toán, Momchi tiếp cận họ qua điểm chạm ngay khi họ thanh toán trên MoMo và vòng lan truyền "Chia sẻ luật chơi", bắt đầu từ phần **ngân sách chi tiêu hằng ngày** thay vì đòi họ chuyển toàn bộ tài sản ngay lập tức.
3. **Mở rộng sang người giữ tiền chính hoặc dùng hũ ở ngân hàng (phân khúc E):** sau khi Quỹ có chính sách Sinh lời cạnh tranh, kết hợp gợi ý chuyển đúng phần chi hằng ngày từ ngân hàng vào ngày lương để tránh cạnh tranh trực diện về lãi suất dài hạn.

### 5.5 Thông điệp và giọng điệu truyền thông

**Khung thông điệp:**

| Vai trò | Câu | Căn cứ |
|---|---|---|
| Thông điệp chung | **"Mỗi người một cách lo tiền. Quỹ lo theo cách của bạn."** | 13 người phỏng vấn kể ra tám cách chia tiền khác nhau; ai cũng muốn giữ cách của mình và tự quyết |
| Tagline của trợ lý trong Quỹ | **"Bạn đặt luật chơi, Momchi giữ luật giúp bạn."** | Giới thiệu Momchi là trợ lý trong Quỹ; người dùng làm chủ |
| Chủ đề chiến dịch chính | **"Hết hấp hối cuối tháng."** | Khoảnh khắc ~9/13 người từng trải, bằng chính chữ của họ |
| Lời cam kết ở mọi điểm chạm | **"Không đồng nào đi khi bạn chưa duyệt · hoàn tác trong 24 giờ."** | Gỡ nỗi lo lớn nhất là bị tự ý trừ tiền |

**Thông điệp theo từng nỗi đau:**

| Nhóm | Điều họ nói | Momchi đáp lại |
|---|---|---|
| Có quy tắc, không giữ được | "Quỹ giống chỗ để cất, chưa limit được chi tiêu" | "Bạn chia 40/60 trong đầu. Momchi giữ nó trên Quỹ của bạn." |
| Đang ghi chép tay ở app khác | "Quên nhập một lần là lệch" | "Khỏi nhập tay, khỏi chia trên giấy: tiền thật tự tách và tự trừ đúng Quỹ." |
| Chia nhiều nơi, mệt vì gom | "Mở từng app, chuyển từng cái một, phiền vô cùng" | "Chia mà không phải tự gom: trả tiền là trừ đúng Quỹ, thiếu thì một nút gom đủ." |
| Lo mất quyền quyết định | "Nó phải hỏi tao có đồng ý không" | "Không đồng nào đi khi bạn chưa duyệt. Lỡ tay thì hoàn tác trong 24 giờ." |
| Cầm tiền chung | "Không track được ai mua cái gì" | "Quỹ nhóm có quy tắc: Phó quỹ chi theo hạn mức, rõ ai mua gì, kèm nhắc đóng đủ." (giai đoạn 2) |

**Giọng điệu và nhận diện thương hiệu:**

| Yếu tố | Định hướng |
|---|---|
| Tính cách | "Mẹ tâm lý, không phải mẹ quản lý": gợi ý thay vì cằn nhằn, đồng cảm thay vì phán xét |
| Giọng nói | Xưng "Momchi", gọi "bạn"; ngắn, ấm, dùng số của chính người dùng; mỗi đề xuất nói rõ làm gì, vì sao, và nếu không làm thì sao |
| Dấu hiệu nhận diện | Dòng **"An tâm đến ngày …"** trên Tổng quan, như dự báo thời tiết cho tiền. Người dùng nhớ con số ngày của mình, không cần nhớ tính năng |
| Hình ảnh | Ký hiệu nhiều ngăn gom về một khối; màu hồng chủ đạo của app; không mascot, không emoji |

Hình ảnh "mẹ" cần được kiểm chứng trước khi dùng rộng: lời kể của người dùng cho thấy ba kỳ vọng khác nhau ("mẹ giữ tiền hộ", "không ai quyết thay mình", và "mẹ cấm con"), đồng thời người đã đi làm có thể thấy hình ảnh này hơi trẻ con. Vì vậy **"Chi tiêu thông minh như mẹ"** được giữ làm phương án chiến dịch thứ hai, chờ kết quả kiểm chứng ở đợt thí điểm.

Không truyền thông bằng các câu dễ gây hiểu lầm: không hứa "AI lập kế hoạch thay bạn", không nêu lãi khi mức lãi chưa được MoMo xác nhận, và không dùng bất kỳ câu nào gợi ý vay.

### 5.6 Điểm tiếp cận

Momchi chỉ xuất hiện trong app MoMo, ở những lúc người dùng đang nghĩ về tiền, theo thứ tự ưu tiên:

| # | Khoảnh khắc                                        | Lời mời                                                                        |
| - | ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1 | Tiền về (lương, gia đình chuyển)              | "Chia luôn theo 40/60 của bạn nhé?"                                          |
| 2 | Tạo Quỹ thứ hai                                   | "Để Momchi gợi ý cách chia cho cả hai Quỹ nhé?"                          |
| 3 | Góp tiền vào Quỹ nhóm                           | "Chia luôn tiền riêng của bạn nhé?"                                        |
| 4 | Cuối tháng, sau Moni nhìn lại                    | "Tháng này lố 1,2 triệu ở Ăn uống. Để Momchi giữ mức cho tháng sau?" |
| 5 | Quỹ chi tiêu sắp cạn hoặc thanh toán sắp lỗi | Mở "Cần tiền gấp"                                                            |

### 5.7 Kích hoạt: đưa người dùng tới lần dùng đầu tiên

| Bước                      | Trải nghiệm                                                                                                                          |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Vào                        | Từ một điểm chạm ở trên, không phải từ menu                                                                                  |
| Một màn hình bắt đầu  | Momchi đọc lịch sử và hỏi "bạn đang chia thế nào?" để dựng kế hoạch quanh quy tắc người dùng đã có               |
| Duyệt một chạm           | "Dùng kế hoạch này", mặc định ở mức "Hỏi trước khi làm"                                                                   |
| Giá trị đầu tiên       | Lần thanh toán đầu tiên được trừ đúng Quỹ; Tổng quan hiện "An tâm đến ngày …" và một dòng so với tháng trước |
| Khoảnh khắc thuyết phục | Lần đầu thiếu tiền được gom đủ bằng một nút                                                                               |
| Nâng dần mức tự động  | Momchi chỉ hỏi nâng mức sau nhiều lần người dùng duyệt cùng một việc, và không bao giờ tự nâng                       |

### 5.8 Truyền thông

Các vòng lan truyền không cần quảng cáo và không bao giờ để lộ số dư:

| Vòng                                                    | Cách hoạt động                                                                                                                                                                                                       | Động lực của người dùng                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Chia sẻ luật chơi                                     | Người dùng chia sẻ quy tắc của mình ("40/60, cất tiền thừa cuối tháng") dưới dạng thẻ hoặc đường dẫn; bạn bè bấm vào là có kế hoạch theo quy tắc đó. Chỉ có tỉ lệ, không có số tiền | Ai cũng có quy tắc riêng và thích so với bạn bè                                          |
| Lời mời trong Quỹ nhóm                               | Mỗi Quỹ nhóm có 3–20 thành viên; lúc góp tiền, Momchi mời chia tiền riêng                                                                                                                                   | Nhóm đã có sẵn trong MoMo                                                                    |
| Nhà Mình                                               | Ba mẹ tạo nhà, gửi mã mời cho con và cho ba hoặc mẹ còn lại; mỗi người vào bằng tài khoản riêng                                                                                                       | Ba mẹ là người chuyển tiền và muốn yên tâm                                              |
| Lì xì qua QR của con                                  | Mỗi con có QR riêng; họ hàng quét, nhập tiền kèm lời chúc; ra Giêng con và ba mẹ cùng chia vào các ngăn                                                                                                | Lì xì là dịp cả họ cùng chuyển tiền cho con, mỗi năm một lần                         |
| Lời nhờ gia đình khi cần gấp                       | Quỹ nhóm tạm thời kèm đường dẫn mời và lời nhắc xác minh                                                                                                                                                   | Đưa người thân vào MoMo đúng lúc cần                                                    |
| Thẻ cuối tháng "Tháng này mình giữ được luật" | Chỉ có tỉ lệ giữ đúng và số ngày an tâm; người dùng tự chọn chia sẻ                                                                                                                                     | Khoe được thành tích mà không lộ tiền; gắn với chủ đề "Hết hấp hối cuối tháng" |

---

## 6. Thí điểm và lộ trình

### 6.1 Thí điểm ba tháng

Chúng tôi đề xuất không dự phóng doanh thu, mà thí điểm ba tháng với nhóm người dùng ra mắt, so với một nhóm đối chứng có cùng đặc điểm nhưng không bật Momchi.

| Câu hỏi                                                       | Chỉ số                                                                                            |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Kế hoạch riêng có đúng với từng người không?             | Tỉ lệ duyệt kế hoạch mà sửa tối đa một thẻ; số thẻ sửa theo từng nhịp thu nhập           |
| Người dùng có muốn trừ đúng Quỹ tự động không?     | Tỉ lệ bật trừ đúng Quỹ lúc duyệt                                                           |
| Người dùng có dám dùng ứng cứu không?                  | Tỉ lệ dùng nút gom tiền ở "Cần tiền gấp" khi thiếu tiền; tỉ lệ duyệt đề xuất gom   |
| Người dùng có mất cảm giác làm chủ không?             | Điểm "tôi làm chủ tiền của mình" trước và sau; mức tự động người dùng chọn       |
| Hình ảnh "như mẹ" là được chăm sóc hay bị quản lý? | Khảo sát cuối đợt                                                                              |
| Momchi đoán có đúng không?                                | Tỉ lệ "Đổi Quỹ"                                                                                |
| MoMo có được lợi không?                                   | Số dư Quỹ, số giao dịch MoMo, tỉ lệ quay lại sau 7 và 90 ngày, so với nhóm đối chứng |
| Người dùng có muốn dùng tiếp không?                     | "Bạn có bật Momchi nếu có trong MoMo?"                                                         |

Riêng với **Nhà Mình (con dưới 15 tuổi)**, nhóm thử nghiệm sẽ là một nhánh phụ huynh đang dùng MoMo (kiểm chứng riêng trước khi đưa lên Quỹ thật ở giai đoạn 2), đo bằng: tỉ lệ mục tiêu con tự mua được, số ngày trung bình tới khi mua, tỉ lệ đặt mục tiêu thứ hai, và đánh giá lại của phụ huynh cho câu "dạy con để dành khó ở đâu?" sau ba tháng.

Phễu kích hoạt được đo từ điểm chạm, tới khi có kế hoạch, duyệt kế hoạch, thanh toán đầu tiên trừ đúng Quỹ, và quay lại sau bảy ngày. Định vị được kiểm bằng ba bài thử: người dùng xem Tổng quan năm giây rồi nói lại Quỹ đang lo gì cho mình; người dùng xem kế hoạch rồi trả lời "kế hoạch này có đúng với cách tôi tiêu tiền không"; sau một ngày, người dùng còn nhớ câu nào; và người dùng chọn câu chiến dịch nào khiến họ muốn thử.

### 6.2 Lộ trình

| Giai đoạn                                      | Phạm vi                                                                                                                                                                                                                                                                                                                                                                                     | Mục tiêu                                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **0 · Bản mẫu** (đã có)              | Phân tích, kế hoạch Quỹ, tám loại quy tắc, trừ đúng Quỹ, ứng cứu hai lớp, trò chuyện, lớp an toàn, quyền và hoàn tác, Lịch tiền; Quỹ nhóm tạm thời khi cần gấp (ghi góp, rút về ví); Nhà Mình với mã mời, vai ba mẹ và con trên tài khoản riêng, và luồng con dưới 15 tuổi (việc nhà có thưởng, mục tiêu con tự mua, sổ lì xì) | Kiểm chứng giả định cốt lõi: người dùng có tin giao quyền cho trợ lý trên tiền của mình |
| **1 · Thí điểm với chủ nhiều Quỹ** | Kết nối Quỹ thật; nạp tức thì từ đúng Quỹ phía MoMo; bước hỏi quy tắc có sẵn; câu nhắc lúc trả; mặc định ít Quỹ; nhắc trước khi gói dùng thử tự gia hạn; lãi thật trên Quỹ                                                                                                                                                                            | Thay mô phỏng bằng tiền thật; giải quyết trực tiếp lý do người dùng vẫn làm tay            |
| **2 · Quỹ nhóm có quy tắc**           | Nhà Mình trên Quỹ thật, với quy tắc nạp hằng tháng cho con; con đủ 15 tuổi chuyển sang ví riêng, giữ lịch sử để dành; quy tắc cho Quỹ cặp đôi; nhắc đóng, xem ai đã đóng đủ; Phó quỹ chi theo quy tắc                                                                                                                                                 | Đưa giá trị cá nhân trở lại Quỹ nhóm, nơi Quỹ mạnh nhất                                     |
| **3 · Phân khúc mới**                  | Người có thu nhập theo ngày (tài xế công nghệ, người bán nhỏ): làm đều thu nhập, tách vốn làm ăn với tiền sinh hoạt                                                                                                                                                                                                                                                  | Dùng lại cùng lõi quy tắc và nhịp chi tiêu cho nguồn thu nhập khác                             |

---

## 7. Rủi ro và cách giảm thiểu

| Rủi ro                                                              | Mức độ                | Cách giảm thiểu                                                                                                                                                                                    |
| -------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tiền chính của người dùng nằm ở ngân hàng, không qua MoMo | Cao                      | Nhắm vào tiền tiêu hằng ngày, không phải toàn bộ lương; coi khoản tự chuyển từ ngân hàng sang là một lần "tiền về"; gợi ý chuyển đúng số cần vào ngày lương         |
| Người dùng không chịu giao quyền gom tiền cho trợ lý        | Cao                      | Mặc định hỏi trước; bắt đầu bằng những việc không làm được bằng tay; hoàn tác 24 giờ; người dùng tự quyết khi nào nâng mức                                               |
| Đề xuất lệch thực tế làm mất niềm tin                       | Trung bình              | Kế hoạch theo nhịp chi thật; code kiểm tra mọi con số; trộn dần ước tính với số thật cho tài khoản mới                                                                              |
| Chất lượng và tốc độ của AI                                  | Trung bình              | AI không quyết định tiền; mọi chỗ dùng AI có dự phòng bằng code; theo dõi độ trễ và tỉ lệ đề xuất đạt kiểm tra                                                               |
| Lãi Quỹ thấp hơn hũ ngân hàng                                 | Trung bình              | Không cạnh tranh bằng lãi: Momchi giữ tiền sắp tiêu, nơi tính thanh khoản quan trọng hơn lãi                                                                                            |
| Đối thủ đã có hũ chứa tiền                                  | Trung bình, đang tăng | Cạnh tranh bằng lớp trợ lý và dữ liệu thanh toán mà ngân hàng khó có                                                                                                                    |
| Lừa đảo lợi dụng lời nhờ gia đình hoặc chuyển tiền gấp  | Trung bình              | Lời nhắc xác minh trong mọi lời nhờ; kiểm tra dấu hiệu trước khi chuyển; tin nhắn đáng ngờ không qua AI; giai đoạn 1 thêm thời gian chờ với khoản lớn và người giữ khóa |
| Quá nhiều tính năng làm người dùng bối rối                 | Trung bình              | Mỗi màn hình một nút chính; ít Quỹ mặc định; Momchi chỉ xuất hiện ở đúng khoảnh khắc                                                                                               |

---

## Phụ lục

### A. Hiện trạng bản mẫu

*Lưu ý: bản mẫu chạy mô phỏng, không kết nối tiền thật hay ví MoMo thật.*

| Hạng mục                                     | Kết quả                                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kiểm thử                                     | 1.635 kiểm thử backend, 872 kiểm thử frontend đạt; mọi quy tắc có kiểm thử bảo toàn tiền                                                                                                                                                                        |
| Mô phỏng 10 hồ sơ                          | 10/10 khoản gấp giải được bằng tiền trong Quỹ; 0/10 phải mượn Quỹ Nhà; 49/50 thanh toán thử trừ đúng Quỹ; 10/10 bảo toàn tiền sau 30 ngày                                                                                                             |
| Trò chuyện (54 tình huống, model nội bộ) | 85–87% đạt; trả lời số liệu 8/8, hành động 10–11/11; thời gian phản hồi p95 khoảng 10,5 giây (95% lượt phản hồi dưới mức này). Các câu hỏi gợi ý sẵn được trả lời ngay bằng code, không chờ AI                                          |
| Lập kế hoạch bằng AI (model nội bộ)      | 3/3 lượt gọi trực tiếp đạt kiểm tra sau 1–2 lần thử (9/12 lượt còn lại dùng bản kế hoạch AI đã lưu cache; 0 lượt phải rơi về bản thay thế bằng code). Khi AI không đạt hoặc quá thời gian, hệ thống luôn có bản thay thế bằng code |
| Lời giải thích khi ứng cứu                | 9/9 đạt; không có câu cấm, không có con số thiếu nguồn                                                                                                                                                                                                             |
| Phân loại giao dịch lạ (150 mô tả khó)  | 7,3% khi chỉ dùng từ khóa; 76,7% khi có AI                                                                                                                                                                                                                               |
| Giao diện                                     | Sau đợt tinh gọn giao diện, màn hình bắt đầu rút từ khoảng 1.640 chữ và 68 nút còn 472 chữ và 12 nút; màn hình Tổng quan từ 624 chữ còn 251 chữ                                                                                                     |

Ba hồ sơ demo (Bình — sinh viên, An — nhân viên văn phòng, Chi — làm tự do) là dữ liệu tổng hợp sáu tháng, dựng theo chân dung người dùng B của case và ba nhịp thu nhập; không phải người thật.

### B. Nghiên cứu thứ cấp

Loại nguồn: [K] khảo sát độc lập, [N] nghiên cứu, [D] doanh nghiệp tự công bố (chưa kiểm độc lập), [P] văn bản pháp lý. Đường dẫn truy cập 12/2026.

| Tín hiệu | Số liệu | Nguồn |
|---|---|---|
| Tiết kiệm trên 10% thu nhập | 82% | [K] UOB, *ASEAN Consumer Sentiment Study 2025 – Vietnam* (6/2025, n=1.000 tại VN): https://www.uobgroup.com/asean-insights/articles/acss-2025-vietnam.page |
| Thấy khó trang trải hơn vì lạm phát | 84% | [K] Sun Life, *Financial Resilience Index 2026* (công bố 7/2026), qua An Ninh Thủ Đô 03/07/2026: https://anninhthudo.vn/nguoi-tieu-dung-viet-thich-ung-tot-truoc-nhung-bien-dong-chi-phi-sinh-hoat-post658406.antd |
| Không có kế hoạch tài chính, hoặc chỉ lập dưới một năm (hai nhóm gộp) | 61% | [K] Sun Life 2026, như trên; VietnamFinance 11/07/2026: https://vietnamfinance.vn/31-nguoi-viet-co-nang-luc-tai-chinh-cao-vuot-singapore-malaysia-d147420.html |
| Dùng app tài chính chủ yếu để theo dõi | 77,3% | [N] Trinh K. C. & Pham Q. A. (2025), "The trend of using personal finance management apps among young people", *GSAR Journal of Economics, Business and Management* 4(6): 28–36: https://gsarpublishers.com/wp-content/uploads/2025/06/GSARJEBM882025-Gelary-script.pdf. Mẫu thuận tiện 255 người; các tỉ lệ ở ba dòng này chỉ tính trên khoảng 21–22 người |
| Thấy app không cải thiện thói quen chi tiêu | 52,4% | [N] Trinh & Pham 2025, như trên |
| Lo bảo mật thông tin | 42,9% | [N] Trinh & Pham 2025, như trên |
| Người lớn nhớ lại mình được dạy để dành khi nhỏ: khả năng để dành cao hơn (tương quan, không phải nhân quả) | ~16% (số tiền để dành cao hơn ~30%) | [N] Bucciol A. & Veronesi M. (2014), "Teaching children to save: What is the best strategy for lifetime savings?", *Journal of Economic Psychology* 45: 1–17, doi:10.1016/j.joep.2014.07.003 (dữ liệu hộ gia đình Hà Lan, hồi tưởng) |
| Năng lực nền của thói quen với tiền hình thành sớm | phần lớn trước 7 tuổi | [N] Whitebread D. & Bingham S. (2013), *Habit Formation and Learning in Young Children*, báo cáo tổng quan cho Money Advice Service (Anh): https://maps.org.uk/content/dam/maps-corporate/en/our-work/mas-habit-formation-and-learning-in-young-children-may-2013.pdf |
| Người trưởng thành Việt Nam đạt chuẩn hiểu biết tài chính (trả lời đúng ≥3/4 câu) | 24% (trung bình thế giới ~33%) | [K] Klapper, Lusardi & van Oudheusden (2015), *S&P Global FinLit Survey*, dữ liệu 2014: https://gflec.org/wp-content/uploads/2015/11/Finlit_paper_16_F2_singles.pdf |
| Giao dịch không tiền mặt, 9 tháng đầu 2025 so với cùng kỳ | +43,32% về số lượng, +24,23% về giá trị | [D] Ngân hàng Nhà nước, qua SGGP: https://www.sggp.org.vn/giao-dich-khong-tien-mat-dat-260-trieu-ty-dong-trong-9-thang-post824366.html |
| Quy mô MoMo | Hơn 30 triệu người dùng (11/2025) | [D] MoMo, thông cáo 15 năm: https://www.momo.vn/tin-tuc/thong-cao-bao-chi/15-nam-momo-hanh-trinh-chuyen-minh-cung-su-lon-8211 |
| Mức phổ biến của MoMo | 61% đáp viên đang dùng (Q4/2024, n>1.400; Q1/2023 là 68%) | [K] Decision Lab, *Connected Consumer Q4 2024*, qua Fintech News Singapore 30/04/2025: https://fintechnews.sg/110658/vietnam/fintech-platforms-in-vietnam-lose-momentum-to-bank-apps/ |
| Hạn mức Quỹ MoMo | Tối đa 10 Quỹ làm Chủ quỹ, tổng số dư 100 triệu đồng; tối đa 3 Phó quỹ | [D] MoMo, 08/01/2025: https://www.momo.vn/tin-tuc/khuyen-mai/quy-nhom-momo-da-nang-cap-lam-chu-toi-10-quy-tich-7082 ; MoMo, 03/11/2025: https://www.momo.vn/tin-tuc/thong-bao/ban-tin-gop-y-va-tinh-nang-moi-thang-10-2025-8097 |
| Ngân hàng số đẩy mạnh AI tư vấn và quỹ tách tiền | Techcombank–Personetics: >52 triệu lời khuyên tới >4 triệu khách (6/2024); Techcombank Quỹ cá nhân: mỗi quỹ có số tài khoản riêng, chi bằng chuyển khoản/QR, lãi tới 5,5%/năm; MB BeeRich: 23,5% đáp viên đang dùng | [D] Techcombank Keynote 28/06/2024: https://techcombank.com/thong-tin/thong-bao/su-kien-cong-nghe-techcombank-keynote-danh-dau-ky-nguyen-ngan-hang-the-he-moi-tren-nen-tang-ai ; [D] https://techcombank.com/lp/quy-ca-nhan ; [K] Mibrand 5/2026 (n≈900, 18–60 tuổi, HN/HCM/ĐN), qua VTC News: https://vtcnews.vn/mb-beerich-thanh-nen-tang-quan-ly-tai-chinh-ca-nhan-dan-dau-ve-muc-do-nhan-biet-ar1022614.html |
| Quy mô ứng dụng quản lý chi tiêu tại Việt Nam | Sổ Thu Chi MISA hơn 2,5 triệu lượt tải; Money Lover 18,2% đáp viên đang dùng; MoMo Quản lý chi tiêu >3 triệu người dùng/tháng | [D] https://sothuchi.misa.vn/ ; [K] Mibrand 5/2026, như trên; [D] https://www.momo.vn/quan-ly-chi-tieu |
| Làn sóng app quản lý chi tiêu mới cho người trẻ (AI và lịch tiền) | Rolly: từng là app tài chính được tải nhiều nhất trên App Store VN (11/2024), hiện 4,8★ (~13.000 xếp hạng); Monii: 4,9★ (288 xếp hạng, hạng 73 Tài chính miễn phí, 12/2026) | VietnamFinance 26/11/2024: https://vietnamfinance.vn/quan-gia-tai-chinh-tich-hop-ai-gay-sot-vi-biet-mang-nguoi-tieu-dung-d119325.html ; App Store VN: https://apps.apple.com/vn/app/id6636525257 , https://apps.apple.com/vn/app/monii-money-calendar/id6803572087 |
| Chi tiêu theo nhóm thu nhập (đầu vào ước tính cho tài khoản mới) | Cơ cấu chi đời sống theo nhóm thu nhập và khu vực | [K] Cục Thống kê, *Kết quả Khảo sát mức sống dân cư Việt Nam năm 2024*: https://www.nso.gov.vn/wp-content/uploads/2026/03/Sach-Khao-sat-muc-song-dan-cu-2024.pdf ; biểu số liệu: https://www.nso.gov.vn/wp-content/uploads/2025/05/bieu-so-lieu-cong-bo-ksms2024.xlsx |
| Quy định ví điện tử | Người từ đủ 15 đến dưới 18 tuổi tự mở ví bằng CCCD và eKYC; tiết kiệm, đầu tư, vay chỉ từ đủ 18 tuổi | [P] Thông tư 40/2024/TT-NHNN, sửa đổi bởi Thông tư 41/2025/TT-NHNN; [D] MoMo, hỏi đáp: https://www.momo.vn/hoi-dap/toi-chua-du-18-tuoi-co-the-dang-ky-thanh-toan-qua-momo-bang-cach-nao |

### C. Câu hỏi nghiên cứu cho đợt tiếp theo

- "Momchi gom tiền từ các Quỹ khi bạn cần gấp, bạn duyệt một lần": hỏi toàn bộ người tham gia.
- Mức lãi hoặc ưu đãi nào đủ để bạn chuyển một phần tiền từ ngân hàng sang Quỹ?
- Bạn muốn Momchi hỏi trước mọi việc, hay chỉ những việc lớn?
- Hình ảnh "như mẹ" khiến bạn thấy được chăm sóc hay bị quản lý? Bạn muốn xưng hô thế nào?
- Khảo sát phụ huynh (13 phản hồi) chưa hỏi về thưởng tiền cho việc nhà và chưa đủ để tách theo độ tuổi của con: mở rộng mẫu, tách riêng nhóm con dưới 15 tuổi.
- Phụ huynh muốn thưởng tiền cho việc thêm, hay thưởng sao cho mọi việc? Trần thưởng mỗi tuần bao nhiêu là hợp lý?
