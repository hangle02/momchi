# Requirements: onboarding-screens (F1)

Luồng design.md §7A sau màn Chọn hồ sơ: `/insights` → `/plan` → `/simulate` (+ bước duyệt) → `/home`.
Chỉ sửa `frontend/`. Dữ liệu: `GET /analysis` (thật), `POST /plan`, `POST /simulate` (STUB, fixture
chỉ có cho `sinhvien`, `vanphong`; persona khác trả 501).

## R1 · Momchi hiểu bạn (`/insights`)
1. Thu nhập: nhãn "Đều"/"Biến động", trung bình tháng, các khoản sắp về (ngày, nguồn, số tiền; khoản
   `certainty < 1` ghi "chưa chắc").
2. Khoản cố định & định kỳ (`recurring`): tên, ngày trong tháng, số tiền, tổng/tháng.
3. Chi theo danh mục: trung bình/tháng theo danh mục, có thanh so sánh, tên danh mục tiếng Việt.
4. Nhịp chi (`rhythms`): `weekly_lump` → "bạn hay đi chợ chủ nhật, ~600k"; `daily` → "~X/ngày".
5. Chu kỳ mua (`restock_cycles`): "Watsons ~1 tháng/lần, ~513k, lần tới ~7/11".
6. Khoản bất thường (`unexpected`): cửa hàng, ngày, số tiền, tổng.
7. 3–5 `MomchiBubble` viết từ `insights[].data` (FE viết câu, không bịa số); bỏ qua `kind` lạ.
8. Nút "Xem kế hoạch" → `/plan`.

## R2 · Kế hoạch Quỹ (`/plan`)
1. Tóm tắt kế hoạch + danh sách `FundCard` (số tiền ước tính/tháng thay cho số dư 0đ) + `RuleSentence`
   của Quỹ + nút "Vì sao?" mở rộng (`aria-expanded`).
2. Mỗi Quỹ: **Giữ** (đánh dấu), **Sửa** (đổi tên, sửa số liệu gạch chân của quy tắc), **Xóa** (xác nhận
   1 bước). Xóa Quỹ thì bỏ các quy tắc gắn với Quỹ đó và phần % chia vào Quỹ đó (phần này ở lại ví —
   không tạo/mất tiền). Không cho xóa Quỹ Dự phòng (kế hoạch luôn có Dự phòng).
3. Sửa số liệu quy tắc có kiểm tra: tiền là số nguyên ≥ 0; ngày 1–31; tổng % chia ≤ 100%.
4. Ô mục tiêu ("Mình muốn để dành đi Đà Lạt") → `POST /plan {goal}` → thay kế hoạch nháp.
5. Nháp kế hoạch lưu theo hồ sơ (sessionStorage) để qua `/simulate` không mất; nút "Về kế hoạch gốc".
6. Nút "Mô phỏng" → `/simulate`.

## R3 · Mô phỏng (`/simulate`)
1. Gửi kế hoạch nháp: `POST /simulate {plan}`.
2. Biểu đồ đường Recharts số dư theo ngày của từng Quỹ + ví; tối đa 6 đường cùng lúc, legend dạng nút
   bật/tắt (có màu + tên, ví nét đứt); có bảng thay thế cho screen reader.
3. Thẻ kết quả: "Nếu áp dụng từ tháng trước, bạn đã để riêng được X (`set_aside`)…, tiền nhà luôn đủ
   trước hạn (khi không có sự kiện thiếu ở Quỹ hóa đơn), chỉ N lần Quỹ không đủ". **Không** nói "dư
   thêm"; nói rõ tổng tiền cuối kỳ bằng cách chi cũ, quy tắc chỉ chuyển tiền giữa các Quỹ.
4. Danh sách sự kiện theo ngày; mặc định ẩn các khoản chi thường, có nút xem tất cả.

## R4 · Duyệt kế hoạch (bước cuối trên `/simulate`)
1. Chọn 1 trong 3 mức tự động, mặc định "Hỏi trước khi làm".
2. Công tắc "Cho Momchi tự trừ đúng Quỹ khi bạn thanh toán?" bật sẵn, có giải thích (chuyển giữa các
   Quỹ của bạn, hoàn tác được).
3. "Duyệt kế hoạch" → `PUT /autonomy` → lưu kế hoạch đã duyệt (localStorage) → `/home`. Lỗi thì báo và
   cho thử lại, không chuyển màn.

## R5 · Trạng thái & tiếp cận
1. Mọi màn có loading (`SkeletonCards`), error (`ErrorState` + Thử lại; 501 có câu riêng), empty
   (`EmptyState`).
2. Trạng thái không chỉ dùng màu; vùng chạm ≥ 44px; câu chữ giọng Momchi (design.md §8).
