---
inclusion: always
---

# Sản phẩm: Momchi — "Chi tiêu thông minh như mẹ"

Chi tiết UI/UX, màu sắc, luồng, câu chữ: **#[[file:design.md]]** (nguồn sự thật cho mọi thứ người dùng nhìn thấy).

> **Momchi là tên dự án nội bộ của đội, chưa có trên Internet.** Mọi câu hỏi về Momchi, Quỹ Autopilot, persona,
> quy tắc Quỹ… phải trả lời từ các file trong repo (steering, design.md, docs/, code), **không dùng web search**.
> Chỉ tìm web khi cần tài liệu thư viện/AWS hoặc khi người dùng yêu cầu rõ.

## Một câu
Momchi là **trợ lý AI chạy trên Quỹ MoMo có sẵn**. Momchi đọc lịch sử thanh toán, đề xuất chia tiền vào các Quỹ,
gắn cho mỗi Quỹ một **quy tắc** dễ hiểu, **trừ đúng Quỹ** khi người dùng thanh toán, và **đỡ người dùng khi cần tiền gấp**.
*Bạn đặt luật chơi, Momchi giữ luật giúp bạn.*

- Mỗi "Quỹ" trong Momchi là **một Quỹ MoMo thật**. Dùng chữ "Quỹ", không dùng "Hũ".
- Khác Moni (trợ thủ chi tiêu sẵn có của MoMo): Moni nhìn lại tiền *đã* đi đâu. Momchi lo trước tiền *sẽ* đi đâu
  và hiểu **thời điểm** của từng khoản tiền.

## Bối cảnh (case Quỹ MoMo, 9/2026)
- Quỹ ban đầu dùng cho tiền nhóm, nhưng ~1/4 chủ Quỹ dùng một mình có ≥2 Quỹ/tháng. Cặp phổ biến: Quỹ chi tiêu + Quỹ mục tiêu.
- Persona B (sinh viên, 6 Quỹ):
  - mỗi sáng rút 280k về ví, cuối ngày chuyển phần dư sang Quỹ sinh lời;
  - theo dõi khoản phải thu bằng Apple Notes;
  - **cố ý làm tay** (tự trả Netflix, giữ học phí ở ngân hàng) để giữ quyền kiểm soát.
- Insight: **mỗi ngăn tiền đi cùng một quy tắc**: lúc nào được chi, chi bao nhiêu, phần dư đi đâu.

## Tính năng Momchi bổ sung (phân biệt với capability Quỹ có sẵn, xem design.md §2)
1. **Momchi hiểu bạn**: thu nhập đều/biến động, khoản định kỳ, chi theo danh mục, **khoản chi bất thường**.
2. **Kế hoạch Quỹ**: 3–6 Quỹ + quy tắc + "vì sao" (trích số liệu của chính người dùng). Luôn có **Quỹ Dự phòng**.
3. **Quy tắc Quỹ** (8 loại): `on_income_split`, `daily_allowance` (tùy chọn, phong cách B), `sweep_leftover`,
   `bill_reserve`, `goal_contribution`, `restock_reserve`, `wallet_float` (ví đệm), `repay_first`. Hiển thị bằng câu dễ hiểu, sửa được.
   Cất tiền thừa (`sweep_leftover`) mặc định **cuối tháng**, không quét ví mỗi tối (hôm chi nhiều hôm chi ít); người dùng đổi được sang tuần/ngày.
   **Không mặc định chia đều theo ngày**: nhu cầu tính theo **nhịp chi thật** của từng danh mục (VD người nấu ăn
   đi siêu thị mỗi chủ nhật ~600k, trong tuần chi rất ít).
4. **Mô phỏng**: "nếu áp dụng từ tháng trước".
5. **Trừ đúng Quỹ (payment routing)**:
   - GrabFood → Quỹ Ăn uống, GrabBike → Quỹ Di chuyển.
   - Kênh có màn xác nhận: **trả thẳng từ Quỹ**.
   - Ví liên kết (Grab, Shopee tự trừ ví): tiền đã chia hết vào Quỹ nên giữ một **ví đệm** nhỏ (~1–2 ngày chi).
     Ví bị trừ thì Momchi **nạp lại từ đúng Quỹ**. Đơn lớn hơn ví đệm thì **nạp tức thì trước khi trừ** (tính năng
     **đề xuất MoMo bổ sung**, MVP mô phỏng).
   - Mơ hồ → hỏi 1 lần, nhớ mãi. Quỹ không đủ → ví đệm chịu phần thiếu, không bao giờ lấy từ Quỹ Nhà/Mục tiêu/Dự phòng;
     cả Quỹ và ví đều không đủ → gợi ý "Cần tiền gấp".
6. **Mua theo chu kỳ (đồ dùng cá nhân)**: học chu kỳ mua ở từng cửa hàng (VD Watsons ~31 ngày/lần ~513k),
   để dành dần vào Quỹ Đồ dùng cá nhân, nhắc trước 5 ngày kèm ngày sale gần nhất (lịch tham khảo).
   Chỉ nhắc mua đúng thứ sắp hết trong khoản đã để dành, không dụ mua thêm. Dữ liệu chỉ có cửa hàng + số tiền,
   không có từng món.
7. **Cần tiền gấp, ứng cứu 2 lớp**:
   - Lớp 1 *ứng nội bộ*: lấy từ Quỹ lâu nữa mới cần, kể cả Quỹ Nhà nếu tiền **chắc chắn** về trước hạn
     trừ 2 ngày; tự hoàn trả. Gom **đúng số người dùng cần**; tiền ăn tới lần có tiền kế tiếp có thể hụt thì
     chỉ báo trước, không gom thêm.
   - Lớp 2 *gom từ bên ngoài* (mở ở D-3 nếu chưa hoàn đủ): giảm số tiền cần chi, tằn tiện tạm thời, dừng gói
     đăng ký, nhắc bạn bè trả nợ, **Quỹ nhóm tạm** nhờ gia đình. Vay chỉ là phương án cuối, không chủ động mời.
   - Phân biệt "cần" (hỏng máy) và "muốn" (du lịch tùy hứng). Không dùng Dự phòng cho "muốn".
8. **Chat "Hỏi Momchi"**: chỉnh kế hoạch bằng tiếng Việt; mọi thay đổi thành **Lời dặn** (Proposal) chờ duyệt.
9. **Quyền của Momchi**:
   - 3 mức tự động theo từng loại việc: chỉ gợi ý / hỏi trước (**mặc định**) / tự làm + báo sau.
   - Quỹ khóa, hạn mức mỗi lần tự động, Tạm dừng, nhật ký + hoàn tác 24h.

## Nguyên tắc sản phẩm (bắt buộc)
- **Người dùng luôn là chủ.** Momchi viết nháp quy tắc, người dùng ký duyệt. Momchi **không bao giờ tự làm**:
  chi tiền ra ngoài các Quỹ của người dùng, ứng từ Quỹ Nhà & Hóa đơn, tạo/đóng Quỹ, gửi tin cho người khác, vay.
- **Giải thích được**: mỗi đề xuất có 3 phần: làm gì · vì sao (kèm số liệu) · nếu không làm thì sao.
- **Không bịa số**: số liệu do code tính; AI chỉ diễn giải, hỏi lại, soạn câu chữ.
- **Giọng "mẹ tâm lý"**: ấm, ngắn, đồng cảm, không cằn nhằn, không phán xét; xưng "Momchi", gọi "bạn".
- UI luôn ghi: "Bản mô phỏng — không phải sản phẩm chính thức của MoMo". Không có tiền thật.

## Người dùng & persona demo
Người trẻ 18–30 tuổi dùng hoặc sẵn sàng dùng nhiều Quỹ cho việc riêng. Persona (dữ liệu synthetic):
- `sinhvien`: thu nhập biến động, không có tiền để dành; sự cố mẫu: vỡ màn hình điện thoại 1,5tr.
- `vanphong`: lương cố định, gần hết lương mỗi tháng; tình huống "muốn": đi Đà Lạt 4tr.
- `freelancer`: thu nhập dồn cục; sự cố mẫu: hỏng laptop 3,5tr.

## Yêu cầu bài nộp
- Sản phẩm: **Trợ lý AI** (trợ lý tài chính). Người chấm dùng online, không cần máy local; AI là thành phần cốt lõi.
- Nộp: PDF hướng dẫn ≤1 trang A4 (link + tài khoản), zip mã nguồn + README, slide ≤10 trang.
