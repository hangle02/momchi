# Hướng giải pháp: Momchi trên Quỹ MoMo

> Phần 1 của proposal, mục "Hướng giải pháp" theo đề Fulbright × MoMo: concept và feature set đề xuất, lựa chọn so
> với các phương án đã cân nhắc, các giả định và trade-off quan trọng.
> Số liệu thị trường lấy từ tài liệu case "Quỹ MoMo" (9/2026). Theo case, các số này đã được điều chỉnh và chỉ để tham khảo.
> Số liệu người dùng lấy từ 13 buổi phỏng vấn của nhóm (07–09/12/2026, `docs/research/bao-cao-nguoi-dung.md`).

## 1. Concept trong một câu

**Momchi là trợ lý AI chạy trên chính các Quỹ MoMo người dùng đang có.** Momchi đọc lịch sử thanh toán, đề xuất chia
tiền vào các Quỹ và gắn cho mỗi Quỹ một **quy tắc** viết bằng câu dễ hiểu. Sau đó Momchi **giữ quy tắc chạy** suốt tháng: chia tiền khi thu nhập về, trừ đúng Quỹ lúc thanh toán, cất phần dư trong ví cuối tháng, và đỡ người dùng khi cần tiền gấp.

*Bạn đặt luật chơi, Momchi giữ luật giúp bạn.*

Concept đi thẳng từ insight của case: với B, **mỗi ngăn tiền đi cùng một quy tắc** (lúc nào được chi, chi bao nhiêu, phần dư đi đâu). Quỹ hôm nay giữ được tiền nhưng chưa giữ được quy tắc. Một người được phỏng vấn nói gần như nguyên văn điều đó: "Quỹ giống chỗ để cất, chưa limit được chi tiêu" (Ngọc). Phỏng vấn cũng cho thấy người dùng không thiếu kế hoạch: 9/13 người kể đã lố hoặc hụt cuối tháng dù có quy tắc riêng. Cái họ thiếu là thứ giữ kế hoạch chạy từ ngày 1 tới ngày 30 mà không lấy mất quyền quyết định của họ.

**Ba nguyên tắc định hình mọi tính năng:**

1. **Người dùng luôn là chủ.** Momchi viết nháp quy tắc, người dùng duyệt. Có những việc Momchi không bao giờ tự làm, ở bất kỳ mức tự động nào: chi tiền ra ngoài các Quỹ, ứng từ Quỹ Nhà & Hóa đơn, tạo hay đóng Quỹ, nhắn tin cho người khác, vay.
2. **Code quyết tiền, AI diễn giải.** Số liệu và mọi lần di chuyển tiền do code tính và kiểm tra. AI thiết kế bộ Quỹ, giải thích, hỏi lại và trò chuyện, nhưng không bịa số và không có công cụ nào để tự chuyển tiền.
3. **Mở rộng Quỹ có sẵn, không thay thế.** Mỗi "Quỹ" trong Momchi là một Quỹ MoMo thật. Momchi dùng lại số dư riêng, mục tiêu, Sinh lời, nguồn tiền thanh toán, Quỹ nhóm và QR nhận tiền, rồi thêm lớp quy tắc lên trên.

```mermaid
flowchart LR
    A["Lịch sử thanh toán<br/>6 tháng"] --> B["Momchi hiểu bạn<br/>(code tính)"]
    B --> C["Kế hoạch Quỹ + quy tắc<br/>(AI đề xuất, code kiểm)"]
    C --> D["Mô phỏng<br/>'nếu áp dụng từ tháng trước'"]
    D --> E((Người dùng duyệt))
    E --> F["Quy tắc chạy hằng ngày<br/>chia tiền · trừ đúng Quỹ · cất phần dư"]
    F --> G{"Thiếu tiền?"}
    G -- có --> H["Cần tiền gấp<br/>ứng cứu 2 lớp"]
    G -- không --> F
```

## 2. Feature set đề xuất

Feature set chia thành ba tầng: lõi để kiểm chứng giả định chính, lớp an toàn để người dùng dám trao quyền, và phần mở rộng nối giá trị cá nhân trở lại Quỹ chung.

### 2.1 Ba tính năng chủ lực

| Tính năng                                 | Momchi làm gì                                                                                                                                                                                                                                                                                                                  | Trả lời nỗi đau nào                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Kế hoạch Quỹ từ lịch sử**     | Đề xuất 3–6 Quỹ, mỗi Quỹ có quy tắc và lý do trích từ số liệu của chính người dùng; luôn có Quỹ Dự phòng. Mô phỏng "nếu áp dụng từ tháng trước" trước khi duyệt                                                                                                                             | Đặt ngân sách sai vì không có mức tham chiếu; ghi chép tay rồi bỏ (8/13 người)     |
| **Trừ đúng Quỹ khi thanh toán**  | GrabFood trừ Quỹ Ăn uống, GrabBike trừ Quỹ Di chuyển. Kênh có màn hình xác nhận thì trả thẳng từ Quỹ. Ví liên kết (Grab, Shopee) thì giữ một khoản **tiền sẵn trong ví** (ví đệm), mỗi lần ví bị trừ thì nạp lại từ đúng Quỹ. Cửa hàng mơ hồ thì hỏi một lần, nhớ mãi | Tiền để chung một cục nên tuần nào cũng lố; B phải rút tay 280.000 đồng mỗi sáng |
| **Cần tiền gấp, ứng cứu 2 lớp** | Lớp 1: ứng nội bộ từ Quỹ lâu nữa mới cần, có lịch tự hoàn trả. Lớp 2 (mở khi gần hạn mà chưa hoàn đủ): nhắc bạn trả nợ, Quỹ nhóm tạm nhờ gia đình, tằn tiện tạm thời. Vay là phương án cuối, không chủ động mời                                                                  | Sự cố bất ngờ phá kế hoạch; người thiếu tiền gấp dễ tìm đến app vay              |

### 2.2 Toàn bộ feature set: phần Quỹ có sẵn và phần Momchi bổ sung

| Capability                        | Quỹ MoMo hiện có                                 | Momchi bổ sung                                                                                                                                                                                                                                 |
| --------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tạo Quỹ, mục tiêu, thời hạn | Có                                                 | AI đề xuất bộ 3–6 Quỹ kèm lý do                                                                                                                                                                                                         |
| Lời nhắc góp định kỳ        | Có (nhắc để người dùng tự làm)             | **8 loại quy tắc** chạy thật: chia khi thu nhập về, cất phần dư, giữ tiền hóa đơn, góp mục tiêu, để dành đồ dùng cá nhân, tiền sẵn trong ví, ưu tiên hoàn ứng, hạn mức ngày (tùy chọn, kiểu của B) |
| Sinh lời                         | Có                                                 | Code tự bật Sinh lời cho mọi Quỹ; phần dư trong ví được cất vào Quỹ Dự phòng cuối tháng                                                                                                                                                  |
| Quỹ làm nguồn thanh toán      | Có                                                 | Trừ đúng Quỹ theo loại chi tiêu; gom từ nhiều Quỹ rồi trả bằng một nút                                                                                                                                                            |
| Thanh toán ví liên kết        | Có (trừ từ ví)                                  | Tiền sẵn trong ví, nạp lại từ đúng Quỹ                                                                                                                                                                                                 |
| Chuyển giữa các Quỹ           | Có                                                 | Ứng nội bộ có lịch hoàn trả và đếm ngược                                                                                                                                                                                            |
| Thống kê thu chi                | Có                                                 | Phân tích thu nhập đều hay biến động, khoản định kỳ, **nhịp chi thật** theo danh mục, chu kỳ mua đồ dùng cá nhân, khoản chi bất thường                                                                           |
| Action Center, dòng hoạt động | Có                                                 | **Việc cần duyệt** (đề xuất chờ duyệt), nhật ký "Momchi đã làm gì", hoàn tác trong 24 giờ                                                                                                                                |
| Quỹ nhóm, QR, link mời         | Có                                                 | Quỹ nhóm tạm khi cần tiền gấp; **Nhà Mình** cho ba mẹ và con                                                                                                                                                                    |
| Khóa Quỹ                        | Có (khóa hoặc đóng khi việc chung kết thúc) | Khóa với Momchi (không để trợ lý chạm vào); **khóa tiết kiệm** đến ngày hẹn, mở sớm phải chờ 24 giờ                                                                                                                  |
|                                   |                                                     | Chat "Hỏi Momchi" bằng tiếng Việt; mọi thay đổi đều thành Việc cần duyệt                                                                                                                                                           |
|                                   |                                                     | **Quyền của Momchi**: 3 mức tự động theo từng loại việc, hạn mức, Tạm dừng                                                                                                                                                   |
|                                   |                                                     | **Kiểm trước khi chuyển**: chấm 4 dấu hiệu (người nhận mới, số tiền lớn bất thường, lấy từ Quỹ quan trọng, phá kế hoạch); chỉ cảnh báo, không chặn                                                           |
|                                   |                                                     | Lịch tiền đến kỳ lương; nhìn lại tháng; quy tắc tự chạy mỗi tối 21:00                                                                                                                                                            |
| *(đề xuất MoMo bổ sung)*    | Chưa có                                           | **Nạp tức thì từ đúng Quỹ** ngay trước khi ví liên kết bị trừ, khi đơn lớn hơn tiền sẵn trong ví                                                                                                                     |

### 2.3 Nhà Mình: nối giá trị cá nhân về lại Quỹ chung

Đề bài yêu cầu lời giải "giữ những giá trị người dùng đã tìm đến ở Quỹ chung". Nhà Mình là cầu nối đó: cùng lớp quy tắc,
áp vào Quỹ giữa ba mẹ và con.

- **Ba tình huống:** Lì xì (QR riêng cho con, chia giữ/tiêu do cả hai bên xác nhận), Con học xa nhà (bốn ngăn Trọ, Điện
  nước, Ăn uống, Tự do; màn hình của con chỉ hiện "Hôm nay còn tiêu được 65k"), Tiền tiêu vặt.
- **Con dưới 15 tuổi:** vòng để dành có mục tiêu (con chọn món, ba mẹ đồng ý một lần, con làm nhiệm vụ nhận thưởng, đủ
  tiền thì con tự bấm mua) và sổ lì xì theo năm.
- **Nguyên tắc: con thấy trước và tự quyết, ba mẹ đồng hành.** Con chọn ba mẹ thấy tới đâu (tổng, theo danh mục hay chi
  tiết). Nút "Con hơi kẹt" để con tự quyết có báo ba mẹ hay không. Ba mẹ nhận tối đa hai thông báo thường lệ mỗi tuần.

Bằng chứng đến từ hai phía: góc nhìn người con (5/13 người đang hoặc từng nhận tiền ba mẹ) và khảo sát 13 phụ huynh (10–13/12/2026). Trong khảo sát, 8/13 phụ huynh hoàn toàn không biết con còn bao nhiêu tiền giữa tháng, 8/13 từng biết muộn khi con hết tiền; 8/13 muốn xem theo nhóm chi tiêu và 11/13 muốn tối đa 3 thông báo mỗi tuần, khớp với thiết kế. Điểm còn lệch: 8/13 muốn con báo kèm số tiền, và việc để con tự chọn mức chia sẻ chỉ được 3,15/5 điểm (3 người hoàn toàn không đồng ý).
Đây là phần nhóm xếp sau ba tính năng chủ lực.

## 3. Các phương án đã cân nhắc và vì sao chọn hướng này

Nhóm so sánh hướng chọn với các phương án theo ba câu hỏi: có giải đúng việc người dùng cần làm (giữ quy tắc chạy)
không, có dựa trên lợi thế mà chỉ MoMo có không, và người dùng có chịu dùng lâu không.

### 3.1 Hướng sản phẩm

| Phương án                                                                           | Ưu điểm                                                                                                                           | Vì sao không chọn làm hướng chính                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Nâng Quỹ thành công cụ ghi chép, ngân sách và báo cáo**          | Quen thuộc, dễ làm                                                                                                                | Trùng Quản lý chi tiêu và Moni của MoMo, vốn đã nhìn lại tiền *đã* đi đâu. Người dùng bỏ công cụ ghi chép vì phải nhập tay (8/13). Báo cáo không giữ được ranh giới giữa các khoản |
| **B. Chia lương tự động theo % cố định** (kiểu hũ chi tiêu của Timo) | Đơn giản, dễ hiểu                                                                                                               | Không xử lý được chuyện đột xuất và nhịp chi thật. Ngân hàng đã có, không tạo khác biệt. Người thu nhập biến động (persona Chi) không có "lương" để chia đều                           |
| **C. Số hóa đúng thói quen của B: hạn mức tiêu mỗi ngày**             | Bám sát persona trong case                                                                                                         | Chia đều theo ngày báo động sai: người nấu ăn chi ~600k đi chợ chủ nhật, trong tuần chi rất ít. Nhóm giữ hạn mức ngày như **một quy tắc tùy chọn**, không làm mặc định               |
| **D. App quản lý tiền độc lập ngoài MoMo**                                | Tự do thiết kế                                                                                                                    | Tiền không nằm ở đó, nên không thể trừ đúng ngăn lúc thanh toán. Mất lợi thế dữ liệu cửa hàng của MoMo                                                                                              |
| **E. Chỉ làm Quỹ chung tốt hơn** (nhóm, gia đình)                        | Đúng thế mạnh gốc của Quỹ                                                                                                     | Không trả lời tín hiệu chính của case: tỉ lệ chủ Quỹ một mình dùng từ 2 Quỹ trở lên tăng từ ~1/5 lên ~1/4. Nhóm giữ hướng này ở dạng Nhà Mình, nối từ lõi cá nhân sang                  |
| **Chọn: trợ lý giữ quy tắc trên Quỹ có sẵn**                            | Giữ ranh giới giữa các ngăn mà không bắt nhập tay; hành động đúng lúc thanh toán; dựa trên dữ liệu chỉ MoMo có | Phải giải bài toán niềm tin khi AI chạm vào tiền (mục 3.2)                                                                                                                                                        |

**Vì sao khác biệt đủ để người dùng chọn Quỹ:** một chiếc hũ chỉ là chỗ để tiền, Momchi giữ quy tắc cho chỗ đó. Những
phần khó sao chép là trừ đúng Quỹ ngay lúc thanh toán kể cả qua ví liên kết (ngân hàng chỉ thấy "chuyển khoản" hay
"thanh toán thẻ"), hiểu **thời điểm** của từng khoản tiền, ứng cứu từ chính tiền của mình, và mạng lưới hơn nửa triệu
Quỹ nhiều người để gọi gia đình và bạn bè vào khi cần.

### 3.2 Các quyết định thiết kế bên trong hướng đã chọn

| Câu hỏi                                           | Phương án cân nhắc                                                                                                             | Lựa chọn và lý do                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI được tự làm tới đâu?                     | (1) AI tự làm hết; (2) mọi việc đều phải duyệt; (3) mức tự động theo từng loại việc                                 | **(3)**, mặc định "hỏi trước". Phỏng vấn cho thấy tự động hóa chỉ được chấp nhận khi người dùng vẫn quyết: "Nó phải hỏi tao có đồng ý không" (Thiên Thủy). Duyệt mọi việc thì sản phẩm thành biểu mẫu. Momchi chỉ *hỏi* có muốn nâng mức không, không tự nâng |
| Ai quyết số tiền?                                | (1) LLM quyết; (2) chỉ dùng code; (3) LLM đề xuất, code kiểm                                                                 | **(3)**. LLM thiết kế bộ Quỹ theo hoàn cảnh, validator kiểm tra (tổng ≤ 100%, đủ tiền hóa đơn, luôn có Dự phòng), sai thì trả lỗi cho AI sửa tối đa 2 lần, rồi rơi về kế hoạch do code lập. Mọi quy tắc có test bảo toàn tiền                                                  |
| Khi thiếu tiền gấp, lấy từ đâu?              | (1) Gợi ý vay hoặc mua trước trả sau; (2) chỉ báo thiếu; (3) ứng từ chính các Quỹ của mình                          | **(3)**. Ứng nội bộ không phải khoản vay: không lãi, không bên cho vay, chỉ dời thời điểm. Người đang thiếu tiền gấp là đối tượng dễ bị lừa và dễ tìm đến app vay; validator chặn mọi câu AI gợi ý vay khi kế hoạch không có nguồn vay                                   |
| Thanh toán qua ví liên kết thì trừ Quỹ nào? | (1) Chờ đối tác tích hợp; (2) để người dùng tự gán sau; (3) tiền sẵn trong ví + nạp lại từ đúng Quỹ           | **(3)**. Chạy được ngay, không cần đối tác, và chính là việc B làm tay mỗi sáng. Đề xuất thêm cho MoMo: nạp tức thì trước khi trừ, cho đơn lớn hơn tiền sẵn trong ví                                                                                                                |
| Có Quỹ Sinh lời riêng không?                   | (1) Một Quỹ Sinh lời riêng như "Quỹ tiền thưởng" của B; (2) bật Sinh lời cho mọi Quỹ                                  | **(2)**. Gộp phần dư vào Quỹ Dự phòng và bật Sinh lời cho mọi Quỹ, để người dùng không phải phân biệt hai Quỹ cùng giữ tiền nhàn rỗi                                                                                                                                                      |
| Chống lừa đảo thế nào?                        | (1) Tự xây mô hình phát hiện lừa đảo; (2) chặn giao dịch; (3) cảnh báo dựa trên kế hoạch của chính người dùng | **(3)**. MoMo đã có mô hình riêng cho lừa đảo. Momchi thêm thứ các mô hình đó không có: biết khoản này lấy từ Quỹ nào và có phá kế hoạch không. Chỉ cảnh báo, người dùng vẫn quyết                                                                                            |
| Nhà Mình theo hướng nào?                       | (1) Ba mẹ giám sát từng khoản; (2) con thấy trước và tự chọn mức riêng tư                                             | **(2)**. Bằng chứng từ phía người con cho thấy nỗi ngại là bị hỏi "sao xài gì mà lố vậy"; không phải nhà nào cũng muốn theo dõi                                                                                                                                                              |

## 4. Giả định quan trọng

Mỗi giả định ghi kèm mức rủi ro và cách kiểm chứng. Các giả định H1–H7 được kiểm trong thử nghiệm MVP với tiêu chí
thành công viết trước (`docs/kich-ban-test.md`).

| #  | Giả định                                                                | Nếu sai thì                                                                               | Rủi ro     | Cách kiểm chứng                                                                                                          |
| -- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| G1 | Người dùng tin kế hoạch AI lập từ lịch sử của họ                | Lõi sản phẩm không có người dùng                                                    | Cao         | H1: ≥ 60% duyệt kế hoạch mà sửa tối đa 1 thẻ Quỹ                                                                  |
| G2 | Người dùng muốn được trừ đúng Quỹ tự động                    | Mất tính năng chủ lực và North Star                                                   | Cao         | H2: ≥ 70% bật "tự trừ đúng Quỹ" khi duyệt; tỉ lệ bấm "Đổi Quỹ"                                                |
| G3 | Trao quyền cho AI không làm mất cảm giác kiểm soát                 | Nhóm ra mắt, vốn thích tự làm tay như B, sẽ không bật                             | Cao         | H4: điểm "tôi nắm tiền của mình" (1–5) sau không thấp hơn trước; mức tự động người dùng chọn           |
| G4 | Người dùng hiểu và tin việc ứng tạm từ Quỹ Nhà                  | Ứng cứu lớp 1 không được dùng                                                       | Trung bình | H3: ≥ 60% giải thích lại đúng và nói sẽ dùng                                                                      |
| G5 | Giọng "như mẹ" tạo cảm giác được chăm sóc, không bị quản lý | Phải đổi thông điệp chính                                                            | Trung bình | H5: ≥ 60% chọn "được chăm sóc"; nếu sai, đổi sang "Bạn đặt luật chơi, Momchi giữ luật giúp bạn"          |
| G6 | Đủ phần chi tiêu đi qua MoMo để Momchi hiểu đúng                 | Phân tích và dự báo thu nhập sai, nhất là với người nhận lương ở ngân hàng | Cao         | Tỉ lệ chi tiêu qua MoMo; tỉ lệ làm theo gợi ý chuyển đúng số tiền vào ngày lương                           |
| G7 | Dữ liệu cửa hàng đủ để đoán đúng Quỹ                          | Người dùng phải sửa nhiều, mất tin                                                   | Trung bình | Tỉ lệ "Đổi Quỹ". Với mô tả khó, từ khóa nhận ra 7%, thêm AI lên 77%; phần còn lại hỏi một lần rồi nhớ |
| G8 | Nhóm ra mắt có quy mô đủ lớn                                        | Tác động cho MoMo nhỏ                                                                   | Thấp       | Case: ~103.000 chủ Quỹ có từ 2 Quỹ trở lên; H7 đo ý định bật                                                    |

## 5. Trade-off quan trọng

| Trade-off                                                   | Nhóm chọn                                                                            | Cái giá phải trả                                                                                      | Cách giảm thiểu                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tự động hóa ↔ quyền kiểm soát**             | Mặc định "hỏi trước", mức tự động theo từng loại việc                     | Nhiều thao tác duyệt hơn, giá trị "tự chạy" đến chậm hơn                                      | Khi người dùng bật mức tự động cho việc chia thu nhập, khoản chia không bị chặn bởi trần số tiền mỗi lần tự động (vì chỉ chuyển giữa ví và Quỹ của chính người dùng); mọi thao tác hoàn tác được trong 24 giờ; Momchi chỉ gợi ý nâng mức sau nhiều lần duyệt giống nhau |
| **Linh hoạt của LLM ↔ độ đúng của số tiền** | Code tính và kiểm mọi con số                                                      | Kế hoạch ít "sáng tạo" hơn; phải duy trì validator và kế hoạch dự phòng                      | Khi AI lỗi hay hết lượt, app vẫn chạy bằng code; AI nhận bản tóm tắt do code tính, không nhận danh sách giao dịch thô                                                                                                                                                                                      |
| **Nhiều Quỹ ↔ sự phiền phức**                   | Nhiều ngăn nhưng Momchi tự chuyển, tự trừ, tự gom khi thiếu                   | Logic phức tạp hơn nhiều so với một hũ                                                             | Nhóm đã gom tiền về một chỗ (Luân từng mở 7–8 ví rồi bỏ) chỉ ở lại nếu không phải tự chuyển qua lại                                                                                                                                                                                                  |
| **Thanh khoản ↔ lãi suất**                        | Momchi giữ tiền *sắp tiêu*, không cạnh tranh lãi với tiết kiệm ngân hàng | Khoản tiết kiệm dài hạn có thể vẫn ở ngân hàng                                                 | Bật Sinh lời cho mọi Quỹ; nói rõ tiền dài hạn nên để đâu, không giữ tiền trong MoMo bằng mọi giá                                                                                                                                                                                                        |
| **Cảnh báo ↔ chặn giao dịch**                    | Chỉ cảnh báo, không chặn                                                          | Người đang bị lừa vẫn có thể chuyển                                                              | Thêm khóa tiết kiệm (mở sớm phải chờ 24 giờ): lừa đảo dựa vào sự gấp gáp, 24 giờ đủ để gọi người thân                                                                                                                                                                                             |
| **Dữ liệu sâu ↔ riêng tư**                      | AI chỉ nhận số liệu tóm tắt; Momchi đọc lịch sử sau khi người dùng bật   | Một số gợi ý kém chi tiết hơn (dữ liệu chỉ có cửa hàng và số tiền, không có từng món) | Màn hình "Momchi hiểu bạn" cho thấy Momchi đang thấy gì; tắt được bất cứ lúc nào. Bản thật cần bước xin đồng ý                                                                                                                                                                                      |
| **Phạm vi rộng ↔ chiều sâu**                     | Ưu tiên ba tính năng chủ lực, Nhà Mình xếp sau                                | Nhà Mình còn là bản thử; khảo sát phụ huynh mới 13 phản hồi, mẫu thuận tiện                    | Kiểm lõi cá nhân trước; Nhà Mình đo riêng với nhánh phụ huynh thí điểm, mở rộng khảo sát và tách nhóm con dưới 15 tuổi                                                                                                                                                                                                                                |
| **Không thu tiền người dùng ↔ doanh thu**       | Miễn phí; không quảng bá vay, không bán dữ liệu                               | Không có doanh thu trực tiếp                                                                          | Giá trị cho MoMo đến gián tiếp: tiền ở lại Quỹ lâu hơn, nhiều thanh toán qua MoMo hơn, người dùng mới qua Quỹ nhóm tạm và Nhà Mình                                                                                                                                                                 |
