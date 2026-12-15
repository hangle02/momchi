# Script thuyết trình: Hướng giải pháp và MVP

Người nói: phần Hướng giải pháp (trang 16–22) và MVP (trang 28–39) của deck `Momchi-proposal-EN-full.pptx`.

Cách đọc script:
- Chữ trong ngoặc vuông là từ khóa có hai cách nói, ví dụ `[Quỹ / Fund]`. Bạn chọn một cách, nên giữ cùng một cách cho cả bài.
- `(Bấm)` là lúc chuyển trang.
- Dòng bắt đầu bằng `Cắt được:` là đoạn có thể bỏ nếu thiếu giờ.
- Thời lượng ước tính: Hướng giải pháp khoảng 6 phút, MVP khoảng 8 phút.

---

## PHẦN 1. HƯỚNG GIẢI PHÁP (khoảng 6 phút)

### Trang 16 · Solution Concept: Four Layers (khoảng 60 giây)

Vậy Momchi giải bài toán này thế nào?

Momchi không phải một app mới. Momchi là một [trợ lý giữ quy tắc / rule-keeping assistant] chạy trên chính [Quỹ / Fund] mà MoMo đang có. Bên trong có bốn lớp.

- Lớp một, [Phân tích / Analysis]: đọc 6 tháng lịch sử thanh toán để biết lương về ngày nào, hóa đơn cố định là gì, bao lâu thì mua lại đồ dùng. Người mới chưa có lịch sử thì Momchi bắt đầu từ số liệu của người cùng nhóm, rồi học dần từ chi tiêu thật.
- Lớp hai, [Lập kế hoạch / Planning]: AI đề xuất các Quỹ và [quy tắc / rule] bằng lời dễ hiểu. Người dùng duyệt một chạm hoặc sửa từng thẻ.
- Lớp ba, [Quy tắc / Rules]: phần chạy hằng ngày. Chia tiền khi lương về, [trừ đúng Quỹ / right-Fund routing] khi thanh toán, cất tiền thừa, gom tiền khi thiếu.
- Lớp bốn, [Trò chuyện / Conversation]: hỏi bằng tiếng Việt, Momchi trả lời từ chính số liệu của bạn.

Điểm quan trọng nhất nằm ở dòng cuối: **AI đọc, soạn và giải thích. Code tính toán, kiểm tra và di chuyển tiền. Người dùng là người duyệt.** AI không bao giờ tự chạm vào tiền.

(Bấm)

### Trang 17 · How It Works: Four Moments (khoảng 60 giây)

Cụ thể hơn, đây là một tháng tiền với Momchi, qua bốn khoảnh khắc.

- **Ngày 5, lương về 15 triệu.** Trước đây phải tự chuyển vào từng Quỹ. Giờ tiền tự chia theo quy tắc của bạn.
- **Mỗi lần thanh toán,** ví dụ GrabFood 85 nghìn. Trước đây trả bằng ví rồi tính sau. Giờ Quỹ Ăn uống bị trừ ngay lúc thanh toán.
- **Ngày 18, điện thoại vỡ màn hình, cần 1,5 triệu.** Trước đây phải lấy tiền nhà hoặc đi vay. Giờ chỉ một chạm là gom từ các Quỹ còn dư. [Quỹ Nhà / Housing & Bills Fund] được động tới sau cùng, và [tự hoàn lại / auto-repaid] khi có tiền về.
- **Cuối tháng,** tiền thừa nằm rải rác trong ví. Giờ Momchi [cất tiền thừa / leftover sweep] vào [Quỹ Dự phòng / Buffer Fund], vẫn giữ một khoản [ví đệm / wallet float] để thanh toán.

Một câu để nhớ: **quy tắc vẫn là của bạn, chỉ có phần làm tay là biến mất.** Và tổng tiền luôn được bảo toàn, không thừa không thiếu một đồng.

(Bấm)

### Trang 18 · Feature Set by Phase (khoảng 50 giây)

Từ bốn khoảnh khắc đó, nhóm ra được bộ tính năng này, xếp theo [nhu cầu người dùng / user need].

Phần lớn đã nằm trong [MVP / bản thử nghiệm]: không phải nhập tay, không phải chuyển tay, có [Cần tiền gấp / Urgent Money] là [tính năng chủ lực / hero feature], và một lớp an toàn: [hỏi trước / Ask-first], duyệt việc, [hoàn tác / undo] trong 24 giờ, tạm dừng Momchi bất cứ lúc nào.

Phase 1 cần MoMo tích hợp: hỏi thói quen chia tiền hiện tại, nhắc nhẹ lúc thanh toán, và lãi thật trên Quỹ. Phase 2, sau khi thí điểm đạt, mới mở rộng sang tiền nhóm và gia đình với Nhà Mình.

Cắt được: đọc ví dụ câu nhắc "Quỹ Ăn uống còn 200 nghìn cho 4 ngày, vẫn trả từ đây chứ?".

(Bấm)

### Trang 19 · Control Architecture (khoảng 40 giây)

Vì Momchi động vào tiền thật, câu hỏi đầu tiên luôn là: ai được làm gì?

- AI chỉ đọc, soạn và giải thích. [AI không bao giờ di chuyển tiền / AI never moves money].
- Code tính mọi con số, kiểm tra kế hoạch của AI, và thực hiện. Nếu AI không chạy, code vẫn chạy.
- Bạn duyệt, sửa hoặc bỏ qua, chọn Momchi được tự làm những gì, và hoàn tác trong 24 giờ.

Thứ tự luôn là: **AI đề xuất, code kiểm tra, bạn duyệt, code thực hiện.** Người dùng luôn là chủ.

(Bấm)

### Trang 20 · Directions We Considered (khoảng 60 giây)

Trước khi chọn hướng này, nhóm đã cân nhắc năm hướng khác.

- **A, biến Quỹ thành công cụ ghi chép, ngân sách:** quen thuộc, nhưng trùng với Quản lý chi tiêu và Moni, chỉ nhìn lại quá khứ. Và 8 trên 13 người được phỏng vấn đã bỏ việc ghi chép tay.
- **B, tự chia lương theo phần trăm cố định** như Timo: dễ hiểu, nhưng vỡ khi có việc gấp, và người thu nhập không đều thì không có lương cố định để chia.
- **C, số hóa thói quen chia tiền theo ngày của user B trong case:** đúng case, nhưng người hay đi chợ theo đợt sẽ bị báo động giả.
- **D, làm app riêng ngoài MoMo:** tự do thiết kế, nhưng không giữ tiền thật, nên không thể trừ đúng Quỹ lúc thanh toán.
- **E, chỉ cải thiện Quỹ nhóm:** đúng gốc của Quỹ, nhưng bỏ lỡ tín hiệu chính của case: số người một mình có từ 2 Quỹ trở lên tăng từ 19,6% lên 26,2%.

Hướng được chọn là **trợ lý giữ quy tắc trên Quỹ có sẵn**: giữ giới hạn mà không cần ghi chép, hành động ngay lúc thanh toán, chỉ dùng dữ liệu MoMo. Cái giá phải trả là phải [lấy được niềm tin / earn trust] khi một trợ lý chạm vào tiền thật. Đó là phần tiếp theo.

Cắt được: chỉ nói A, B và hướng được chọn; C, D, E để giám khảo tự đọc.

(Bấm)

### Trang 21 · Key Trade-Offs We Accept (khoảng 60 giây)

Chọn hướng nào cũng có [đánh đổi / trade-off]. Đây là sáu đánh đổi chính nhóm chấp nhận.

- **[Tự động / Automation] và [quyền kiểm soát / control]:** mặc định là hỏi trước. Người dùng phải bấm duyệt nhiều hơn, nhưng Momchi chỉ xin thêm quyền sau khi bạn đã duyệt nhiều lần.
- **AI linh hoạt và con số chính xác:** code tính và kiểm tra mọi con số. Kế hoạch bớt sáng tạo, nhưng luôn đúng và luôn có [code dự phòng / code fallback].
- **Nhiều Quỹ và sự phiền:** mặc định ít Quỹ, Momchi lo việc trừ và gom.
- **Phạm vi gom tiền:** chỉ trong MoMo, chưa đụng tiền ngân hàng, đổi lại không phụ thuộc API bên ngoài.
- **Khi thiếu tiền:** Quỹ của mình trước, rồi tới gia đình, vay là bước cuối cùng. Momchi không bao giờ gợi ý vay.
- **Cảnh báo hay chặn chuyển tiền:** chỉ cảnh báo. Riêng [Khóa tiết kiệm / Savings Lock] có 24 giờ chờ khi rút sớm, đủ thời gian gọi người nhà kiểm tra.

(Bấm)

### Trang 22 · Core Assumptions We Must Prove (khoảng 50 giây)

Cuối cùng, hướng này đứng trên bốn [giả định / assumption] rủi ro nhất. Mỗi giả định gắn với một [giả thuyết / hypothesis] có ngưỡng đo cụ thể.

- **G1:** người dùng tin kế hoạch dựng từ lịch sử của họ. Sai thì sản phẩm không bao giờ được bật. Đo bằng H1: ít nhất 60% duyệt mà sửa tối đa một thẻ.
- **G2:** người dùng muốn tự trừ đúng Quỹ. Sai thì mất tính năng chủ lực. Đo bằng H2: ít nhất 70% bật.
- **G3:** giao việc cho Momchi không làm mất cảm giác làm chủ. Đo bằng H4: điểm "tôi kiểm soát tiền của mình" sau không thấp hơn trước.
- **G4:** người dùng hiểu và tin việc gom một chạm, kể cả ứng tạm tiền nhà. Đo bằng H3.

Các ngưỡng này được chốt từ ngày 29/11, trước khi có bất kỳ số liệu nào. Phần MVP và Validation sẽ cho thấy nhóm đã kiểm chứng chúng thế nào.

(Chuyển sang phần MoMo Value, hoặc nhường lời cho bạn trình bày phần tiếp theo)

---

## PHẦN 2. MVP (khoảng 8 phút)

### Trang 28 · MVP at a Glance (khoảng 45 giây)

Giờ mình đi vào [bản thử nghiệm / MVP].

Nhìn từ dưới lên có ba tầng:
- Tầng dưới là **Quỹ MoMo đã có sẵn**: số dư, mục tiêu, lãi, thanh toán bằng Quỹ, Quỹ nhóm.
- Tầng giữa là **bộ máy Momchi** nhóm đã xây: kế hoạch AI có code kiểm tra, 8 loại quy tắc tự chạy, trừ đúng Quỹ lúc thanh toán, và Cần tiền gấp.
- Trên cùng là **lớp an toàn**: hỏi trước, hoàn tác 24 giờ, kiểm tra trước khi chuyển tiền, câu trả lời về lừa đảo do code soạn sẵn.

Thông điệp chính: **MoMo không cần làm sản phẩm tài chính mới.** Momchi nằm trên những Quỹ đã có và chỉ chuyển tiền giữa các Quỹ của chính người dùng.

Ô bên phải nói rõ trong demo cái gì chạy thật: kế hoạch, quy tắc, chat và Cần tiền gấp. Phần nối với MoMo, nạp tức thì và lịch sử thanh toán đang mô phỏng. Bước xin đồng ý đọc lịch sử và Nhà Mình trên Quỹ thật thì chưa làm.

(Bấm)

### Trang 29 · What the MVP Tests First (khoảng 50 giây)

MVP không làm tất cả, mà làm những gì cần để kiểm chứng giả thuyết.

[Ưu tiên P0 / P0 priority] gồm ba phần lõi: kế hoạch Quỹ, trừ đúng Quỹ, và Cần tiền gấp, cộng thêm lớp an toàn. Mỗi phần gắn với một giả thuyết: kế hoạch đo H1, trừ đúng Quỹ đo H2, Cần tiền gấp đo H3, lớp an toàn đo H4 và H6. P1 là chat và lịch tiền. Nhà Mình để ở P2, vì mẫu phụ huynh mới có 13 người.

Trải nghiệm được chọn là **một tháng tiền**, gồm bốn nhiệm vụ: lập kế hoạch, thanh toán, cần tiền gấp, và chuyển tiền cho người lạ. Ba hồ sơ demo đại diện ba nhịp thu nhập: Bình là sinh viên nhận tiền mẹ, An đi làm văn phòng có lương đều, Chi làm tự do với thu nhập thất thường.

(Bấm)

### Trang 30 · Why These Features First: RICE (khoảng 30 giây)

Thứ tự ưu tiên này không chọn theo cảm tính. Nhóm chấm RICE: Reach × Impact × Confidence ÷ Effort, với Reach là số người trong nhóm thí điểm khoảng 103 nghìn người mỗi quý.

[Cần tiền gấp / Urgent Money] đứng đầu (85 điểm), vì có tín hiệu hành vi thật: 12/14 người mở là gom tiền. Lớp an toàn đứng thứ hai (82). Trừ đúng Quỹ và kế hoạch Quỹ chỉ được Confidence 50%, vì H2 chưa đo được và H1 mới đạt trên mẫu nhỏ. Kế hoạch điểm thấp hơn nhưng vẫn là P0, vì trừ đúng Quỹ và gom tiền đều cần có kế hoạch trước. Chat, lịch tiền là P1; Nhà Mình là P2.

Cắt được: cả trang này nếu thiếu giờ; giữ để trả lời nếu hội đồng hỏi "vì sao ưu tiên như vậy".

(Bấm)

### Trang 31 · Payday: Plan Once, Kept All Month (khoảng 45 giây)

Khoảnh khắc thứ nhất: [ngày lương / payday].

An có lương về ngày 5, có sáu Quỹ nhưng chưa có kế hoạch nào. An mở Momchi: Momchi đã đọc xong 6 tháng chi tiêu. An xem sáu Quỹ, mỗi Quỹ chỉ một dòng quy tắc, rồi bấm "Dùng kế hoạch này".

Kết quả: An được giữ đủ tiền tới kỳ lương sau, 8,2 triệu tiền nhà và hóa đơn được để riêng trước. Không phải gõ, không phải bảng tính.

Màn này kiểm chứng H1, [niềm tin vào kế hoạch / plan trust], và H4, [cảm giác làm chủ / feeling of control].

(Bấm)

### Trang 32 · Checkout: The Right Fund Pays (khoảng 40 giây)

Khoảnh khắc thứ hai: [lúc thanh toán / checkout].

An ăn trưa GrabFood, mua đồ GrabMart, thanh toán MoMo như mọi ngày. GrabFood 85 nghìn thì Quỹ Ăn uống tự bị trừ. Ví được nạp từ Quỹ trước khi trừ, nên không bao giờ thiếu.

Cửa hàng chưa rõ thuộc Quỹ nào, như GrabMart, thì Momchi hỏi một lần, An chọn và tích "lần sau cũng vậy". Từ đó Momchi tự nhớ.

Đây là H2, và cũng là [chỉ số North Star / North Star metric] của sản phẩm. Phần nạp tức thì từ Quỹ đang mô phỏng: đây là một trong ba điều nhóm cần MoMo hỗ trợ.

(Bấm)

### Trang 33 · Running Short: Rescue in One Tap (khoảng 75 giây) · trang quan trọng nhất

Và đây là khoảnh khắc nhóm coi là quan trọng nhất: [Cần tiền gấp / Urgent Money], hay [gom tiền một chạm / One-Tap Smart Pooling].

Bình là sinh viên, làm vỡ màn hình điện thoại, sửa hết 1,5 triệu, trong khi còn 4 ngày nữa mẹ mới gửi tiền.

Bình chỉ cần nhập số tiền và lý do. Momchi gom đủ 1,5 triệu từ chính các Quỹ của Bình và hiện rõ từng Quỹ bị lấy bao nhiêu. Quỹ dư được lấy trước. Quỹ Nhà chỉ được [ứng tạm / advance] 419 nghìn khi Bình tự bấm, và được tự hoàn lại trước ngày 3/11. Tiền ăn có thể hụt 328 nghìn thì Momchi báo sớm, không lấy thêm.

Nếu vẫn chưa đủ, lớp hai là một [Quỹ nhóm tạm / temporary Group Fund] để gia đình góp, có nhắc chống lừa đảo. **Momchi không bao giờ gợi ý vay.**

Vì sao đây là tính năng chủ lực? Vì chính những người chia tiền ra nhiều Quỹ nhất lại khổ nhất khi có việc gấp: tiền bị chia nhỏ, phải tự gom tay. Và trong sáu sản phẩm nhóm so sánh, chưa sản phẩm nào gom một chạm được. Trong beta, 12 trên 14 người mở Cần tiền gấp đã bấm xác nhận gom tiền.

(Bấm)

### Trang 34 · Trust by Design (khoảng 40 giây)

Để người dùng dám giao tiền, niềm tin phải được [thiết kế sẵn / built in].

- Mặc định là hỏi trước. Momchi chỉ tự làm nhiều hơn khi bạn chọn.
- Mọi việc Momchi làm đều được ghi lại trong "Momchi đã làm gì", hoàn tác được trong 24 giờ.
- Momchi không bao giờ tự rút từ Quỹ Nhà, Quỹ Mục tiêu hay Quỹ Dự phòng.
- Tin nhắn lừa đảo hay hỏi vay được trả lời bằng câu soạn sẵn từ code, không qua AI.
- Chuyển tiền cho người lạ thì có thẻ [Kiểm trước, tin sau / Check first, trust later].

(Bấm)

### Trang 35 · Interactive Prototype Access (khoảng 30 giây)

Bản thử nghiệm đang chạy thật tại **momchi.everus.pro**, không cần cài đặt hay đăng nhập: màn đầu cho chọn một trong ba hồ sơ (Bình, An, Chi) rồi bấm Dùng thử. Ai muốn đăng nhập vẫn dùng được ba tài khoản demo: demo_an, demo_binh, demo_chi, mật khẩu momchi2026.

Nếu chỉ có một phút, mời anh chị chọn Bình, bấm Dùng thử với Bình rồi bấm Cần tiền gấp. Sau đó là xem và duyệt kế hoạch với An, thanh toán GrabFood, và thử chuyển 1,5 triệu cho người lạ.

Giới hạn của phiên bản: AI chạy trên máy chủ nhỏ tự host nên lập kế hoạch mất khoảng 30–50 giây (trung vị cuối beta 49 giây), và sổ tiền là mô phỏng, chưa nối với MoMo thật.

(Bấm)

### Trang 36 · User Stories & Priority Backlog (khoảng 40 giây)

Năm [câu chuyện người dùng / user story] cốt lõi đều đã làm xong trong MVP: kế hoạch từ lịch sử, xem kế hoạch sẽ chạy thế nào với tháng trước, trừ đúng Quỹ, gom tiền khi gấp, và tự chọn quyền cho Momchi.

[Việc tiếp theo / backlog] ưu tiên cao nhất:
- Vòng test có người dẫn với 5 tới 8 người đang có nhiều Quỹ.
- Cho người dùng thấy ngay kế hoạch dựng bằng code, để AI tinh chỉnh sau, không bắt chờ.
- Sửa cách đo H1, H2.
- Bước xin đồng ý đọc lịch sử, bắt buộc trước khi ra mắt.

(Bấm)

### Trang 37 · Roadmap & Dependencies (khoảng 45 giây)

[Lộ trình / roadmap] có bốn giai đoạn, và mỗi giai đoạn có một [cổng / gate] phải qua.

- **Phase 0, MVP:** đã xong.
- **Phase 1, thí điểm 3 tháng:** chạy trên Quỹ MoMo thật. Chỉ đi tiếp khi H1, H2, H4 đạt, và cần API Quỹ cùng dữ liệu cửa hàng từ MoMo.
- **Phase 2, quy tắc nhóm:** Nhà Mình trên Quỹ thật, Quỹ cặp đôi. Cổng là North Star và tỉ lệ quay lại sau 30 ngày.
- **Phase 3, nhóm mới:** người thu nhập theo ngày như tài xế, người bán nhỏ.

Thứ tự này có lý do: **phần cá nhân phải được tin trước**, vì Quỹ nhóm và nhóm người dùng mới đều dùng lại cùng bộ quy tắc và lớp quyền. Tiền của trẻ em chỉ làm sau khi người lớn đã kiểm chứng.

(Bấm)

### Trang 38 · Built-In Learning Loop (khoảng 50 giây)

MVP không đứng yên. Nhóm chạy nó như một [vòng lặp học / learning loop] bốn bước.

- [Phát hành / Ship]: bản chạy thật cho cả hồ sơ demo lẫn tài khoản thật.
- [Đo / Measure]: tracking sự kiện, khảo sát cuối trong app, nút góp ý chấm 1–5, nội dung chat.
- [Học / Learn]: mỗi tín hiệu được gắn với một giả thuyết. Ngưỡng đã chốt từ 29/11 và không sửa sau khi thấy số.
- [Sửa / Change]: mỗi thay đổi có commit, và được đo lại trên cùng chỉ số ở vòng sau.

Đã chạy hai vòng. Vòng một từ phỏng vấn: người dùng nói chia hũ "mệt", tính năng "nhiều quá", nên nhóm rút onboarding từ 68 nút xuống 12. Vòng hai từ beta: 66 trình duyệt, hơn 10.000 sự kiện, 7 góp ý, ra 6 bản sửa đã lên từ 12/12. Vòng ba sắp tới là test có người dẫn và chạy lại beta để so [phễu / funnel] trước và sau.

(Bấm)

### Trang 39 · Loop in Action: Before → After (khoảng 45 giây)

Đây là hai ví dụ cụ thể của vòng lặp đó.

Bên trái là màn **Tổng quan**. Bản cũ nhiều chữ, thông tin quan trọng bị chôn trong đoạn văn. Sau phỏng vấn, nhóm đổi thành mỗi màn chỉ trả lời một câu: "Mình ổn không?". Số chữ giảm từ 624 xuống 251, số nút từ 60 xuống 12.

Bên phải là màn **Cần tiền gấp**. Bản cũ là một đoạn văn dài kể gom từ Quỹ nào, bao nhiêu. Người dùng không đọc chữ dài, nên giờ mỗi Quỹ là một thanh: lấy bao nhiêu, còn bao nhiêu, ngày nào hoàn lại Quỹ Nhà. Nhìn là hiểu, không cần đọc.

Tóm lại phần MVP: **lõi đã chạy được, người dùng đã thử, và sản phẩm đang được sửa theo đúng những gì họ nói.** Tiếp theo là phần Validation, cho thấy kết quả kiểm chứng cụ thể.

(Bấm, chuyển sang Validation)

---

## Phụ lục: bảng từ khóa

Chọn một cột rồi giữ nguyên trong cả bài.

| Tiếng Việt | Tiếng Anh |
|---|---|
| Quỹ | Fund |
| Quy tắc | rule |
| Kế hoạch | plan |
| Cần tiền gấp | Urgent Money |
| Gom tiền một chạm | One-Tap Smart Pooling |
| Trừ đúng Quỹ | right-Fund routing |
| Ví đệm | wallet float |
| Cất tiền thừa | leftover sweep |
| Quỹ Dự phòng | Buffer Fund |
| Quỹ Nhà & Hóa đơn | Housing & Bills Fund |
| Ứng tạm / tự hoàn | advance / auto-repay |
| Quỹ nhóm tạm | temporary Group Fund |
| Khóa tiết kiệm | Savings Lock |
| Hỏi trước | Ask-first |
| Hoàn tác | undo |
| Code dự phòng | code fallback |
| Đánh đổi | trade-off |
| Giả định / giả thuyết | assumption / hypothesis |
| Tính năng chủ lực | hero feature |
| Vòng lặp học | learning loop |
| Phễu | funnel |
| Chỉ số North Star | North Star metric |
| Lộ trình / cổng | roadmap / gate |

## Câu hỏi giám khảo có thể hỏi

- **"AI có tự chuyển tiền không?"** Không. AI chỉ soạn đề xuất. Code kiểm tra rồi mới thực hiện, và chỉ sau khi người dùng duyệt hoặc đã cho phép trước. Mọi việc hoàn tác được trong 24 giờ.
- **"Ứng tạm tiền nhà có rủi ro không?"** Quỹ Nhà được lấy sau cùng, chỉ khi người dùng tự bấm, và được tự hoàn trước ngày đến hạn tiền nhà. Màn hình ghi rõ ngày hoàn để người dùng thấy trước khi bấm.
- **"Khác gì Moni?"** Moni trả lời "tiền đã đi đâu". Momchi trả lời "tiền nên đi đâu tiếp", và hành động trên tiền thật.
- **"Sao không cho gom từ ngân hàng?"** Để không phụ thuộc API bên ngoài. Thay vào đó, Momchi nhắc chuyển khoản chi tiêu vào MoMo ngay ngày lương về.
