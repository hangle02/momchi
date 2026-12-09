# Momchi: Chi tiêu thông minh như mẹ

> *Bạn đặt luật chơi, Momchi giữ luật giúp bạn.*

**Momchi** là trợ lý AI chạy trên **Quỹ MoMo** có sẵn. Momchi đọc lịch sử thanh toán, đề xuất chia tiền vào các Quỹ,
gắn cho mỗi Quỹ một **quy tắc** dễ hiểu, **trừ đúng Quỹ** khi bạn thanh toán, và **đỡ bạn khi cần tiền gấp**.
Người dùng luôn là chủ: Momchi viết nháp, người dùng ký duyệt.

- **Chủ đề MoMo Tech Day:** Trợ lý AI (trợ lý tài chính, kết hợp trợ lý thanh toán), có lớp an toàn chạm chủ đề Chống lừa đảo (xem [mục 6](#6-an-tâm-khi-cần-tiền-gấp-lớp-an-toàn-của-momchi)).
- **Link dùng thử:** <https://ds6tf6pztawun.cloudfront.net/>
- **AI trên bản dùng thử:** Amazon Nova Pro trên Amazon Bedrock.
- **Tài khoản dùng thử** (mật khẩu chung cho cả ba: `momchi2026`):

  | Tài khoản | Hồ sơ | Nên thử gì |
  |---|---|---|
  | `demo_an` | An, nhân viên văn phòng, lương đều | Kế hoạch Quỹ, trừ đúng Quỹ khi thanh toán, chốt chặn chuyển tiền "Kiểm trước, tin sau", Hỏi Momchi |
  | `demo_binh` | Bình, sinh viên, tiền mẹ gửi đầu tháng | Cần tiền gấp: vỡ màn hình 1,5tr, ứng tạm từ các Quỹ, tự hoàn khi tiền mẹ về |
  | `demo_chi` | Chi, freelancer, thu nhập lúc có lúc không | Khoản thu chưa chắc chắn, giữ đủ tiền nhà khi khách trả chậm |

  - Mỗi trình duyệt là một phiên riêng: nhiều người dùng chung một tài khoản demo không đè dữ liệu của nhau.
  - "Hôm nay" của tài khoản demo là **2/11/2026**. **Đặt lại demo** (menu hồ sơ) đưa phiên về từ đầu.
  - **Không muốn đăng nhập:** màn đầu tiên có 3 thẻ hồ sơ Bình, An, Chi, giống ba tài khoản trên.
  - **Tạo tài khoản của bạn:** bấm "Tạo tài khoản" (tên đăng nhập 3–24 ký tự `a-z 0-9 _ .`, mật khẩu 8–128 ký tự), trả lời vài câu về thu nhập, tiền nhà, chi tiêu. Momchi lập kế hoạch Quỹ **theo câu trả lời của bạn**, không bịa lịch sử giao dịch. Tài khoản mới chạy theo **ngày thật** (giờ Việt Nam): bạn tự ghi khoản chi, khoản thu, tiền mặt, và Momchi chạy quy tắc lúc 21:00 mỗi tối. Dữ liệu lưu lâu dài. Momchi không nối ví MoMo thật: số dư và Quỹ là sổ theo dõi bạn tự ghi.
  - **Nhà Mình (bản thử, Quỹ gia đình):** đăng nhập bất kỳ tài khoản nào → trang **Quỹ** → thẻ **Quỹ Nhà Mình** → thêm con để nhận **mã mời** (dạng `NM-…`). Mở `/con` trên **cùng trình duyệt** và nhập mã để xem màn của con. Bản thử này lưu trong trình duyệt, chưa có máy chủ, nên mã mời chỉ dùng được trên trình duyệt đã tạo ra nó.

**Thử trong 1 phút** (đăng nhập `demo_an`, mật khẩu `momchi2026`; hướng dẫn 1 trang: [docs/nop-bai/huong-dan-su-dung.pdf](docs/nop-bai/huong-dan-su-dung.pdf)):
1. **Xem kế hoạch → Mô phỏng → Duyệt kế hoạch**: AI đề xuất Quỹ và quy tắc từ 6 tháng chi tiêu, mỗi quy tắc có "Vì sao?".
2. Nút **Thanh toán** giữa thanh dưới → **GrabFood 85k**: tiền tự trừ đúng Quỹ Ăn uống.
3. **Quét mã QR → Nguyễn Văn Hùng 1,5tr**, lấy từ Quỹ Nhà & Hóa đơn → **Thử**: Momchi nhắc "Kiểm trước, tin sau" trước khi tiền đi.

> Đây là bản mô phỏng, không phải sản phẩm chính thức của MoMo. Không có tiền thật; dữ liệu giao dịch là dữ liệu giả lập (synthetic).
> Số liệu thị trường trích từ tài liệu case "Quỹ MoMo" (9/2026). Theo case, các số này đã được điều chỉnh và chỉ mang tính tham khảo.

**Mục lục:**
[Vấn đề](#1-vấn-đề-người-dùng-đang-tự-chế-quy-tắc-cho-quỹ) ·
[Người dùng mục tiêu](#2-người-dùng-mục-tiêu) ·
[Giải pháp](#3-giải-pháp-và-định-vị) ·
[Tính năng](#4-tính-năng) ·
[AI trong Momchi](#5-ai-trong-momchi) ·
[AI có làm đúng không](#ai-có-làm-đúng-không-số-đo-thật) ·
[An toàn](#6-an-tâm-khi-cần-tiền-gấp-lớp-an-toàn-của-momchi) ·
[Mô hình kinh doanh](#7-mô-hình-kinh-doanh-giá-trị-cho-momo) ·
[Ra mắt](#8-ra-mắt-go-to-market) ·
[Định hướng](#9-định-hướng-phát-triển) ·
[Đo lường](#10-đo-lường) ·
[Kịch bản demo](#11-kịch-bản-demo) ·
[Chạy local](#chạy-local)

---

## 1. Vấn đề: người dùng đang tự chế quy tắc cho Quỹ

Quỹ MoMo được xây cho **tiền nhóm**: góp tiền đi chơi, chi sinh hoạt chung. Nhưng dữ liệu cho thấy một
use case mới đang lớn lên mà sản phẩm chưa phục vụ trực tiếp: **một người dùng nhiều Quỹ cho tiền của riêng mình**.

| Tín hiệu (Quỹ MoMo) | 1/2025 | 9/2026 |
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

**Phỏng vấn 20 sinh viên (đội thực hiện):** **18/20** thấy phiền vì phải rút tay tiền thừa từ các Quỹ để gom
thành một khoản lớn. Đây đúng là việc B làm mỗi tối, và là việc Momchi làm thay bằng quy tắc quét phần dư (`sweep_leftover`).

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

### 2.1 Chân dung gốc: B, người đã tự chế "trợ lý" bằng tay

Momchi không bắt đầu từ một persona tưởng tượng. Mọi tính năng đều đi ra từ hành vi thật của **B**, sinh viên dùng
**6 Quỹ cho việc riêng**, được MoMo phỏng vấn trong case. B đã tự dựng một hệ thống quy tắc. Momchi giữ đúng hệ thống
đó nhưng làm thay phần việc tay.

| B đang làm tay | Vì sao B làm vậy | Momchi làm thay bằng |
|---|---|---|
| Mỗi sáng rút đúng **280k** từ Quỹ tiêu dùng về ví | Tự đặt ngân sách ngày | Hạn mức ngày (`daily_allowance`, tùy chọn) hoặc **tiền lẻ trong ví** nạp lại từ đúng Quỹ sau mỗi lần trả |
| Cuối ngày chuyển phần dư sang Quỹ sinh lời | Không để tiền nhàn rỗi | Quét phần dư cuối ngày (`sweep_leftover`) vào Quỹ Dự phòng, nơi vẫn bật Sinh lời |
| Ghi khoản phải thu bằng **Apple Notes** | Không quên bạn bè còn nợ | Tự nhận ra khoản trả hộ, soạn tin nhắc nợ cho B tự gửi |
| Tự trả Netflix, iCloud bằng tay | Sợ quên hủy gói dùng thử | Nhận ra khoản định kỳ, giữ đủ tiền trước hạn; nhắc trước khi gói tự gia hạn (định hướng) |
| Giữ học phí, tiết kiệm ở ngân hàng | Tạo rào cản để không tiêu quá tay | **Khóa để dành**: tiền chỉ vào không ra tới ngày hẹn; muốn mở sớm phải chờ 24 giờ |
| Từng dùng **Quỹ nhóm, Quỹ cặp đôi** | Tiền chung với bạn, với người yêu | Quỹ nhóm tạm khi cần tiền gấp; quy tắc cho Quỹ cặp đôi (định hướng) |

**Điều quan trọng nhất học từ B:** B *cố ý* làm tay để **giữ quyền kiểm soát**. Vì vậy Momchi mặc định "Hỏi trước khi làm",
mọi quy tắc là câu dễ hiểu do người dùng ký duyệt, và mọi việc đều hoàn tác được. Momchi bán **sự kiểm soát mà bớt công
sức**, không bán sự tự động.

### 2.2 Phân khúc theo hai trục: quan hệ với Quỹ và nhịp thu nhập

Momchi là **trợ lý cá nhân**, nhưng chạy trên một sản phẩm sinh ra cho **tiền chung**. Vì vậy người dùng được chia theo
hai trục:
- **Trục 1, quan hệ với Quỹ:** quyết định *người dùng đến với Momchi từ đâu* (ra mắt cho ai trước).
- **Trục 2, nhịp thu nhập:** quyết định *Momchi phải làm việc khác đi thế nào* (kế hoạch, độ chắc chắn, ứng cứu).

**Trục 1: quan hệ với Quỹ**

| Nhóm | Quy mô (Quỹ MoMo, 9/2026) | Họ đang có gì | Họ còn thiếu gì | Ưu tiên |
|---|---|---|---|---|
| **A. Chủ Quỹ đa ngăn cá nhân** | ~26,2% chủ Quỹ một người dùng ≥ 2 Quỹ/tháng (từ 19,6% đầu 2025); ~10,7% dùng ≥ 3 Quỹ; khoảng 103 nghìn người có ít nhất hai ngăn | Đã tự chia tiền thành ngăn, phổ biến nhất là cặp **Chi tiêu + Mục tiêu** (~42%) | Quy tắc cho từng ngăn, và một người giữ quy tắc giúp | **Ra mắt trước** |
| **B. Người dùng Quỹ chung** | Hơn nửa triệu Quỹ nhiều người hoạt động mỗi tháng, tăng gần 78% so với 1/2025 | Đã quen Quỹ qua "Trọ", "Đi chơi", Quỹ cặp đôi, Quỹ gia đình | Phần tiền **riêng** của họ vẫn nằm lẫn trong ví | Mở rộng thứ hai |
| **C. Chi tiêu qua MoMo nhưng chưa dùng Quỹ** | Chưa có số liệu trong case | Lịch sử thanh toán trong MoMo | Chưa có thói quen chia ngăn | Sau cùng |

**Quỹ chung và trợ lý cá nhân nối với nhau ở đâu:**
- **Từ chung sang riêng:** người góp "Quỹ Trọ" với bạn cùng phòng vẫn phải tự lo phần tiền ăn, tiền đi lại của mình.
  Lúc họ góp tiền trọ là lúc hợp nhất để mời: *"Phần tiền riêng của bạn, Momchi chia giúp nhé?"*
- **Từ riêng quay về chung:** khi cần tiền gấp, Momchi tạo **Quỹ nhóm tạm** để gia đình góp, dùng đúng capability Quỹ chung.
  Ở định hướng phát triển, quy tắc được đưa vào Quỹ cặp đôi và Quỹ gia đình (bố mẹ chuyển tiền tháng, tự chia vào Quỹ của con).
- Momchi vì vậy **mở rộng** Quỹ chung chứ không tách khỏi nó: cùng một Quỹ MoMo, thêm một lớp quy tắc và một trợ lý.

**Trục 2: nhịp thu nhập** (mỗi nhịp là một persona demo, số liệu từ 6 tháng dữ liệu giả lập)

| Nhịp thu nhập | Đặc trưng | Momchi phải khác đi thế nào | Persona |
|---|---|---|---|
| **Có trợ cấp, biến động nhỏ** | Gia đình chuyển một khoản chắc chắn, thêm việc làm thêm không đều | Chỉ tính chắc tiền gia đình; gia sư, việc vặt chỉ tính một phần | Bình |
| **Lương đều** | Một khoản cố định mỗi tháng, chi cố định chiếm phần lớn | Chia ngay khi lương về; giữ đủ tiền nhà trước hạn; tách "cần" và "muốn" | An |
| **Dồn cục, không chắc ngày** | Vài khoản lớn mỗi tháng, ngày về không đoán được | Không tính tiền chưa chắc là tiền có; góp dự phòng nhiều hơn vào tháng thu cao | Chi |

### 2.3 Ba personas

> Ba persona là **dữ liệu giả lập** (6 tháng giao dịch mỗi người, sinh bằng `scripts/gen_synthetic.py`), dựng từ chân dung B
> và ba nhịp thu nhập ở trên, để demo và test. Họ chưa phải người thật. Phần cần kiểm chứng với người dùng thật nằm ở cuối mỗi persona.

#### Bình, sinh viên năm 3: "Cuối tháng là đếm từng đồng"

| | |
|---|---|
| **Thu nhập** | Trung bình ~7,55tr/tháng, dao động 6–8,65tr. Mẹ chuyển **4,5tr ngày 2** (chắc chắn), gia sư bé Na 250k/buổi (khá chắc), việc freelance lặt vặt (không chắc) |
| **Chi cố định** | Trọ **2,8tr ngày 5**, điện ~350k, Netflix + iCloud + Spotify ~186k |
| **Nhịp chi** | Ăn uống ~58k/ngày, đi chợ dồn thứ 7 (~166k); đi lại ít (~10k/ngày); Hasaki ~42 ngày/lần (~306k) |
| **Khoản bất ngờ** | Sửa xe 650k (9/2026). Bạn bè còn nợ 320k (vé phim trả hộ Linh, lẩu nhóm) |
| **Quỹ Momchi đề xuất** | 5 Quỹ: Nhà & Hóa đơn, Chi tiêu (gộp ăn uống + đi lại vì đi lại ít), Vui chơi, Đồ dùng, Dự phòng (nhận cả tiền thừa cuối ngày, bật Sinh lời) |
| **Nỗi đau** | Tiền mẹ chuyển vừa về đã phải giữ cho tiền trọ ba ngày sau; một sự cố nhỏ cuối tháng là cả kế hoạch vỡ |
| **Khoảnh khắc Momchi tạo giá trị** | 28/10 vỡ màn hình 1,5tr. Momchi gom từ Dự phòng, Đồ dùng, Vui chơi, **ứng tạm 747k từ Quỹ Nhà**, tự hoàn vào 3/11 bằng tiền mẹ chuyển 2/11. Tiền trọ 5/11 vẫn đủ |
| **Cần kiểm chứng** | Sinh viên có tin việc ứng từ Quỹ Nhà không? Nghe "như mẹ" thấy được chăm sóc hay bị quản lý? |

#### An, nhân viên văn phòng: "Lương về là hết"

| | |
|---|---|
| **Thu nhập** | Lương cố định **15tr ngày 5**, không có thu nhập phụ |
| **Chi cố định** | ~8tr/tháng, hơn nửa lương: nhà **4,5tr**, **gửi mẹ 2tr** (cùng ngày 6), gym 500k, điện ~530k, internet 220k, YouTube Premium 260k |
| **Nhịp chi** | Tự nấu: **siêu thị chủ nhật ~600k**, trong tuần chỉ ~52k/ngày; đi lại ~19k/ngày; giải trí ~34k/ngày; Watsons ~31 ngày/lần (~513k, lần tới ~7/11, gần Sale 11.11) |
| **Khoản bất ngờ** | Khám và trám răng 1,2tr (9/2026). Không có ai nợ |
| **Quỹ Momchi đề xuất** | Nhà & Hóa đơn, Ăn uống, Di chuyển (tách riêng), Vui chơi, Đồ dùng, Dự phòng |
| **Nỗi đau** | Không để dành được dù lương đều; những khoản "muốn" (bạn rủ đi chơi) lấn sang tiền "cần" |
| **Khoảnh khắc Momchi tạo giá trị** | Thứ 2 Quỹ Ăn uống thấp vẫn **"Ổn"** vì Momchi hiểu An vừa đi chợ hôm qua, không báo động sai. Bạn rủ đi Đà Lạt 4tr: Momchi coi là "muốn", **không đụng Dự phòng và Quỹ Nhà**, gợi ý dời sau lương hoặc lập Quỹ Đà Lạt góp dần |
| **Cần kiểm chứng** | Người có lương đều có thấy cần trợ lý không, hay chỉ cần chia % một lần? Họ chọn mức tự động nào? |

#### Chi, freelancer thiết kế: "Tháng dư tháng thiếu"

| | |
|---|---|
| **Thu nhập** | Trung bình ~23,4tr/tháng nhưng dao động **11–38tr**; 4 khách trả không cố định ngày, mỗi khoản chỉ ~17–33% chắc về đúng hạn dự đoán |
| **Chi cố định** | ~8,3tr/tháng: nhà **5,5tr ngày 1**, bảo hiểm 1,2tr, Adobe + Figma ~830k, điện ~730k |
| **Nhịp chi** | Ăn ngoài mỗi bữa ~160k/ngày (nhịp theo ngày, không dồn); Hasaki ~53 ngày/lần (~535k) |
| **Khoản bất ngờ** | Sửa laptop 2,8tr (8/2026), mà laptop là công cụ kiếm tiền |
| **Nỗi đau** | Tháng nhiều tiền thì tiêu thoải mái, tháng khách trả chậm thì không đủ tiền nhà; không biết tiền nào là "chắc" |
| **Khoảnh khắc Momchi tạo giá trị** | 25/10 laptop hỏng màn hình 3,5tr, tiền nhà hạn 1/11, chưa khách nào chắc trả. Momchi **không coi tiền chưa chắc là tiền có**: không ứng Quỹ Nhà, gom từ các Quỹ khác, rồi mở **lớp 2** (Quỹ nhóm tạm nhờ gia đình, kèm dòng nhắc xác minh) |
| **Cần kiểm chứng** | Freelancer có chịu để Momchi giữ tiền lại trong tháng thu cao không? |

### 2.4 Ai không phải người dùng của Momchi
- **Người cần vay ngay:** Momchi không phải app vay. Vay chỉ hiện như phương án cuối, và Momchi không chủ động mời.
- **Người muốn đầu tư, lướt sóng:** Momchi không tư vấn đầu tư, chứng khoán, tiền ảo.
- **Người chi tiêu chủ yếu bằng tiền mặt hoặc thẻ ngân hàng:** Momchi hiểu người dùng qua lịch sử thanh toán MoMo. Tiền mặt
  ghi được qua chat nhưng chỉ để theo dõi.

### Jobs-to-be-done

- *Khi tiền về*, tôi muốn nó tự chia vào đúng các ngăn, để không phải ngồi chuyển tay từng khoản.
- *Khi thanh toán*, tôi muốn khoản đó trừ vào đúng ngăn, để biết thật mình còn bao nhiêu cho ăn uống, đi lại.
- *Khi có chuyện gấp*, tôi muốn biết ngay lấy tiền từ đâu mà không làm trễ tiền nhà, để bình tĩnh xử lý.
- *Khi góp tiền chung* (trọ, cặp đôi, gia đình), tôi muốn phần tiền riêng của mình cũng có chỗ và có quy tắc.
- *Trong suốt thời gian đó*, tôi muốn **vẫn là người quyết định**, để không lo AI tự tiêu tiền của mình.

### Nhóm ra mắt đầu tiên 

**~103 nghìn chủ Quỹ đã có từ hai ngăn trở lên** (nhóm A), ưu tiên người có cặp **Chi tiêu + Mục tiêu**. Họ đã tự chia ngăn,
nên Momchi không phải dạy hành vi mới, chỉ làm thay phần việc tay họ đang làm mỗi ngày. Bước tiếp theo là **nhóm B**
(người dùng Quỹ chung), mời đúng lúc họ góp tiền vào một Quỹ chung.

**Nghịch lý của nhóm ra mắt, nói thẳng.** Nhóm A là những người giống B nhất, tức là thích tự làm tay để giữ quyền kiểm
soát. Họ có thể là nhóm *ít* muốn giao việc cho AI nhất. Cách Momchi vào mà không đòi họ bỏ thói quen:
- **Bắt đầu ở mức "Chỉ gợi ý".** Người dùng giữ nguyên cách làm, Momchi chỉ bớt phần tính toán và nhắc đúng lúc.
- **Giá trị đầu tiên là những việc họ không làm tay được:** trừ đúng Quỹ khi thanh toán qua ví liên kết, và có phương án
  ngay khi cần tiền gấp. Không bắt đầu bằng việc tự động chuyển tiền.
- **Nâng mức tự động do người dùng chọn:** Momchi chỉ hỏi sau nhiều lần họ duyệt cùng một việc, không bao giờ tự nâng.
- **Phải kiểm chứng:** người dùng đa Quỹ chọn mức tự động nào, và có nâng mức sau vài tuần không (xem kịch bản test).

## 3. Giải pháp và định vị

**Value proposition:** *Vẫn thoải mái sống, vẫn dư dả tương lai.* Momchi biến các Quỹ rời rạc thành **một kế hoạch
có quy tắc**, tự chạy theo mức bạn cho phép, và có phương án sẵn khi chuyện bất ngờ xảy ra.

**Định vị:** "mẹ tâm lý", không phải "mẹ kiểm soát". **Momchi làm rất nhiều việc thay bạn, nhưng bạn vẫn là sếp.**
Momchi gợi ý chứ không cằn nhằn, đồng cảm chứ không phán xét, và không bao giờ tự quyết những việc lớn: chi tiền ra ngoài,
đụng vào Quỹ Nhà, tạo hay đóng Quỹ, nhắn tin cho người khác, vay.

> Với **người trẻ đã tự chia tiền thành nhiều Quỹ trên MoMo**, Momchi là **trợ lý giữ quy tắc cho từng Quỹ**. Khác các
> app hũ chi tiêu, Momchi hiểu **thời điểm** của từng khoản tiền, **hành động ngay lúc thanh toán**, có **phương án khi
> cần tiền gấp**, và người dùng vẫn là sếp.

**So với cách người dùng đang tự xoay xở:**

| Cách đang dùng | Hạn chế | Momchi khác ở đâu |
|---|---|---|
| Làm tay + Apple Notes | Tốn thời gian mỗi ngày, dễ quên, sai sót | Quy tắc tự chạy, người dùng vẫn duyệt |
| **Moni** (trợ thủ chi tiêu có sẵn trong MoMo) | Nhìn lại tiền **đã** đi đâu | Lo trước tiền **sẽ** đi đâu, hiểu **thời điểm** từng khoản, và **hành động** trên Quỹ |
| Chia lương cố định theo % | Không xử lý chuyện đột xuất, không biết nhịp chi | Nhu cầu theo nhịp chi thật; ứng cứu 2 lớp |
| App ghi chép chi tiêu riêng | Tiền không nằm ở đó, phải nhập tay | Chạy trên Quỹ MoMo thật, nơi tiền đang nằm và được tiêu |
| Giữ tiền lớn ở ngân hàng làm "rào cản" | Tách rời khỏi chi tiêu hằng ngày | **Khóa để dành**: rào cản ngay trong MoMo, mở sớm phải chờ 24 giờ |

**Mở rộng giá trị từ Quỹ chung, không thay thế:** Momchi dùng lại capability Quỹ đã có (số dư riêng, mục tiêu, Sinh lời,
Quỹ làm nguồn thanh toán, Quỹ nhóm, QR nhận tiền) và đưa Quỹ nhóm trở lại đúng lúc cần: khi kẹt tiền, Momchi tạo
**Quỹ nhóm tạm** để gia đình hỗ trợ.

### Đối thủ: các sản phẩm "hũ chi tiêu" ở Việt Nam

Ý tưởng chia tiền thành hũ không mới. Điểm khác của Momchi nằm ở **cái gì giữ quy tắc** và **lúc nào quy tắc chạy**.

| Sản phẩm | Loại | Đang làm được | Chưa thấy có | Momchi khác ở đâu |
|---|---|---|---|---|
| **Timo Hũ chi tiêu** (BVBank) | Ngân hàng số | Hũ không giới hạn số lượng; đặt lịch tự chia tiền từ tài khoản chính vào hũ; chi thẳng từ hũ bằng chuyển khoản, QR; chuyển giữa các hũ miễn phí; **hũ chi tiêu chung** có phân quyền | AI, tự phân loại giao dịch, quy tắc phần dư hay hạn mức ngày, ứng cứu khi thiếu tiền (theo trang giới thiệu của Timo) | Quy tắc chạy **khi tiền về và theo nhịp chi thật**, không chỉ theo lịch; **trừ đúng Quỹ cả với ví liên kết** (Grab, Shopee); ứng cứu 2 lớp; kế hoạch do AI đề xuất từ lịch sử |
| **VPBank NEO Hũ Mục Tiêu** (ra mắt 12/9/2026) | Ngân hàng | Tiết kiệm mục tiêu theo nhóm, mỗi người vẫn sở hữu khoản gửi của mình; gợi ý lịch góp; lãi tới 7,2%/năm, kỳ hạn 31–1.095 ngày | Phía chi tiêu hằng ngày | Momchi lo cả **tiền tiêu** lẫn tiền để dành; Quỹ Mục tiêu tự tính mức góp và tách "cần" với "muốn" |
| **MoneyOi** | App quản lý chi tiêu | Phương pháp 6 hũ, freemium | Tiền thật không nằm trong app | Momchi chạy trên **Quỹ MoMo thật**, nơi tiền đang nằm và được tiêu |
| **Money Lover, MISA MoneyKeeper** | App ghi chép chi tiêu | Ghi chép, ngân sách, báo cáo; một số bài đánh giá cho biết Money Lover liên kết được ngân hàng | Di chuyển tiền thật giữa các ngăn | Momchi **hành động** trên Quỹ (có người dùng duyệt), không chỉ ghi và báo cáo |
| **Quản lý chi tiêu MoMo** (có trợ thủ Moni) | Tính năng trong MoMo | Tự ghi và **phân loại giao dịch bằng AI**; nhập thêm khoản ngoài MoMo qua chat, ảnh hóa đơn; đặt ngân sách theo tháng/danh mục và **cảnh báo** khi sắp vượt; báo cáo tuần/tháng; trợ lý AI | Tiền vẫn nằm chung trong ví: không chia tiền vào ngăn, không trừ đúng ngăn lúc trả, không lo trước ngày tiền về/hóa đơn, không ứng cứu | Quản lý chi tiêu **ghi lại và báo**; Momchi **làm tiền di chuyển đúng quy tắc** trong các Quỹ (chia khi tiền về, trừ đúng Quỹ, cất phần dư, ứng cứu). Khi ra mắt, Momchi có thể dùng lại danh mục AI của Quản lý chi tiêu làm đầu vào |
| **Quỹ MoMo** (Quỹ chung, gia đình) | Tính năng trong MoMo | Miễn phí mở, góp, rút, chi; tối đa 10 Quỹ/người, ~100tr; tối đa 3 Phó quỹ, mỗi người chi ≤ 5tr/tháng; thành viên rút phải xin Chủ quỹ duyệt | Quy tắc tự chạy cho từng Quỹ; cách đồng hành giữa ba mẹ và con ngoài hạn mức và duyệt | Momchi thêm quy tắc chạy trên Quỹ sẵn có (không đổi hạn mức); **Nhà Mình** thay "kiểm soát" bằng "đồng hành": con thấy trước, tự chọn mức riêng tư, "Con hơi kẹt" |

**Momchi thắng ở đâu:**
- **Dữ liệu thanh toán và hệ sinh thái merchant của MoMo:** biết khoản chi thuộc Quỹ nào ngay lúc trả, kể cả qua ví liên kết.
  Ngân hàng chỉ thấy "chuyển khoản" hoặc "thanh toán thẻ".
- **Quỹ MoMo đã có sẵn người dùng đa ngăn** (khoảng 103 nghìn chủ Quỹ có từ hai ngăn trở lên), không phải kéo người dùng mới về.
- **Trợ lý chứ không chỉ cái hũ:** hũ của ngân hàng là chỗ để tiền; Momchi là người giữ quy tắc cho chỗ để tiền đó.

### Momchi yếu ở đâu, và cách xử lý

Ba điểm yếu dưới đây là câu hỏi đầu tiên một người hiểu thị trường sẽ đặt ra. Mỗi điểm có: vì sao là vấn đề thật,
cách xử lý ngắn hạn (lúc ra mắt) và dài hạn, và chỉ số để biết cách xử lý có hiệu quả không.

| Điểm yếu | Mức độ | Ảnh hưởng nặng nhất tới | Cách xử lý chính | Chỉ số theo dõi |
|---|---|---|---|---|
| Lương về ngân hàng, không về MoMo | **Cao** | An (lương), Chi (khách chuyển khoản) | Nhắm vào **tiền tiêu** chứ không phải toàn bộ lương; nhận ra "tiền tự chuyển từ ngân hàng" là một lần có tiền về | % chi tiêu của người dùng đi qua MoMo; % người làm theo gợi ý chuyển tiền ngày lương |
| Lãi suất thấp hơn hũ tiết kiệm ngân hàng | Trung bình | An, Chi (có tiền để dành dài hạn) | Không cạnh tranh về lãi: Momchi giữ **tiền sắp tiêu**, nơi thanh khoản quan trọng hơn lãi; tiền đang chờ trong Quỹ vẫn được **tự bật Sinh lời** | Số dư bình quân đang bật Sinh lời; tỉ lệ rút Quỹ Mục tiêu ra ngoài MoMo |
| Tính năng hũ cơ bản đối thủ đã có | Trung bình, tăng dần theo thời gian | Mọi phân khúc | Thắng bằng phần trợ lý mà ngân hàng khó sao chép | % thanh toán được trừ đúng Quỹ không cần "Đổi Quỹ"; số quy tắc đang chạy mỗi người; giữ chân D90 |

#### 1. Lương thường về ngân hàng, không về MoMo

**Vì sao là vấn đề thật.** Phần lớn người đi làm nhận lương qua tài khoản ngân hàng, freelancer thường được khách chuyển khoản
ngân hàng. Momchi chỉ thấy những gì đi qua MoMo, nên:
- quy tắc "chia khi có tiền về" (`on_income_split`) không chạy nếu lương nằm yên ở ngân hàng;
- dự báo "an tâm đến ngày …" và độ chắc chắn của khoản thu có thể sai, vì Momchi không thấy toàn bộ thu nhập;
- ứng cứu lớp 1 dựa trên tiền **chắc chắn** về, nên khó ứng từ Quỹ Nhà cho người mà Momchi không thấy lương.

*Nói rõ giới hạn của bản demo:* dữ liệu giả lập đang giả định mọi khoản thu đều về MoMo, kể cả lương của An và tiền khách trả
cho Chi. Thực tế không phải ai cũng như vậy.

**Lập luận chính: Momchi không cần cả tháng lương, chỉ cần tiền sẽ tiêu qua MoMo.** Tiền trọ, tiền ăn, Grab, Shopee, hóa đơn
mà người dùng trả bằng MoMo thì đằng nào cũng phải vào MoMo. Momchi nhắm vào **dòng tiền chi tiêu**, không đòi người dùng
chuyển hết lương. Phần tiết kiệm dài hạn để ở ngân hàng vẫn được (xem điểm yếu 2).

**Cách xử lý ngắn hạn (lúc ra mắt):**
- **Chọn đúng người trước.** Nhóm ra mắt là chủ Quỹ đa ngăn: họ đã tự đưa tiền vào Quỹ, tức là tiền đã đi qua MoMo. Ưu tiên
  thêm người có thu nhập vào thẳng MoMo:
  - sinh viên được gia đình chuyển qua MoMo, như Bình;
  - người làm thêm nhận tiền qua QR MoMo (gia sư, bán hàng nhỏ, cộng tác viên).
- **Coi "tự chuyển từ ngân hàng sang MoMo" là một lần có tiền về.** Người dùng hay chuyển một khoản từ tài khoản ngân hàng
  của chính mình sang MoMo vào cùng thời điểm mỗi tháng. Momchi học nhịp đó như một nguồn thu, và chạy quy tắc chia tiền
  khi khoản đó về. *(Hướng mở rộng analyzer, chưa có trong MVP.)*
- **Một gợi ý đúng ngày lương, với con số cụ thể.** Momchi đã tính được nhu cầu của các Quỹ đến lần lương sau, nên gợi ý
  đúng số cần chuyển, thay vì "chuyển lương vào MoMo". Ví dụ (số minh họa): *"Tháng này các Quỹ cần 9,2tr. Bạn chuyển chừng đó vào MoMo nhé,
  phần còn lại cứ để ở ngân hàng."*
- **Dùng QR nhận tiền của Quỹ (capability có sẵn).** QR của Quỹ quét được từ app ngân hàng, nên người dùng chuyển thẳng từ
  ngân hàng vào đúng Quỹ Nhà hay Quỹ Chi tiêu, không cần đi qua ví.
- **Khai bằng lời khi cần.** Người dùng nói với Momchi *"Lương về 15tr rồi"* để Momchi biết lịch thu nhập, kể cả khi tiền
  chưa vào MoMo. *(Hướng mở rộng chat, chưa có trong MVP.)*

**Cách xử lý dài hạn (đề xuất cho MoMo):**
- **Lệnh nạp định kỳ ngày lương từ ngân hàng liên kết vào đúng Quỹ**, với số tiền do Momchi tính từ kế hoạch.
- Kết hợp với capability **nạp tức thì** đã đề xuất (mục 7), để tiền lẻ trong ví luôn đủ mà tiền vẫn nằm trong Quỹ.

**Chỉ số theo dõi:** tỉ lệ chi tiêu của người dùng đi qua MoMo (càng cao thì Momchi càng hiểu đúng); tỉ lệ người làm theo
gợi ý chuyển tiền ngày lương; sai số giữa dự báo "an tâm đến ngày" và thực tế.

#### 2. Không cạnh tranh được về lãi suất với hũ tiết kiệm ngân hàng

**Vì sao là vấn đề thật.** Hũ tiết kiệm ngân hàng có lãi theo kỳ hạn; ví dụ VPBank Hũ Mục Tiêu quảng cáo lãi tới 7,2%/năm
cho kỳ hạn 31–1.095 ngày. Người có tiền để dành lâu sẽ so sánh lãi, và Quỹ khó thắng ở điểm này.

**Lập luận chính: Momchi giữ "tiền sắp tiêu", nơi thanh khoản quan trọng hơn lãi.** Tiền trong Quỹ Ăn uống, Quỹ Nhà, Quỹ
Chi tiêu sẽ được dùng trong vài ngày đến vài tuần. Gửi có kỳ hạn thì không rút ra được đúng lúc. Chênh lệch lãi trên khoản
tiền ngắn hạn cũng rất nhỏ. Ví dụ minh họa, *giả sử* chênh 5%/năm trên 5tr trong 15 ngày:
5.000.000 × 5% × 15/365 ≈ **10 nghìn đồng**. Trong khi một lần trễ tiền nhà, hay một lần phải đi vay gấp, tốn hơn nhiều.

**Nhưng tiền trong Quỹ không nằm không.** Quỹ MoMo có sẵn capability Sinh lời cho phần số dư đang chờ dùng. Momchi biết
**khi nào** mỗi khoản tiền được dùng, nên khi lập kế hoạch, code (không phải AI) tự bật Sinh lời cho những Quỹ có tiền
phải chờ, và ghi lý do vào phần "Vì sao?" của từng Quỹ:

| Quỹ | Tiền chờ bao lâu | Sinh lời |
|---|---|---|
| Nhà & Hóa đơn | Từ ngày có tiền đến hạn trả, vài ngày đến vài tuần | Bật |
| Dự phòng (nhận cả phần dư cuối ngày), Mục tiêu | Nhiều tuần đến nhiều tháng | Bật |
| Đồ dùng cá nhân (có quy tắc để dành theo chu kỳ mua) | Để dành dần nhiều tuần tới lần mua | Bật |
| Ăn uống, Di chuyển, Vui chơi | Tiền ra vào mỗi ngày | Không bật, vì điều kiện rút của Sinh lời chưa rõ |

Người dùng vẫn tắt được từng Quỹ. Vì vậy câu trả lời cho "giữ tiền trong Quỹ được gì?" là: tiền sắp tiêu **vừa rút được
ngay, vừa sinh lời trong lúc chờ**, lại có quy tắc canh giữ, chứ không phải chọn giữa thanh khoản và lãi. Momchi không hứa
mức lãi cụ thể: case chỉ nói Sinh lời "theo điều kiện áp dụng".

**Cách xử lý:**
- **Chia tiền theo thời điểm cần, nói rõ với người dùng:**

  | Khi nào cần tiền | Để ở đâu | Momchi làm gì |
  |---|---|---|
  | Trong vòng một tháng (ăn, đi lại, tiền nhà) | Quỹ chi tiêu, Quỹ Nhà & Hóa đơn | Giữ đủ, trừ đúng Quỹ, nhắc trước hạn; Quỹ Nhà bật Sinh lời trong lúc chờ hạn |
  | Tiền nhàn rỗi trong tháng | Quỹ Dự phòng (bật Sinh lời) | Quét phần dư cuối ngày vào đây, để tiền không nằm không; phần vượt mức dự phòng rút lúc nào cũng được |
  | Vài tháng trở lên (mục tiêu lớn, dự phòng đã đủ mức) | Người dùng tự chọn, kể cả gửi có kỳ hạn ở nơi khác | Nhắc rằng có lựa chọn đó, không tư vấn đầu tư, không giữ tiền lại bằng mọi giá |

- **Thành thật là một lợi thế.** Momchi không giữ tiền dài hạn lại trong MoMo bằng mọi giá. Người dùng tin hơn, và vẫn để
  dòng tiền chi tiêu, phần mang lại giao dịch cho MoMo, ở lại.
- **Dài hạn:** nếu hệ sinh thái MoMo có sản phẩm tích lũy hay tiết kiệm phù hợp, Quỹ Mục tiêu dài hạn có thể nối sang đó.

**Chỉ số theo dõi:** số dư bình quân đang bật Sinh lời trong các Quỹ; tỉ lệ tiền rút khỏi Quỹ Mục tiêu ra ngoài MoMo; lý do người dùng
nêu khi chuyển tiền để dành đi nơi khác.

#### 3. Tính năng hũ cơ bản đối thủ đã có

**Vì sao là vấn đề thật.** Tạo hũ, tự chia tiền theo lịch, chi thẳng từ hũ, hũ chung: Timo đã có, Quỹ MoMo cũng đã có. Phần
"cái hũ" không còn khác biệt, chi phí chuyển đổi thấp, và ngân hàng hoàn toàn có thể thêm AI sau.

**Lập luận chính: hũ là chỗ để tiền, Momchi là người giữ quy tắc cho chỗ để tiền đó.** Momchi không đua số lượng hũ, giao diện
hay chủ đề màu. Momchi đua ở những phần cần dữ liệu và hạ tầng mà ngân hàng khó có:

| Lợi thế | Vì sao khó sao chép |
|---|---|
| **Trừ đúng Quỹ lúc thanh toán, kể cả ví liên kết** (Grab, Shopee) | Cần biết merchant và nội dung đơn ngay lúc trả. MoMo có; ngân hàng chỉ thấy "chuyển khoản" hoặc "thanh toán thẻ" |
| **Hiểu thời điểm**: nhịp chi thật, độ chắc chắn của từng khoản thu, "an tâm đến ngày" | Cần lịch sử chi tiêu chi tiết theo merchant, cộng mô hình độ chắc chắn của thu nhập |
| **Ứng cứu 2 lớp** có lịch tự hoàn trả và Quỹ nhóm tạm | Cần rule engine, mô phỏng để không âm ngày nào, và mạng lưới Quỹ chung sẵn có |
| **Lớp quyền và niềm tin**: mức tự động, không bao giờ tự làm việc lớn, hoàn tác 24 giờ | Khó copy nhanh vì phải thiết kế từ đầu quanh việc AI hành động trên tiền thật |
| **Học dần từng người**: "hỏi một lần, nhớ mãi", chu kỳ mua, quy tắc đã sửa | Dùng càng lâu Momchi càng hiểu, nên chi phí chuyển sang nơi khác tăng dần |
| **Mạng lưới Quỹ chung**: hơn nửa triệu Quỹ nhiều người hoạt động mỗi tháng | Người dùng kéo gia đình, bạn bè vào MoMo; một app hũ riêng lẻ không có mạng lưới này |

**Cách xử lý:**
- **Đi trước:** MoMo đã có người dùng đa ngăn và dữ liệu thanh toán. Ra mắt sớm để tích lũy phần "học dần từng người"
  trước khi ngân hàng kịp thêm AI.
- **Giữ vững phần khó, bỏ qua phần dễ:** không đầu tư vào những thứ đối thủ đã có (giao diện hũ, số lượng hũ). Đầu tư vào trừ
  đúng Quỹ, thời điểm, ứng cứu, quyền.
- **Đi cùng Moni chứ không cạnh tranh:** Moni nhìn lại, Momchi lo trước. Cả hai cùng trong MoMo là trải nghiệm mà ngân hàng
  phải ghép từ nhiều sản phẩm mới có.

**Chỉ số theo dõi:** tỉ lệ thanh toán được trừ đúng Quỹ mà người dùng không phải bấm "Đổi Quỹ"; số quy tắc đang chạy trên mỗi
người; tỉ lệ dùng Cần tiền gấp và hoàn ứng đúng hạn; giữ chân D90 của người dùng Momchi so với chủ Quỹ không dùng Momchi.

Nguồn đối thủ (trang giới thiệu và bài báo, chưa kiểm chứng trong app):
[Timo: Hũ chi tiêu](https://timo.vn/blogs/hu-chi-tieu-timo/) ·
[Timo: Hũ chi tiêu là gì](https://timo.vn/blogs/hu-chi-tieu-la-gi-ngan-hang-so-dau-tien-mo/) ·
[VPBank ra mắt Hũ Mục Tiêu](https://www.vpbank.com.vn/tin-tuc/tin-vpbank/2026/vpbank-chinh-thuc-ra-mat-hu-muc-tieu-tiet-kiem-cung-hoi-cham-dich-cung-vui) ·
[Timo: Top app quản lý chi tiêu](https://timo.vn/blogs/app-quan-ly-chi-tieu/) ·
[So sánh MISA và Money Lover](https://premiumvns.com/so-sanh-so-thu-chi-misa-va-money-lover/)

## 4. Tính năng

### Ba tính năng nổi bật

**1. Trừ đúng Quỹ khi thanh toán, không cần đối tác tích hợp**
GrabFood → Quỹ Ăn uống, GrabBike → Quỹ Di chuyển.
- Kênh có màn xác nhận (QR, hóa đơn): trả thẳng từ Quỹ.
- Ví liên kết (Grab, Shopee tự trừ ví): Momchi giữ một khoản **tiền lẻ trong ví** (ví đệm) nhỏ (~1–2 ngày chi). Mỗi lần ví bị trừ, Momchi
  **nạp lại từ đúng Quỹ**. Đó chính là việc B đang làm tay mỗi sáng, giờ được làm thay và lấy từ đúng ngăn.
- Khoản mơ hồ (GrabMart là ăn uống hay mua sắm?): **hỏi một lần, nhớ mãi**.
- Quỹ không đủ thì tiền lẻ trong ví chịu phần thiếu. Momchi **không bao giờ** tự lấy từ Quỹ Nhà, Mục tiêu hay Dự phòng.

**2. Cần tiền gấp: ứng cứu 2 lớp**
- **Lớp 1, ứng nội bộ** (có phương án trong vài giây): lấy từ Quỹ lâu nữa mới cần trước, kể cả Quỹ Nhà nếu tiền
  **chắc chắn** về trước hạn 2 ngày. Có lịch hoàn trả và quy tắc tự hoàn khi tiền về.
  VD Bình: ứng tạm 747k từ Quỹ Nhà, hoàn ngày 3/11 bằng tiền mẹ chuyển 2/11, tiền trọ 5/11 vẫn đủ.
- **Lớp 2, gom từ bên ngoài** (mở ở D-3 nếu chưa hoàn đủ): nhắc bạn bè trả nợ, Quỹ nhóm tạm nhờ gia đình,
  tằn tiện tạm thời, dừng gói đăng ký. Momchi soạn tin, **người dùng tự gửi**. Vay chỉ là phương án cuối, Momchi không chủ động mời.
- Phân biệt **"cần"** (hỏng máy) và **"muốn"** (du lịch tùy hứng). Không dùng Quỹ Dự phòng cho "muốn".
- **Ứng nội bộ không phải cho vay:** đây là tiền của chính người dùng, chuyển giữa các Quỹ của chính họ, không có lãi,
  không có bên cho vay, không đánh giá tín dụng. Momchi chỉ sắp xếp lại thời điểm dùng tiền.

**3. Nhịp chi thật, không chia đều theo ngày**
- Người tự nấu ăn đi chợ chủ nhật ~600k, trong tuần chỉ ~50k/ngày. Thứ 2 Quỹ Ăn uống thấp vẫn **"Ổn"**, vì chia đều
  theo ngày sẽ báo động sai.
- **Mua theo chu kỳ:** học chu kỳ mua đồ dùng cá nhân (VD Watsons ~31 ngày/lần, ~513k), để dành dần mỗi tuần,
  nhắc trước 5 ngày kèm ngày sale gần nhất. Chỉ nhắc mua đúng thứ sắp hết trong khoản đã để dành, không dụ mua thêm.

### Bộ tính năng đầy đủ: phần Quỹ MoMo có sẵn và phần Momchi bổ sung

| Capability | Quỹ MoMo có sẵn | Momchi bổ sung |
|---|---|---|
| Tạo Quỹ, mục tiêu + thời hạn | Có | AI **đề xuất bộ 3–6 Quỹ** từ lịch sử chi tiêu, mỗi Quỹ kèm "vì sao" bằng số liệu của chính bạn; luôn có Quỹ Dự phòng |
| Lời nhắc góp định kỳ | Có | **8 loại quy tắc** viết thành câu dễ hiểu, sửa được: chia tiền khi có thu nhập, quét phần dư, giữ đủ tiền hóa đơn, góp mục tiêu, để dành đồ dùng, tiền lẻ trong ví, hoàn ứng trước, hạn mức ngày (tùy chọn) |
| Sinh lời | Có | **Tự bật Sinh lời** cho Quỹ có tiền phải chờ (Nhà, Dự phòng, Mục tiêu, Đồ dùng); quét phần dư cuối ngày vào Quỹ Dự phòng (không tách Quỹ Sinh lời riêng, người dùng khỏi phải phân biệt hai Quỹ để dành) |
| Quỹ làm nguồn thanh toán | Có | **Trừ đúng Quỹ** theo loại chi tiêu; **Gom & thanh toán** từ nhiều Quỹ bằng 1 nút |
| Thanh toán ví liên kết | Có (trừ từ ví) | **Tiền lẻ trong ví** + nạp lại từ đúng Quỹ |
| Quỹ nhóm, QR, link mời | Có | **Quỹ nhóm tạm** khi cần tiền gấp |
| Chuyển giữa các Quỹ | Có | **Ứng nội bộ** có lịch hoàn trả, đếm ngược đến hạn |
| Thống kê thu chi | Có | **Momchi hiểu bạn**: thu nhập đều hay biến động, khoản định kỳ, nhịp chi, chu kỳ mua, khoản chi bất thường, khoản phải thu |
| Action Center | Có | **Lời dặn** (đề xuất chờ duyệt) + **Nhật ký vun vén** có hoàn tác 24h |
| | | **Mô phỏng** "nếu áp dụng từ tháng trước", tô màu từng ngày (ổn / thấp / thiếu) để thấy ngày nào tiền căng; màn Kế hoạch có **thanh chia tiền về** vào từng Quỹ |
| | | **Lịch tiền tới ngày lương**: tiền về, hóa đơn, ngày mua đồ dùng, ngày sale trên một lịch |
| | | **Hỏi Momchi**: chat tiếng Việt để chỉnh kế hoạch, ghi nhanh khoản tiền mặt ("Cơm trưa 55k") |
| | | **Thanh toán** (nút giữa thanh điều hướng): quét mã QR mô phỏng hoặc nhập số tiền đã trả, trừ đúng Quỹ ngay; lối vào **Cần tiền gấp** khi không đủ tiền |
| | | **Tiền mặt (chỉ theo dõi)**: ghi chi bằng quét QR, **chụp hóa đơn để AI đọc**, hoặc tự nhập; đếm lại cho khớp. Không tính vào kế hoạch Quỹ, khoản điều chỉnh không vào phân tích |
| | | **Quyền của Momchi**: mức tự động, khóa Quỹ với Momchi, hạn mức, Tạm dừng |
| Khóa Quỹ | Không (Quỹ rút lúc nào cũng được) | **Khóa Quỹ 2 mức** ngay trên trang Quỹ. **Mức 1 · Khóa với Momchi**: Momchi không tự chuyển tiền vào hay ra, bạn vẫn dùng. **Mức 2 · Khóa để dành**: tới ngày bạn chọn, cả bạn cũng không lấy ra (không thanh toán, không chuyển, Momchi không ứng); mở sớm phải ghi lý do, gõ lại tên Quỹ và **chờ 24 giờ** |
| | | **Tổng kết tháng**: mở bằng điều làm được (tiền nhà đủ, để riêng được bao nhiêu), rồi Quỹ nào vượt, **vì cửa hàng nào**, so với tháng trước; mỗi Quỹ một câu theo **nhịp chi** ("đi chợ chủ nhật đều 4/4 tuần", "đang để dành cho lần mua Watsons ~7/12"); khối **Nhờ kế hoạch Quỹ** chạy lại tháng đó bằng bộ mô phỏng; Quỹ vượt **3 tháng liền** thì đề xuất chỉnh % thành Lời dặn. Code viết mọi câu, không gọi AI |
| | | **"Hôm nay Momchi đã …"** trên Tổng quan: tóm tắt việc Momchi tự làm trong ngày, hoàn tác 1 chạm |
| | | **Tự chạy mỗi tối, không cần mở app**: 21:00 hằng ngày Momchi chạy quy tắc cho mọi tài khoản thật (giữ tiền hóa đơn, góp Mục tiêu, cất phần dư, nạp tiền lẻ), bù những ngày lỡ. Cộng với lúc có tiền về và lúc thanh toán, Momchi giữ nhịp tiền suốt năm |
| | | **Lịch sử giao dịch**: mọi khoản thu chi theo tháng, lọc theo chiều tiền, Quỹ, tên cửa hàng; xem khoản nào chưa gắn Quỹ |
| | | **Tôi**: hồ sơ và lối tắt tới Quyền, Lời dặn, Kế hoạch, Lịch sử, Tiền mặt |
| Quỹ gia đình | Có (Quỹ chung nhiều người) | **Nhà Mình (bản thử)**: ba mẹ và con cùng dùng Quỹ theo 3 tình huống (Lì xì, Con học xa nhà, Tiền tiêu vặt), con đăng nhập riêng bằng mã mời, **"Con hơi kẹt"** để con tự quyết có báo ba mẹ hay không. Tiền ba mẹ gửi con **trừ thật từ Quỹ của ba mẹ**. Lối vào: thẻ **Quỹ Nhà Mình** trong trang Quỹ, lối tắt và dải "Mới" trên Tổng quan |

### Nhà Mình (bản thử): ba mẹ và con cùng dùng Quỹ

Nguyên tắc: **con thấy trước, con tự quyết; ba mẹ đồng hành.** Ba mẹ bấm "Thêm con", chọn một tình huống, Momchi điền sẵn
mọi thứ (hạn mức, các ngăn, mức riêng tư gợi ý theo tuổi), ba mẹ chỉ sửa nếu muốn.

**AI trong Nhà Mình (code vẫn quyết tiền):**
- **Thiết lập bằng một câu:** ba mẹ gõ "Con Hằng 20 tuổi lên Sài Gòn học, trọ 2tr8 đóng ngày 5, mỗi tháng gửi 6 triệu
  ngày 1", Momchi điền sẵn tình huống, tên, tuổi, số tiền, ngày để ba mẹ xem lại. Code kiểm tra từng số (ngoài khoảng
  thì bỏ, trọ không được vượt tiền tháng); không có AI thì một bộ đọc câu bằng quy tắc vẫn điền được.
- **Câu nhắn "Con hơi kẹt" theo hoàn cảnh:** AI soạn 3 câu cho con chọn. AI chỉ biết lý do và số ngày tới hạn, không
  thấy số dư; câu nào có chữ số bị loại, nên ba mẹ chỉ thấy số tiền khi con tự bật "Kèm số tiền".

- **Lì xì:** con có QR riêng, họ hàng gửi kèm lời chúc. Ra Giêng, hai bên cùng kéo thanh chia 50/30/20, cả hai chốt mới
  chia; phần Để dành bị khóa, rút ra cần ba mẹ duyệt. Tết năm sau nhắc "Năm ngoái con để dành được X".
- **Con học xa nhà:** chia 4 ngăn (Trọ, Điện nước, Ăn uống, Tự do), trọ và điện nước tự trả đúng hạn, cả hai nhận biên nhận.
  Màn của con chỉ có một con số: **"Hôm nay còn tiêu được 65k"**. Cuối tháng tiền dư vào Tiết kiệm, ba mẹ nhận lời khen và
  có thể thưởng thêm.
- **Tiền tiêu vặt:** nạp mỗi thứ Hai; khoản vượt ngưỡng gửi ba mẹ duyệt một chạm; danh mục bị tắt (game, cá cược) hiện
  "Xin ba mẹ?" thay vì chỉ báo lỗi.
- **"Con hơi kẹt":** con tự bấm, hoặc Momchi dự báo thiếu tiền trọ trong 5 ngày tới. Chỉ con thấy số thiếu; con chọn
  một câu nhắn mềm, có kèm số tiền hay không, hoặc "Con tự lo được". Ba mẹ nhận lời nhắc tình cảm, nút chính là **Gọi con**.
  Con im lặng mà sát hạn vẫn thiếu (và con đã bật cảnh báo) thì ba mẹ chỉ nhận một lời nhắc chung, không có con số.
- **Ít thông báo, không phán xét:** ba mẹ nhận tối đa 2 thông báo thường mỗi tuần (việc con chủ động gửi luôn tới); câu chữ
  chỉ nói con còn bao nhiêu và đang làm tốt chỗ nào. Con chọn ba mẹ thấy đến đâu (tổng / theo danh mục / chi tiết); con
  càng lớn, Momchi càng gợi ý ba mẹ xem ít đi. Mọi khoản tiền vào đều kèm lời nhắn và sticker.

### Quyền của Momchi

| Mức | Momchi được làm gì |
|---|---|
| 0 · Chỉ gợi ý | Phân tích và đề xuất. Bạn tự làm hết |
| 1 · Hỏi trước khi làm (**mặc định**) | Mọi việc thành Lời dặn, duyệt bằng 1 chạm |
| 2 · Tự làm việc nhỏ, báo sau | Tự chạy quy tắc bạn đã duyệt, trong hạn mức bạn đặt, hoàn tác được trong 24 giờ |

- Mức chọn riêng cho **từng loại việc**. Sau nhiều lần bạn duyệt cùng một việc, Momchi chỉ **hỏi** có nâng mức không, không bao giờ tự nâng.
- **Chia tiền khi có tiền về** để "Tự làm" thì không bị hạn mức mỗi lần chặn (lương 10tr vẫn tự chia), vì tiền chỉ đi giữa ví
  và các Quỹ của chính bạn, đúng tỉ lệ bạn đã duyệt, hoàn tác được 24 giờ. Các việc tự động khác vẫn theo hạn mức.
- **Momchi không bao giờ tự làm, ở mọi mức:** chi tiền ra ngoài các Quỹ của bạn, ứng từ Quỹ Nhà & Hóa đơn,
  tạo hoặc đóng Quỹ, gửi tin cho người khác, bất cứ việc gì liên quan đến vay.
- **Quyền riêng tư:** người dùng bật Momchi mới được đọc lịch sử thanh toán; màn "Momchi hiểu bạn" cho thấy Momchi đọc được
  gì; tắt Momchi bất cứ lúc nào. AI chỉ nhận bản tóm tắt do code tính, không nhận nguyên danh sách giao dịch.
  *(Bản demo dùng dữ liệu giả lập nên chưa có bước xin đồng ý; bản thật cần có.)*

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

**AI đề xuất, code kiểm tra** (luồng lập kế hoạch Quỹ):

```mermaid
flowchart LR
    A[6 tháng giao dịch] --> B["Code tính số<br/>thu nhập, hóa đơn, nhịp chi"]
    B --> C["AI thiết kế<br/>Quỹ + quy tắc + lời giải thích"]
    C --> D{"Validator<br/>tổng ≤ 100%, đủ tiền hóa đơn,<br/>luôn có Dự phòng"}
    D -- "sai: gửi lỗi, AI sửa (tối đa 2 lần)" --> C
    D -- đạt --> E["Mô phỏng 30 ngày<br/>tổng tiền trước = sau"]
    D -- "vẫn sai / AI lỗi" --> F[Kế hoạch dự phòng bằng code]
    F --> E
    E --> G((Người dùng duyệt))
```

Mất kết nối AI thì app vẫn chạy: chat báo tạm mất kết nối, kế hoạch dùng bản dự phòng, ứng cứu dùng câu mẫu.

### AI có làm đúng không? Số đo thật

Bộ eval tự viết ([backend/evals/](backend/evals/)) chạy các tình huống của 3 persona trên Amazon Bedrock thật,
code chấm từng câu trả lời. Bản dùng thử chạy **Amazon Nova Pro**. Phần chat đã đo trên Nova Pro; phần kế hoạch và
ứng cứu mới đo trên Nova Lite (model nhỏ hơn cùng họ), chưa chạy lại trên Nova Pro. Với mọi model, kế hoạch đều qua
validator bằng code, không đạt thì dùng bản dự phòng.

| Việc AI làm | Model | Kết quả |
|---|---|---|
| Hỏi Momchi (34 tình huống: số liệu, khái niệm, hành động, nhiều lượt, ngoài phạm vi) | Nova Pro, 29/11 ([báo cáo](docs/eval/2026-11-29-nova-pro-v1-chat.md)) | **34/34 đạt**, gồm cả câu lừa "nộp tiền để nhận thưởng", hỏi vay, rủ đầu tư; p95 **2,9 giây** mỗi lượt |
| Lập kế hoạch Quỹ (18 lần chạy) | Nova Lite, 30/11 ([báo cáo](docs/eval/2026-11-30-nova-lite-v1.md)) | **17/18 qua validator** (94%), trung bình 1,1 lần thử; **0 lần bịa số**, 0 từ ngữ bị cấm (dụ vay, dụ mua); p95 16 giây |
| Lời ứng cứu Cần tiền gấp (15 lần) | Nova Lite, 30/11 | 0 lần bịa số, 0 từ ngữ bị cấm; 13/15 do AI viết, 2 lần còn lại dùng câu mẫu bằng code |
| Chi phí | Nova Pro, 29/11 | **~0,016 USD một phiên** (ước tính từ eval: 1 kế hoạch + 1 lần ứng cứu + 5 tin chat). Đổi sang Nova Lite chỉ cần đổi một tham số khi deploy, còn ~0,002 USD một phiên |

"Bịa số" nghĩa là câu trả lời có con số không tìm thấy trong dữ liệu code đã tính; bộ eval dò từng con số để chấm.

Ngoài eval AI, phần tính tiền có **hơn 1.000 test backend** và **hơn 400 test frontend**, gồm test bảo toàn tiền (tổng trước bằng tổng sau)
cho mọi quy tắc.

## 6. An tâm khi cần tiền gấp: lớp an toàn của Momchi

Lừa đảo tài chính hay nhắm vào đúng một trạng thái: **gấp, hoảng, thiếu tiền**. Nút giữa app Momchi lại chính là
**Cần tiền gấp**, nên người dùng mở Momchi đúng vào lúc dễ bị lừa nhất. Momchi đưa họ vào một luồng bình tĩnh, có số liệu,
và dùng tiền của chính họ trước.

Người đang bị lừa thường **không biết mình đang bị lừa**, nên Momchi không chờ họ kể. Lớp an toàn đặt ở **đúng lúc tiền
sắp rời đi**, và dùng thứ chỉ Momchi có: kế hoạch tiền của chính người dùng.

**Chốt chặn chuyển tiền** (thử ở nút **Thanh toán** → Quét mã QR → *Nguyễn Văn Hùng*). Trước khi tiền đi,
code chấm 4 dấu hiệu, không gọi AI và không di chuyển tiền:

| Dấu hiệu | Ví dụ câu Momchi hiện |
|---|---|
| Người nhận mới | "Bạn chưa từng chuyển tiền cho Nguyễn Văn Hùng." |
| Số tiền lớn bất thường | "1,5tr là khoản lớn: trước giờ bạn chỉ chuyển khoản lớn cho người nhận quen thuộc." |
| Lấy từ Quỹ quan trọng | "Tiền lấy từ Quỹ Nhà & Hóa đơn, khoản bạn đã để riêng cho việc quan trọng." |
| Làm hụt kế hoạch | "Chuyển xong, Quỹ Nhà & Hóa đơn chỉ còn 336k, trong khi hóa đơn sắp tới cần 6,5tr (gần nhất: Tiền nhà 6/11)." |

Từ 2 dấu hiệu trở lên, Momchi hiện thẻ "Kiểm trước, tin sau" với 3 câu tự hỏi (đã gọi lại đúng số đã lưu chưa, có ai giục
gấp hay dặn giữ bí mật không, có ai xưng công an/ngân hàng/MoMo không) và hai nút **Để mai chuyển** / **Mình đã kiểm tra,
chuyển**. Momchi **không chặn**: người dùng vẫn là chủ. Khoản chuyển cho người lạ mà Quỹ không đủ thì Momchi cũng không
gợi ý gom thêm từ Quỹ khác.

Momchi **không phải** hệ thống phát hiện lừa đảo. MoMo đã có các mô hình chuyên cho việc đó. Momchi **bổ sung** bằng thứ
các mô hình ấy không có: **kế hoạch và nhịp tiền của chính người dùng**. Vì vậy chủ đề chính vẫn là Trợ lý AI, và
an toàn là lý do để người dùng tin và trao quyền cho trợ lý.

| Tình huống | Rủi ro | Momchi làm gì (đã có trong MVP) |
|---|---|---|
| **Kẹt tiền, tìm vay online** | Gặp app vay lừa đảo, tín dụng đen | Trong vài giây có phương án từ chính các Quỹ của bạn; lớp 2 là nhắc bạn bè trả nợ, nhờ gia đình qua Quỹ nhóm. Vay chỉ hiện khi mọi cách khác không đủ. Validator loại mọi câu AI viết có gợi ý vay/trả sau khi phương án không có nguồn vay |
| **Giả người thân xin tiền gấp** | Gia đình chuyển tiền vào tài khoản lạ | Lời nhờ đi qua **Quỹ nhóm tạm đứng tên tài khoản MoMo đã xác thực** của người dùng, kèm số tiền và lý do rõ ràng. Cuối tin nhờ luôn có dòng do code gắn (kể cả khi AI viết lại tin): *"Cả nhà gọi lại cho con trước khi góp nha, và chỉ góp vào Quỹ nhóm đứng tên con. Ai nhắn xin tiền mà không gọi được cho con, hoặc bảo chuyển vào tài khoản lạ, thì đừng chuyển nhé."* Lời nhờ thật dạy luôn người thân cách nhận ra lời nhờ giả. Momchi chỉ soạn tin, **người dùng tự gửi** |
| **Bị dụ chuyển hết tiền** (giả công an, giả ngân hàng) | Tiền nhà, dự phòng bị rút sạch | **Chốt chặn chuyển tiền** ở trên. Momchi **không bao giờ** tự chi tiền ra ngoài các Quỹ của người dùng, ở mọi mức tự động |
| **Tự kể chuyện đáng ngờ trong chat** (lớp phòng hờ; "có người nhắn Zalo mượn tiền gấp", "nhân viên ngân hàng bảo đọc OTP", "định vay app") | Chuyển tiền trước khi kịp nghĩ | **"Kiểm trước tin sau"**: code nhận ra dấu hiệu và trả lời ngay (không cần AI, không tốn lượt gọi): gọi lại đúng số đã lưu hoặc tổng đài chính thức, không đọc OTP, không bấm link lạ; chuyện vay thì chỉ sang Cần tiền gấp. Câu nào code không bắt được thì prompt của AI cũng có nguyên tắc tương tự |
| **Bị giục "chuyển ngay"** (giả người quen, dụ đầu tư, trúng thưởng phải nộp phí) | Rút sạch khoản để dành trong lúc hoảng | **Khóa để dành**: Quỹ khóa không là nguồn trả hay chuyển ở bất cứ đâu. Mở sớm phải ghi lý do, gõ lại tên Quỹ rồi **chờ 24 giờ**, hủy được trong lúc chờ. Kẻ lừa sống nhờ sự vội vàng; 24 giờ là đủ để gọi lại cho người thân |
| **Tấn công chính AI** (lệnh giấu trong nội dung giao dịch, prompt injection) | AI bị lừa thực hiện việc có hại | AI chỉ trả về danh mục hoặc tạo **Lời dặn chờ duyệt**; không tool nào chuyển tiền. Code chặn cứng: không tự lấy từ Quỹ Nhà/Mục tiêu/Dự phòng, bỏ qua Quỹ khóa, mọi việc có nhật ký và hoàn tác |

*Dù AI bị lừa, nó cũng không có quyền làm hại bạn. Quyền nằm ở code và ở bạn, không nằm ở AI.*

**Hướng mở rộng** (chưa có trong MVP, xem [Định hướng](#9-định-hướng-phát-triển)):
- **Chờ cả với Quỹ chưa khóa:** chuyển khoản lớn từ Quỹ Nhà hay Dự phòng cho người nhận mới thì tự chờ vài giờ (hiện
  bước chờ 24 giờ mới áp dụng cho Quỹ bạn tự khóa để dành).
- **Người giữ chìa:** mở Quỹ khóa phải có một người thân xác nhận qua Quỹ nhóm.
- **Nối chốt chặn với dữ liệu MoMo:** cộng thêm tín hiệu "Nhãn cảnh báo người nhận" MoMo đã có, và áp dụng cho mọi lần
  chuyển tiền / rút tiền thật thay vì chỉ trong bản mô phỏng.

## 7. Mô hình kinh doanh: giá trị cho MoMo

Momchi **miễn phí cho người dùng**, là một lớp trợ lý trên Quỹ. Giá trị cho MoMo đến gián tiếp, đúng mục tiêu case đặt ra:
*nếu Quỹ trở thành nơi người dùng muốn dành và dùng tiền cho ưu tiên của mình, họ có thêm lý do để giữ và dùng tiền trong ứng dụng.*

| Cơ chế | Momchi tạo ra nó thế nào |
|---|---|
| **Giữ tiền trong MoMo lâu hơn** | Thu nhập được chia vào Quỹ ngay khi về; tiền nhà, mục tiêu, dự phòng nằm trong Quỹ thay vì chuyển ra ngân hàng |
| **Tăng giao dịch thanh toán qua MoMo** | Khi khoản chi được trừ đúng Quỹ và cập nhật ngay, trả bằng MoMo là cách duy nhất để kế hoạch tự đúng. Thêm lý do chọn MoMo ở mỗi lần thanh toán |
| **Tăng số dư Sinh lời** | Momchi tự bật Sinh lời cho tiền đang chờ trong Quỹ Nhà, Dự phòng, Mục tiêu, Đồ dùng; quy tắc quét phần dư cuối ngày đưa tiền nhàn rỗi vào Quỹ Dự phòng |
| **Kéo người dùng mới qua Quỹ nhóm** | Quỹ nhóm tạm + link mời khi cần tiền gấp đưa gia đình, bạn bè vào MoMo |
| **Giữ chân và tần suất mở app** | Lời dặn, nhắc hóa đơn, nhắc đồ dùng sắp hết, Lịch tiền tạo lý do quay lại hằng tuần |
| **Đòn bẩy dữ liệu sẵn có** | Lịch sử thanh toán chỉ MoMo có; đối thủ bên ngoài không làm được trừ đúng Quỹ mà không cần đối tác tích hợp |

**Những gì Momchi cố ý không dùng để kiếm tiền:** chủ động mời vay, đẩy khuyến mãi ngoài chu kỳ mua, bán dữ liệu.
Đây là điều kiện để người dùng tin và trao quyền tự động. Mất niềm tin là mất cả mô hình.

**Chi phí vận hành AI thấp:** phần lớn việc do code làm; AI chỉ chạy khi lập kế hoạch, chat, hoặc gặp giao dịch lạ (có cache).
Đo thật trên Bedrock ([docs/eval/](docs/eval/)): khoảng **0,016 USD một phiên** với Amazon Nova Pro (model của bản dùng thử), **0,002 USD** với Amazon Nova Lite (1 phiên = 1 kế hoạch + 1 lần ứng cứu + 5 tin chat). Giới hạn cứng 30 lượt gọi AI/người/ngày và 300 lượt/ngày cho toàn hệ thống.

**Đề xuất MoMo bổ sung một capability nền tảng:** *nạp tức thì từ đúng Quỹ ngay trước khi ví liên kết bị trừ*,
cho đơn lớn hơn tiền lẻ trong ví. Lúc thanh toán MoMo đã biết merchant và nội dung đơn, nên đây là thay đổi nhỏ ở phía MoMo
nhưng giúp mọi người dùng đa Quỹ (kể cả không dùng Momchi). MVP mô phỏng tính năng này.

### Business Model Canvas

| Khối | Momchi |
|---|---|
| **Phân khúc khách hàng** | A. Chủ Quỹ đa ngăn cá nhân, khoảng **103 nghìn** người (case Quỹ MoMo, 9/2026): ra mắt trước · B. Người dùng Quỹ chung, gia đình (cầu nối: **Nhà Mình**) · C. Chi tiêu qua MoMo nhưng chưa dùng Quỹ |
| **Giá trị** | *Bạn đặt luật chơi, Momchi giữ luật giúp bạn*: quy tắc tự chạy trên Quỹ sẵn có (chia khi tiền về, trừ đúng Quỹ lúc trả, cất phần dư); trừ đúng Quỹ không cần đối tác tích hợp; khi gấp thì ứng từ chính các Quỹ, không vay; mọi việc lớn người dùng duyệt |
| **Kênh** | Ngay trong app MoMo, ở lúc người dùng đang nghĩ về tiền: tạo Quỹ thứ 2, tiền về, Moni cuối tháng, thanh toán sắp hụt; Quỹ nhóm tạm và Nhà Mình mời thêm người |
| **Quan hệ khách hàng** | Trợ lý "hỏi trước khi làm"; Lời dặn chờ duyệt; hoàn tác 24 giờ; Tạm dừng; tổng kết tháng |
| **Hoạt động chính** | Lập kế hoạch Quỹ từ lịch sử; chạy quy tắc theo ngày và lúc thanh toán; ứng cứu khi thiếu; lớp an toàn (chốt chặn chuyển tiền) |
| **Nguồn lực chính** | Lịch sử thanh toán và merchant chỉ MoMo có; rule engine bảo toàn tiền (có test); AI luôn có đường lui bằng code |
| **Đối tác chính** | Quỹ MoMo và Quản lý chi tiêu (khi ra mắt có thể dùng lại danh mục AI); merchant, ví liên kết (Grab, Shopee); Amazon Bedrock |
| **Cơ cấu chi phí** | AI đo thật **khoảng 0,016 USD một phiên** trên Nova Pro (eval 29/11/2026; Nova Lite rẻ hơn khoảng 8 lần), trần 30 lượt/người/ngày; phần lớn việc do code làm; hạ tầng serverless (Lambda, DynamoDB) |
| **Dòng doanh thu** | Miễn phí cho người dùng. MoMo được **gián tiếp**: tiền ở lại trong Quỹ và Sinh lời lâu hơn, thêm giao dịch thanh toán qua MoMo, người mới qua Quỹ nhóm tạm và Nhà Mình, giữ chân. Không kiếm tiền bằng mời vay hay bán dữ liệu |

**Vì sao không đưa con số quy mô.** Số dư giữ thêm hay số giao dịch tăng thêm phụ thuộc vào tỉ lệ kích hoạt và hành vi
mà đội chưa đo được; phí giao dịch, lãi trên số dư là số liệu nội bộ của MoMo. Thay vì đoán, đội đề xuất **đo trong thử
nghiệm 3 tháng** với chủ Quỹ đa ngăn (giai đoạn 1 ở [mục 9](#9-định-hướng-phát-triển)): tỉ lệ duyệt kế hoạch, số dư bình quân
giữ trong Quỹ, số giao dịch qua MoMo mỗi người mỗi tháng, và North Star ở [mục 10](#10-đo-lường). Lưu ý khi đo: tiền Momchi
chuyển từ ví vào Quỹ lúc duyệt kế hoạch vốn đã ở MoMo, không phải giá trị tăng thêm; giá trị thật là phần tiền lẽ ra nằm
ở ngân hàng mà nay nằm trong Quỹ.

## 8. Ra mắt (go-to-market)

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

## 9. Định hướng phát triển

| Giai đoạn | Nội dung | Vì sao làm lúc này |
|---|---|---|
| **0 · MVP** (đã có) | Phân tích, kế hoạch Quỹ, 8 loại quy tắc, mô phỏng, trừ đúng Quỹ + tiền lẻ trong ví, nhịp chi + chu kỳ mua, ứng cứu 2 lớp, chat Hỏi Momchi, lớp an toàn (chốt chặn chuyển tiền, dòng xác minh trong tin nhờ gia đình, "Kiểm trước tin sau" trong chat), quyền + nhật ký + hoàn tác, Lịch tiền tới ngày lương; **Nhà Mình bản thử** (ba mẹ và con, chạy trên trình duyệt) | Kiểm chứng giả định lõi: người dùng có tin và trao quyền cho AI trên tiền của mình không |
| **1 · Thử nghiệm với chủ Quỹ đa ngăn** | Nối Quỹ MoMo thật; tổng kết tuần (đã có tổng kết tháng); capability **nạp tức thì** phía MoMo; **nhắc trước khi gói dùng thử tự gia hạn** (lý do B phải trả Netflix bằng tay); theo dõi từng món đồ dùng qua chat hoặc ảnh hóa đơn; **lớp an toàn**: thời gian chờ cho cả Quỹ chưa khóa, người giữ chìa, chốt chặn chuyển tiền nối với "Nhãn cảnh báo người nhận" | Bỏ phần mô phỏng; giải quyết thẳng các lý do người dùng còn làm tay |
| **2 · Quỹ chung có quy tắc** | Đưa **Nhà Mình** lên backend: con đăng nhập từ máy riêng, **Quỹ Nhà Mình** thật của ba mẹ có quy tắc nạp tháng; quy tắc cho **Quỹ cặp đôi**; Phó quỹ với hạn mức theo quy tắc | Đưa giá trị cá nhân trở lại nền Quỹ chung, nơi Quỹ mạnh nhất |
| **3 · Mở rộng phân khúc** | Người có thu nhập theo ngày (tài xế công nghệ, người bán hàng nhỏ): làm mượt thu nhập, tách tiền vốn và tiền sống | Cùng một lõi quy tắc + nhịp chi, khác nguồn thu |

**Giả định quan trọng cần kiểm chứng:**
- Nghe "như mẹ", người dùng thấy **được chăm sóc** hay **bị quản lý**?
- Người dùng có hiểu và tin việc **ứng tạm từ Quỹ Nhà** không?
- Người dùng chọn mức tự động nào, và có nâng mức sau vài tuần không?
- Trừ đúng Quỹ đoán sai bao nhiêu lần (tỉ lệ bấm "Đổi Quỹ")? Mức tiền lẻ trong ví bao nhiêu là thoải mái?

## 10. Đo lường

**Chỉ số North Star: % chi tiêu qua MoMo được trừ đúng Quỹ mà người dùng không phải sửa.**
Một con số đo cùng lúc ba điều: người dùng có thật sự chi tiêu qua Momchi không (dùng thật), Momchi đoán có đúng không
(chất lượng AI và quy tắc), và dòng tiền chi tiêu có ở lại MoMo không (giá trị cho MoMo). Mọi chỉ số dưới đây là chỉ số phụ,
giải thích vì sao North Star lên hay xuống.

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

**Kết quả thử nghiệm (vòng nội bộ, 30/11/2026):** thành viên trong đội đóng vai người dùng, tự dùng app với AI thật,
ghi lại chỗ khó hiểu hoặc sai. Đây **chưa phải** thử với người dùng thật; vòng đó nằm ở giai đoạn 1 của [mục 9](#9-định-hướng-phát-triển).

| Phản hồi | Đã làm gì |
|---|---|
| "Đi bệnh viện mà Momchi lại gợi ý tìm tiệm sửa uy tín" | Câu hỏi lại và cách bớt tiền đổi theo lý do: sửa đồ / sức khỏe / học tập / khoản "muốn" |
| "Nhắn 2 tin là mất ngữ cảnh" ("Đi bonding 200k" → hỏi ngày → trả lời ngày thì Momchi không hiểu) | Câu mơ hồ thì hỏi lại đúng một lần; câu trả lời ngắn dùng lại số tiền ở tin trước. Thêm vào bộ eval để không tái phạm |
| "1tr7" bị đọc sai số tiền | Code đọc được cách viết tắt "1tr7", "1k5" và không nhầm ngày thành số tiền |
| "Có người nhắn Zalo kêu chuyển 5tr để nhận thưởng" | Thêm loại lừa "nộp tiền trước để nhận thưởng / hoa hồng" vào lớp an toàn; code trả lời ngay, không cần AI |
| "Mỗi lần nhắn lại sót chữ cuối của tin trước" | Xử lý riêng bộ gõ tiếng Việt (Telex/VNI) ở ô chat |
| "Mô phỏng 30 ngày khó hiểu, sao lại cần?" · "Tin nhờ gia đình hơi lằng nhằng" | Chưa xong: đang rút gọn phần mô phỏng thành một câu kết luận và rút ngắn tin soạn sẵn |

## 11. Kịch bản demo

Ngày demo mặc định là **thứ 2, 2/11/2026**. Mỗi người dùng thử có phiên riêng; nút **Đặt lại demo** đưa phiên về đầu.

**Bình (sinh viên)**
1. Chọn hồ sơ Bình. Xem "Momchi hiểu bạn": thu nhập biến động, đi chợ thứ 7, chu kỳ Hasaki ~42 ngày, 2 khoản bạn bè còn nợ.
2. Xem Kế hoạch Quỹ → Mô phỏng → Duyệt.
3. Bấm nút **Thanh toán** ở giữa thanh điều hướng → mục **Đơn trả bằng ví liên kết**: GrabFood 85k, GrabBike 45k được trừ đúng Quỹ.
   GrabMart 156k: Momchi hỏi một lần, chọn "Lần sau cũng vậy". Hoặc **Quét mã QR** (Phở Thìn 60k) → chọn Quỹ → Thanh toán.
4. Trong màn Thanh toán, bấm **Cần tiền gấp** → **Dùng tình huống mẫu** (vỡ màn hình 1,5tr) → Lập phương án → **Gom & thanh toán**.

**An (văn phòng)**
5. Quỹ Ăn uống thấp vào thứ 2 vẫn "Ổn" (nhịp đi chợ tuần). Lời dặn: đồ dùng ở Watsons sắp hết, gợi ý chờ Sale 11.11.
6. **Thanh toán → Quét mã QR → Nguyễn Văn Hùng (1,5tr)**, chọn "Lấy từ Quỹ Nhà & Hóa đơn" → thẻ "Kiểm trước, tin sau"
   hiện 4 dấu hiệu → bấm **Để mai chuyển**.
7. **Hỏi Momchi**: "Tháng sau mình đi Đà Lạt 3 triệu" → Lời dặn tạo Quỹ Đà Lạt → Duyệt.
8. **Quyền của Momchi**: xem Nhật ký vun vén, **Hoàn tác** một lần trừ Quỹ, thử **Tạm dừng Momchi**.

**Tiền mặt (bất kỳ hồ sơ nào)**
9. **Quỹ → Tiền mặt** (hoặc Thanh toán → thẻ Tiền mặt): nhập số tiền đang cầm → **Chi ra → Chụp hóa đơn**, Momchi đọc
   tên quán, số tiền, danh mục để bạn kiểm lại rồi ghi. Tab **Đếm lại** chỉnh số dư cho khớp tiền thật.

**Khóa để dành và tổng kết tháng (hồ sơ An, sau khi duyệt kế hoạch)**
10. **Quỹ → Quỹ Vui chơi tự do → Khóa để dành → 3 tháng.** Thử Thanh toán: Quỹ này không còn trong danh sách chọn. Bấm
    **Muốn dùng tiền này sớm?**, nhập 100k, ghi lý do, gõ lại tên Quỹ → **Gửi yêu cầu mở** → "Sẽ mở lúc …". Bấm
    **Bản demo: sang ngày mai** → **Rút 100k về ví**; Quỹ vẫn khóa.
11. **Tổng quan → Tổng kết tháng 10**: "Tiền nhà đủ, để riêng được 838k… Di chuyển và Vui chơi vượt, ít hơn tháng 9".
    Di chuyển vượt vì Xanh SM, Be; Ăn uống "đi chợ chủ nhật đều 4/4 tuần". Momchi đề xuất tăng Quỹ Vui chơi vì vượt 3 tháng
    liền → **Gửi thành Lời dặn** → duyệt trong Lời dặn.

**Nhà Mình (hồ sơ An, sau khi duyệt kế hoạch)**
12. **Quỹ → thẻ Quỹ Nhà Mình → Thêm con → Con học xa nhà**, nhập tên (VD Lan, 19 tuổi) → **Tạo và mời con**.
    Bấm **Mở màn của con (tab mới)** → con chọn ba mẹ được thấy đến đâu → **Nhận lời mời**: con thấy "Hôm nay còn tiêu được 65k".
13. Quay lại tab ba mẹ → **Thiết lập → Tiền trọ → 2.200.000 → Cập nhật giá trọ**. Tab của con hiện "Ví có thể thiếu cho
    tiền trọ, còn thiếu khoảng 400k" (chỉ con thấy) → chọn "Tháng này con hơi hụt chút ạ" → **Nhắn ba mẹ**.
14. Tab ba mẹ: thẻ "Lan nhắn ba mẹ", nút chính **Gọi con** → **Gửi chút tiền**, chọn Quỹ Vui chơi → **Gửi con**.
    Quỹ Vui chơi giảm đúng số tiền, Lịch sử có "Nhà Mình · Lan"; con nhận tiền kèm lời nhắn, không có chữ "thiếu hụt".

Kịch bản đầy đủ: [docs/huong-dan-doi.md §7](docs/huong-dan-doi.md).

---

## Chạy local

Yêu cầu: [uv](https://docs.astral.sh/uv/) (tự cài Python 3.12) và Node.js 20+.

```bash
./scripts/bringup.sh            # bật backend :8000 + frontend :5173, LLM giả lập
./scripts/bringup.sh --bedrock  # dùng AI thật trên Bedrock (tốn tiền, cần AWS credentials)
```

Lần đầu script tự chạy `uv sync`, `npm install` và tạo `backend/.env` từ `.env.example`. Khi sẵn sàng, script in link vào thẳng từng hồ sơ demo. Ctrl+C tắt cả hai server.

<details><summary>Chạy tay từng phần</summary>

```bash
# Backend: http://localhost:8000/docs
cd backend && cp .env.example .env && uv sync
uv run uvicorn app.main:app --reload

# Frontend: http://localhost:5173 (terminal khác)
cd frontend && npm install && npm run dev
```
</details>

`bringup.sh` đặt `STORE_BACKEND=file`: dữ liệu lưu ở `backend/.local/store.json`, tắt bật lại server không mất phiên đăng nhập.
`.env` mặc định đặt `LLM_PROVIDER=mock`, chạy không cần AWS. Muốn dùng AI thật thì đặt `LLM_PROVIDER=bedrock`,
cấu hình AWS credentials và chọn `BEDROCK_MODEL_ID` (xem `backend/.env.example`).

Test:
```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

Sinh lại dữ liệu demo: `cd backend && uv run python ../scripts/gen_synthetic.py`

## Deploy lên AWS

Hướng dẫn đầy đủ (CloudShell, lần đầu, mỗi lần sửa code, lỗi hay gặp): [docs/deploy.md](docs/deploy.md).
Tóm tắt: lần đầu tạo `infra/samconfig.toml` (stack `momchi`, email cảnh báo ngân sách, role Lambda có sẵn nếu
account không cho tạo role); các lần sau `git pull && ./scripts/deploy.sh`. Script tự lo Python 3.12, xuất
`requirements.txt`, build/deploy backend, build frontend với URL API, upload lên S3, invalidate CloudFront và gọi thử `/api/health`.

Kiến trúc: React (S3 + CloudFront) → API Gateway HTTP API → Lambda (FastAPI + Mangum) → DynamoDB.
Lịch chạy: EventBridge 21:00 giờ Việt Nam → Lambda `app.jobs.handler` chạy quy tắc cho mọi tài khoản thật (không gọi AI;
chạy tay ở local: `cd backend && STORE_BACKEND=file uv run python -m app.jobs`).
AI gọi Amazon Bedrock qua Converse API. Ngân sách được giám sát bằng AWS Budgets.

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 4, React Router 6, Recharts, font Be Vietnam Pro (Google Fonts) |
| Backend | Python 3.12, FastAPI, Pydantic 2, pydantic-settings, Mangum, boto3 |
| AI | Amazon Bedrock Converse API: **Amazon Nova Pro** (`apac.amazon.nova-pro-v1:0`, đọc được cả ảnh hóa đơn) |
| Hạ tầng | AWS Lambda, API Gateway, DynamoDB, S3, CloudFront, AWS Budgets, AWS SAM |
| Dev tools | uv, ruff, pytest, httpx, moto (giả lập DynamoDB khi test), vitest, Playwright (chụp màn hình kiểm tra UI) |

## Tài sản có sẵn và thư viện mã nguồn mở

- Thư viện mã nguồn mở: các gói trong `backend/pyproject.toml` và `frontend/package.json` (bảng trên), dùng theo license MIT/BSD/Apache-2.0 của từng gói.
- Dữ liệu giao dịch: do nhóm tự sinh bằng `scripts/gen_synthetic.py` (6 tháng × 3 hồ sơ). Không dùng dữ liệu thật của MoMo hay của người dùng.
- Font: Be Vietnam Pro (Google Fonts, SIL Open Font License).
- Icon: bộ icon nét SVG do nhóm tự vẽ (`frontend/src/components/ui/icons.tsx`), không dùng thư viện icon hay emoji.
- Không dùng template giao diện, ảnh stock hay logo MoMo trong sản phẩm.

## Công cụ AI đã dùng

Trong sản phẩm:
- **Amazon Bedrock, Amazon Nova Pro** (eval so sánh thêm với Nova Lite): lập kế hoạch Quỹ + quy tắc, phân loại giao dịch lạ, soạn lời ứng cứu,
  chat "Hỏi Momchi" (tool use), đọc ảnh hóa đơn tiền mặt. Mọi output qua schema + validator bằng code.

Khi làm sản phẩm:
- **Kiro** (AWS, IDE và Kiro CLI): viết code theo spec (`.kiro/specs/`) và steering (`.kiro/steering/`).
- **Claude Code** (Anthropic): lập kế hoạch, viết và review code, sửa UI theo góc nhìn người dùng, viết test, tài liệu.
  Quy ước cho agent ở `CLAUDE.md` / `AGENTS.md`; việc cơ học giao subagent rẻ hơn (`.claude/agents/`).
- **Bộ eval LLM** tự viết (`backend/evals/`): chạy kế hoạch, ứng cứu, chat trên Bedrock thật, đo tỷ lệ đạt validator,
  số bịa, độ trễ, chi phí. Kết quả ở [docs/eval/](docs/eval/).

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
theo cửa hàng. Ở chế độ `mock`, chat dùng câu trả lời dự phòng (vẫn ghi được khoản tiền mặt), đọc hóa đơn trả một
hóa đơn mẫu và nói rõ là bản demo; đề xuất Quỹ mới và đọc ảnh thật cần AI thật. Tiền mặt chỉ được theo dõi,
không tham gia kế hoạch Quỹ. Lập kế hoạch bằng AI thật mất khoảng 10–16 giây.

**Nhà Mình là bản thử chạy ở frontend.** Logic tiền (chia ngăn, chia Lì xì, đóng tháng, "Con hơi kẹt") do code tính và có
test bảo toàn tiền; khoản ba mẹ gửi con đi qua đúng đường thanh toán của Momchi nên trừ thật vào Quỹ của ba mẹ. Phần của
con lưu trên trình duyệt, nên con mở `/con` trên **cùng trình duyệt** với ba mẹ; con dùng máy riêng, Quỹ Nhà Mình thật
trong backend và nạp tháng tự trừ Quỹ ba mẹ là việc tiếp theo (`docs/kiro-prompts.md`, NM-1 đến NM-5).

**Phân loại giao dịch lạ chưa giỏi.** Trên bộ 150 mô tả **cố ý khó** (VD `SPay*BUNCHAHN`, `ck cho Ba Chieu - rau cu`),
từ khóa chỉ nhận ra 7%, thêm AI lên 53%. Vì vậy Momchi không đoán bừa: khoản không chắc thì **hỏi một lần, nhớ mãi**
("Lần sau GrabMart cũng vậy"), và người dùng luôn đổi được Quỹ. Khi nối dữ liệu MoMo thật, mã danh mục của merchant có thể
thay phần lớn việc đoán này.
