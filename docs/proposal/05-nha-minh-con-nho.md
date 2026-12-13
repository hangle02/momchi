# Nhà Mình cho con dưới 15 tuổi: nhiệm vụ, tiền thưởng, sổ lì xì

**Trạng thái:** đã làm phần lớn (12/12/2026). Các mục chưa làm và chỗ làm khác spec ghi ở bảng dưới.

| Phần | Trạng thái | Ở đâu |
|---|---|---|
| Lì xì năm thứ hai cộng dồn, sổ lì xì, mở lại Quỹ Lì Xì | Đã làm | `confirmLixiSplit`, `startLixiYear`, `LixiBook` |
| Tình huống "Con nhỏ", ba ngăn, chặn tuổi từ 15 | Đã làm | `addChild`, `AddChild.tsx` |
| Mục tiêu: con đặt, ba mẹ đồng ý một lần, bỏ tiền vào, con tự mua, đổi ý, tủ đồ đã mua | Đã làm | `proposeGoal` … `dropGoal`, `KidSide.tsx` |
| Nhiệm vụ: thưởng sao hoặc tiền, làm lại, hết hạn lặng lẽ, trần tuần, một thông báo gom | Đã làm | `addChore` … `approveChore`, `ParentSide.tsx` |
| Thưởng tiền và ba mẹ góp thêm trừ Quỹ ba mẹ trước | Đã làm, cùng đường "Gửi chút tiền" (`payChild`) | `ChoreReview`, `GoalParent` |
| Lặp theo các ngày trong tuần | **Làm gọn:** chỉ "mỗi ngày / mỗi tuần / một lần" | |
| Thông báo gom mỗi tối | **Làm gọn:** một thông báo, cập nhật số việc ngay khi con báo xong | `syncChoreNotice` |
| Giá thật cao hơn 20% | **Khác spec:** không cho mua, con nhờ ba mẹ xem lại (chưa có bước xin duyệt) | `buyGoal` |
| Đổi sao lấy tiền, tiền tiêu vặt hằng tuần cho con nhỏ | Chưa làm | |
| Chuyển flow khi tròn 15 (`birthday`) | Chưa làm | |
| Sự kiện tracking `kid_*` | Chưa làm | |
| Backend kiểm tra tiền của Nhà Mình | **Đã làm (13/12/2026).** Bước 1: sổ từng con phải khớp, lịch sử chỉ thêm, vai con không tự cộng tiền / tự duyệt, trần thưởng tuần. Bước 2: ba mẹ chuyển tiền cho con (gửi chút tiền, thưởng tiền, góp mục tiêu) đi một request `POST …/family/pay`, trừ Quỹ và cộng cho con cùng lúc; dấu `paid` chỉ backend gắn. **Còn hở:** tiền tháng / tiền tuần tự nạp và khoản đầu khi tạo con chưa trừ Quỹ thật | `backend/app/family_ledger.py`, `family_group.pay_*`, mục 7 |

## 1. Vì sao cần flow riêng

**Câu chuyện:** quản lý tiền là kỹ năng phải rèn ở mọi độ tuổi. Người lớn trong phỏng vấn có quy tắc nhưng không giữ được; với con nhỏ, Momchi tập kỹ năng đó từ sớm: học để dành từ nhỏ, lớn lên giữ được quy tắc.

**Khảo sát phụ huynh** (13 phản hồi, 10–13/12/2026; phân tích đầy đủ ở `docs/research/bao-cao-nguoi-dung.md` mục 4.1). Câu "Anh/chị thấy việc dạy con để dành tiền hiện nay khó ở đâu?": 8 người nêu khó khăn cụ thể, 2 thấy không khó, 3 bỏ trống hoặc chưa rõ ý. Phần lớn chung một gốc, tiền đến với con không cần công sức và không cần chờ:
- "các bạn ko quý giá trị tiền", "con không biết tiết kiệm";
- "con chưa tự kiếm ra tiền";
- "con chưa nhận thấy tầm quan trọng của việc để dành tiền, vì khi con cần sẽ hỏi xin và ba mẹ ít khi từ chối";
- "nhu cầu giới trẻ bây giờ cao về mọi mặt", "khó nói chuyện với cháu".

Các câu khác của khảo sát liên quan đến vòng con nhỏ: 10/13 đã để dành một phần tiền lì xì (ba mẹ giữ 4, gửi tiết kiệm 3, chia phần 3); chỉ 3/13 cho tiền định kỳ, 7/13 đưa tiền mặt; 11/13 muốn tối đa 3 thông báo mỗi tuần. Khảo sát chưa hỏi về thưởng tiền cho việc nhà (câu hỏi mở số 1 ở cuối file vẫn còn).

Vòng dưới đây trả lời đúng ba ý đó: việc thêm có thưởng (con tự kiếm), mục tiêu ba mẹ đồng ý một lần rồi con tự mua (không còn "cần là xin"), thanh tiến độ và tủ đồ con tự mua (thấy giá trị của tiền đã để dành).

Nhà Mình hiện chia theo **mục đích tiền** (Lì xì, Con học xa nhà, Tiền tiêu vặt). Tuổi chỉ đổi hai thứ: mức riêng tư gợi ý (`suggestedPrivacy`: dưới 12 thấy từng khoản, 12–14 thấy theo danh mục, từ 15 chỉ thấy tổng) và loại ví (`addChild`: dưới 15 dùng ví phụ ba mẹ tạo, 15–18 chờ con tự xác minh).

Các flow hiện có được viết cho con **đã tự chi tiêu**: tiền tiêu mỗi ngày, xin duyệt khoản lớn, "Con hơi kẹt", trả trọ. Con nhỏ thì khác:

| | Con dưới 15 | Con từ 15 |
|---|---|---|
| Tiền đến từ đâu | Lì xì, tiền thưởng, tiền tiêu vặt nhỏ | Tiền tháng, tiền tuần, làm thêm |
| Con chi gì | Ít, phần lớn ba mẹ trả hộ | Ăn uống, đi lại, trọ |
| Việc cần học | **Kiếm, để dành, chờ đợi** cho một món mình muốn | **Tự xoay** trong một khoản cố định |
| Nỗi lo của ba mẹ | Con có hiểu giá trị đồng tiền không | Con có đủ tiêu không, có bị lừa không |

Flow cho con nhỏ xoay quanh **một vòng tiết kiệm có mục tiêu**:

```
con chọn món muốn mua → ba mẹ đồng ý mục tiêu → con làm nhiệm vụ, nhận thưởng
→ thưởng tự vào ngăn Mục tiêu → đủ tiền → con tự bấm mua
```

Con học rằng muốn có món đồ thì phải để dành và chờ, và lần mua đầu tiên bằng tiền mình để dành là khoảnh khắc đáng nhớ nhất. Sổ lì xì theo năm là phần phụ: cho con thấy tiền dài hạn lớn dần. Không có "thiếu tiền", không có hóa đơn.

**Bằng chứng bên ngoài** (mục 13):
- Dạy con để dành (kết hợp tiền tiêu vặt, giám sát và lời khuyên) gắn với khả năng tiết kiệm khi trưởng thành cao hơn.
- Chỉ cho tiền tiêu vặt thì không có tác dụng.
- Trả tiền cho việc nhà thì bằng chứng yếu và còn tranh cãi.

Vì vậy trọng tâm của flow là **vòng tiết kiệm có mục tiêu**, còn nhiệm vụ chỉ là một nguồn tiền vào.

**Giá trị cho MoMo (dài hạn):** ba mẹ có lý do mở MoMo hằng tuần (giao và duyệt nhiệm vụ); con lớn lên cùng MoMo, tới 15 tuổi mở ví riêng mà đã quen quy tắc và có lịch sử. Không nói ra ngoài là "nuôi khách hàng": với trẻ em, đây là giáo dục tài chính và ba mẹ đồng hành cùng con.

## 2. Phạm vi

- **Ai:** con dưới 15 tuổi, dùng ví phụ ba mẹ tạo (khớp mốc `wallet: "sub"` trong code).
- **Mốc tuổi: 15**, là tuổi được tự mở tài khoản thanh toán cá nhân. Theo Thông tư 17/2024/TT-NHNN (Điều 11), người chưa đủ 15 tuổi mở tài khoản qua người đại diện theo pháp luật, người từ đủ 15 tuổi thì tự mở. Mốc này cũng khớp với code (`wallet: "sub"` khi dưới 15). Thông tư 25/2025/TT-NHNN đã sửa một số điều của Thông tư 17 (trong đó có mở tài khoản điện tử cho người từ 15 tuổi), nên trước khi làm cần đối chiếu bản hợp nhất và chính sách ví của MoMo.
- **Trong phạm vi:** nhiệm vụ và thưởng, mục tiêu của con, sổ lì xì theo năm, chuyển sang flow con lớn khi tròn 15.
- **Ngoài phạm vi:** thẻ, thanh toán online của con, quảng cáo hay khuyến mãi tới con, bảng xếp hạng giữa các bạn, **phạt trừ tiền**.

Quy định về ví và tài khoản cho người dưới 15 tuổi phải theo chính sách của MoMo và pháp luật hiện hành; spec này không khẳng định điều gì về mặt pháp lý.

## 3. Nguyên tắc

Giữ nguyên các nguyên tắc Nhà Mình đang có trong `frontend/src/lib/family.ts`:
- con thấy trước;
- không phán xét;
- ba mẹ nhận tối đa 2 thông báo thường mỗi tuần;
- con chọn mức riêng tư trong khung gợi ý.

Thêm cho con nhỏ:

1. **Thưởng, không phạt.** Không bao giờ trừ tiền của con vì không làm nhiệm vụ. Nhiệm vụ chưa xong thì chỉ là chưa xong.
2. **Việc thường ngày thưởng sao, việc thêm mới thưởng tiền (mặc định).** Việc con vốn nên làm (dọn giường, soạn cặp) mặc định thưởng **sao**, không phải tiền. "Việc thêm" ngoài phần thường ngày (rửa xe, phụ dọn nhà cuối năm) mới mặc định thưởng tiền. Ba mẹ đổi được cho từng nhiệm vụ; app không chọn thay. Lý do: bằng chứng về trả tiền cho việc nhà yếu và còn tranh cãi (mục 13), và có nhà không muốn trả tiền cho việc thường ngày.
3. **Tiền thưởng là tiền thật của ba mẹ.** Mọi khoản thưởng bằng tiền trừ từ Quỹ của ba mẹ qua đúng đường gửi tiền cho con hiện có (`payChild`), không tự sinh ra.
4. **Không gamify chi tiêu.** Sao, chuỗi ngày, huy hiệu chỉ gắn với nhiệm vụ và để dành, không gắn với việc tiêu tiền.
5. **Câu chữ cho trẻ đọc được:** câu ngắn, từ đơn giản, không số phần trăm, không thuật ngữ tài chính.

## 4. Người dùng cần gì

**Ba mẹ:**
- Giao việc nhà và nhận tin khi con báo xong, không phải nhắc miệng.
- Thưởng ngay khi con làm tốt, bằng một chạm.
- Đặt trần thưởng mỗi tuần để không lố.
- Xem lì xì của con qua các năm, và biết phần Để dành đang lớn tới đâu.

**Con:**
- Thấy hôm nay có việc gì, làm xong được bao nhiêu.
- Đặt một món mình muốn và thấy còn bao lâu nữa thì đủ.
- Xem các năm lì xì của mình: ai gửi, gửi lời chúc gì.

## 5. Flow

### 5.1 Thiết lập

1. Ba mẹ **Thêm con** (`AddChild`), nhập tuổi.
2. Dưới 15 tuổi thì màn chọn tình huống mặc định chọn sẵn **"Con nhỏ: nhiệm vụ và để dành"**. Ba tình huống cũ vẫn chọn được.
3. Ba mẹ chọn:
   - **Thưởng bằng:** tiền / sao / cả hai (mặc định: cả hai, theo nguyên tắc 2);
   - **Trần thưởng mỗi tuần** (mặc định 50.000đ);
   - **Tiền tiêu vặt hằng tuần:** có hoặc không (mặc định: không).
4. Gợi ý sẵn nhiệm vụ mẫu, ba mẹ bỏ chọn được:
   - việc thường ngày, thưởng sao: "Dọn giường", "Tự soạn cặp";
   - việc thêm, thưởng tiền: "Rửa xe cùng ba".
5. **Con chọn mục tiêu đầu tiên** ngay khi nhận lời mời (mục 5.3). Ba mẹ đồng ý mục tiêu một lần, lúc tạo.
6. Gửi mã mời như hiện tại. Mức riêng tư gợi ý theo `suggestedPrivacy`, con vẫn chọn.

Ngăn của con khi tạo:

| Ngăn | Vai trò | Khóa |
|---|---|---|
| Tiêu dần | Nhận tiền thưởng và tiền tiêu vặt; con xin tiêu theo luật hiện có (ngưỡng, danh mục chặn) | Không |
| Mục tiêu | Để dành cho món con chọn | Rút phải xin ba mẹ |
| Để dành | Tiền dài hạn, nhận phần chia từ lì xì | Rút phải xin ba mẹ |

### 5.2 Nhiệm vụ

**Ba mẹ tạo nhiệm vụ:**

| Trường | Ghi chú |
|---|---|
| Tên | Tối đa 40 ký tự |
| Thưởng | Tiền (bội số 1.000đ, tối đa bằng trần tuần) hoặc số sao (1–5) |
| Lặp lại | Một lần / mỗi ngày / các ngày trong tuần |
| Hạn | Không bắt buộc; nhiệm vụ một lần có thể có hạn |

**Vòng đời một lần làm:**

```
chưa làm → con bấm "Con làm xong rồi" → chờ ba mẹ xem → ba mẹ "Giỏi lắm" (thưởng) → xong
                                                      → ba mẹ "Làm lại chút nha" → chưa làm
```

- Không có nút "Từ chối". "Làm lại chút nha" kèm một câu ba mẹ chọn sẵn ("Còn chút xíu nữa thôi", "Mai mình làm lại nha"), không nhập chữ tự do ở bản đầu.
- Ba mẹ không xem trong 48 giờ thì nhiệm vụ vẫn chờ, **không tự thưởng** (tiền chỉ đi khi ba mẹ duyệt).
- Nhiệm vụ lặp lại tạo một lần làm mới vào đầu mỗi kỳ; lần cũ chưa làm thì hết hạn lặng lẽ, không thông báo, không ghi "trễ".

**Khi ba mẹ bấm "Giỏi lắm":**

- Thưởng sao: cộng sao cho con. Không có tiền đi.
- Thưởng tiền:
  1. Kiểm trần tuần: tổng thưởng tiền đã trả trong tuần (thứ Hai đến Chủ nhật, `weekStart`) cộng khoản này không vượt trần. Vượt thì hiện "Tuần này đã thưởng đủ mức bạn đặt" và cho ba mẹ chọn thưởng sao thay, hoặc tăng trần.
  2. Trừ Quỹ ba mẹ qua `payChild` (merchant `Nhà Mình · <tên con>`).
  3. **Chỉ khi backend báo đã trừ** mới cộng cho con, ghi một `MoneyIn` (`from: "Ba mẹ"`, lời nhắn "Thưởng: <tên nhiệm vụ>", sticker `star`). Tiền thưởng **mặc định vào ngăn Mục tiêu** khi con đang có mục tiêu; con đổi được tỉ lệ chia giữa Mục tiêu và Tiêu dần (mặc định 100% vào Mục tiêu). Chưa có mục tiêu thì vào Tiêu dần.
  4. Trừ lỗi thì không cộng cho con, nhiệm vụ vẫn ở "chờ ba mẹ xem", báo ba mẹ một câu không phán xét.

**Thông báo:**
- "Con báo xong" là việc con chủ động, nhưng nhiệm vụ hằng ngày dễ gây phiền. Vì vậy gom vào **một thông báo mỗi tối** ("Bin làm xong 3 việc hôm nay, bạn xem nhé"), không đẩy từng việc.
- Thông báo này không tính vào trần 2 thông báo thường mỗi tuần.

**Đổi sao lấy tiền (tùy ba mẹ bật):** ba mẹ đặt tỉ giá (ví dụ 10 sao = 20.000đ). Con bấm "Đổi sao", ba mẹ duyệt. Lúc duyệt mới là tiền vào, đi qua đúng các bước 1–4 ở trên. Sao đã đổi bị trừ.

### 5.3 Mục tiêu của con: để dành rồi tự mua

Đây là phần chính của flow.

1. **Con đặt mục tiêu:** tên món, giá, ảnh minh họa chọn từ bộ có sẵn (không tải ảnh lên ở bản đầu). Mỗi lúc chỉ một mục tiêu.
2. **Ba mẹ đồng ý mục tiêu một lần, lúc tạo.** Ba mẹ thấy tên món và giá, bấm "Đồng ý" hoặc "Mình bàn thêm nha". Đồng ý nghĩa là cho phép con tự mua món đó khi đủ tiền, nên lúc mua không phải xin lại.
3. **Tiền vào mục tiêu:** tiền thưởng tự vào (mục 5.2); con chuyển thêm từ Tiêu dần bất cứ lúc nào; lì xì có thể chia một phần vào. Rút ngược ra trước khi đạt thì phải xin ba mẹ (Mục tiêu bị khóa).
4. **Thấy đường tới đích:** thanh tiến độ và một câu "Còn 85.000đ nữa. Làm thêm 4 việc là đủ". Số việc ước theo thưởng trung bình 4 tuần gần nhất; chưa có dữ liệu thì bỏ vế sau.
5. **Ba mẹ góp thêm (tùy chọn):** "Con để 2.000đ, ba mẹ góp thêm 1.000đ", tối đa tới khi đủ giá. Tiền góp trừ Quỹ ba mẹ qua `payChild`, như thưởng.
6. **Đủ tiền: con tự mua.** Nút chính trên màn con đổi thành "Mua món này". Con bấm thì tiền chuyển sang Tiêu dần và con trả, ở cửa hàng bằng QR hoặc nhờ ba mẹ đặt hàng.
   - Không cần ba mẹ duyệt lại, vì mục tiêu đã được đồng ý.
   - Khoản trả vẫn theo luật chặn danh mục hiện có (Game, Cá cược).
   - Giá thực tế chênh với giá đã đặt quá 20% thì mới xin ba mẹ.
7. **Ăn mừng và lưu lại:** màn "Con đã tự mua được <món>" với số ngày để dành và số việc đã làm. Ba mẹ nhận một lời khen (thông báo thường). Mục tiêu vào **tủ đồ đã mua**, để con nhìn lại những món mình tự để dành mua.
8. **Đổi ý:** con bỏ mục tiêu thì tiền trong Mục tiêu chuyển về Tiêu dần, không mất đồng nào; ba mẹ nhận thông tin, không cần duyệt.

### 5.4 Sổ lì xì theo năm

Giữ flow Lì xì hiện có: Quỹ Lì Xì có QR riêng, lời chúc, ra Giêng ba mẹ và con cùng chốt tỉ lệ. Thêm:

- **Một dòng cho mỗi Tết:** năm, tổng nhận, số người gửi, tỉ lệ đã chia, và **Để dành tích lũy tới hôm nay**.
- **Mở một năm** thì xem danh sách người gửi kèm lời chúc. Số tiền từng người chỉ hiện nếu ba mẹ cho phép (mặc định ẩn, tránh so bì giữa họ hàng).
- **Tết năm sau,** khoảng 23 tháng Chạp (`lixiSuggestFrom`), nhắc: "Tết năm ngoái con nhận 2.400.000đ, để dành 720.000đ. Năm nay mở Quỹ Lì Xì nhé?"

**Sửa cần làm trước:**
- `confirmLixiSplit` hiện dựng lại các ngăn `lx-*` với số dư bằng đúng phần chia năm nay. Nếu dùng lại cho năm thứ hai, số dư cũ sẽ mất, tức vi phạm bảo toàn tiền.
- Năm thứ hai phải **cộng** vào các ngăn đã có, và đẩy năm cũ vào `lixiYears`.

### 5.5 Màn hình

Theo `design.md`: mỗi màn một nút chính màu hồng, không emoji, icon nét.

**Con (màn Hôm nay):**
1. Số trên cùng: tổng tiền của con, kèm số sao.
2. "Việc hôm nay": danh sách nhiệm vụ, mỗi dòng một nút phụ "Con làm xong rồi".
3. Thẻ mục tiêu với thanh tiến độ. Nút chính: "Bỏ tiền vào mục tiêu"; khi đủ tiền đổi thành "Mua món này".
4. Tủ đồ đã mua.
5. Lối vào "Sổ lì xì".

**Ba mẹ (thẻ của con trong Nhà Mình):**
1. "Chờ bạn xem": các nhiệm vụ con báo xong, mỗi dòng có "Giỏi lắm" (nút chính) và "Làm lại chút nha" (nút chữ).
2. Thưởng tuần này: đã trả bao nhiêu trên trần.
3. Mục tiêu của con: chờ đồng ý (nếu có), tiến độ, nút "Góp thêm".
4. Quản lý nhiệm vụ: thêm, sửa, tạm dừng.

### 5.6 Khi con tròn 15 tuổi

Chuyển sang flow con lớn đúng lúc con chuyển từ ví phụ sang ví riêng:

1. Trước sinh nhật 30 ngày, ba mẹ nhận một tin: "Bin sắp 15 tuổi, có thể mở ví riêng."
2. Hôm sinh nhật, **con** chọn:
   - mở ví riêng (theo quy trình xác minh của MoMo);
   - mức riêng tư mới (gợi ý "Chỉ tổng chi tiêu");
   - có mang lịch sử (sổ lì xì, mục tiêu đã đạt) sang hay không.
3. Nhiệm vụ không mất: ba mẹ chọn giữ hay tắt. Tiền trong các ngăn giữ nguyên, ba mẹ và con chọn tình huống mới (Tiền tiêu vặt hoặc Học xa nhà).
4. Không tự đổi gì khi chưa có lựa chọn của con.

Tuổi hiện lưu là một số (`age`), không có ngày sinh. Flow này cần thêm `birthday` (chỉ tháng và năm là đủ) vào `Child`.

## 6. Mô hình dữ liệu (đề xuất)

Thêm vào `frontend/src/lib/family.ts` (logic Nhà Mình hiện nằm ở frontend, backend lưu nguyên khối qua `family_group.py`):

```ts
export type Scenario = "lixi" | "study" | "allowance" | "kid";

export interface KidSettings {
  rewardKinds: ("money" | "star")[];
  weeklyCap: number;            // VND, trần thưởng tiền mỗi tuần
  starRate?: { stars: number; amount: number } | null;  // null: không cho đổi sao
  weeklyAllowance?: number | null;
}

export interface Chore {
  id: string;
  title: string;
  reward: { kind: "money"; amount: number } | { kind: "star"; stars: number };
  extra: boolean;               // việc thêm (mặc định thưởng tiền) hay việc thường ngày (mặc định sao)
  repeat: "once" | "daily" | { weekdays: number[] };  // 0 = thứ Hai
  due?: string;                 // chỉ với "once"
  paused?: boolean;
}

export type ChoreRunStatus = "todo" | "done_by_child" | "approved" | "redo" | "expired";
export interface ChoreRun {
  id: string;
  choreId: string;
  period: string;               // ngày (daily) hoặc thứ Hai của tuần
  status: ChoreRunStatus;
  doneAt?: string;
  decidedAt?: string;
  paidMoneyInId?: string;       // MoneyIn đã ghi khi thưởng tiền
}

export interface KidGoal {
  id: string;
  title: string;
  price: number;
  image: string;                // id ảnh trong bộ có sẵn
  status: "proposed" | "active" | "reached" | "bought" | "dropped";
  approvedAt?: string;          // ba mẹ đồng ý lúc tạo = cho phép con tự mua khi đủ
  rewardShare: number;          // % tiền thưởng tự vào ngăn Mục tiêu, mặc định 100
  boughtAt?: string;
  parentMatch?: { per: number; add: number } | null;  // con để `per`, ba mẹ góp `add`
}

export interface LixiYear {
  tet: string;                  // ngày Tết, ISO
  total: number;
  givers: number;
  split: [number, number, number];
}

// Child thêm:
//   kid?: KidSettings; chores?: Chore[]; choreRuns?: ChoreRun[]; stars?: number;
//   goals?: KidGoal[]; lixiYears?: LixiYear[]; birthday?: string /* YYYY-MM */;
```

Ngăn của tình huống `kid`: `spend` (Tiêu dần), `goal` (Mục tiêu, `locked`), `save` (Để dành, `locked`). Cần cập nhật `spendablePockets` và `mainPocket` cho tình huống mới.

## 7. Tiền và bảo toàn

| Hành động | Tiền của con | Tiền của ba mẹ | Tổng hai bên |
|---|---|---|---|
| Thưởng sao, đổi tỉ giá, đặt mục tiêu | Không đổi | Không đổi | Không đổi |
| Thưởng tiền, đổi sao lấy tiền, ba mẹ góp mục tiêu | +x vào Tiêu dần hoặc Mục tiêu | −x từ một Quỹ của ba mẹ | Không đổi |
| Con chuyển Tiêu dần → Mục tiêu | Chuyển nội bộ | Không đổi | Không đổi |
| Thưởng tiền chia vào Mục tiêu và Tiêu dần | +x, chia theo `rewardShare` | −x | Không đổi |
| Con tự mua món mục tiêu | Mục tiêu → Tiêu dần → chi ra | Không đổi | Giảm đúng giá món |
| Con bỏ mục tiêu | Mục tiêu → Tiêu dần | Không đổi | Không đổi |
| Chia lì xì năm thứ hai | Cộng vào ngăn đã có | Không đổi | Không đổi (tiền lì xì đã vào từ trước) |

Thứ tự khi thưởng tiền: trừ Quỹ ba mẹ trước, chỉ cộng cho con khi backend báo đã trừ. Không có đường nào cộng cho con mà không trừ ai.

**Phụ thuộc:**
- Backend hiện không kiểm số tiền trong khối Nhà Mình (`family_group.py`: "Backend không đọc số tiền, chỉ chống ghi đè").
- Thưởng tiền làm tăng số lần tiền đi từ ba mẹ sang con. Vì vậy nên làm cùng lúc, hoặc trước đó, việc backend kiểm tra tối thiểu: tổng tiền của con chỉ tăng bằng các khoản `MoneyIn` có giao dịch trừ tương ứng ở phía ba mẹ.

## 8. Test cần có

**Logic, ở `frontend/tests/lib/family.test.ts`:**

- Tạo con dưới 15: tình huống `kid`, ba ngăn, số dư 0, ví `sub`.
- Nhiệm vụ:
  - chuyển trạng thái đúng vòng đời;
  - "Làm lại" quay về `todo`;
  - không có đường từ `todo` sang `approved`;
  - quá 48 giờ không tự duyệt.
- Lặp lại: đầu ngày hoặc đầu tuần tạo một lần làm mới; lần cũ `todo` chuyển `expired`; không tạo trùng khi `catchUpTo` chạy nhiều ngày.
- Trần tuần:
  - thưởng vượt trần bị chặn;
  - sang thứ Hai thì trần đặt lại;
  - thưởng sao không tính vào trần.
- Bảo toàn tiền:
  - thưởng tiền làm tổng của con tăng đúng x;
  - đổi sao lấy tiền làm sao giảm đúng số sao và tiền tăng đúng tỉ giá;
  - chuyển sang Mục tiêu giữ nguyên tổng;
  - mua món làm tổng giảm đúng giá.
- Lì xì năm thứ hai: các ngăn `lx-*` cộng thêm, không mất số dư cũ; `lixiYears` có hai dòng.
- Không có hàm nào trừ tiền của con khi nhiệm vụ hết hạn.
- Mục tiêu:
  - chưa được ba mẹ đồng ý thì không mua được;
  - đã đồng ý và đủ tiền thì con mua không cần duyệt;
  - giá thực tế chênh quá 20% thì phải xin;
  - bỏ mục tiêu thì tiền về Tiêu dần, tổng giữ nguyên;
  - thưởng tiền chia đúng `rewardShare` và tổng hai ngăn bằng đúng x.

**Nối tiền thật (component hoặc `familyMoney`):**

- `payChild` lỗi thì con không được cộng tiền và nhiệm vụ vẫn ở `done_by_child`.
- Bấm "Giỏi lắm" hai lần chỉ trừ một lần.

**Giao diện:**
- Màn con có đúng một nút chính màu hồng.
- Không emoji.
- Thông báo tối gom nhiều nhiệm vụ thành một.

## 9. Câu chữ mẫu

| Chỗ | Câu |
|---|---|
| Con báo xong | "Con làm xong rồi" |
| Ba mẹ duyệt | "Giỏi lắm" / "Làm lại chút nha" |
| Con nhận thưởng | "Ba mẹ thưởng con 5.000đ vì đã rửa chén." |
| Vượt trần tuần | "Tuần này đã thưởng đủ mức bạn đặt. Thưởng sao thay nhé?" |
| Thông báo tối | "Bin làm xong 3 việc hôm nay, bạn xem nhé." |
| Tiến độ mục tiêu | "Còn 85.000đ nữa là đủ mua bộ lego." |
| Ba mẹ nhận mục tiêu mới | "Bin muốn để dành mua bộ lego 250.000đ. Bạn đồng ý không?" |
| Đạt mục tiêu | "Đủ rồi! Con mua luôn nhé?" |
| Sau khi mua | "Con đã tự mua được bộ lego sau 34 ngày để dành." |
| Sổ lì xì | "Tết 2027: con nhận 2.400.000đ từ 9 người." |

## 10. Đo lường

Gắn vào tracking hiện có (`docs/tracking-plan.md`), không gửi tên nhiệm vụ hay tên con:

| Sự kiện | Dùng để biết |
|---|---|
| `kid_chore_created` (lặp lại, loại thưởng) | Ba mẹ thích thưởng tiền hay sao |
| `kid_chore_done`, `kid_chore_decided` (approved / redo, số giờ chờ) | Ba mẹ có xem đều không |
| `kid_goal_created`, `kid_goal_approved`, `kid_goal_reached`, `kid_goal_bought`, `kid_goal_dropped` (số ngày, giá) | Con có đi tới mục tiêu và tự mua không; bỏ giữa chừng ở mức giá nào |
| `kid_lixi_year_viewed` | Sổ lì xì có được mở không |
| Ba mẹ mở Nhà Mình mỗi tuần (có / không có con nhỏ) | Giá trị giữ chân ba mẹ |

## 11. Câu hỏi mở

1. **Thưởng tiền cho việc nhà:** phụ huynh Việt có chấp nhận không, hay chỉ muốn thưởng sao, thưởng theo kết quả học? Nghiên cứu nước ngoài chưa ngã ngũ (mục 13). Cần hỏi trong bộ 17 câu phỏng vấn phụ huynh. Chưa phỏng vấn phụ huynh nào.
2. **Con có cần máy riêng không?** Hiện con vào bằng tài khoản riêng và mã mời. Với con 7–10 tuổi, có thể cần chế độ "dùng chung máy ba mẹ".
3. **Số tiền từng người gửi lì xì:** mặc định ẩn hay hiện?
4. **Hai ba mẹ cùng quản lý:** ai được duyệt nhiệm vụ? Đề xuất: cả hai, ai bấm trước tính người đó; trần tuần tính chung.

## 12. Thứ tự làm đề xuất

1. Sửa lì xì năm thứ hai (`confirmLixiSplit` cộng dồn, thêm `lixiYears`) và test. Đây là lỗi bảo toàn tiền tiềm ẩn, làm được ngay.
2. Tình huống `kid` với ba ngăn, mục tiêu (con đặt, ba mẹ đồng ý, con tự chuyển tiền vào, con tự mua) và nhiệm vụ thưởng sao. Chưa có tiền từ ba mẹ đi sang, rủi ro thấp, và đã đủ chạy trọn vòng tiết kiệm.
3. Thưởng tiền (tự vào Mục tiêu), trần tuần, đổi sao và ba mẹ góp thêm, sau khi backend kiểm tra tối thiểu (mục 7).
4. Sổ lì xì theo năm (màn xem).
5. Chuyển flow khi tròn 15 (cần `birthday`).

## 13. Bằng chứng bên ngoài

Tra cứu ngày 12/12/2026. Phần lớn là nghiên cứu ở nước khác; chưa có dữ liệu cho phụ huynh Việt Nam.

| Nguồn | Phát hiện | Ý nghĩa cho flow |
|---|---|---|
| Bucciol & Veronesi (2014), *Journal of Economic Psychology* 45, dữ liệu DNB Household Survey (Hà Lan) | Người được ba mẹ dạy để dành từ nhỏ có khả năng tiết kiệm khi trưởng thành cao hơn khoảng 16%, số tiền để dành nhiều hơn khoảng 30%. Hiệu quả nhất là **kết hợp** tiền tiêu vặt, giám sát cách dùng và lời khuyên về để dành; **chỉ cho tiền tiêu vặt thì không có tác dụng** | App phải làm phần "giám sát và hướng dẫn" (mục tiêu, tiến độ, ba mẹ đồng ý), không chỉ là kênh chuyển tiền |
| Whitebread & Bingham (2013), Đại học Cambridge, cho Money Advice Service (Anh) | Thói quen tiền bạc cốt lõi hình thành khoảng từ 3 đến 7 tuổi; ba mẹ là ảnh hưởng chính. Con số "7 tuổi" chủ yếu đến từ báo chí, chưa đọc bản gốc | Ủng hộ bắt đầu sớm, trước 15 tuổi khá lâu |
| The Conversation (2023), tổng hợp nghiên cứu | Một nghiên cứu quan sát ở Mỹ: trẻ được trả tiền làm việc nhà **không làm nhiều việc hơn** trẻ không được trả; tác giả ghi chưa đủ nghiên cứu để kết luận chắc | Không đặt cược flow vào "trả tiền thì con chăm hơn" |
| UNSW (2026), bài phân tích kinh tế học hành vi | Trả tiền cho việc nhà thường ngày không cần thiết và có thể có tác dụng phụ; nên tách tiền tiêu vặt (để học quản lý tiền) khỏi việc nhà | Lý do mặc định: việc thường ngày thưởng sao, việc thêm mới thưởng tiền |
| Lewis Mandell (Đại học Washington), qua báo chí | Tiền tiêu vặt **vô điều kiện** gần như không cải thiện kiến thức tài chính của học sinh; ông đề xuất gắn tiền với việc làm. Ngược với quan điểm UNSW ở trên | Giới chuyên môn chưa thống nhất; cho ba mẹ chọn |

**Kết luận cho thiết kế:**
- Trả tiền cho việc nhà **không** phải phần có bằng chứng mạnh.
- Phần có bằng chứng mạnh hơn là để dành có hướng dẫn và có người lớn đồng hành, nên mục tiêu là trung tâm.
- Thưởng tiền là tùy chọn, mặc định chỉ cho việc thêm.

**Nguồn:**
- [Bucciol & Veronesi 2014 (RePEc)](https://ideas.repec.org/a/eee/joepsy/v45y2014icp1-17.html); [bản working paper (Netspar)](https://netspar.nl/assets/uploads/051_Bucciol.pdf)
- [MaPS: children and young people](https://maps.org.uk/en/publications/evidence-hub/topic-overviews/children-and-young-people); [yourmoney.com: adult money habits are set by the age of seven](https://www.yourmoney.com/investing/adult-money-habits-are-set-by-the-age-of-seven)
- [The Conversation: Should we give our children an allowance?](https://theconversation.com/should-we-give-our-children-an-allowance-211984)
- [UNSW: Chores or no chores?](https://www.unsw.edu.au/newsroom/news/2026/08/chores-or-no-chores-economic-psychology-of-giving-kids-pocket-money)
- [Las Vegas Review-Journal (Mandell)](https://www.reviewjournal.com/?p=288643)
- Mốc tuổi: [Thông tư 17/2024/TT-NHNN (bản tiếng Anh, LuatVietnam)](https://english.luatvietnam.vn/tai-chinh/circular-17-2024-tt-nhnn-opening-and-use-of-payment-accounts-at-payment-service-providers-358811-d1.html); [Thông tư 25/2025/TT-NHNN sửa đổi](https://luatvietnam.vn/linh-vuc-khac/diem-moi-ve-thong-tu-25-2025-tt-nhnn-ve-tai-khoan-thanh-toan-883-103982-article.html)
