# Momchi: trợ lý giữ quy tắc tiền trên Quỹ MoMo

**Đề xuất sản phẩm** · Tháng 12/2026

---

## Tóm tắt

Người dùng Quỹ MoMo đang tự dùng Quỹ để tách tiền riêng: theo số liệu case, tỉ lệ người dùng Quỹ một chủ có từ hai Quỹ trở lên trong tháng tăng từ 19,6% (1/2025) lên 26,2% (9/2026), tương đương khoảng 103.000 người. Quỹ giúp họ chia tiền thành từng ngăn có nhãn, nhưng không giữ được quy tắc giữa các ngăn. Mọi việc chuyển, gom, bù đều làm bằng tay, và theo lời một người dùng, "Quỹ giống chỗ để cất, chưa limit được chi tiêu".

Mười ba buổi phỏng vấn người dùng cho thấy cùng một bức tranh. Người dùng không thiếu chỗ để tiền và không thiếu quy tắc: tám quy tắc chia tiền khác nhau xuất hiện trong mười ba người, nhưng phần lớn vẫn lố hoặc hụt vào cuối tháng. Họ muốn có người giữ quy tắc giúp, với một điều kiện: không đồng nào được đi khi họ chưa đồng ý.

**Momchi** là lớp trợ lý chạy trên Quỹ MoMo có sẵn. Momchi đọc lịch sử thanh toán, đề xuất một bộ Quỹ kèm quy tắc, rồi giữ quy tắc đó mỗi ngày: chia tiền khi tiền về, trừ đúng Quỹ khi thanh toán, cất tiền thừa cuối ngày, và gom tiền từ các Quỹ bằng một nút khi người dùng cần gấp. Mọi con số do code tính và bảo toàn tổng tiền; AI chỉ giải thích và soạn đề xuất; mọi lần chuyển tiền đi qua mức quyền người dùng đã chọn, mặc định là hỏi trước, và hoàn tác được trong 24 giờ.

Câu chuyện xuyên suốt đề xuất này: **giữ được quy tắc tiền là một kỹ năng, và kỹ năng thì phải rèn, ở bất kỳ độ tuổi nào.** Người trẻ trong phỏng vấn biết mình muốn chia tiền thế nào nhưng chưa giữ được; phụ huynh trong khảo sát kể con "chưa quý giá trị tiền" vì cần là xin và ba mẹ ít khi từ chối. Momchi đi cùng người dùng ở cả hai đầu. Với người đã có thu nhập, Momchi giữ quy tắc trên Quỹ. Với con dưới 15 tuổi, trong **Nhà Mình**, Momchi là một vòng nhỏ hơn: con chọn món muốn mua, làm việc nhà để nhận thưởng, để dành vào Mục tiêu và tự mua khi đủ tiền. Học để dành từ nhỏ thì lớn lên giữ được quy tắc.

Với MoMo, Momchi làm cho Quỹ trở thành nơi người dùng muốn giữ và dùng tiền hằng ngày: tiền ở lại trong Quỹ lâu hơn, nhiều thanh toán đi qua MoMo hơn vì đó là cách duy nhất để kế hoạch tự cập nhật, và Quỹ nhóm trở thành kênh đưa người dùng mới vào. Về lâu dài, những đứa trẻ tập để dành trong Nhà Mình hôm nay là người dùng MoMo đã có sẵn thói quen tài chính khi đủ tuổi mở tài khoản riêng. Momchi miễn phí cho người dùng, xây hoàn toàn trên năng lực Quỹ hiện có, và không kiếm tiền bằng cho vay, khuyến mãi ngoài chu kỳ mua hay dữ liệu.

Chúng tôi đề xuất ra mắt với nhóm người đã có từ hai Quỹ và đã thanh toán chi tiêu hằng ngày bằng MoMo, qua các điểm chạm trong app ở đúng lúc họ đang nghĩ về tiền, và thí điểm ba tháng có nhóm đối chứng trước khi mở rộng.

| Hạng mục | Nội dung chính | Mục |
|---|---|---|
| Người dùng và cơ hội ưu tiên | Người đã có quy tắc chia tiền nhưng không giữ được; JTBD; căn cứ lựa chọn; kỹ năng để dành bắt đầu từ nhỏ (khảo sát phụ huynh) | 1, 2 |
| Giá trị đề xuất và định vị | "Tiền một chỗ. Mỗi đồng một hướng."; vì sao chọn Quỹ; mở rộng từ nền tảng Quỹ | 3 |
| Hướng giải pháp | Agent gom Quỹ ở bốn thời điểm; phương án đã cân nhắc; giả định và trade-off | 4 |
| Giá trị cho MoMo và cách tiếp cận thị trường | Cơ chế tạo giá trị (gồm nuôi khách hàng tương lai qua Nhà Mình), tính khả thi, lợi thế; nhóm ra mắt, thông điệp, điểm chạm, kích hoạt | 5 |
| Thí điểm, lộ trình và rủi ro | Chỉ số, giả thuyết cần kiểm, các giai đoạn, rủi ro chính | 6, 7 |

---

## 1. Bối cảnh: Quỹ đang được dùng khác với thiết kế ban đầu

Quỹ MoMo được xây cho **tiền nhóm**: góp tiền nhà, tiền đi chơi, quỹ cặp đôi, quỹ gia đình. Hơn nửa triệu Quỹ nhiều thành viên hoạt động mỗi tháng, tăng khoảng 78% so với đầu năm 2025. Song song đó, người dùng đã đi trước sản phẩm và dùng nhiều Quỹ cho **tiền của riêng mình**.

| Tín hiệu (số liệu case Quỹ MoMo) | 1/2025 | 9/2026 |
|---|---|---|
| Người dùng Quỹ một chủ có từ 2 Quỹ trở lên trong tháng | 19,6% | **26,2%** |
| Người dùng Quỹ một chủ có từ 3 Quỹ trở lên trong tháng | 5,6% | **10,7%** |
| Số người có ít nhất hai Quỹ | | **~103.000** |
| Cặp Quỹ phổ biến nhất | | **Chi tiêu + Mục tiêu** (~42%) |

Người dùng coi Quỹ như những phong bì có nhãn để mục đích này không lấn sang mục đích khác. Nhưng phong bì không tự giữ quy tắc. Người dùng B trong case, một sinh viên có sáu Quỹ, cho thấy cái giá của việc giữ quy tắc bằng tay: mỗi sáng rút đúng 280.000đ từ Quỹ chi tiêu ra ví, mỗi tối chuyển phần dư sang Quỹ sinh lời, ghi khoản bạn nợ và ngân sách ngày trong Apple Notes, và cố ý trả Netflix bằng tay để không quên hủy gói dùng thử. B làm thủ công không phải vì thích, mà vì đó là cách duy nhất để vẫn là người quyết định.

**Câu hỏi sản phẩm** vì vậy không phải là "làm sao để người dùng tạo thêm Quỹ", mà là **làm sao để những Quỹ người dùng đã tạo tự vận hành theo quy tắc của họ, mà họ vẫn giữ quyền quyết định.**

---

## 2. Người dùng và cơ hội ưu tiên

### 2.1 Phương pháp

| Nguồn | Phạm vi |
|---|---|
| Phỏng vấn sâu | 13 người, 07–09/12/2026, khoảng 3 giờ ghi âm; chủ yếu sinh viên và người mới đi làm |
| Khảo sát phụ huynh | 6 phản hồi cho câu hỏi mở "Anh/chị thấy việc dạy con để dành tiền hiện nay khó ở đâu?" |
| Nghiên cứu thứ cấp | Khảo sát UOB 2025, Sun Life 2026, Trinh & Pham 2025 (255 người); trang sản phẩm của các đối thủ; nghiên cứu về giáo dục tài chính cho trẻ (Bucciol & Veronesi 2014, Whitebread & Bingham 2013) |
| Số liệu case | Số liệu Quỹ MoMo 9/2026 do đề bài cung cấp |
| Dữ liệu mô phỏng | 10 hồ sơ thu nhập 5,1–30 triệu đồng chạy qua bản mẫu Momchi |

Mẫu phỏng vấn nhỏ và câu hỏi không giống hệt nhau giữa các buổi. Vì vậy các con số dạng "x/13" trong đề xuất này là số người **có nhắc tới** một ý, không phải tỉ lệ khảo sát. Chúng tôi dùng phỏng vấn để hiểu hành vi và động cơ, và dùng số liệu case để ước lượng quy mô.

### 2.2 Phát hiện chính

| # | Phát hiện | Mức độ | Biểu hiện |
|---|---|---|---|
| 1 | Tiền chính nằm ở ngân hàng; MoMo là kênh thanh toán và săn ưu đãi | ~8/13 | Một người trả qua 4–5 kênh và thấy thống kê từng ví "gần như không có ý nghĩa" |
| 2 | Không biết tiền đã đi đâu; lố hoặc hụt cuối tháng | ~9/13 | Một người nghĩ mình tiêu 11 triệu, sao kê ra 18–19 triệu; tuần cuối tháng được gọi là "hấp hối" |
| 3 | Có quy tắc trong đầu nhưng không có gì giữ | 8 quy tắc khác nhau | 40/60; chia lương làm hai; 500k/tuần nhưng để chung một chỗ |
| 4 | Ngại thao tác tay; công cụ ghi chép đều bị bỏ dở | ~8/13 | "Quên nhập một lần là lệch"; chia hũ "mệt" |
| 5 | Muốn tự động, nhưng phải được hỏi trước | Nhiều người | "Nó phải hỏi tao có đồng ý không" |
| 6 | Không biết hết tính năng đã có; giao diện quá tải | ~8/13 | Không biết Quỹ tạo được nhiều ngăn; MoMo "như một nồi cám" |
| 7 | Tiền nằm nhiều nơi thì phải gom tay, nên người ta quay về một chỗ | 3 người kể chi tiết | Từ 7–8 ví về 1–2; trả 525k khi MoMo có 500k và ngân hàng có 30k |
| 8 | Quỹ nhóm được dùng nhiều; khó ở quyền chi và theo dõi | 4 đang dùng, 7/13 từng cầm tiền chung | "Không track được ai mua cái gì"; quên đóng, đóng thiếu |
| 9 | Lãi và ưu đãi kéo người dùng mạnh hơn tính năng quản lý | 3 người | Rời một sản phẩm tích lũy khi lãi giảm; thích ý "rút một ngăn, các ngăn khác vẫn sinh lời" |

Có một nhóm khoảng 4/13 người chi ít, đều, tự nhớ được, và cho rằng tiết kiệm "là do ý thức". Nhóm này không có nhu cầu rõ và nằm ngoài phạm vi ra mắt.

Nghiên cứu thứ cấp củng cố cùng hướng: 77,3% người dùng app tài chính dùng chủ yếu để theo dõi, 52,4% lo thói quen chi tiêu không cải thiện, và 42,9% lo về bảo mật (Trinh & Pham 2025). Theo dõi đã có nhiều sản phẩm làm; **bước từ thông tin sang hành động trên tiền thật** thì chưa.

### 2.3 Phân khúc

Chúng tôi phân khúc theo **cách người dùng đối xử với tiền và với Quỹ**, không theo tuổi hay nghề nghiệp.

| Phân khúc | Đặc điểm | Thiếu gì | Ưu tiên |
|---|---|---|---|
| **A. Chủ nhiều Quỹ cá nhân, chi tiêu qua MoMo** | Đã tách tiền thành Quỹ (thường Chi tiêu + Mục tiêu); thanh toán hằng ngày bằng MoMo; có quy tắc nhưng không giữ được | Người giữ quy tắc và gom tiền giữa các Quỹ | **Ra mắt** |
| **B. Người dùng Quỹ nhóm** | Quen Quỹ qua tiền nhà, đi chơi, gia đình; tiền riêng vẫn để chung trong ví | Một chỗ và một quy tắc cho tiền riêng | Mở rộng thứ hai |
| **C. Người giữ tiền chính ở ngân hàng** | Dùng nhiều kênh; MoMo chủ yếu để trả | Lý do đủ mạnh để chuyển tiền vào Quỹ (lãi, kế hoạch một chạm) | Sau khi có lãi thật trên Quỹ |

Momchi cũng điều chỉnh hành vi theo **nhịp thu nhập**: tiền gia đình chuyển đều kèm việc làm thêm thất thường, lương cố định, hoặc thu nhập tự do không đều. Với thu nhập không chắc chắn, Momchi không coi khoản tiền chưa về là tiền đã có.

### 2.4 Việc người dùng cần làm (JTBD)

| Khi… | Tôi muốn… | Để… |
|---|---|---|
| tiền về (lương, gia đình chuyển) | tiền tự chia theo quy tắc tôi đã có | không phải nhớ và chuyển tay mỗi lần |
| thanh toán | khoản đó trừ đúng ngăn, và được nhắc nếu ngăn sắp cạn | biết thật sự còn bao nhiêu cho ăn uống, đi lại |
| cần tiền gấp | biết ngay lấy từ đâu mà không đụng tiền nhà, rồi trả lại một lần | khỏi mở từng nơi chuyển từng khoản |
| cuối tháng | thấy tháng này so với tháng trước và vì sao lệch | điều chỉnh được tháng sau |
| góp tiền chung | tiền riêng của tôi cũng có chỗ và có quy tắc | tiền chung và tiền riêng không lẫn vào nhau |
| trong mọi trường hợp | không đồng nào đi khi tôi chưa đồng ý | không lo AI tiêu tiền thay tôi |

**Vấn đề trọng tâm:** quy tắc chia tiền đã có sẵn trong đầu người dùng, nhưng không có gì giữ nó trên tiền thật, và việc gom tiền giữa các ngăn đang làm hoàn toàn bằng tay. Đây cũng là nghịch lý của phân khúc A: những người chia tiền ra nhiều nơi nhất lại là những người thấy phiền nhất. Nhiều Quỹ chỉ bền khi người dùng **không phải tự gom**.

### 2.5 Các lựa chọn thay thế hiện nay

| Cách người dùng đang làm | Điểm mạnh | Hạn chế |
|---|---|---|
| Để chung một chỗ (ví hoặc ngân hàng) | Đơn giản | Quy tắc chỉ nằm trong đầu, không giữ được |
| App ghi chép (Misa, Money Lover, MoneyOi) | Phân loại, báo cáo | Chia tiền trên giấy; phải nhập tay; bỏ dở khi quên |
| MoMo Quản lý chi tiêu và Moni | Tự phân loại bằng AI, ngân sách, cảnh báo | Tiền vẫn chung một ví; không chia, không trừ đúng ngăn |
| Hũ ngân hàng (Timo, VPBank NEO) | Tách tiền thật, có lãi | Không thấy merchant lúc trả; không gom khi thiếu |
| Quỹ MoMo hiện nay | Tách tiền thật, làm nguồn thanh toán, có Quỹ nhóm | Chia, gom, cất đều làm tay |
| Nhiều ví, nhiều app | Tận dụng ưu đãi | Phải gom tay; người dùng bỏ dần về một chỗ |

### 2.6 Căn cứ lựa chọn cơ hội

Ba nguồn dữ liệu độc lập cùng chỉ về một cơ hội:

1. **Số liệu case** cho thấy hành vi đã có và đang tăng nhanh: tỉ lệ dùng từ ba Quỹ gần như tăng gấp đôi trong 20 tháng. Momchi không cần dạy hành vi mới, chỉ cần thay phần việc tay.
2. **Phỏng vấn** cho thấy nỗi đau nằm ở khâu giữ quy tắc và gom tiền, không nằm ở khâu theo dõi: 7/13 người có quy tắc nhưng không giữ được.
3. **Nghiên cứu thứ cấp và phân tích đối thủ** cho thấy khoảng trống: chưa sản phẩm nào vừa giữ tiền thật, vừa giữ quy tắc trên tiền đó, vừa hỏi người dùng trước khi làm.

Các cơ hội khác đã được cân nhắc và để lại sau:

| Cơ hội | Lý do chưa chọn |
|---|---|
| Thêm báo cáo, phân tích chi tiêu | Moni và Quản lý chi tiêu đã làm tốt; người dùng theo dõi nhiều mà không đổi được hành vi |
| Kéo tiền lương từ ngân hàng về MoMo | Cần lãi thật và lý do đủ mạnh; chưa có dữ liệu về mức lãi đủ để người dùng chuyển |
| Quản lý Quỹ nhóm bạn bè | Nỗi đau rõ nhưng là bài toán khác với tiền riêng; dùng làm cửa vào ở giai đoạn sau |
| Gom số dư từ ngân hàng và ví khác | Cần tích hợp bên ngoài; không khả thi trong 6 tháng |

### 2.7 Kỹ năng bắt đầu từ nhỏ: góc nhìn phụ huynh

Phát hiện số 3 cho thấy người trẻ có quy tắc nhưng không giữ được. Câu hỏi tiếp theo là kỹ năng giữ quy tắc hình thành từ khi nào. Nghiên cứu về giáo dục tài chính cho trẻ trả lời: thói quen với tiền hình thành từ khoảng 3 đến 7 tuổi (Whitebread & Bingham 2013). Trẻ được ba mẹ dạy để dành thì khi trưởng thành có khả năng để dành cao hơn khoảng 16% và để dành nhiều hơn khoảng 30%. Cách dạy hiệu quả nhất là kết hợp tiền tiêu vặt với việc ba mẹ theo dõi và trò chuyện; chỉ cho tiền tiêu vặt thì gần như không có tác dụng (Bucciol & Veronesi 2014).

Khảo sát phụ huynh của nhóm cho cùng một tín hiệu:

| Phản hồi cho câu hỏi "dạy con để dành khó ở đâu?" | Số phụ huynh |
|---|---|
| Nêu một khó khăn cụ thể | 3/6 |
| Thấy không khó | 2/6 |
| Trả lời chưa rõ ý | 1/6 |

Ba khó khăn được nêu là: "các bạn không quý giá trị tiền", "con chưa tự kiếm ra tiền", và "con chưa nhận thấy tầm quan trọng của việc để dành tiền, vì khi con cần sẽ hỏi xin và ba mẹ ít khi từ chối". Sáu phản hồi chưa đủ để nói về tỉ lệ, nhưng ba câu chung một gốc: **tiền đến với con không cần công sức và không cần chờ, nên con chưa có lý do để giữ.**

| Khó khăn | Momchi làm gì trong Nhà Mình (con dưới 15 tuổi) |
|---|---|
| Con chưa tự kiếm ra tiền | Ba mẹ giao việc nhà. Việc thường ngày (dọn giường, soạn cặp) được thưởng sao; "việc thêm" (rửa xe cùng ba) mới được thưởng tiền, có trần mỗi tuần. Không bao giờ trừ tiền hay phạt |
| Cần là xin, ba mẹ ít khi từ chối | Con chọn món muốn mua, ba mẹ đồng ý một lần. Từ đó ba mẹ không phải nói "không", chỉ cần "đợi đủ tiền"; đủ tiền thì con tự mua, không phải xin lại |
| Con chưa quý giá trị tiền | Thanh tiến độ nói bằng việc làm ("Còn 85.000đ, làm thêm 4 việc là đủ"); màn "Con đã tự mua được sau 12 ngày để dành"; tủ đồ con tự mua; sổ lì xì ghi từng Tết |

Mốc 15 tuổi lấy theo Thông tư 17/2024/TT-NHNN: dưới 15 tuổi, tài khoản do người đại diện theo pháp luật mở; từ 15 tuổi, người dùng tự mở. Con dưới 15 dùng ví phụ trong Nhà Mình; con từ 15 tuổi đi theo luồng tiêu vặt hoặc học xa nhà, gần với cách người lớn dùng Quỹ.

---

## 3. Giá trị đề xuất và định vị

### 3.1 Giá trị đề xuất

> **Bạn đã có quy tắc. Momchi giữ nó trên Quỹ của bạn, gom tiền giúp bạn, và hỏi bạn trước mỗi đồng tiền đi.**

| Hôm nay, Quỹ là… | Có Momchi, Quỹ trở thành… |
|---|---|
| Chỗ cất tiền có nhãn | Ngăn có quy tắc: tiền về tự chia, thanh toán trừ đúng ngăn, cuối ngày cất tiền thừa |
| Người dùng tự chuyển qua lại | Momchi gom giúp, người dùng chỉ duyệt |
| Không ngăn được chi tiêu | Khóa để dành, hạn mức tiêu mỗi ngày, cảnh báo trước khi chuyển |
| Thiếu tiền thì tự xoay | Một nút "Gom & thanh toán": tiền của chính bạn trước, rồi tới người thân; vay chỉ là phương án cuối |
| Nhiều ngăn, nhiều con số | Một số tổng và một câu "An tâm đến ngày …" |

### 3.2 Vì sao người dùng chọn Quỹ

Lý do người dùng chọn Quỹ có Momchi thay vì các cách khác nằm ở chỗ Quỹ giữ **tiền thật** và nằm ngay **tại điểm thanh toán**:

- So với **để chung một chỗ**, tiền thật được tách ra và mỗi ngăn có quy tắc riêng.
- So với **app ghi chép**, người dùng không phải nhập tay: mỗi giao dịch MoMo tự vào đúng Quỹ.
- So với **hũ ngân hàng**, MoMo biết merchant ngay lúc trả, kể cả đơn qua ví liên kết như Grab hay Shopee, nên trừ được đúng Quỹ, và gom được khi thiếu.
- So với **nhiều ví**, người dùng vẫn có nhiều ngăn nhưng chỉ nhìn một số tổng và gom bằng một nút.

Lý do này mạnh nhất với người đã chi tiêu qua MoMo, nên đó là phân khúc ra mắt. Với người giữ tiền ở ngân hàng, lý do chỉ đủ mạnh khi Quỹ có lãi thật; đó là điều kiện để mở rộng sang phân khúc C.

### 3.3 Mở rộng giá trị từ nền tảng Quỹ

Momchi không phải một sản phẩm tài chính mới. Momchi là lớp quy tắc đặt lên những gì Quỹ đã có, và nối tiền riêng với tiền nhóm:

- **Dùng lại năng lực sẵn có:** Quỹ cá nhân, Quỹ nhóm, khóa Quỹ, Sinh lời, Quỹ làm nguồn thanh toán, mã QR nhận tiền vào Quỹ. Momchi giữ nguyên mọi hạn mức hiện hành (10 Quỹ mỗi người, phó quỹ chi tối đa 5 triệu đồng mỗi tháng).
- **Từ tiền nhóm sang tiền riêng:** lúc người dùng góp tiền nhà hay tiền đi chơi là lúc tự nhiên để hỏi "chia luôn tiền riêng của bạn nhé?". Quỹ nhóm trở thành cửa vào.
- **Từ tiền riêng sang tiền nhóm:** khi thiếu gấp, Momchi có thể mở Quỹ nhóm tạm thời để gia đình góp, kèm lời nhắc xác minh để phòng lừa đảo. **Nhà Mình** đặt ba mẹ và con trên cùng nền Quỹ, theo hướng đồng hành thay vì kiểm soát: mỗi người dùng tài khoản của mình, vào nhà bằng mã mời, và thành viên không xem được Quỹ hay giao dịch riêng của người khác.
- **Từ tính năng sang thói quen:** hôm nay Quỹ được mở khi có việc. Với Momchi, người dùng có lý do quay lại hằng tuần: lúc tiền về, lúc có việc cần duyệt, lúc cuối tháng.

### 3.4 Định vị

| Vai trò | Câu | Căn cứ |
|---|---|---|
| Câu định vị | **"Tiền một chỗ. Mỗi đồng một hướng."** | Lời của một người dùng: "tiền một chỗ nhưng đi nhiều hướng khác nhau" |
| Lời cam kết | **"Không đồng nào đi khi bạn chưa gật đầu."** | Nỗi lo lớn nhất là bị trừ tiền mà không được hỏi |
| Chủ đề chiến dịch | **"Hết hấp hối cuối tháng."** | Khoảnh khắc ~9/13 người từng trải, bằng chính chữ của họ |
| Tagline sản phẩm | "Bạn đặt luật chơi, Momchi giữ luật giúp bạn." | Mọi người dùng đều có quy tắc riêng và muốn tự quyết |

**Câu định vị đầy đủ:**

> Với người trẻ đã có quy tắc tiêu tiền mà cuối tháng vẫn hấp hối, Momchi là người giữ luật tiền ngay trong MoMo. Momchi chia tiền khi tiền về, trừ đúng Quỹ khi bạn trả, gom đủ khi bạn thiếu, và không đồng nào đi khi bạn chưa gật đầu. Khác Moni, vốn cho bạn nhìn lại tiền đã đi đâu, và khác hũ ngân hàng, vốn chỉ là chỗ để tiền, Momchi giữ tiền đi đúng hướng trước khi nó đi.

Momchi và Moni bổ sung cho nhau: Moni trả lời "tiền đã đi đâu", Momchi trả lời "tiền sẽ đi đâu". Ở giai đoạn ra mắt, Momchi có thể dùng lại phân loại giao dịch của Quản lý chi tiêu làm đầu vào.

### 3.5 Thương hiệu

Momchi định vị bằng **việc làm cho tiền**, không bằng công nghệ: chữ "AI" không giúp người dùng phân biệt Momchi với các trợ lý tài chính khác, và còn làm tăng nỗi lo bị tự ý trừ tiền.

| Yếu tố | Định hướng |
|---|---|
| Tính cách | "Mẹ tâm lý, không phải mẹ quản lý": gợi ý thay vì cằn nhằn, đồng cảm thay vì phán xét |
| Giọng nói | Xưng "Momchi", gọi "bạn"; ngắn, ấm, dùng số của chính người dùng; mỗi đề xuất nói rõ làm gì, vì sao, và nếu không làm thì sao |
| Dấu hiệu nhận diện | Dòng **"An tâm đến ngày …"** trên Tổng quan, như dự báo thời tiết cho tiền. Người dùng nhớ con số ngày của mình, không cần nhớ tính năng |
| Hình ảnh | Ký hiệu nhiều ngăn gom về một khối; màu hồng chủ đạo của app; không mascot, không emoji |

Hình ảnh "mẹ" cần được kiểm chứng trước khi dùng rộng. Lời kể của người dùng cho thấy ba kỳ vọng khác nhau: "mẹ giữ tiền hộ" (khớp với Khóa để dành), "không ai quyết thay mình" (khớp với nguyên tắc hỏi trước), và "mẹ cấm con" (một số người muốn chặn cứng khi vượt mức). Người đã đi làm có thể thấy hình ảnh này trẻ con. Vì vậy "Chi tiêu thông minh như mẹ" được giữ làm phương án chiến dịch thứ hai, chờ kết quả kiểm chứng ở đợt thí điểm.

---

## 4. Hướng giải pháp

### 4.1 Concept

Momchi là một trợ lý chạy trên Quỹ MoMo, gồm bốn lớp:

1. **Phân tích:** đọc sáu tháng lịch sử thanh toán, nhận ra thu nhập, khoản cố định, nhịp chi tiêu và chu kỳ mua lặp lại. Tài khoản mới chưa có lịch sử được ước tính theo nhóm người tương tự (Khảo sát mức sống dân cư 2024), rồi trộn dần với số thật từ ngày thứ bảy.
2. **Lập kế hoạch:** đề xuất bộ Quỹ và quy tắc cho từng Quỹ. AI soạn đề xuất; code kiểm tra từng con số; đề xuất không đạt thì code lập bản thay thế. Người dùng duyệt bằng một chạm "Dùng kế hoạch này", hoặc sửa từng thẻ.
3. **Quy tắc:** code chạy quy tắc mỗi ngày, trừ đúng Quỹ khi thanh toán, và ứng cứu khi thiếu tiền. Mọi quy tắc bảo toàn tổng tiền.
4. **Trò chuyện:** người dùng hỏi Momchi bằng lời; Momchi trả lời bằng số của chính người dùng và chỉ tạo **đề xuất**. Tiền chỉ di chuyển khi người dùng duyệt.

### 4.2 Trọng tâm: agent gom Quỹ ở bốn thời điểm

| Thời điểm | Nỗi đau | Momchi làm gì |
|---|---|---|
| **Lúc tiền về** | "Nạp vào thì muốn tự trích 20–30%" | Chia tiền vào các Quỹ theo quy tắc; định kỳ gom phần dư của các Quỹ chi tiêu về Quỹ để dành, giữ mỗi Quỹ đủ dùng tới lần có tiền sau |
| **Lúc thanh toán** | Chuyển qua lại giữa các tài khoản để trả một khoản | Trừ đúng Quỹ theo merchant, kể cả đơn qua ví liên kết; đoán sai thì người dùng đổi Quỹ bằng một chạm |
| **Cuối ngày** | Tiền lẻ trong từng ngăn "rất dễ bị quên" | Cất tiền thừa cuối ngày về Quỹ Dự phòng |
| **Lúc thiếu tiền** | "Mở từng app, chuyển từng cái một, phiền vô cùng" | Một nút "Gom & thanh toán": lấy phần dư của Dự phòng trước, rồi Quỹ cần muộn nhất, rồi phần dư của Quỹ thiết yếu (vẫn giữ tiền ăn tối thiểu), Quỹ Nhà sau cùng và tự trả lại khi có tiền. Nếu vẫn thiếu: đề xuất giảm nhu cầu, tạm dừng gói đăng ký, hoặc nhờ gia đình qua Quỹ nhóm |

Ở cả bốn thời điểm, code tính số tiền, việc chuyển tiền đi qua mức quyền người dùng đã chọn, và tổng tiền không đổi.

**Ranh giới an toàn:**

- Với khoản "muốn" (đi chơi, mua sắm), Momchi chỉ dùng phần dư của Quỹ Dự phòng: không mượn Quỹ Nhà, không mở Quỹ nhóm.
- Momchi không bao giờ tự lấy từ Quỹ Nhà, Quỹ Mục tiêu hay Quỹ Dự phòng, và bỏ qua Quỹ đang khóa.
- Với khoản thiết yếu mà mọi nguồn trên vẫn không đủ, Momchi soạn sẵn một tin hỏi mượn người quen (không lãi, kèm ngày trả và lời dặn gọi lại để phân biệt với tin mượn tiền giả); người dùng tự gửi. Vay hoặc trả sau chỉ hiện như phương án cuối, ghi rõ có phí và lãi, và Momchi không tự làm việc này.
- Tin nhắn có dấu hiệu lừa đảo hoặc ý định vay được trả lời bằng câu soạn sẵn, không qua AI.
- Mọi việc Momchi làm đều được ghi lại trong "Momchi đã làm gì" và hoàn tác được trong 24 giờ.

**Kết quả trên 10 hồ sơ mô phỏng** (thu nhập 5,1–30 triệu đồng, khoản cần gấp 0,8–5 triệu đồng):

| Chỉ số | Kết quả |
|---|---|
| Khoản gấp giải được chỉ bằng tiền trong Quỹ của chính người dùng | 10/10 |
| Phải mượn Quỹ Nhà | 0/10 |
| Số Quỹ phải gom | 1 Quỹ: 5 hồ sơ · 2 Quỹ: 3 · 4 Quỹ: 1 · 5 Quỹ và ví: 1 |
| Bảo toàn tiền sau 30 ngày | 10/10 |
| Thanh toán thử trừ đúng Quỹ | 49/50 |

Hồ sơ sinh viên thu nhập 5,1 triệu đồng phải gom từ năm Quỹ và ví để đủ 1,2 triệu đồng. Đó chính là thao tác "chuyển từng cái một" mà Momchi gói thành một nút.

### 4.3 Feature set

| Nhu cầu | Tính năng | Giai đoạn |
|---|---|---|
| Không phải nhập tay | Kế hoạch lập từ lịch sử thanh toán; nhập được từ Quản lý chi tiêu | MVP |
| Biết tháng này so với tháng trước | Dòng so sánh trên Tổng quan; màn Nhìn lại giải thích theo merchant | MVP |
| Không phải gom tay | Chia khi tiền về, trừ đúng Quỹ, cất tiền thừa, ứng cứu | MVP |
| Không bị trừ khi chưa đồng ý | Mặc định hỏi trước; Việc cần duyệt; hoàn tác 24 giờ; Tạm dừng Momchi | MVP |
| Chặn tiêu lố | Khóa để dành (mở sớm phải chờ 24 giờ); hạn mức tiêu mỗi ngày; kiểm tra trước khi chuyển tiền | MVP |
| Lương tăng mà không tiêu hết | Khi thu nhập đổi: "Chi như cũ, cất phần tăng" (mặc định) hoặc "Tăng chi theo lương mới" | MVP |
| Biết trước những ngày căng | Lịch tiền tới ngày lương, nhắc hóa đơn | MVP |
| Giữ quy tắc người dùng đã có | Bước hỏi "bạn đang chia thế nào?" khi bắt đầu, dựng kế hoạch quanh quy tắc đó | Giai đoạn 1 |
| Được nhắc ngay lúc trả | "Quỹ Ăn uống còn 200k cho 4 ngày. Vẫn trả từ đây?" Chỉ hỏi, không chặn | Giai đoạn 1 |
| Ít Quỹ, dễ hiểu | Mặc định tối đa 4 Quỹ, kèm tùy chọn "Chia nhỏ hơn" | Giai đoạn 1 |
| Lãi thật trên tiền đang chờ | Bật Sinh lời của Quỹ cho mọi khoản chưa dùng tới | Giai đoạn 1, cùng MoMo |
| Con học để dành từ nhỏ | Nhà Mình cho con dưới 15 tuổi: việc nhà có thưởng, mục tiêu con tự mua, sổ lì xì từng năm | Đã có trong bản mẫu; chạy trên Quỹ thật ở giai đoạn 2 |
| Quỹ nhóm có quy tắc | Nhắc đóng đúng hạn, xem ai đã đóng đủ, phó quỹ chi theo quy tắc; Nhà Mình cho ba mẹ và con | Giai đoạn 2 |

### 4.4 Phương án đã cân nhắc và trade-off

| Quyết định | Phương án đã cân nhắc | Lựa chọn | Lý do | Đánh đổi |
|---|---|---|---|---|
| Chia tiền theo gì | Tỉ lệ cố định (kiểu sáu hũ) | Theo nhịp chi thật của từng người | Con số lệch thực tế làm mất niềm tin ngay | Cần lịch sử; tài khoản mới bắt đầu bằng số ước tính |
| Ai quyết số tiền | AI tự tính | Code tính; AI giải thích; mọi đề xuất qua bộ kiểm tra, có bản thay thế bằng code | Tiền phải đúng và bảo toàn tuyệt đối | Kế hoạch bớt linh hoạt khi AI không đạt, nhưng không bao giờ sai tiền |
| Mức tự động | Tự động hoàn toàn | Mặc định hỏi trước; người dùng tự nâng mức; hoàn tác 24 giờ | Nỗi lo lớn nhất là bị trừ tiền mà không được hỏi | Nhiều bước duyệt hơn; lợi ích tự động đến chậm hơn |
| Số lượng Quỹ | Một Quỹ cho mỗi mục đích (5–6 Quỹ) | Ít Quỹ mặc định, chia nhỏ khi người dùng muốn | Người dùng thấy chia nhiều ngăn là "mệt" | Quy tắc thô hơn |
| Phạm vi gom tiền | Gom cả ngân hàng và ví khác | Chỉ trong MoMo | Không phụ thuộc tích hợp ngoài; MoMo thấy merchant | Bỏ qua phần tiền đang nằm ở ngân hàng |
| Khi thiếu tiền | Gợi ý vay hoặc trả sau ngay | Tiền của chính người dùng trước, rồi nhờ gia đình hoặc mượn người quen; vay chỉ là phương án cuối cho khoản thiết yếu | Giữ lòng tin; tránh đẩy người dùng vào nợ có phí | Thêm bước trước khi giải quyết xong; có trường hợp vẫn không gom đủ |
| Chặn chi tiêu | Chặn cứng giao dịch | Cảnh báo, không chặn; chặn cứng chỉ với Khóa để dành | Người dùng muốn là người quyết định | Không ngăn được người cố ý tiêu |
| Quỹ sinh lời | Quỹ Sinh lời riêng | Bật Sinh lời trên mọi Quỹ, gộp tiền để dành vào Dự phòng | Ít Quỹ hơn, tiền chờ nào cũng sinh lời | Phụ thuộc chính sách lãi của MoMo |
| Nơi chạy AI | Dịch vụ AI trả phí theo lượt | Model chạy nội bộ, có trần lượt gọi | Chi phí vận hành gần bằng không | Phản hồi chậm hơn; cần theo dõi chất lượng |

### 4.5 Giả định quan trọng

| Giả định | Bằng chứng hiện có | Cách kiểm chứng |
|---|---|---|
| Người dùng tin kế hoạch đủ để duyệt mà ít sửa | Chưa có số liệu thật | Tỉ lệ duyệt kế hoạch mà sửa tối đa một thẻ |
| Người dùng chịu để Momchi gom tiền nếu được hỏi trước | Một phản hồi tích cực trong phỏng vấn | Tỉ lệ duyệt các đề xuất gom tiền; tỉ lệ dùng "Gom & thanh toán" |
| Momchi không làm mất cảm giác làm chủ | Phỏng vấn ủng hộ nguyên tắc hỏi trước | Điểm "tôi làm chủ tiền của mình" (1–5) trước và sau |
| Đủ chi tiêu đi qua MoMo để việc trừ đúng Quỹ có ý nghĩa | ~8/13 giữ tiền chính ở ngân hàng | Tỉ lệ chi tiêu qua MoMo của người dùng thí điểm |
| Thưởng việc nhà gắn với mục tiêu con tự mua tạo được thói quen để dành | Bucciol & Veronesi 2014; 3/6 phụ huynh nêu đúng khó khăn mà vòng này giải | Tỉ lệ mục tiêu con tự mua được; tỉ lệ con đặt mục tiêu thứ hai |
| Lãi thật kéo được tiền từ ngân hàng sang Quỹ | Người dùng rời sản phẩm tích lũy khi lãi giảm | Khảo sát mức lãi đủ để chuyển; số dư Quỹ của nhóm C |

---

## 5. Giá trị cho MoMo và cách tiếp cận thị trường

### 5.1 Cơ chế tạo giá trị cho MoMo

Mục tiêu của case là để Quỹ trở thành nơi người dùng muốn để dành và dùng tiền cho những việc ưu tiên, từ đó có thêm lý do giữ và dùng tiền trong MoMo. Momchi miễn phí cho người dùng; giá trị cho MoMo đến qua bảy cơ chế:

| Cơ chế | Momchi tạo ra thế nào | Chỉ số |
|---|---|---|
| **Tiền ở lại MoMo lâu hơn** | Tiền về được chia ngay vào Quỹ; tiền nhà, mục tiêu, dự phòng nằm trong Quỹ thay vì chuyển về ngân hàng | Số dư Quỹ bình quân; tỉ lệ rút Quỹ ra ngân hàng |
| **Nhiều thanh toán qua MoMo hơn** | Chỉ khi trả bằng MoMo, kế hoạch mới tự cập nhật đúng Quỹ: thêm một lý do chọn MoMo ở mỗi lần thanh toán | Số giao dịch MoMo mỗi người; tỉ lệ chi tiêu qua MoMo |
| **Số dư sinh lời lớn hơn** | Tiền đang chờ trong mọi Quỹ được bật Sinh lời; tiền thừa cuối ngày được cất vào Dự phòng | Số dư đang sinh lời |
| **Người dùng mới qua Quỹ nhóm** | Quỹ nhóm tạm thời khi cần gấp và Nhà Mình đưa gia đình, bạn bè vào MoMo | Số người dùng mới đến từ lời mời Quỹ nhóm |
| **Giữ chân và tần suất mở app** | Việc cần duyệt, nhắc hóa đơn, nhắc sắp cạn, Lịch tiền tạo lý do quay lại hằng tuần | Tỉ lệ quay lại sau 7 và 90 ngày |
| **Nuôi khách hàng tương lai** | Con dưới 15 tuổi tập để dành trên ví phụ trong Nhà Mình của ba mẹ; đủ 15 tuổi mở ví MoMo riêng, mang theo thói quen, mục tiêu đã mua và sổ lì xì nhiều năm | Số con dưới 15 có mục tiêu đang để dành; tỉ lệ con mở ví MoMo riêng khi đủ 15 tuổi |
| **Khai thác dữ liệu chỉ MoMo có** | Lịch sử thanh toán theo merchant cho phép trừ đúng Quỹ ngay lúc trả | Tỉ lệ thanh toán trừ đúng Quỹ không cần sửa |

**Người dùng nhí là khách hàng tiềm năng dài hạn.** Ví điện tử thường đón người dùng khi họ đã có thu nhập, lúc thói quen tiền đã định hình và đã gắn với một ngân hàng. Nhà Mình đi ngược lại: ba mẹ đã dùng MoMo đưa con vào cùng nền tảng từ nhỏ, như một sự kế thừa trong gia đình. Hành trình của một người dùng có thể là: con 9 tuổi để dành mua bộ lego trong Nhà Mình; 15 tuổi mở ví riêng và nhận tiền tiêu vặt qua Quỹ; lên đại học dùng Quỹ như người dùng phân khúc A. Ở mỗi bước, người dùng không phải học lại từ đầu. Lì xì Tết là một điểm chạm phụ: họ hàng quét QR của con để gửi lì xì vào Quỹ, nên người thân cũng gặp MoMo đúng lúc vui.

Giá trị này chỉ bền nếu MoMo không khai thác trẻ em: Nhà Mình không có quảng cáo hay khuyến mãi cho con, không biến việc tiêu tiền thành trò chơi, ba mẹ duyệt mục tiêu, và giá trị cho MoMo đến từ việc gia đình ở lại lâu dài, không đến từ chi tiêu của trẻ.

**Chỉ số định hướng (North Star):** tỉ lệ chi tiêu qua MoMo được trừ đúng Quỹ mà người dùng không phải sửa. Một con số phản ánh ba điều: người dùng có thực sự chi qua Momchi, Momchi có đoán đúng, và dòng chi tiêu có ở lại MoMo.

Khi đo giá trị, phần tiền Momchi chuyển từ ví vào Quỹ lúc duyệt kế hoạch vốn đã ở trong MoMo nên không được tính là tăng thêm. Giá trị thật là phần tiền lẽ ra nằm ở ngân hàng nay nằm trong Quỹ, và phần thanh toán lẽ ra đi qua kênh khác.

Momchi chủ động **không** kiếm tiền bằng gợi ý vay, đẩy khuyến mãi ngoài chu kỳ mua, hay bán dữ liệu. Đây là điều kiện để người dùng giao quyền tự động: mất lòng tin là mất cả mô hình.

### 5.2 Tính khả thi

**Về sản phẩm.** Momchi chạy hoàn toàn trên tính năng Quỹ có sẵn, không cần sản phẩm tài chính mới và không thay đổi hạn mức. Momchi chỉ chuyển tiền giữa các Quỹ của chính người dùng, trong phạm vi quyền người dùng cho phép.

**Về kỹ thuật.** Bản mẫu chạy được trọn luồng: phân tích lịch sử, lập kế hoạch, tám loại quy tắc, trừ đúng Quỹ, ứng cứu hai lớp, trò chuyện, lớp quyền và hoàn tác. Bản mẫu có 1.624 kiểm thử backend và 872 kiểm thử frontend; mọi quy tắc đều có kiểm thử bảo toàn tiền, và backend từ chối lưu Nhà Mình khi sổ tiền của con không khớp. Mọi chỗ dùng AI đều có phương án dự phòng bằng code, nên sản phẩm vẫn hoạt động khi AI không phản hồi.

**Về chi phí.** Code đảm nhận phần lớn công việc; AI chỉ chạy khi lập kế hoạch, trò chuyện và phân loại giao dịch lạ (có lưu kết quả để dùng lại). Hệ thống có trần 30 lượt AI mỗi người mỗi ngày. Khi chạy trên dịch vụ AI trả phí, chi phí đo được khoảng 0,016 USD cho một phiên gồm một kế hoạch, một lần ứng cứu và năm tin nhắn; với model chạy nội bộ, chi phí theo lượt gần bằng không.

**Phần cần MoMo hỗ trợ:**

| Năng lực | Vai trò | Ghi chú |
|---|---|---|
| Quyền đọc lịch sử thanh toán cho trợ lý | Đầu vào cho phân tích và trừ đúng Quỹ | Trong phạm vi người dùng đồng ý |
| Nạp tức thì từ đúng Quỹ trước khi ví liên kết bị trừ | Trừ đúng Quỹ cho đơn lớn hơn số tiền sẵn trong ví | MoMo đã biết merchant và đơn hàng lúc thanh toán; có lợi cho mọi người dùng nhiều Quỹ, kể cả không dùng Momchi. Bản mẫu đang mô phỏng |
| Lãi trên Quỹ | Lý do để giữ tiền trong Quỹ và kéo phân khúc C | Bản mẫu bật cờ Sinh lời; mức lãi theo chính sách MoMo |

### 5.3 Lợi thế cạnh tranh

| Lợi thế | Vì sao khó sao chép |
|---|---|
| Thấy merchant ngay lúc thanh toán, kể cả đơn qua ví liên kết | Ngân hàng chỉ thấy "chuyển khoản" hoặc "thanh toán thẻ"; app ghi chép phải nhập tay |
| Nền người dùng Quỹ sẵn có: ~103.000 người có từ hai Quỹ, hơn nửa triệu Quỹ nhóm hoạt động | Không phải đi tìm người dùng trước; Quỹ nhóm là kênh lan truyền tự nhiên |
| Engine quy tắc bảo toàn tiền và lớp quyền (hỏi trước, hoàn tác, những việc không bao giờ tự làm) | Đối thủ có hũ chứa tiền, chưa có lớp giữ quy tắc trên hũ |
| Nhà Mình: ba mẹ và con trên cùng nền Quỹ, mỗi người một tài khoản; con dưới 15 tập để dành bằng việc nhà và mục tiêu tự mua | Cần cả hai phía cùng dùng một nền tảng thanh toán; người dùng vào từ nhỏ ở lại theo gia đình |

| Sản phẩm | Chia tiền | Cất tiền thừa | Gom khi thiếu | Trừ đúng ngăn lúc trả | Hỏi trước khi tự làm |
|---|---|---|---|---|---|
| Timo Hũ chi tiêu | Có, theo lịch | Chưa thấy | Không | Qua chuyển khoản hoặc QR | Không áp dụng |
| VPBank NEO Hũ Mục Tiêu | Chỉ phần để dành | Không | Không | Không | Không áp dụng |
| Money Lover, MISA, MoneyOi | Trên giấy | Không | Không | Nhập tay | Không áp dụng |
| MoMo Quản lý chi tiêu và Moni | Không | Không | Không | Không | Không áp dụng |
| Quỹ MoMo hiện nay | Làm tay | Làm tay | Làm tay | Quỹ làm nguồn thanh toán | Không áp dụng |
| **Momchi** | Khi tiền về, theo nhịp chi thật | Có | Có, một nút | Có, kể cả ví liên kết | Có, mặc định |

So sánh đối thủ dựa trên trang sản phẩm công khai. Hũ ngân hàng cũng tách được tiền thật, nên lợi thế của Momchi nằm ở lớp trợ lý và dữ liệu thanh toán, không nằm ở việc chia ngăn.

### 5.4 Nhóm người dùng ra mắt

Trong khoảng 103.000 người có từ hai Quỹ, Momchi ra mắt với những người **đã thanh toán chi tiêu hằng ngày bằng MoMo** và đang dùng cặp **Chi tiêu + Mục tiêu**. Họ đã quen tách tiền nên không cần học hành vi mới; tiền tiêu của họ đã đi qua MoMo nên Momchi có đủ dữ liệu để trừ đúng Quỹ ngay từ đầu.

Với nhóm này, Momchi vào bằng những việc họ **không làm được bằng tay** (trừ đúng Quỹ cho đơn qua ví liên kết, gom tiền tức thì khi thiếu), không bắt đầu bằng chuyển tiền tự động. Người dùng giữ nguyên thói quen của mình; Momchi chỉ thay phần tính toán và nhắc đúng lúc.

Giai đoạn tiếp theo mở rộng sang người dùng Quỹ nhóm (mời ngay lúc họ góp tiền chung), sau đó tới người giữ tiền chính ở ngân hàng khi Quỹ có lãi thật.

### 5.5 Thông điệp

Thông điệp chung: **"Bạn đã có quy tắc. Momchi giữ nó trên Quỹ của bạn."** Mọi điểm chạm đi kèm lời cam kết **"Không đồng nào đi khi bạn chưa duyệt · hoàn tác trong 24 giờ."**

| Nhóm | Điều họ nói | Momchi đáp lại |
|---|---|---|
| Có quy tắc, không giữ được | "Quỹ giống chỗ để cất, chưa limit được chi tiêu" | "Bạn chia 40/60 trong đầu. Momchi giữ nó trên Quỹ của bạn." |
| Chia nhiều nơi, mệt vì gom | "Mở từng app, chuyển từng cái một, phiền vô cùng" | "Chia mà không phải tự gom: trả tiền là trừ đúng Quỹ, thiếu thì một nút gom đủ." |
| Lo mất quyền quyết định | "Nó phải hỏi tao có đồng ý không" | "Không đồng nào đi khi bạn chưa duyệt. Lỡ tay thì hoàn tác trong 24 giờ." |
| Cầm tiền chung | "Không track được ai mua cái gì" | "Quỹ nhóm có quy tắc: nhắc đóng, xem ai đã đóng đủ." (giai đoạn 2) |

Momchi không truyền thông bằng các câu dễ gây hiểu lầm: không hứa "AI lập kế hoạch thay bạn", không nêu lãi khi mức lãi chưa được MoMo xác nhận, và không dùng bất kỳ câu nào gợi ý vay.

### 5.6 Điểm tiếp cận

Momchi chỉ xuất hiện trong app MoMo, ở những lúc người dùng đang nghĩ về tiền, theo thứ tự ưu tiên:

| # | Khoảnh khắc | Lời mời |
|---|---|---|
| 1 | Tiền về (lương, gia đình chuyển) | "Chia luôn theo 40/60 của bạn nhé?" |
| 2 | Tạo Quỹ thứ hai | "Để Momchi gợi ý cách chia cho cả các Quỹ?" |
| 3 | Góp tiền vào Quỹ nhóm | "Chia luôn tiền riêng của bạn nhé?" |
| 4 | Cuối tháng, sau Moni nhìn lại | "Tháng này lố 1,2 triệu ở Ăn uống. Để Momchi giữ mức cho tháng sau?" |
| 5 | Quỹ chi tiêu sắp cạn hoặc thanh toán sắp lỗi | Mở "Gom & thanh toán" |

### 5.7 Kích hoạt: đưa người dùng tới lần dùng đầu tiên

| Bước | Trải nghiệm |
|---|---|
| Vào | Từ một điểm chạm ở trên, không phải từ menu |
| Một màn bắt đầu | Momchi đọc lịch sử và hỏi "bạn đang chia thế nào?" để dựng kế hoạch quanh quy tắc người dùng đã có |
| Duyệt một chạm | "Dùng kế hoạch này", mặc định ở mức "Hỏi trước khi làm" |
| Giá trị đầu tiên | Lần thanh toán đầu tiên được trừ đúng Quỹ; Tổng quan hiện "An tâm đến ngày …" và một dòng so với tháng trước |
| Khoảnh khắc thuyết phục | Lần đầu thiếu tiền được gom đủ bằng một nút |
| Nâng dần mức tự động | Momchi chỉ hỏi nâng mức sau nhiều lần người dùng duyệt cùng một việc, và không bao giờ tự nâng |

### 5.8 Truyền thông

Các vòng lan truyền không cần quảng cáo và không bao giờ để lộ số dư:

| Vòng | Cách hoạt động | Động lực của người dùng |
|---|---|---|
| Chia sẻ luật chơi | Người dùng chia sẻ quy tắc của mình ("40/60, cất tiền thừa mỗi tối") dưới dạng thẻ hoặc đường dẫn; bạn bè bấm vào là có kế hoạch theo quy tắc đó. Chỉ có tỉ lệ, không có số tiền | Ai cũng có quy tắc riêng và thích so với bạn bè |
| Lời mời trong Quỹ nhóm | Mỗi Quỹ nhóm có 3–20 thành viên; lúc góp tiền, Momchi mời chia tiền riêng | Nhóm đã có sẵn trong MoMo |
| Nhà Mình | Ba mẹ tạo nhà, gửi mã mời cho con và cho ba hoặc mẹ còn lại; mỗi người vào bằng tài khoản riêng | Ba mẹ là người chuyển tiền và muốn yên tâm |
| Lì xì qua QR của con | Mỗi con có QR riêng; họ hàng quét, nhập tiền kèm lời chúc; ra Giêng con và ba mẹ cùng chia vào các ngăn | Lì xì là dịp cả họ cùng chuyển tiền cho con, mỗi năm một lần |
| Lời nhờ gia đình khi cần gấp | Quỹ nhóm tạm thời kèm đường dẫn mời và lời nhắc xác minh | Đưa người thân vào MoMo đúng lúc cần |
| Thẻ cuối tháng "Tháng này mình giữ được luật" | Chỉ có tỉ lệ giữ đúng và số ngày an tâm; người dùng tự chọn chia sẻ | Khoe được thành tích mà không lộ tiền; gắn với chủ đề "Hết hấp hối cuối tháng" |

---

## 6. Thí điểm và lộ trình

### 6.1 Thí điểm ba tháng

Chúng tôi đề xuất không dự phóng doanh thu, mà thí điểm ba tháng với nhóm người dùng ra mắt, so với một nhóm đối chứng có cùng đặc điểm nhưng không bật Momchi.

| Câu hỏi | Chỉ số |
|---|---|
| Người dùng có tin kế hoạch không? | Tỉ lệ duyệt kế hoạch mà sửa tối đa một thẻ |
| Người dùng có muốn trừ đúng Quỹ tự động không? | Tỉ lệ bật trừ đúng Quỹ lúc duyệt |
| Người dùng có dám dùng ứng cứu không? | Tỉ lệ dùng "Gom & thanh toán" khi thiếu tiền; tỉ lệ duyệt đề xuất gom |
| Người dùng có mất cảm giác làm chủ không? | Điểm "tôi làm chủ tiền của mình" trước và sau; mức tự động người dùng chọn |
| Hình ảnh "như mẹ" là được chăm sóc hay bị quản lý? | Khảo sát cuối đợt |
| Con có hình thành thói quen để dành không? | Tỉ lệ mục tiêu con tự mua được; số ngày trung bình tới khi mua; tỉ lệ đặt mục tiêu thứ hai; phụ huynh đánh giá lại câu "dạy con để dành khó ở đâu" sau ba tháng |
| Momchi đoán có đúng không? | Tỉ lệ "Đổi Quỹ" |
| MoMo có được lợi không? | Số dư Quỹ, số giao dịch MoMo, tỉ lệ quay lại sau 7 và 90 ngày, so với nhóm đối chứng |
| Người dùng có muốn dùng tiếp không? | "Bạn có bật Momchi nếu có trong MoMo?" |

Phễu kích hoạt được đo từ điểm chạm, tới khi có kế hoạch, duyệt kế hoạch, thanh toán đầu tiên trừ đúng Quỹ, và quay lại sau bảy ngày. Định vị được kiểm bằng ba bài thử: người dùng xem Tổng quan năm giây rồi nói lại Momchi làm gì; sau một ngày, người dùng còn nhớ câu nào; và người dùng chọn câu chiến dịch nào khiến họ muốn thử.

### 6.2 Lộ trình

| Giai đoạn | Phạm vi | Mục tiêu |
|---|---|---|
| **0 · Bản mẫu** (đã có) | Phân tích, kế hoạch Quỹ, tám loại quy tắc, trừ đúng Quỹ, ứng cứu hai lớp, trò chuyện, lớp an toàn, quyền và hoàn tác, Lịch tiền; Quỹ nhóm tạm thời khi cần gấp (ghi góp, rút về ví); Nhà Mình với mã mời, vai ba mẹ và con trên tài khoản riêng, và luồng con dưới 15 tuổi (việc nhà có thưởng, mục tiêu con tự mua, sổ lì xì) | Kiểm chứng giả định cốt lõi: người dùng có tin giao quyền cho trợ lý trên tiền của mình |
| **1 · Thí điểm với chủ nhiều Quỹ** | Kết nối Quỹ thật; nạp tức thì từ đúng Quỹ phía MoMo; bước hỏi quy tắc có sẵn; câu nhắc lúc trả; mặc định ít Quỹ; nhắc trước khi gói dùng thử tự gia hạn; lãi thật trên Quỹ | Thay mô phỏng bằng tiền thật; giải quyết trực tiếp lý do người dùng vẫn làm tay |
| **2 · Quỹ nhóm có quy tắc** | Nhà Mình trên Quỹ thật, với quy tắc nạp hằng tháng cho con; con đủ 15 tuổi chuyển sang ví riêng, giữ lịch sử để dành; quy tắc cho Quỹ cặp đôi; nhắc đóng, xem ai đã đóng đủ; phó quỹ chi theo quy tắc | Đưa giá trị cá nhân trở lại Quỹ nhóm, nơi Quỹ mạnh nhất |
| **3 · Phân khúc mới** | Người có thu nhập theo ngày (tài xế công nghệ, người bán nhỏ): làm đều thu nhập, tách vốn làm ăn với tiền sinh hoạt | Dùng lại cùng lõi quy tắc và nhịp chi tiêu cho nguồn thu nhập khác |

---

## 7. Rủi ro và cách giảm thiểu

| Rủi ro | Mức độ | Cách giảm thiểu |
|---|---|---|
| Tiền chính của người dùng nằm ở ngân hàng, không qua MoMo | Cao | Nhắm vào tiền tiêu hằng ngày, không phải toàn bộ lương; coi khoản tự chuyển từ ngân hàng sang là một lần "tiền về"; gợi ý chuyển đúng số cần vào ngày lương |
| Người dùng không chịu giao quyền gom tiền cho trợ lý | Cao | Mặc định hỏi trước; bắt đầu bằng những việc không làm được bằng tay; hoàn tác 24 giờ; người dùng tự quyết khi nào nâng mức |
| Đề xuất lệch thực tế làm mất niềm tin | Trung bình | Kế hoạch theo nhịp chi thật; code kiểm tra mọi con số; trộn dần ước tính với số thật cho tài khoản mới |
| Chất lượng và tốc độ của AI | Trung bình | AI không quyết định tiền; mọi chỗ dùng AI có dự phòng bằng code; theo dõi độ trễ và tỉ lệ đề xuất đạt kiểm tra |
| Lãi Quỹ thấp hơn hũ ngân hàng | Trung bình | Không cạnh tranh bằng lãi: Momchi giữ tiền sắp tiêu, nơi tính thanh khoản quan trọng hơn lãi |
| Đối thủ đã có hũ chứa tiền | Trung bình, đang tăng | Cạnh tranh bằng lớp trợ lý và dữ liệu thanh toán mà ngân hàng khó có |
| Lừa đảo lợi dụng lời nhờ gia đình hoặc chuyển tiền gấp | Trung bình | Lời nhắc xác minh trong mọi lời nhờ; kiểm tra dấu hiệu trước khi chuyển; tin nhắn đáng ngờ không qua AI; giai đoạn 1 thêm thời gian chờ với khoản lớn và người giữ khóa |
| Quá nhiều tính năng làm người dùng bối rối | Trung bình | Mỗi màn một nút chính; ít Quỹ mặc định; Momchi chỉ xuất hiện ở đúng khoảnh khắc |

---

## Phụ lục

### A. Hiện trạng bản mẫu

| Hạng mục | Kết quả |
|---|---|
| Kiểm thử | 1.624 kiểm thử backend, 872 kiểm thử frontend đạt; mọi quy tắc có kiểm thử bảo toàn tiền |
| Mô phỏng 10 hồ sơ | 10/10 khoản gấp giải được bằng tiền trong Quỹ; 0/10 phải mượn Quỹ Nhà; 49/50 thanh toán thử trừ đúng Quỹ; 10/10 bảo toàn tiền sau 30 ngày |
| Trò chuyện (54 tình huống, model nội bộ) | 85–87% đạt; trả lời số liệu 8/8, hành động 10–11/11; thời gian phản hồi p95 khoảng 10,5 giây. Các câu hỏi gợi ý sẵn được trả lời ngay bằng code, không chờ AI |
| Lập kế hoạch bằng AI (model nội bộ) | 25% đề xuất đạt kiểm tra ở lượt đầu; phần còn lại dùng bản thay thế do code lập, nên kế hoạch luôn hợp lệ |
| Lời giải thích khi ứng cứu | 9/9 đạt; không có câu cấm, không có con số thiếu nguồn |
| Phân loại giao dịch lạ (150 mô tả khó) | 7,3% khi chỉ dùng từ khóa; 76,7% khi có AI |
| Giao diện | Màn bắt đầu rút từ khoảng 1.640 chữ và 68 nút còn 472 chữ và 12 nút; Tổng quan từ 624 chữ còn 251 chữ |

Hồ sơ demo (Bình, An, Chi) là dữ liệu tổng hợp sáu tháng, dựng theo chân dung người dùng B của case và ba nhịp thu nhập; không phải người thật.

### B. Nghiên cứu thứ cấp

| Tín hiệu | Số liệu | Nguồn |
|---|---|---|
| Tiết kiệm trên 10% thu nhập | 82% | UOB 2025 |
| Thấy khó trang trải hơn vì lạm phát | 84% | Sun Life 2026 |
| Không có kế hoạch tài chính, hoặc chỉ lập dưới một năm | 61% | Sun Life 2026 |
| Dùng app tài chính chủ yếu để theo dõi | 77,3% | Trinh & Pham 2025 (255 người, mẫu phi xác suất) |
| Lo thói quen chi tiêu không cải thiện | 52,4% | Trinh & Pham 2025 |
| Lo bảo mật | 42,9% | Trinh & Pham 2025 |
| Trẻ được ba mẹ dạy để dành: khả năng để dành khi trưởng thành cao hơn | ~16% (số tiền để dành cao hơn ~30%) | Bucciol & Veronesi 2014, Journal of Economic Psychology |
| Tuổi thói quen với tiền bắt đầu hình thành | khoảng 3–7 tuổi | Whitebread & Bingham 2013, Đại học Cambridge |

### C. Câu hỏi nghiên cứu cho đợt tiếp theo

- "Momchi gom tiền từ các Quỹ khi bạn cần gấp, bạn duyệt một lần": hỏi toàn bộ người tham gia.
- Mức lãi hoặc ưu đãi nào đủ để bạn chuyển một phần tiền từ ngân hàng sang Quỹ?
- Bạn muốn Momchi hỏi trước mọi việc, hay chỉ những việc lớn?
- Hình ảnh "như mẹ" khiến bạn thấy được chăm sóc hay bị quản lý? Bạn muốn xưng hô thế nào?
- Mở rộng khảo sát phụ huynh (hiện 6 phản hồi): con mấy tuổi, đang cho tiền con thế nào, có thưởng tiền cho việc nhà không.
- Phụ huynh muốn thưởng tiền cho việc thêm, hay thưởng sao cho mọi việc? Trần thưởng mỗi tuần bao nhiêu là hợp lý?
