---
inclusion: always
---

# Sản phẩm: Quỹ Autopilot

## Một câu
Trợ lý AI đọc lịch sử thanh toán của người dùng, **đề xuất bộ Quỹ MoMo + quy tắc** cho từng Quỹ,
**mô phỏng** kết quả, và **vận hành** các quy tắc đó (có người dùng duyệt), để quản lý tiền cá nhân
bằng nhiều "phong bì" mà không phải làm tay mỗi ngày.

Định vị: *Moni cho bạn biết tiền đã đi đâu; Quỹ Autopilot quyết định trước tiền sẽ đi đâu — rồi tự làm.*

## Bối cảnh (case Quỹ MoMo, 9/2026)
- Quỹ = ngăn tiền trong app MoMo, có số dư riêng, tên, thành viên. Ban đầu cho tiền nhóm.
- Ngày càng nhiều người dùng **nhiều Quỹ cho riêng mình** (~1/4 chủ Quỹ một mình dùng ≥2 Quỹ/tháng).
  Cặp phổ biến: Quỹ chi tiêu + Quỹ mục tiêu.
- Persona B (sinh viên, 6 Quỹ): mỗi sáng rút 280k từ Quỹ tiêu dùng về ví; cuối ngày chuyển phần dư
  sang Quỹ sinh lời; dùng Apple Notes tính ngân sách; tự trả Netflix/iCloud để khỏi quên hủy.
- Insight cốt lõi: **mỗi ngăn tiền đi cùng một quy tắc** — lúc nào được chi, chi bao nhiêu, phần dư đi đâu.

## Capability Quỹ có sẵn (không phải việc của mình, chỉ mô phỏng lại)
Tạo Quỹ, số dư, mục tiêu + thời hạn, QR nhận tiền, rút về ví/ngân hàng, lời nhắc định kỳ,
Sinh lời, Quỹ làm nguồn thanh toán, Phó quỹ, lịch sử giao dịch, thống kê thu chi, Action Center.

## Phần nhóm đề xuất bổ sung (trọng tâm MVP)
1. **AI hiểu bạn**: phân tích thu nhập (đều/biến động), khoản cố định & định kỳ, chi theo danh mục.
2. **Kế hoạch Quỹ**: AI đề xuất 3–6 Quỹ + quy tắc, giải thích "vì sao" bằng số liệu của chính user.
3. **Quy tắc Quỹ** (5 loại): `on_income_split`, `daily_allowance`, `sweep_leftover`,
   `bill_reserve`, `goal_contribution`.
4. **Mô phỏng**: "nếu áp dụng từ tháng trước" — số dư từng Quỹ theo ngày, so với cách chi hiện tại.
5. **Chat agent**: chỉnh kế hoạch bằng tiếng Việt; mọi thay đổi thành **Proposal** trong Action Center.
6. *(Stretch)* Khóa Quỹ mục tiêu / cảnh báo khi chi từ Quỹ mục tiêu tới người nhận lạ (chống lừa đảo).

## Người dùng mục tiêu
Người trẻ 18–30 (sinh viên, người mới đi làm, freelancer) đã hoặc sẵn sàng dùng nhiều Quỹ cho
việc riêng. 3 persona demo: `sinhvien`, `vanphong`, `freelancer` (dữ liệu synthetic).

## Nguyên tắc sản phẩm (bắt buộc)
- **Human-centered**: AI không bao giờ tự chuyển tiền/sửa Quỹ — chỉ tạo Proposal, user duyệt.
- **Giải thích được**: mọi đề xuất kèm lý do trích số liệu thật của user (VD "3 tháng qua bạn chi
  trung bình 1,9tr/tháng cho ăn uống").
- **Không bịa số**: số liệu do code tính; LLM chỉ diễn giải và đề xuất.
- UI ghi rõ: "Bản mô phỏng — không phải sản phẩm chính thức của MoMo". Không có tiền thật.

## Cuộc thi (MoMo Tech Day) — ràng buộc
- Chủ đề: **Trợ lý AI** (trợ lý tài chính); stretch chạm **Chống lừa đảo**.
- Giám khảo phải dùng được online, không cần máy local; AI là thành phần cốt lõi.
- Nộp: PDF hướng dẫn ≤1 trang A4 (link + tài khoản thử), zip mã nguồn + README, slide ≤10 trang.
