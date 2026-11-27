# Momchi: Chi tiêu thông minh như mẹ

> *Bạn đặt luật chơi, Momchi giữ luật giúp bạn.*

**Momchi** là trợ lý AI chạy trên **Quỹ MoMo** có sẵn. Momchi đọc lịch sử thanh toán, đề xuất chia tiền vào các Quỹ,
gắn cho mỗi Quỹ một **quy tắc** dễ hiểu, **trừ đúng Quỹ** khi bạn thanh toán, và **đỡ bạn khi cần tiền gấp**.
Người dùng luôn là chủ: Momchi viết nháp, người dùng ký duyệt.

- **Chủ đề MoMo Tech Day:** Trợ lý AI (trợ lý tài chính, kết hợp trợ lý thanh toán).
- **Link dùng thử:** _(điền URL CloudFront sau khi deploy)_
- **Tài khoản thử:** không cần đăng ký. Màn đầu tiên cho chọn 1 trong 3 hồ sơ demo: Bình (sinh viên), An (văn phòng), Chi (freelancer).

> Đây là bản mô phỏng, không phải sản phẩm chính thức của MoMo. Không có tiền thật; dữ liệu giao dịch là dữ liệu giả lập (synthetic).
> Số liệu thị trường trích từ tài liệu case "Quỹ MoMo" (9/2026). Theo case, các số này đã được điều chỉnh và chỉ mang tính tham khảo.

**Mục lục:**
[Vấn đề](#1-vấn-đề-người-dùng-đang-tự-chế-quy-tắc-cho-quỹ) ·
[Người dùng mục tiêu](#2-người-dùng-mục-tiêu) ·
[Giải pháp](#3-giải-pháp-và-định-vị) ·
[Tính năng](#4-tính-năng) ·
[AI trong Momchi](#5-ai-trong-momchi) ·
[Mô hình kinh doanh](#6-mô-hình-kinh-doanh-giá-trị-cho-momo) ·
[Ra mắt](#7-ra-mắt-go-to-market) ·
[Định hướng](#8-định-hướng-phát-triển) ·
[Đo lường](#9-đo-lường) ·
[Kịch bản demo](#10-kịch-bản-demo) ·
[Chạy local](#chạy-local)

---

## 1. Vấn đề: người dùng đang tự chế quy tắc cho Quỹ

Quỹ MoMo được xây cho **tiền nhóm**: góp tiền đi chơi, chi sinh hoạt chung. Nhưng dữ liệu case cho thấy một
use case mới đang lớn lên mà sản phẩm chưa phục vụ trực tiếp: **một người dùng nhiều Quỹ cho tiền của riêng mình**.

| Tín hiệu (case Quỹ MoMo) | 1/2025 | 9/2026 |
|---|---|---|
| Chủ Quỹ một người dùng ≥ 2 Quỹ trong tháng | 19,6% | **26,2%** |
| Chủ Quỹ một người dùng ≥ 3 Quỹ trong tháng | 5,6% | **10,7%** (gần gấp đôi) |
| Chủ Quỹ có ít nhất hai ngăn | | **~103 nghìn** người |
| Cặp mục đích phổ biến nhất | | **Chi tiêu + Mục tiêu** (~42%) |

Người dùng đang dùng Quỹ như **phong bì có ghi tên** để không tiêu lẫn khoản này sang khoản kia.
Câu chuyện của **B** (sinh viên, 6 Quỹ) cho thấy cái giá của việc làm tay:

- Mỗi sáng rút đúng **280k** từ Quỹ tiêu dùng về ví. Cuối ngày chuyển phần dư sang Quỹ sinh lời. Ngày nào cũng lặp lại.
- Theo dõi khoản phải thu và tính ngân sách ngày bằng **Apple Notes**.
- **Cố ý làm tay** (tự trả Netflix, giữ học phí ở ngân hàng) để **giữ quyền kiểm soát** và tránh quên hủy gói dùng thử.

**Insight:** với người dùng đa Quỹ, *mỗi ngăn tiền đi cùng một quy tắc*: lúc nào được chi, chi bao nhiêu, phần dư đi đâu.
Quỹ hôm nay giữ được tiền, nhưng **không giữ được quy tắc**. Người dùng phải tự nhớ, tự chuyển, tự tính.

Ba khoảng trống mà các cách hiện có chưa lấp:

1. **Thời điểm.** Chia lương theo % (kiểu Salary Sorter) không biết tiền trọ hạn ngày 5, mẹ chuyển ngày 2, hay
   người tự nấu ăn đi chợ dồn vào chủ nhật. Chia đều theo ngày thì báo động sai.
2. **Lúc thanh toán.** Đặt GrabFood hay GrabBike, app đối tác chỉ ghi "thanh toán bằng MoMo". Tiền bị trừ từ ví,
   phong bì Ăn uống và Di chuyển không biết gì cả.
3. **Chuyện đột xuất.** Vỡ màn hình điện thoại cuối tháng làm vỡ luôn kế hoạch. Người dùng rút lung tung từ các Quỹ,
   rồi quên hoàn lại Quỹ tiền nhà.

## 2. Người dùng mục tiêu

**Nhóm chính:** người trẻ 18–30 tuổi **đã dùng hoặc sẵn sàng dùng nhiều Quỹ cho việc riêng**, chi tiêu chủ yếu qua MoMo
(QR, ví liên kết Grab/Shopee, hóa đơn).

### Phân khúc

| Phân khúc | Đặc điểm tiền | Nỗi đau chính | Momchi giúp gì | Hồ sơ demo |
|---|---|---|---|---|
| **Sinh viên** | Thu nhập nhỏ, biến động (gia đình chuyển, gia sư, việc vặt); có khoản bạn bè nợ | Cuối tháng cạn, sự cố nhỏ cũng thành khủng hoảng | Ngân sách theo nhịp chi, ứng tạm từ chính Quỹ của mình, nhắc bạn trả nợ | Bình: vỡ màn hình 1,5tr ngày 28/10, mẹ chuyển 2/11, trọ hạn 5/11 |
| **Người đi làm văn phòng** | Lương cố định, gần hết mỗi tháng; tự nấu ăn, đi chợ dồn cuối tuần | Không để dành được; "muốn" (du lịch) lấn sang "cần" | Chia lương tự động khi có tiền về, Quỹ mục tiêu tự tính mức góp, tách "cần" và "muốn" | An: siêu thị mỗi chủ nhật ~600k, muốn đi Đà Lạt 4tr |
| **Freelancer** | Thu nhập dồn cục, không biết ngày khách trả | Tháng dư tháng thiếu, khó giữ đủ tiền nhà | Chỉ tính chắc phần thu nhập chắc chắn, góp dự phòng nhiều hơn vào tháng thu cao | Chi: laptop hỏng 3,5tr, tiền nhà hạn 1/11 |

### Jobs-to-be-done

- *Khi tiền về*, tôi muốn nó tự chia vào đúng các ngăn, để không phải ngồi chuyển tay từng khoản.
- *Khi thanh toán*, tôi muốn khoản đó trừ vào đúng ngăn, để biết thật mình còn bao nhiêu cho ăn uống, đi lại.
- *Khi có chuyện gấp*, tôi muốn biết ngay lấy tiền từ đâu mà không làm trễ tiền nhà, để bình tĩnh xử lý.
- *Trong suốt thời gian đó*, tôi muốn **vẫn là người quyết định**, để không lo AI tự tiêu tiền của mình.

### Nhóm ra mắt đầu tiên (beachhead)

**~103 nghìn chủ Quỹ đã có từ hai ngăn trở lên**, ưu tiên người có cặp **Chi tiêu + Mục tiêu**. Họ đã tự chia ngăn,
nên Momchi không phải dạy hành vi mới. Momchi chỉ làm thay phần việc tay họ đang làm mỗi ngày.

## 3. Giải pháp và định vị

**Value proposition:** *Vẫn thoải mái sống, vẫn dư dả tương lai.* Momchi biến các Quỹ rời rạc thành **một kế hoạch
có quy tắc**, tự chạy theo mức bạn cho phép, và có phương án sẵn khi chuyện bất ngờ xảy ra.

**Định vị:** "mẹ tâm lý", không phải "mẹ quản lý". Momchi gợi ý chứ không cằn nhằn, đồng cảm chứ không phán xét.

| Cách đang dùng | Hạn chế | Momchi khác ở đâu |
|---|---|---|
| Làm tay + Apple Notes | Tốn thời gian mỗi ngày, dễ quên, sai sót | Quy tắc tự chạy, người dùng vẫn duyệt |
| **Moni** (trợ thủ chi tiêu có sẵn trong MoMo) | Nhìn lại tiền **đã** đi đâu | Lo trước tiền **sẽ** đi đâu, hiểu **thời điểm** từng khoản, và **hành động** trên Quỹ |
| Chia lương cố định theo % | Không xử lý chuyện đột xuất, không biết nhịp chi | Nhu cầu theo nhịp chi thật; ứng cứu 2 lớp |
| App ghi chép chi tiêu riêng | Tiền không nằm ở đó, phải nhập tay | Chạy trên Quỹ MoMo thật, nơi tiền đang nằm và được tiêu |
| Giữ tiền lớn ở ngân hàng làm "rào cản" | Tách rời khỏi chi tiêu hằng ngày | **Quỹ khóa với Momchi**: rào cản ngay trong MoMo |

**Mở rộng giá trị từ Quỹ chung, không thay thế:** Momchi dùng lại capability Quỹ đã có (số dư riêng, mục tiêu, Sinh lời,
Quỹ làm nguồn thanh toán, Quỹ nhóm, QR nhận tiền) và đưa Quỹ nhóm trở lại đúng lúc cần: khi kẹt tiền, Momchi tạo
**Quỹ nhóm tạm** để gia đình hỗ trợ.

## 4. Tính năng

### Ba tính năng nổi bật

**1. Trừ đúng Quỹ khi thanh toán, không cần đối tác tích hợp**
GrabFood → Quỹ Ăn uống, GrabBike → Quỹ Di chuyển.
- Kênh có màn xác nhận (QR, hóa đơn): trả thẳng từ Quỹ.
- Ví liên kết (Grab, Shopee tự trừ ví): Momchi giữ một **ví đệm** nhỏ (~1–2 ngày chi). Mỗi lần ví bị trừ, Momchi
  **nạp lại từ đúng Quỹ**. Đó chính là việc B đang làm tay mỗi sáng, giờ được làm thay và lấy từ đúng ngăn.
- Khoản mơ hồ (GrabMart là ăn uống hay mua sắm?): **hỏi một lần, nhớ mãi**.
- Quỹ không đủ thì ví đệm chịu phần thiếu. Momchi **không bao giờ** tự lấy từ Quỹ Nhà, Mục tiêu hay Dự phòng.

**2. Cần tiền gấp: ứng cứu 2 lớp**
- **Lớp 1, ứng nội bộ** (có phương án trong vài giây): lấy từ Quỹ lâu nữa mới cần trước, kể cả Quỹ Nhà nếu tiền
  **chắc chắn** về trước hạn 2 ngày. Có lịch hoàn trả và quy tắc tự hoàn khi tiền về.
  VD Bình: ứng tạm 747k từ Quỹ Nhà, hoàn ngày 3/11 bằng tiền mẹ chuyển 2/11, tiền trọ 5/11 vẫn đủ.
- **Lớp 2, gom từ bên ngoài** (mở ở D-3 nếu chưa hoàn đủ): nhắc bạn bè trả nợ, Quỹ nhóm tạm nhờ gia đình,
  tằn tiện tạm thời, dừng gói đăng ký. Momchi soạn tin, **người dùng tự gửi**. Vay chỉ là phương án cuối, Momchi không chủ động mời.
- Phân biệt **"cần"** (hỏng máy) và **"muốn"** (du lịch tùy hứng). Không dùng Quỹ Dự phòng cho "muốn".

**3. Nhịp chi thật, không chia đều theo ngày**
- Người tự nấu ăn đi chợ chủ nhật ~600k, trong tuần chỉ ~50k/ngày. Thứ 2 Quỹ Ăn uống thấp vẫn **"Ổn"**, vì chia đều
  theo ngày sẽ báo động sai.
- **Mua theo chu kỳ:** học chu kỳ mua đồ dùng cá nhân (VD Watsons ~31 ngày/lần, ~513k), để dành dần mỗi tuần,
  nhắc trước 5 ngày kèm ngày sale gần nhất. Chỉ nhắc mua đúng thứ sắp hết trong khoản đã để dành, không dụ mua thêm.

### Bộ tính năng đầy đủ: phần Quỹ MoMo có sẵn và phần Momchi bổ sung

| Capability | Quỹ MoMo có sẵn | Momchi bổ sung |
|---|---|---|
| Tạo Quỹ, mục tiêu + thời hạn | Có | AI **đề xuất bộ 3–6 Quỹ** từ lịch sử chi tiêu, mỗi Quỹ kèm "vì sao" bằng số liệu của chính bạn; luôn có Quỹ Dự phòng |
| Lời nhắc góp định kỳ | Có | **8 loại quy tắc** viết thành câu dễ hiểu, sửa được: chia tiền khi có thu nhập, quét phần dư, giữ đủ tiền hóa đơn, góp mục tiêu, để dành đồ dùng, ví đệm, hoàn ứng trước, hạn mức ngày (tùy chọn) |
| Sinh lời | Có | Quét phần dư cuối ngày sang Quỹ Sinh lời |
| Quỹ làm nguồn thanh toán | Có | **Trừ đúng Quỹ** theo loại chi tiêu; **Gom & thanh toán** từ nhiều Quỹ bằng 1 nút |
| Thanh toán ví liên kết | Có (trừ từ ví) | **Ví đệm** + nạp lại từ đúng Quỹ |
| Quỹ nhóm, QR, link mời | Có | **Quỹ nhóm tạm** khi cần tiền gấp |
| Chuyển giữa các Quỹ | Có | **Ứng nội bộ** có lịch hoàn trả, đếm ngược đến hạn |
| Thống kê thu chi | Có | **Momchi hiểu bạn**: thu nhập đều hay biến động, khoản định kỳ, nhịp chi, chu kỳ mua, khoản chi bất thường, khoản phải thu |
| Action Center | Có | **Lời dặn** (đề xuất chờ duyệt) + **Nhật ký vun vén** có hoàn tác 24h |
| | | **Mô phỏng** "nếu áp dụng từ tháng trước" |
| | | **Lịch tiền tới ngày lương**: tiền về, hóa đơn, ngày mua đồ dùng, ngày sale trên một lịch |
| | | **Hỏi Momchi**: chat tiếng Việt để chỉnh kế hoạch, ghi nhanh khoản tiền mặt ("Cơm trưa 55k") |
| | | **Quyền của Momchi**: mức tự động, Quỹ khóa, hạn mức, Tạm dừng |

### Quyền của Momchi

| Mức | Momchi được làm gì |
|---|---|
| 0 · Chỉ gợi ý | Phân tích và đề xuất. Bạn tự làm hết |
| 1 · Hỏi trước khi làm (**mặc định**) | Mọi việc thành Lời dặn, duyệt bằng 1 chạm |
| 2 · Tự làm việc nhỏ, báo sau | Tự chạy quy tắc bạn đã duyệt, trong hạn mức bạn đặt, hoàn tác được trong 24 giờ |

- Mức chọn riêng cho **từng loại việc**. Sau nhiều lần bạn duyệt cùng một việc, Momchi chỉ **hỏi** có nâng mức không, không bao giờ tự nâng.
- **Momchi không bao giờ tự làm, ở mọi mức:** chi tiền ra ngoài các Quỹ của bạn, ứng từ Quỹ Nhà & Hóa đơn,
  tạo hoặc đóng Quỹ, gửi tin cho người khác, bất cứ việc gì liên quan đến vay.

## 5. AI trong Momchi

AI là lõi của sản phẩm: AI đọc hiểu hoàn cảnh để thiết kế kế hoạch, phân loại giao dịch lạ, hỏi lại, giải thích và
trò chuyện. Nhưng **AI không được bịa số**.

| Code tính (deterministic, có test) | AI diễn giải (Amazon Bedrock) |
|---|---|
| Phân tích giao dịch, dự báo khoản thu kèm độ chắc chắn | Thiết kế cấu trúc Quỹ + quy tắc hợp hoàn cảnh |
| Nhịp chi, chu kỳ mua, độ phủ của từng Quỹ | Phân loại lô giao dịch lạ (cache theo cửa hàng) |
| Trừ đúng Quỹ theo từ khóa và quy tắc người dùng dạy | Hỏi lại ngữ cảnh ("Máy còn bảo hành không?") |
| Rule engine, mô phỏng 30 ngày | Viết lời giải thích, Lời dặn, câu nhắc |
| Tính khoảng thiếu, chọn nguồn ứng cứu | Soạn tin nhờ gia đình / nhắc nợ cho người dùng tự gửi |
| Validator kiểm tra mọi kế hoạch AI đề xuất | Hội thoại "Hỏi Momchi" (tool use, mọi thay đổi thành Lời dặn) |

- **LLM đề xuất, code kiểm tra:** mọi output có cấu trúc qua schema Pydantic + validator (tổng phân bổ ≤ 100%,
  Quỹ Nhà đủ trả hóa đơn, luôn có Dự phòng…). Sai thì gửi lỗi cho AI sửa, tối đa 2 lần, rồi dùng kế hoạch dự phòng bằng code.
- **Bảo toàn tiền:** quy tắc chỉ chuyển tiền giữa các Quỹ, không tạo ra tiền. Test kiểm tra tổng trước bằng tổng sau.
- **Giải thích được:** mỗi đề xuất có 3 phần: làm gì · vì sao (kèm số liệu) · nếu không làm thì sao.
- **Riêng tư và chi phí:** AI chỉ nhận **bản tóm tắt** do code tính, không nhận nguyên danh sách giao dịch.

## 6. Mô hình kinh doanh: giá trị cho MoMo

Momchi **miễn phí cho người dùng**, là một lớp trợ lý trên Quỹ. Giá trị cho MoMo đến gián tiếp, đúng mục tiêu case đặt ra:
*nếu Quỹ trở thành nơi người dùng muốn dành và dùng tiền cho ưu tiên của mình, họ có thêm lý do để giữ và dùng tiền trong ứng dụng.*

| Cơ chế | Momchi tạo ra nó thế nào |
|---|---|
| **Giữ tiền trong MoMo lâu hơn** | Thu nhập được chia vào Quỹ ngay khi về; tiền nhà, mục tiêu, dự phòng nằm trong Quỹ thay vì chuyển ra ngân hàng |
| **Tăng giao dịch thanh toán qua MoMo** | Khi khoản chi được trừ đúng Quỹ và cập nhật ngay, trả bằng MoMo là cách duy nhất để kế hoạch tự đúng. Thêm lý do chọn MoMo ở mỗi lần thanh toán |
| **Tăng số dư Sinh lời** | Quy tắc quét phần dư cuối ngày đưa tiền nhàn rỗi sang Quỹ Sinh lời |
| **Kéo người dùng mới qua Quỹ nhóm** | Quỹ nhóm tạm + link mời khi cần tiền gấp đưa gia đình, bạn bè vào MoMo |
| **Giữ chân và tần suất mở app** | Lời dặn, nhắc hóa đơn, nhắc đồ dùng sắp hết, Lịch tiền tạo lý do quay lại hằng tuần |
| **Đòn bẩy dữ liệu sẵn có** | Lịch sử thanh toán chỉ MoMo có; đối thủ bên ngoài không làm được trừ đúng Quỹ mà không cần đối tác tích hợp |

**Những gì Momchi cố ý không dùng để kiếm tiền:** chủ động mời vay, đẩy khuyến mãi ngoài chu kỳ mua, bán dữ liệu.
Đây là điều kiện để người dùng tin và trao quyền tự động. Mất niềm tin là mất cả mô hình.

**Chi phí vận hành AI thấp:** phần lớn việc do code làm; AI chỉ chạy khi lập kế hoạch, chat, hoặc gặp giao dịch lạ (có cache).
Ước tính trong bản demo khoảng 0,03–0,05 USD một phiên với Claude Haiku 4.5, giới hạn 30 lượt gọi AI/người/ngày.

**Đề xuất MoMo bổ sung một capability nền tảng:** *nạp tức thì từ đúng Quỹ ngay trước khi ví liên kết bị trừ*,
cho đơn lớn hơn ví đệm. Lúc thanh toán MoMo đã biết merchant và nội dung đơn, nên đây là thay đổi nhỏ ở phía MoMo
nhưng giúp mọi người dùng đa Quỹ (kể cả không dùng Momchi). MVP mô phỏng tính năng này.

## 7. Ra mắt (go-to-market)

- **Nhóm đầu tiên:** chủ Quỹ đã có ≥ 2 ngăn (~103 nghìn người theo case).
- **Thông điệp:** "Chi tiêu thông minh như mẹ". Câu phụ: *"Bạn đặt luật chơi, Momchi giữ luật giúp bạn."*
- **Điểm chạm (đúng lúc người dùng đang nghĩ về tiền):**
  - lúc tạo Quỹ thứ 2: *"Muốn Momchi gợi ý cách chia cho cả bộ Quỹ không?"*;
  - lúc có tiền về (lương, gia đình chuyển): gợi ý chia ngay vào các Quỹ;
  - từ Moni cuối tháng: sau khi nhìn lại tiền đã đi đâu, mời "lo trước cho tháng sau";
  - lúc Quỹ chi tiêu sắp cạn hoặc thanh toán sắp thất bại: mở "Cần tiền gấp".
- **Kích hoạt:** onboarding chỉ 4 bước: Momchi đọc lịch sử → kế hoạch Quỹ → **mô phỏng "nếu áp dụng từ tháng trước"**
  (khoảnh khắc "à ha") → duyệt. Mặc định "Hỏi trước khi làm" để người dùng dám bắt đầu.
- **Lan tỏa:** Quỹ nhóm tạm và link mời khi cần tiền gấp đưa thêm người mới vào MoMo.

## 8. Định hướng phát triển

| Giai đoạn | Nội dung | Vì sao làm lúc này |
|---|---|---|
| **0 · MVP** (đã có) | Phân tích, kế hoạch Quỹ, 8 loại quy tắc, mô phỏng, trừ đúng Quỹ + ví đệm, nhịp chi + chu kỳ mua, ứng cứu 2 lớp, chat Hỏi Momchi, quyền + nhật ký + hoàn tác, Lịch tiền tới ngày lương | Kiểm chứng giả định lõi: người dùng có tin và trao quyền cho AI trên tiền của mình không |
| **1 · Thử nghiệm với chủ Quỹ đa ngăn** | Nối Quỹ MoMo thật; tổng kết tuần; capability **nạp tức thì** phía MoMo; **nhắc trước khi gói dùng thử tự gia hạn** (lý do B phải trả Netflix bằng tay); theo dõi từng món đồ dùng qua chat hoặc ảnh hóa đơn | Bỏ phần mô phỏng; giải quyết thẳng các lý do người dùng còn làm tay |
| **2 · Quỹ chung có quy tắc** | Quy tắc cho **Quỹ cặp đôi, Quỹ gia đình** (VD bố mẹ chuyển tiền tháng cho con, tự chia vào Quỹ của con); Phó quỹ với hạn mức theo quy tắc | Đưa giá trị cá nhân trở lại nền Quỹ chung, nơi Quỹ mạnh nhất |
| **3 · Mở rộng phân khúc** | Người có thu nhập theo ngày (tài xế công nghệ, người bán hàng nhỏ): làm mượt thu nhập, tách tiền vốn và tiền sống | Cùng một lõi quy tắc + nhịp chi, khác nguồn thu |

**Giả định quan trọng cần kiểm chứng:**
- Nghe "như mẹ", người dùng thấy **được chăm sóc** hay **bị quản lý**?
- Người dùng có hiểu và tin việc **ứng tạm từ Quỹ Nhà** không?
- Người dùng chọn mức tự động nào, và có nâng mức sau vài tuần không?
- Trừ đúng Quỹ đoán sai bao nhiêu lần (tỉ lệ bấm "Đổi Quỹ")? Mức ví đệm bao nhiêu là thoải mái?

## 9. Đo lường

**Trong thử nghiệm người dùng:** % chấp nhận kế hoạch không sửa · thời gian thiết lập so với tự tạo Quỹ ·
% người hiểu và tin việc ứng từ Quỹ Nhà · tỉ lệ "Đổi Quỹ" · mức tự động được chọn ·
câu "Tôi kiểm soát tiền của mình" (thang 1–5) trước và sau · SUS.

**Khi triển khai thật:**

| Nhóm chỉ số | Chỉ số |
|---|---|
| Kích hoạt | % chủ Quỹ đa ngăn duyệt kế hoạch Momchi; số Quỹ có quy tắc đang chạy |
| Giá trị cho người dùng | Số ngày Quỹ chi tiêu bị âm hoặc cạn; % khoản ứng nội bộ hoàn đúng hạn; số dư Dự phòng sau 3 tháng |
| Niềm tin | % Lời dặn được duyệt / sửa / bỏ qua; tỉ lệ hoàn tác; tỉ lệ Tạm dừng; % người nâng mức tự động |
| Giá trị cho MoMo | Số dư bình quân giữ trong Quỹ; số giao dịch thanh toán qua MoMo / người / tháng; số dư Sinh lời; người mới đến từ Quỹ nhóm tạm; giữ chân D30, D90 |

**Kết quả thử nghiệm:** _(điền sau usability test: số người tham gia, cách tính chỉ số, kết quả, thay đổi sau thử nghiệm)_

## 10. Kịch bản demo

Ngày demo mặc định là **thứ 2, 2/11/2026**. Mỗi người dùng thử có phiên riêng; nút **Đặt lại demo** đưa phiên về đầu.

**Bình (sinh viên)**
1. Chọn hồ sơ Bình. Xem "Momchi hiểu bạn": thu nhập biến động, đi chợ thứ 7, chu kỳ Hasaki ~42 ngày, 2 khoản bạn bè còn nợ.
2. Xem Kế hoạch Quỹ → Mô phỏng → Duyệt.
3. Ở Tổng quan → **Thử thanh toán**: GrabFood 85k, GrabBike 45k được trừ đúng Quỹ. GrabMart 156k: Momchi hỏi một lần, chọn "Lần sau cũng vậy".
4. Bấm **Cần tiền gấp** → **Dùng tình huống mẫu** (vỡ màn hình 1,5tr) → Lập phương án → **Gom & thanh toán**.

**An (văn phòng)**
5. Quỹ Ăn uống thấp vào thứ 2 vẫn "Ổn" (nhịp đi chợ tuần). Lời dặn: đồ dùng ở Watsons sắp hết, gợi ý chờ Sale 11.11.
6. **Hỏi Momchi**: "Tháng sau mình đi Đà Lạt 3 triệu" → Lời dặn tạo Quỹ Đà Lạt → Duyệt.
7. **Quyền của Momchi**: xem Nhật ký vun vén, **Hoàn tác** một lần trừ Quỹ, thử **Tạm dừng Momchi**.

Kịch bản đầy đủ: [docs/huong-dan-doi.md §7](docs/huong-dan-doi.md).

---

## Chạy local

Yêu cầu: [uv](https://docs.astral.sh/uv/) (tự cài Python 3.12) và Node.js 20+.

```bash
# Backend: http://localhost:8000/docs
cd backend && cp .env.example .env && uv sync
uv run uvicorn app.main:app --reload

# Frontend: http://localhost:5173 (terminal khác)
cd frontend && npm install && npm run dev
```

`.env` mặc định đặt `LLM_PROVIDER=mock`, chạy không cần AWS. Muốn dùng AI thật thì đặt `LLM_PROVIDER=bedrock`,
cấu hình AWS credentials và chọn `BEDROCK_MODEL_ID` (xem `backend/.env.example`).

Test:
```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

Sinh lại dữ liệu demo: `python3 scripts/gen_synthetic.py`

## Deploy lên AWS

Yêu cầu thêm AWS CLI và SAM CLI.
1. Lần đầu: `cd infra && sam build && sam deploy --guided`. Stack name: `momchi`. Nhập email nhận cảnh báo ngân sách.
2. Các lần sau: `./scripts/deploy.sh`. Script lần lượt build/deploy backend, build frontend với URL API, upload lên S3 và invalidate CloudFront.

Kiến trúc: React (S3 + CloudFront) → API Gateway HTTP API → Lambda (FastAPI + Mangum) → DynamoDB.
AI gọi Amazon Bedrock qua Converse API. Ngân sách được giám sát bằng AWS Budgets.

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 4, React Router 6, Recharts, font Be Vietnam Pro (Google Fonts) |
| Backend | Python 3.12, FastAPI, Pydantic 2, pydantic-settings, Mangum, boto3 |
| AI | Amazon Bedrock: Claude Haiku 4.5 (Anthropic), dự phòng Amazon Nova |
| Hạ tầng | AWS Lambda, API Gateway, DynamoDB, S3, CloudFront, AWS Budgets, AWS SAM |
| Dev tools | uv, ruff, pytest, vitest |

## Tài sản có sẵn và thư viện mã nguồn mở

- Thư viện mã nguồn mở: các gói trong `backend/pyproject.toml` và `frontend/package.json` (bảng trên), dùng theo license MIT/BSD/Apache-2.0 của từng gói.
- Dữ liệu giao dịch: do nhóm tự sinh bằng `scripts/gen_synthetic.py` (6 tháng × 3 hồ sơ). Không dùng dữ liệu thật của MoMo hay của người dùng.
- Bối cảnh sản phẩm: tài liệu case "Quỹ MoMo" do MoMo cung cấp (chỉ dùng cho mục đích học tập).
- _(Bổ sung: icon, font, ảnh, template… nếu có dùng.)_

## Công cụ AI đã dùng

- **Kiro** (AWS): IDE agentic dùng để viết code theo spec (`.kiro/specs/`) và steering (`.kiro/steering/`).
- **Claude Code** (Anthropic): hỗ trợ lập kế hoạch, dựng khung repo, viết tài liệu.
- **Amazon Bedrock (Claude Haiku 4.5 / Amazon Nova)**: mô hình AI chạy trong sản phẩm (phân tích, lập kế hoạch Quỹ, chat agent).
- _(Bổ sung các công cụ khác nếu có, ví dụ thiết kế bằng Figma AI…)_

## Cấu trúc thư mục

Xem [.kiro/steering/structure.md](.kiro/steering/structure.md). Thiết kế UI/UX: [design.md](design.md). Tài liệu cho nhóm nằm trong [docs/](docs/):
- [docs/implementation-plan.md](docs/implementation-plan.md): kế hoạch tổng
- [docs/huong-dan-doi.md](docs/huong-dan-doi.md): cách làm việc, phân công, checklist nộp bài
- [docs/kiro-prompts.md](docs/kiro-prompts.md): prompt giao việc cho Kiro theo thứ tự

## Phần thật, phần mô phỏng và giới hạn

| Chạy thật | Mô phỏng |
|---|---|
| Phân tích giao dịch, AI đề xuất Quỹ + quy tắc, validator, rule engine & mô phỏng, trừ đúng Quỹ (từ khóa + AI + quy tắc người dùng dạy), nhịp chi & chu kỳ mua, ứng cứu 2 lớp, chat agent, quyền + nhật ký + hoàn tác | Quỹ, số dư, thanh toán, chuyển tiền, Quỹ nhóm, gửi tin nhắn (không kết nối MoMo); capability "nạp tức thì trước khi ví liên kết bị trừ"; dữ liệu giao dịch synthetic; lịch sale chỉ là lịch tham khảo |

**Giới hạn:** lịch sử thanh toán chỉ có tên cửa hàng + số tiền, không có từng món, nên chu kỳ mua đồ dùng được dự đoán
theo cửa hàng. Ở chế độ `mock`, chat dùng câu trả lời dự phòng (vẫn ghi được khoản tiền mặt), còn đề xuất Quỹ mới cần AI thật.
