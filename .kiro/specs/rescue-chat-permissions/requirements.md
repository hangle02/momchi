# Requirements: rescue-chat-permissions (FE)

Bốn màn còn là Placeholder: `/rescue`, `/chat`, `/actions`, `/permissions` (design.md §7D, §7E, §7G,
§4) + nút "Tạm dừng Momchi" trên header. Chỉ sửa `frontend/`; backend đã chạy thật (spec rescue,
chat-agent, autonomy). Mọi số tiền do backend tính, FE không tự chuyển tiền.

## R1 · Cần tiền gấp (`/rescue`, §7D)
1. Form: số tiền (nhận "1,5tr", "500k", "1500000"), lý do, chọn "Cần" / "Muốn". Số tiền ≤ 0 hoặc
   thiếu lý do thì không gửi, báo nhẹ.
2. "Dùng tình huống mẫu": đọc `persona.rescue_scenario` (GET /personas), POST /clock sang
   `rescue_scenario.date`, điền sẵn form và kể câu chuyện. Persona không có tình huống mẫu thì ẩn nút.
3. Khi "hôm nay" khác ngày demo 2026-11-02: hiện dải "Đang ở ngày …" + nút "Về ngày demo 2/11"
   (đặt trong `DemoBar` của header nên hiện ở mọi màn, kể cả /rescue).
4. Sau khi POST /rescue: câu hỏi lại (nếu có), **1 câu kết luận** (`summary`) + nút chính
   "Gom & thanh toán" (Progressive Disclosure).
5. "Xem chi tiết": từng nguồn lớp 1 có thanh kéo (0 … `max_amount` của backend, không quá số dư
   Quỹ/ví; Quỹ khóa không kéo được; khoản "muốn" không dùng Quỹ Dự phòng / Quỹ Nhà), tổng đã gom và phần còn thiếu tính lại ngay; lịch
   hoàn trả (Quỹ, số tiền, hạn, còn N ngày); điểm kiểm tra D-3 (`checkpoint`); rủi ro (`risks`).
6. Lớp 2 (`layer == 2` hoặc còn thiếu): liệt kê các cách gom thêm; nguồn có `message` hiện tin soạn
   sẵn + nút "Sao chép" (Momchi không gửi thay). Vay / trả sau (`credit`) chỉ hiện khi backend trả,
   kèm chú thích là phương án cuối.
7. "Gom & thanh toán" → POST /rescue/confirm {plan, adjustments chỉ gồm nguồn đã chỉnh}. Thành công:
   cập nhật UserState, kết thúc bằng thẻ ấm áp (Peak-End) dùng `message` của backend, link tới Lời
   dặn nếu có Lời dặn lớp 2, nút về ngày demo. Lớp 1 chưa đủ trả ngay (`pay_now == false`): backend
   không rút tiền, chỉ tạo Lời dặn lớp 2 → thẻ kết thúc **không** ăn mừng ("Các Quỹ vẫn giữ nguyên")
   và không hiện lịch hoàn trả của khoản ứng chưa xảy ra. Lỗi 404/409/422: hiện đúng lý do tiếng Việt của
   backend; 409 khác ngày → nút lập lại phương án.
8. Mở `/rescue` từ Lời dặn `rescue` của chat (payload.request) thì form được điền sẵn.

## R2 · Hỏi Momchi (`/chat`, §7E)
1. Tải lịch sử GET /chat; bong bóng người dùng bên phải, Momchi (MomchiBubble) bên trái.
2. Gợi ý câu hỏi mẫu: "Tháng sau mình đi Đà Lạt 3 triệu", "Sao quỹ ăn uống hết nhanh vậy?",
   "Cơm trưa 55k". Chạm là gửi.
3. Lời dặn trong câu trả lời hiện ngay trong chat (ProposalCard: Duyệt / Sửa / Bỏ qua) với trạng
   thái mới nhất từ GET /proposals. Không có link "Xem mô phỏng": `/simulate` hiện là bước onboarding
   (có nút duyệt kế hoạch, sẽ 409 sau khi đã duyệt); mô phỏng sau onboarding cần màn riêng.
4. Gửi lỗi: hiện lý do backend (422) hoặc câu thử lại, không mất câu đã gõ. Sau mỗi câu trả lời tải
   lại UserState (VD ghi khoản tiền mặt làm đổi số dư).
5. "Sửa" ở nơi khác mở `/chat` với câu nháp điền sẵn.

## R3 · Lời dặn (`/actions`)
1. GET /proposals; tab "Đang chờ" / "Đã xử lý"; mỗi Lời dặn: làm gì · vì sao · nếu không làm thì sao.
2. Duyệt → POST approve; Bỏ qua → POST reject ("Momchi không hỏi lại trong N ngày"). Lỗi 409/422
   hiện lý do của backend; 409 thì tải lại danh sách.
3. Sửa: `routing_confirm` → chọn Quỹ + "Lần sau cũng vậy" (gửi `fund_id`, `remember`); `transfer`
   thiếu Quỹ nguồn → chọn Quỹ nguồn (`fund_id`); loại khác → mở chat với câu nháp.
4. Lời dặn lớp 2 có tin soạn sẵn: hiện tin + "Sao chép". Duyệt Lời dặn `rescue` từ chat → mở
   `/rescue` điền sẵn.
5. Sau mọi lần duyệt / bỏ qua: tải lại UserState.

## R4 · Quyền của Momchi (`/permissions`, §7G) + header
1. Mức tự động (Chỉ gợi ý / Hỏi trước / Tự làm, báo sau) cho từng loại việc của backend
   (`ActionType`) + mức mặc định cho việc khác. Lưu bằng PUT /autonomy; 422 hiện lý do.
2. Hạn mức mỗi lần tự động, số ngày không hỏi lại.
3. Danh sách việc Momchi không bao giờ tự làm (tĩnh). Mức mặc định (`default_level`) giữ "Hỏi trước",
   không có điều khiển riêng (đổi sẽ làm đổi ngầm mọi việc chưa đặt riêng).
4. Quỹ khóa: hiện trạng thái khóa từng Quỹ (read-only, backend chưa có API đổi).
5. Mức ví đệm: hiện mức hiện tại; chọn mức mới → nhờ Momchi soạn Lời dặn qua POST /chat, Lời dặn
   (nếu có) duyệt ngay tại chỗ. Momchi không tự đổi quy tắc.
6. Lời dặn "Nâng mức tự động" đang chờ hiện ở đây (Momchi chỉ hỏi, không tự nâng).
7. Nhật ký + Hoàn tác (ActionLogList, GET /actions-log, POST undo); sau hoàn tác tải lại state.
8. Header MobileShell: nút "Tạm dừng Momchi" / "Bật lại Momchi" (PUT /autonomy `paused`), khi tạm
   dừng có dòng báo "mọi việc chỉ là gợi ý".
9. Sau mọi thay đổi quyền: tải lại UserState.

## Ngoài phạm vi
- Đổi khóa Quỹ (`ai_locked`) và sửa trực tiếp quy tắc: cần endpoint backend mới.
