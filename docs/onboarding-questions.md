# Đề xuất: hỏi người dùng mới vài câu trước kế hoạch đầu tiên

Trạng thái: đề xuất, chưa làm. Người viết: vai AI/Data. Ngày: 27/11/2026.

## Kết luận

Hỏi **3 câu bắt buộc + 1 câu tùy chọn**, chỉ khi lịch sử giao dịch không trả lời được.
Persona demo có đủ lịch sử, nên demo vẫn lập kế hoạch thẳng từ lịch sử; câu hỏi chỉ hiện với
người có dưới 2 tháng dữ liệu hoặc có khoản lớn trả ngoài MoMo.

Lý do: lịch sử MoMo không thấy tiền mặt, không thấy khoản trả ngoài app (tiền nhà đưa tận tay),
và không biết mục tiêu. Hỏi đúng 3 chỗ mù này đổi kế hoạch nhiều nhất, tốn ít thời gian nhất.

## Các câu hỏi và chỗ chúng đổi kế hoạch

| # | Câu hỏi (giọng Momchi) | Khi nào hỏi | Đổi gì trong kế hoạch |
| --- | --- | --- | --- |
| 1 | "Tiền về với bạn kiểu nào: lương cố định, theo dự án, hay theo tuần?" | Dưới 2 tháng thu nhập, hoặc analyzer không chắc `income_type` | `PlanContext.income_type` → quyết định có `fill_to` (bù trước tiền ăn + hóa đơn) hay chia % thẳng |
| 2 | "Có khoản cố định nào bạn trả ngoài MoMo không? VD tiền nhà đưa tay, học phí" | Luôn hỏi nếu không thấy khoản nhà/học phí định kỳ | Thêm vào `recurring` → Quỹ Nhà / hóa đơn đủ trước hạn |
| 3 | "Mỗi ngày bạn hay tiêu tiền mặt khoảng bao nhiêu?" | Ví chi ăn uống thấp bất thường so với persona cùng loại | Cộng vào `spend_avg` ăn uống/đi lại → mức sàn `fill_to` 14 ngày không bị thiếu |
| 4 (tùy chọn) | "Bạn đang để dành cho việc gì không?" | Luôn hiện, bỏ qua được | Thành `PlanRequest.goal` → Quỹ Mục tiêu (đã có sẵn) |

## Cách làm (khi được duyệt)

1. Backend: `POST /plan` nhận thêm `answers` (tùy chọn); code chuyển câu trả lời thành dữ liệu đầu
   vào của `PlanContext`, không đưa thẳng cho LLM. LLM vẫn chỉ giải thích; validator giữ nguyên.
2. Câu trả lời số tiền đi qua `parse_vnd` như chat; câu trả lời chữ chỉ chọn trong các lựa chọn có sẵn.
3. Frontend: 1 màn, tối đa 4 thẻ, nút chính màu hồng "Lập kế hoạch", nút phụ "Bỏ qua".
4. Test: mỗi câu trả lời đổi đúng một phần kế hoạch; bỏ qua hết thì kế hoạch y như hiện tại.

## Câu hỏi mở cho đội

- Có lưu câu trả lời để lần sau không hỏi lại không (cần chỗ lưu trong `UserState`)?
- FE có kịp thêm 1 màn trước ngày demo không, hay để sau demo?
