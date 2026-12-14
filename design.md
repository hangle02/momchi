# Tài liệu Thiết kế UI/UX & Visual System: Momchi

> Momchi là **trợ lý AI chạy trên Quỹ MoMo có sẵn**, không phải một app quản lý chi tiêu riêng.
> Mỗi "Quỹ" trong Momchi là **một Quỹ MoMo thật**: có số dư riêng, QR nhận tiền, Sinh lời, dùng làm
> nguồn thanh toán… Momchi bổ sung phần **kế hoạch, quy tắc, ứng cứu và các việc chờ bạn duyệt** cho các Quỹ ấy.

---

## 1. Định vị & Key Message

- **Tên**: **Momchi**, trợ lý AI vun vén tiền bạc trên Quỹ MoMo.
- **Key message**:
  > **"Chi tiêu thông minh như mẹ"**
  > *(Vẫn thoải mái sống, vẫn dư dả tương lai)*
- **Một câu giải thích**: Momchi đọc lịch sử thanh toán của bạn, đề xuất chia tiền vào các Quỹ, gắn cho
  mỗi Quỹ một quy tắc dễ hiểu, và đỡ bạn khi cần tiền gấp. **Bạn đặt luật chơi, Momchi giữ luật giúp bạn.**
- **Khác biệt**:
  - Moni (trợ thủ chi tiêu sẵn có) cho bạn biết tiền *đã* đi đâu. Momchi lo trước tiền *sẽ* đi đâu, và hiểu
    **thời điểm** của từng khoản tiền: khoản nào cần lúc nào, tiền nào sắp về.
  - Chia lương cố định theo % (kiểu Salary Sorter) không xử lý được chuyện đột xuất. Momchi có **ứng cứu 2 lớp**.
  - Đặt GrabFood hay GrabBike thì app đối tác chỉ ghi chung "thanh toán bằng MoMo". Momchi **tự trừ đúng Quỹ**
    (Ăn uống, Di chuyển…) mà không cần đối tác tích hợp gì.

### Triết lý cảm xúc
- Lấy cảm hứng từ sự chu đáo, vun vén của người mẹ Việt Nam. Momchi là **"mẹ tâm lý"**, không phải
  "mẹ quản lý": gợi ý chứ không cằn nhằn, đồng cảm chứ không phán xét.
- Kiểm soát tài chính thường gây áp lực. Momchi phải tạo cảm giác **an tâm, ấm áp, thư thái, dịu mắt**.
- **Người dùng luôn là chủ.** Momchi đề nghị, người dùng quyết.

---

## 2. Momchi & Quỹ MoMo: phần có sẵn và phần bổ sung

| Capability | Có sẵn trong Quỹ MoMo | Momchi bổ sung |
|---|---|---|
| Tạo Quỹ, số dư, tên, mục tiêu + thời hạn | ✅ | AI **đề xuất bộ Quỹ** từ lịch sử chi tiêu, kèm lý do |
| Lời nhắc góp định kỳ | ✅ | **Quy tắc Quỹ** chạy theo mức tự động người dùng chọn |
| Sinh lời | ✅ | Quy tắc **cất tiền thừa** trong ví vào Quỹ Dự phòng (mặc định cuối tháng, người dùng đổi được sang tuần/ngày); code tự bật Sinh lời cho **mọi Quỹ** (màn Kế hoạch nói một lần: "Mọi Quỹ đều bật Sinh lời"), người dùng tắt được từng Quỹ |
| Quỹ làm nguồn thanh toán (QR, hóa đơn) | ✅ | **Trừ đúng Quỹ**: chọn sẵn Quỹ theo loại chi tiêu; **Cần tiền gấp**: gom từ nhiều Quỹ rồi thanh toán bằng 1 nút |
| Thanh toán ví liên kết (Grab, Shopee…) | ✅ (trừ từ ví) | **Tiền sẵn trong ví**: giữ sẵn một khoản nhỏ trong ví, sau mỗi giao dịch **nạp lại từ đúng Quỹ** (GrabFood → Quỹ Ăn uống, GrabBike → Quỹ Di chuyển) |
| *(chưa có)* | — | *Đề xuất MoMo bổ sung:* **nạp tức thì từ đúng Quỹ** ngay trước khi ví liên kết bị trừ, khi đơn lớn hơn tiền sẵn trong ví |
| Quỹ nhóm, QR nhận tiền, link mời | ✅ | Ứng cứu lớp 2: tạo **Quỹ nhóm tạm** để gia đình/bạn bè hỗ trợ |
| Rút tiền, chuyển giữa các Quỹ | ✅ | **Ứng nội bộ** có lịch hoàn trả và đếm ngược đến hạn |
| Thống kê thu chi, lịch sử giao dịch | ✅ | **Phân tích** thu nhập đều/biến động, khoản định kỳ, chi bất thường |
| Dòng hoạt động, Action Center | ✅ | **Việc cần duyệt** (đề xuất chờ duyệt), "Momchi đã làm gì" + hoàn tác |
| — | — | **Mô phỏng** "nếu áp dụng từ tháng trước" |
| — | — | **Quyền của Momchi**: mức tự động, Quỹ khóa, tạm dừng |

---

## 3. Hệ màu (Soft Pastel & Natural Mint Balance, đã chỉnh độ tương phản)

Nguyên tắc: magenta MoMo chỉ dùng làm điểm nhấn. Mint là màu của sự an tâm. Mỗi màu ngữ nghĩa có **2 sắc**:
sắc **fill** cho thanh, icon, nền và sắc **text** cho chữ, đạt WCAG AA (≥ 4.5 trên nền trắng).

| Token | Hex | Vai trò | Tương phản trên nền trắng |
|---|---|---|---|
| `blush-50` | `#FFF5F8` | Nền app, header | — |
| `blush-100` | `#FCE7F0` | Thẻ phụ, bề mặt dịu | — |
| `brand` | `#D82D8B` | CTA chính, FAB, tab active | 4.50 (chữ trắng trên nền brand: 4.50 ✅) |
| `mint` (fill) | `#1E9E6A` | Thanh "an tâm", icon, nút tiết kiệm | 3.41, chỉ dùng cho thanh/icon |
| `mint-text` | `#177A55` | Chữ số dư an toàn, nhãn "Ổn" | 5.31 ✅ |
| `mint-soft` | `#E8F7F0` | Nền thẻ an tâm | — |
| `amber` (fill) | `#E69B3A` | Thanh "lưu ý" (**luôn kèm icon/nhãn**) | 2.30, không dùng một mình |
| `amber-text` | `#A8650F` | Chữ "Cần lưu ý" | 4.63 ✅ |
| `coral` (fill) | `#E04F7A` | Thanh "cần vun vén" | 3.77 |
| `coral-text` | `#C93D66` | Chữ "Cần vun vén" | 4.84 ✅ |
| `ink` | `#2B2126` | Chữ chính (than ấm) | 14.6 trên blush-50 ✅ |
| `muted` | `#7A6B72` | Chữ phụ (xám hồng) | 5.03 ✅ (trên `blush-100` chỉ 4.27, nên dùng cho chữ ≥ 14px đậm) |

**Dark mode (Warm Dark)**: nền `#171215`, bề mặt `#231C20`, mint `#4ADE9E` (10.8 ✅), hồng `#F48FB1` (7.5 ✅).

**Typography**: font **Be Vietnam Pro** (hiển thị dấu tiếng Việt tốt), fallback system-ui. Số tiền dùng
`font-variant-numeric: tabular-nums` để các cột số thẳng hàng.

---

## 4. Kiến trúc thông tin

```
[MOMCHI]
 ├── Onboarding: Chọn hồ sơ → "Momchi đọc lịch sử của bạn" → Kế hoạch Quỹ → Mô phỏng → Duyệt
 ├── Top Header: Logo + key message · nút Tạm dừng Momchi · Thông báo
 ├── Bottom Navigation
 │    ├── Tab 1 · Tổng quan
 │    │     ├── Tổng tiền trong các Quỹ + "an tâm đến ngày …" (đủ sống tới lần có tiền tiếp theo)
 │    │     ├── Việc cần duyệt: đề xuất chờ duyệt, duyệt bằng 1 chạm
 │    │     ├── Lưới Quỹ: mỗi thẻ có số dư, trạng thái màu, quy tắc chính
 │    │     └── Momchi đã làm gì: việc Momchi đã làm + nút hoàn tác; lọc Chi tiêu/Tiết kiệm
 │    ├── Tab 2 · Quỹ
 │    │     ├── Danh sách Quỹ (Quỹ MoMo thật) + Quỹ nhóm đang tham gia
 │    │     └── Chi tiết Quỹ: số dư, quy tắc (câu dễ hiểu, sửa được), lịch sử, khoản ứng đang mở
 │    ├── [FAB giữa] · Cần tiền gấp
 │    ├── Tab 3 · Hỏi Momchi: chat chỉnh kế hoạch, hỏi chi tiêu, ghi nhanh khoản tiền mặt
 │    └── Tab 4 · Quyền của Momchi: mức tự động · Quỹ khóa · hạn mức · tạm dừng · nhật ký
 └── Mô phỏng: mở từ Kế hoạch, Chi tiết Quỹ, Cần tiền gấp
```

---

## 5. Các loại Quỹ

| Loại (`FundType`) | Tên mặc định | Emoji | Danh mục được trừ tự động (`categories`) | Quy tắc thường đi kèm | Trạng thái màu dựa trên |
|---|---|---|---|---|---|
| `spending` | Quỹ Ăn uống | 🍜 | `an_uong` | Trừ đúng Quỹ khi thanh toán; cất tiền thừa cuối tuần | Số dư ÷ nhu cầu đến lần có tiền tiếp theo |
| `spending` | Quỹ Di chuyển | 🛵 | `di_chuyen` | Trừ đúng Quỹ khi thanh toán | Như trên |
| `spending` | Quỹ Vui chơi tự do | 🎈 | `giai_tri`, `mua_sam` | Dành cho các khoản "muốn" (du lịch tùy hứng, mua sắm) | Như trên |
| `spending` | Quỹ Đồ dùng cá nhân | 🧴 | `cham_soc_ca_nhan` | **Để dành dần cho đợt mua sắp tới** (`restock_reserve`) + nhắc trước khi hết | Đã đủ tiền cho đợt mua dự kiến chưa |
| `bills` | Quỹ Nhà & Hóa đơn | 🏠 | `nha_o`, `hoa_don`, `dang_ky` | Giữ đủ tiền trước hạn N ngày | Đã đủ tiền cho các hóa đơn sắp đến hạn chưa |
| `goal` | Quỹ Mục tiêu (VD "Đà Lạt") | 🎯 | — | Góp định kỳ, tự tính theo hạn | Tiến độ so với lịch góp |
| `buffer` | Quỹ Dự phòng | 🛟 | — (chỉ dùng qua "Cần tiền gấp") | Góp theo % mỗi khoản thu; tháng thu cao góp nhiều hơn; **nhận cả tiền thừa trong ví (mặc định cuối tháng)**; bật Sinh lời | Số dư ÷ mục tiêu dự phòng. Vượt mức thì thêm dòng "Đủ mức dự phòng 6tr · phần dư 1,2tr vẫn sinh lời, rút lúc nào cũng được" |
| `saving` | Quỹ Sinh lời *(chỉ còn ở kế hoạch cũ)* | 🌱 | — | Kế hoạch mới không tạo Quỹ này: code gộp vào Dự phòng (`planner/merge_saving.py`). Kế hoạch đã duyệt từ trước vẫn chạy bình thường | Luôn mint (càng nhiều càng tốt) |

- Số lượng Quỹ chi tiêu do kế hoạch quyết định. Người ít Quỹ có thể gộp Ăn uống + Di chuyển thành một
  "Quỹ Chi tiêu" (`categories` gồm cả hai).
- **Không mặc định chia đều theo ngày.** "Nạp tiền tiêu hôm nay" (`daily_allowance`, tiền tiêu mỗi ngày) chỉ là một *phong cách* cho
  người thích như persona B. Mặc định, Momchi trừ theo danh mục và tính nhu cầu theo **nhịp chi thật** (xem dưới).
- **Quỹ nhóm tạm** (VD "Cứu điện thoại 🛠️") dùng Quỹ nhóm có sẵn của MoMo. Quỹ tự đóng khi đủ tiền.

### Nhịp chi: không phải ai cũng tiêu đều mỗi ngày
Analyzer học **nhịp chi của từng danh mục** từ lịch sử:

| Nhịp | Ví dụ | Nhu cầu dự kiến tính thế nào |
|---|---|---|
| `daily` | Ăn ngoài mỗi bữa | Chi trung bình/ngày × số ngày |
| `weekly_lump` | **Tự nấu ăn**: chủ nhật đi siêu thị ~600k, trong tuần chỉ ăn trưa ~50k/ngày | Chi lặt vặt/ngày × số ngày **+ một đợt lớn cho mỗi ngày đi chợ còn lại trong kỳ** |
| Chu kỳ dài | **Đồ dùng cá nhân**: Watsons ~31 ngày/lần ~513k | Dự đoán ngày mua tiếp theo, để dành dần (luồng H) |

VD: thứ 2, An vừa đi chợ hôm qua, Quỹ Ăn uống còn 400k, thứ 6 có lương.
- Chia đều theo ngày sẽ tính cần khoảng 540k và báo "Cần vun vén". **Sai.**
- Theo nhịp thật thì chỉ cần 4 × 50k = 200k, nên vẫn **"Ổn"**.

### Trạng thái màu (theo độ phủ, không theo % đã tiêu)
Độ phủ = số dư ÷ nhu cầu dự kiến **theo nhịp chi thật** đến lần có tiền tiếp theo (hoặc đến hạn hóa đơn, ngày mua dự kiến).

| Độ phủ | Màu | Nhãn | Câu chữ mẫu |
|---|---|---|---|
| ≥ 100% | mint | Ổn | "Đủ tiêu đến ngày 2/12 rồi đó" |
| 75–100% | amber + icon ⚠ | Cần lưu ý | "Tiêu nhẹ tay chút là vừa đủ đến ngày mẹ chuyển nha" |
| < 75% | coral + icon | Cần vun vén | "Quỹ ăn uống còn 3 ngày. Momchi có 2 cách, bạn xem thử?" |

Không chỉ dùng màu để phân biệt: lúc nào cũng có nhãn chữ và icon đi kèm.

---

## 6. Quy tắc Quỹ: viết bằng câu dễ hiểu

Mỗi quy tắc hiện trên UI dưới dạng **một câu**. Người dùng chạm vào phần gạch chân để sửa.

| Rule (`type`) | Câu hiển thị |
|---|---|
| `on_income_split` | "Khi có tiền về **từ 500k trở lên**, chia **60%** vào Chi tiêu, **20%** vào Dự phòng, **20%** vào Đà Lạt" |
| `daily_allowance` | *(tùy chọn, phong cách persona B)* "Mỗi sáng **7h**, chuyển **150k** từ Quỹ Chi tiêu về ví" |
| `sweep_leftover` | "Cuối **tháng**, tiền thừa trong ví (giữ lại **20k**) cất sang Quỹ Dự phòng" |
| `bill_reserve` | "Giữ đủ **2tr tiền trọ** trước **ngày 5** hằng tháng, nhắc trước **3 ngày**" |
| `goal_contribution` | "Mỗi **tuần** góp **200k** cho Quỹ Đà Lạt" |
| `restock_reserve` | "Đồ dùng ở **Watsons** thường hết sau **~31 ngày** (lần tới ~**7/11**, ~**513k**): mỗi tuần để dành **130k**, nhắc trước **5 ngày**" |
| `wallet_float` | "Luôn giữ **200k** trong ví cho Grab, Shopee… Mỗi lần bị trừ, Momchi **nạp lại từ đúng Quỹ**" |
| `repay_first` | "Có tiền về thì **trả lại Quỹ Nhà & Hóa đơn đã mượn** trước (còn 800k, hạn 19/12)" |

Momchi chỉ viết **nháp** quy tắc, người dùng là người **ký duyệt**.

---

## 7. Luồng trải nghiệm chính

### A. Onboarding: "Momchi đọc lịch sử của bạn"
1. Chọn hồ sơ demo (sinh viên / văn phòng / freelancer).
2. Màn **"Momchi hiểu bạn"**: thu nhập (đều hay biến động), khoản cố định & định kỳ, chi theo danh mục,
   **nhịp chi** (VD "bạn hay đi siêu thị chủ nhật, ~600k"), **chu kỳ mua đồ dùng** (VD "Watsons ~1 tháng/lần"),
   khoản chi bất thường, và 3–5 lời nhận xét kèm số liệu.
   VD: "3 tháng qua bạn có 2 khoản ngoài dự kiến, tổng 4,2tr."
3. **Kế hoạch Quỹ**: 3–6 thẻ Quỹ. Mỗi thẻ có số tiền/tháng, quy tắc dạng câu, và **"Vì sao?"**.
   Người dùng sửa, xóa hoặc giữ từng thẻ.
4. **Mô phỏng 30 ngày**: biểu đồ số dư từng Quỹ theo ngày, so với cách chi hiện tại.
   VD: "Nếu áp dụng từ tháng trước, bạn đã để riêng được 900k vào Dự phòng, tiền nhà luôn đủ trước hạn,
   và chỉ 2 lần Quỹ không đủ." **Không** nói "dư thêm X": quy tắc chỉ chuyển tiền giữa các Quỹ, không tạo ra tiền,
   nên chạy lại đúng các khoản chi cũ thì tổng tiền cuối kỳ bằng cách chi cũ.
5. **Chọn mức tự động** (mặc định: Hỏi trước khi làm), cùng câu hỏi riêng "Cho Momchi tự trừ đúng Quỹ khi bạn thanh toán?" (luồng F).
   Sau đó duyệt, và các Quỹ được tạo trên Quỹ MoMo.

### B. Hằng ngày
- Mỗi sáng nạp lại **tiền sẵn trong ví**. Mỗi khoản thanh toán được **trừ đúng Quỹ** (luồng F). Thẻ Quỹ cập nhật ngay.
- Quy tắc chạy theo mức tự động. Việc nào đủ quyền thì Momchi làm, rồi ghi vào Nhật ký kèm nút hoàn tác.
  Việc nào chưa đủ quyền thì hiện ở mục **Cần duyệt**.
- Tổng kết cuối tuần: 1 thẻ ngắn gồm đã vun vén được bao nhiêu, Quỹ nào cần để ý.

### C. Chi tiêu bất ngờ: phòng trước
- Kế hoạch luôn có **Quỹ Dự phòng**. Mục tiêu nhỏ cho sinh viên (khoảng 1tr), từ 1 tháng chi thiết yếu trở lên cho người đi làm.
- Phân tích tìm các khoản chi bất thường trong lịch sử, rồi đề xuất mức góp dự phòng hằng tháng.
- Tách "**cần**" (hỏng máy, ốm) và "**muốn**" (du lịch tùy hứng). Không dùng Dự phòng cho việc "muốn".

### D. Cần tiền gấp (FAB): ứng cứu 2 lớp
1. Người dùng bấm **Cần tiền gấp**, nhập số tiền và lý do, chọn "cần" hay "muốn".
   Momchi có thể hỏi 1 câu để giảm số tiền cần chi (VD "Máy còn bảo hành không?").
2. **Lớp 1: Ứng nội bộ** (có phương án trong vài giây):
   - Lấy từ Quỹ nào **lâu nữa mới cần** trước: phần Dự phòng vượt mức dự phòng (và Quỹ Sinh lời ở kế hoạch cũ) → Mục tiêu → phần dư Chi tiêu
     (luôn giữ lại tiền ăn tối thiểu đến lần có tiền kế tiếp) → Quỹ Nhà (chỉ khi hạn trả còn xa).
   - Chỉ ứng từ Quỹ Nhà khi **tiền chắc chắn sẽ về trước hạn trừ 2 ngày** đủ để hoàn lại.
     Khoản thu không đều chỉ được tính một phần.
   - **Gom đúng số người dùng cần**, không cộng thêm tiền ăn (thấy gom nhiều hơn số mình nhập là khó hiểu). Tiền ăn
     tới lần có tiền kế tiếp có thể hụt thì chỉ báo một dòng: "Tiền ăn tới 2/11 có thể hụt khoảng 328k, Momchi sẽ
     nhắc trước."
   - Thẻ phương án đọc bằng mắt, không bằng đoạn chữ: tiêu đề "Gom 1,5tr cho …", rồi **mỗi Quỹ một thanh** (màu của
     Quỹ: phần đậm là số bị lấy, phần nhạt là phần còn lại; dưới thanh "Còn X / Y" và "Momchi tự hoàn trước dd/mm"
     nếu là khoản ứng), dòng "Đủ X rồi" / "Gom được X, còn thiếu Y". Lời Momchi gập trong "Momchi giải thích".
   - "Xem chi tiết" mở thanh kéo để chỉnh từng nguồn (thanh Quỹ đổi theo), lịch hoàn trả, và cảnh báo rủi ro nếu có.
   - Người dùng bấm nút gom một lần: **"Gom về Ví MoMo"** (giữ riêng trong ví cho khoản này), hoặc **"Gom & trả …"** khi
     đang trả dở một khoản. Quỹ là nguồn thanh toán (capability có sẵn).
3. **Hoàn trả tự động**: có tiền về thì trả khoản ứng có hạn gần nhất trước. Thẻ đếm ngược
   "Quỹ Nhà: đã hoàn 800k/800k · hạn 19/12".
4. **Điểm kiểm tra D-3**: đến 3 ngày trước hạn mà chưa hoàn đủ, mở **Lớp 2: gom từ bên ngoài**:
   - nhắc bạn bè trả khoản còn nợ (Momchi soạn tin, **người dùng tự gửi**);
   - tạo **Quỹ nhóm tạm** + QR/link gửi gia đình (soạn sẵn lời nhờ, có thể ghi "ứng trước tiền tháng sau");
   - chế độ tằn tiện tạm thời (giảm tiền tiêu mỗi ngày, có ngày hết hạn), tạm dừng gói đăng ký;
   - vay / trả sau: **chỉ hiện khi các cách trên không đủ**, ghi rõ chi phí, Momchi không chủ động mời.
5. **Sau sự cố**: kế hoạch đắp lại Dự phòng, tháng sau tự trừ khoản đã ứng của gia đình, gợi ý tăng mức dự phòng nếu sự cố hay lặp lại.

Momchi phải nói rõ tình huống đang là loại nào:
- *"Bạn chỉ kẹt tiền 2 ngày thôi, Momchi ứng tạm từ Quỹ Nhà và tự hoàn vào ngày 14 nhé."*
- *"Tháng này thật sự thiếu 500k. Momchi ứng trước để bạn sửa máy, mình cần gom thêm trước ngày 17."*

### E. Hỏi Momchi (chat)
- Gợi ý câu hỏi: "Tháng sau mình đi Đà Lạt 3 triệu", "Sao quỹ ăn uống hết nhanh vậy?", "Cơm trưa 55k" (ghi khoản tiền mặt).
  Trên điện thoại gợi ý nằm **một hàng vuốt ngang** ngay trên ô nhập (chip nhỏ, không xuống dòng) để không chiếm chỗ
  của cuộc trò chuyện; máy tính thì xuống dòng như thường.
- Mọi thay đổi Momchi muốn làm đều thành **thẻ đề xuất ngay trong chat** (Duyệt / Sửa / Bỏ qua), có liên kết tới Mô phỏng.

### F. Trừ đúng Quỹ khi thanh toán (payment routing)
Người dùng đặt GrabFood, app Grab chỉ ghi "Thanh toán bằng MoMo". Momchi phải biết khoản này thuộc **Quỹ Ăn uống**.
Nếu là GrabBike thì thuộc **Quỹ Di chuyển**.

**Vấn đề:** tiền đã chia hết vào các Quỹ thì ví gần như 0đ, trong khi Grab, Shopee (ví liên kết) lại **tự trừ từ ví**.
Momchi xử lý bằng **tiền sẵn trong ví** (quy tắc `wallet_float`; tên nội bộ cũ: ví đệm):
- Luôn giữ sẵn một khoản nhỏ trong ví, khoảng 1–2 ngày chi tiêu qua ví liên kết theo lịch sử. VD sinh viên 150–200k.
  Mỗi sáng Momchi nạp ví lên mức tiền sẵn.
- Mỗi lần ví bị trừ, Momchi **nạp lại đúng số đó từ đúng Quỹ**. Ví quay về mức tiền sẵn, còn chi phí do Quỹ tương ứng chịu.
- Đây chính là việc persona B đang làm tay (rút 280k về ví mỗi sáng). Khác ở chỗ Momchi làm thay và lấy từ đúng Quỹ.

| Kênh thanh toán | Tình huống | Cách Momchi trừ đúng Quỹ |
|---|---|---|
| **Có màn xác nhận** (quét QR, trả hóa đơn) | — | **Trả thẳng từ Quỹ**: "Nguồn tiền: Quỹ Ăn uống 🍜 · *Momchi gợi ý*". Đổi được bằng 1 chạm. Không cần ví (capability có sẵn) |
| **Ví liên kết tự trừ** (Grab, ShopeeFood, Shopee…) | Tiền sẵn trong ví đủ | **Tiền sẵn trong ví trả trước, Momchi nạp lại** từ đúng Quỹ ngay sau đó (chuyển nội bộ, hoàn tác được). Không cần đối tác tích hợp gì |
| | Đơn lớn hơn tiền sẵn trong ví | **Nạp tức thì** phần thiếu từ đúng Quỹ ngay trước khi bị trừ. ⚠️ **Tính năng đề xuất MoMo bổ sung** (lúc thanh toán MoMo đã biết merchant và nội dung đơn); MVP chỉ mô phỏng |
| | Quỹ + ví đều không đủ | Thanh toán sẽ thất bại, nên Momchi báo trước và gợi ý mở **Cần tiền gấp** |

Cách chọn mức tiền sẵn trong ví:
- Mức lớn: ít khi phải nạp tức thì, nhưng nhiều tiền "nằm ngoài" Quỹ và không được Sinh lời.
- Mức nhỏ: tiền nằm trong Quỹ nhiều hơn, nhưng phụ thuộc tính năng nạp tức thì.

Analyzer đề xuất mức tiền sẵn theo mức chi qua ví liên kết của khoảng 75% số ngày. Người dùng sửa được.
Quy tắc cất tiền thừa luôn giữ lại đúng mức tiền sẵn trong ví (`keep_in_wallet`).

**Phân loại**: dựa vào merchant + mô tả giao dịch ("GrabFood - đơn đồ ăn" → Ăn uống, "GrabBike - chuyến xe" → Di chuyển).
- Thứ tự: quy tắc người dùng đã dạy → từ khóa (code, tức thì) → AI phân loại các giao dịch lạ.
- **Mơ hồ thì hỏi 1 lần, nhớ mãi**. VD "GrabMart" là Ăn uống hay Mua sắm? Momchi hỏi bằng thẻ 1 chạm:
  *"Đơn GrabMart 156k tính vào Quỹ nào nhỉ? [🍜 Ăn uống] [🛍️ Vui chơi tự do]"*, kèm ô "☑ Lần sau GrabMart cũng vậy".
  Lựa chọn được lưu thành quy tắc riêng của người dùng (`RoutingOverride`).

**Khi Quỹ không đủ**:
- Trừ hết phần còn lại trong Quỹ đó, phần thiếu do **tiền sẵn trong ví** chịu, và báo nhẹ:
  *"Quỹ Di chuyển chỉ còn 30k, 15k còn lại Momchi lấy từ ví nha."* Sáng hôm sau ví được nạp lại lên mức tiền sẵn.
- **Không bao giờ tự lấy phần thiếu** từ Quỹ Nhà & Hóa đơn, Mục tiêu hay Dự phòng. Muốn ứng thì đi qua luồng *Cần tiền gấp*.
- Quỹ bị khóa với Momchi thì không bao giờ bị trừ.

**Quyền**: ở onboarding, Momchi hỏi riêng: *"Cho Momchi tự trừ đúng Quỹ mỗi khi bạn thanh toán nhé?"* (bật sẵn, giải thích
rõ đây là chuyển giữa các Quỹ của chính bạn và hoàn tác được). Mỗi lần trừ đều ghi vào mục "Momchi đã làm gì", kèm nút "Đổi Quỹ".

**Hiển thị**: mỗi giao dịch trong lịch sử có nhãn Quỹ (🍜 Ăn uống). Thẻ Quỹ cập nhật ngay, VD "Quỹ Ăn uống −45k · còn 320k, đủ đến thứ 6".

### G. Quyền của Momchi
| Mức | Momchi được làm gì |
|---|---|
| 0 · Chỉ gợi ý | Phân tích và đề xuất. Bạn tự làm hết |
| 1 · Hỏi trước khi làm (**mặc định**) | Mọi việc chờ bạn duyệt bằng 1 chạm |
| 2 · Tự làm việc nhỏ, báo sau | Tự chạy quy tắc **bạn đã duyệt**, trong hạn mức bạn đặt, hoàn tác được trong 24 giờ |

- Mức chọn riêng cho **từng loại việc**. Momchi chỉ *hỏi* có nâng mức không (VD sau 10 lần bạn duyệt cùng
  một việc), **không bao giờ tự nâng**.
- **Momchi không bao giờ tự làm, ở mọi mức**: chi tiền ra ngoài các Quỹ của bạn · ứng từ Quỹ Nhà & Hóa đơn ·
  tạo hoặc đóng Quỹ · gửi tin cho người khác · bất cứ việc gì liên quan đến vay.
- **Quỹ khóa với Momchi** (VD Quỹ học phí), **hạn mức mỗi lần tự động**, nút **Tạm dừng Momchi**.
- **Không làm phiền**: đề xuất bị bỏ qua thì không hỏi lại trong 7 ngày; tối đa N việc cần duyệt mỗi tuần.

### H. Mua theo chu kỳ: đồ dùng cá nhân sắp hết
Dầu gội, sữa rửa mặt, mỹ phẩm… thường **hết cùng lúc**, nên 1–2 tháng người dùng lại phải chi một khoản lớn.

- **Học chu kỳ** từ lịch sử: khoảng cách giữa các lần mua ở cùng cửa hàng (Hasaki, Watsons…) và số tiền thường chi.
  Chỉ coi là chu kỳ khi đủ ≥ 3 lần mua và khoảng cách khá đều. Mua lẻ tẻ ngẫu nhiên thì bỏ qua.
- **Để dành dần**: quy tắc `restock_reserve` góp mỗi tuần vào **Quỹ Đồ dùng cá nhân** để tới ngày dự kiến là đủ tiền.
  Khoản lớn không còn là cú sốc nữa.
- **Nhắc trước 5 ngày**, kèm **ngày sale gần nhất** nếu rơi trong khoảng ≤ 5 ngày sau ngày dự kiến hết.
  Lịch sale là lịch tham khảo (ngày đôi, giữa tháng, sale lương), không phải giá thật.

> 🧴 *"Đồ dùng ở Watsons của bạn chắc sắp hết rồi (lần trước mua 7/10, thường ~1 tháng). Quỹ Đồ dùng đã để dành đủ
> 513k. 11/11 có sale, nếu còn dùng được thêm vài ngày thì đợi tới hôm đó nha."* [Nhắc lại vào 10/11] [Mua luôn] [Bỏ qua]

**Nguyên tắc**:
- Momchi nhắc mua **đúng thứ sắp hết, trong khoản đã để dành**. **Không** khuyến khích mua thêm vì đang sale.
  Không gửi thông báo sale khi chưa tới chu kỳ.
- **Giới hạn dữ liệu, nói rõ với người dùng**: lịch sử thanh toán chỉ có tên cửa hàng + số tiền, không có từng món.
  Momchi dự đoán theo chu kỳ cửa hàng. Muốn theo dõi **từng món** thì người dùng nói qua chat
  ("dầu gội 650ml dùng ~6 tuần") hoặc chụp hóa đơn (P1).
- Nếu đi mua sớm hay muộn, chu kỳ tự cập nhật theo lần mua thật.

---

## 8. Giọng nói & câu chữ

- **Xưng hô mặc định**: Momchi xưng "Momchi", gọi người dùng là "bạn". Sẽ thử phương án "mẹ – con" khi phỏng vấn người dùng.
- Ấm, ngắn, cụ thể bằng số liệu của chính người dùng. Luôn kết bằng việc để người dùng quyết.

| Nên | Không nên |
|---|---|
| "Quỹ ăn uống còn 3 ngày. Momchi có 2 cách, bạn xem thử?" | "Bạn đã chi tiêu quá mức!" |
| "Tháng này bạn chi cà phê 820k, nhiều hơn 2 tháng trước 30%." | "Bạn nên bỏ cà phê." |
| "Nếu không chuyển, Quỹ Nhà sẽ thiếu 300k vào ngày 5." | "Hãy duyệt ngay." |
| "Tiếc quá! Mình cùng xoay nhé." | Dùng giọng trách móc hoặc doạ dẫm |

Mỗi đề xuất có 3 phần: **làm gì · vì sao (kèm số liệu) · nếu không làm thì sao**.

**Từ đời thường, không dùng từ nội bộ** (plan.md P1). Tên trong code giữ nguyên, chỉ đổi chữ người dùng thấy:

| Từ nội bộ (không hiện cho người dùng) | Người dùng thấy |
|---|---|
| Lời dặn | Việc cần duyệt (nhãn, tiêu đề) · Cần duyệt (thanh điều hướng) · "Momchi soạn 1 việc cần bạn duyệt" (trong câu) |
| Ví đệm / tiền lẻ trong ví | Tiền sẵn trong ví · Mức tiền sẵn trong ví |
| Quét phần dư (sweep_leftover) | Cất tiền thừa |
| Hoàn khoản ứng | Trả lại Quỹ đã mượn |
| Chuyển hạn mức ngày về ví | Nạp tiền tiêu hôm nay (tiền tiêu mỗi ngày) |
| Nhật ký vun vén | Momchi đã làm gì |

---

## 9. UX Laws áp dụng

1. **Fitts's Law (FAB trong vùng ngón cái)**: nút giữa thanh điều hướng là **Cần tiền gấp**, bấm được bằng một tay
   trong lúc hoảng. Magenta dùng tiết chế, chỉ ở nút này và CTA chính.
2. **Mental Accounting & Envelope Method**: mỗi Quỹ là một ngăn tiền thật có quy tắc riêng, giúp người dùng tự tin chi
   mà không dằn vặt.
3. **Semantic Progress Colors**: màu theo **độ phủ đến lần có tiền tiếp theo** (mục 5), luôn kèm nhãn chữ và icon.
4. **Default Effect**: kế hoạch đề xuất sẵn và mức "Hỏi trước khi làm" là mặc định an toàn. Người dùng chỉ cần chỉnh.
5. **IKEA Effect / Ownership**: người dùng tự sửa và ký duyệt quy tắc nên thấy kế hoạch là của mình.
6. **Progressive Disclosure**: Cần tiền gấp chỉ hiện 1 câu kết luận + 1 nút; chi tiết nguồn và lịch hoàn trả mở khi cần.
7. **Peak-End Rule**: kết thúc ứng cứu bằng một thẻ ấm áp ("Xong rồi! Quỹ Nhà sẽ đủ lại vào ngày 14") và tổng kết tuần tích cực.

---

## 10. Màn hình MVP ↔ code

| Màn | Route FE | Spec Kiro |
|---|---|---|
| Chọn hồ sơ | `/` | (có sẵn) |
| Momchi hiểu bạn | `/insights` | analyzer |
| Kế hoạch Quỹ | `/plan` | planner |
| Mô phỏng | `/simulate` | rule-engine |
| Tổng quan / Quỹ / Chi tiết Quỹ | `/home`, `/funds`, `/funds/:id` | frontend-core |
| Cần tiền gấp | `/rescue` | rescue (mới) |
| Hỏi Momchi + Việc cần duyệt | `/chat`, `/actions` | chat-agent |
| Trừ đúng Quỹ (thẻ xác nhận, nhãn Quỹ trên giao dịch, nút Đổi Quỹ) | trong `/home`, `/funds/:id`, `/chat` | payment-routing (mới) |
| Nhịp chi trên thẻ Quỹ, nhắc đồ dùng sắp hết (Việc cần duyệt) | trong `/insights`, `/home`, `/actions` | analyzer (`patterns.py` ✅) + rule-engine |
| Quyền của Momchi | `/permissions` | autonomy (mới) |

## 11. Accessibility
- Thiết kế cho chiều rộng 375px trước. Vùng chạm tối thiểu 44×44px. Không chỉ dùng màu để truyền tải trạng thái.
- Chữ đạt AA theo bảng mục 3. Số tiền đọc được bằng screen reader (VD "280 nghìn đồng").

## 12. Câu hỏi cần kiểm chứng khi test với người dùng
- Nghe "như mẹ", người dùng thấy **được chăm sóc** hay **bị quản lý**? Họ thích xưng hô "Momchi – bạn" hay "mẹ – con"?
- Người dùng chọn mức tự động nào? Tỉ lệ đề xuất được duyệt / sửa / bỏ qua? Tỉ lệ hoàn tác và tạm dừng?
- Câu "Tôi cảm thấy mình kiểm soát tiền của mình" (thang 1–5) trước và sau khi dùng.
- Người dùng có hiểu và tin cơ chế **ứng từ Quỹ Nhà** không?
- Trừ đúng Quỹ: tỉ lệ người dùng bấm "Đổi Quỹ" (Momchi đoán sai). Họ hiểu "tiền sẵn trong ví" không, và mức bao nhiêu là thoải mái?
- Nhắc đồ dùng sắp hết: đúng lúc không (sớm/muộn bao nhiêu ngày)? Gợi ý sale thấy hữu ích hay thấy bị dụ mua sắm?
