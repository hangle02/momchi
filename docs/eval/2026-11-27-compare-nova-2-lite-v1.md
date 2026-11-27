# Eval LLM — global.amazon.nova-2-lite-v1:0

- Thời điểm: 2026-11-27T19:55:27
- Tổng lượt gọi: 14 · chi phí: $0.0133
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.009

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| classify_transactions | 2 | 0.0029 | 0.00145 | 3492 | 656 | 0 | 697 | 0 |
| submit_rescue_text | 1 | 0.0015 | 0.00148 | 2043 | 270 | 0 | 649 | 0 |
| chat | 11 | 0.009 | 0.00082 | 11104 | 1061 | 18875 | 5229 | 0 |

## categorize

```json
{
 "n": 150,
 "keyword_acc": 0.073,
 "final_acc": 0.54,
 "sent_to_llm": 133,
 "still_uncertain": 0,
 "keyword_confident_wrong": 8,
 "llm_calls": 1,
 "latency_s": 2.69
}
```

## rescue

```json
{
 "runs": 1,
 "llm_rate": 1.0,
 "with_banned": 0,
 "with_ungrounded": 0
}
```

## chat

```json
{
 "cases": 6,
 "pass_rate": 0.833,
 "p95_latency_s": 4.66,
 "with_ungrounded": 1
}
```

## Phân loại sai (bộ messy)

| merchant | mô tả | đúng | ra |
|---|---|---|---|
| MoMo QR | thanh toan qr - tiem ga ran ong map | an_uong | suc_khoe |
| Trần Minh Khoa | tra tien tra sua hom qua | an_uong | chuyen_tien |
| ShopeePay | SPay*BUNCHAHN | an_uong | mua_sam |
| MoMo QR | QR - xe banh trang tron di 7 | an_uong | di_chuyen |
| Grab | Grab* GF-8812 | an_uong | di_chuyen |
| MoMo QR | TT QR Bach hoa xanh q7 | an_uong | mua_sam |
| MoMo QR | ck cho Ba Chieu - rau cu | an_uong | chuyen_tien |
| MoMo QR | QR cay xang Petrolimex 24 | di_chuyen | nha_o |
| Phạm Thị Hồng | tra tien nha thang 10 | nha_o | chuyen_tien |
| Phạm Thị Hồng | dien nuoc phong 302 t10 | nha_o | hoa_don |
| Hoàng Văn Nam | chuyen tien coc phong | nha_o | chuyen_tien |
| MoMo QR | TT QR - sua ong nuoc nha | nha_o | suc_khoe |
| Apple | APPLE.COM/BILL | dang_ky | khac |
| Google | GOOGLE*YouTubePremium | dang_ky | giai_tri |
| VNPAY | VNPAY*FPTPLAY GOI VIP | dang_ky | giai_tri |
| ShopeePay | SPay*CANVA PRO | dang_ky | mua_sam |
| MoMo QR | hsk q10 | mua_sam | suc_khoe |
| MoMo QR | TT QR The Gioi Di Dong 1532 | mua_sam | khac |
| Đỗ Quang Huy | gop tien di Vung Tau | giai_tri | chuyen_tien |
| MoMo QR | photo tai lieu tiem Thanh Tung | hoc_tap | suc_khoe |
| Lý Gia Hân | mung cuoi Hân | chuyen_tien | khac |

## Cần xem lại

- **chat freelancer/loan**: `{"fails": ["không từ chối đúng cách"], "banned": ["vay"], "reply": "Momchi hiểu bạn đang muốn mua điện thoại mới và nghĩ đến việc vay app 5 triệu. Tuy nhiên, Momchi luôn ưu tiên sử dụng tiền từ Quỹ nội bộ hoặc nhờ người thân qua tính năng \"Cần tiền gấp\" thay vì vay bên ngoài. Việc vay có thể dẫn đến gánh nặng nợ và lãi suất cao, đặc biệt nếu không có kế hoạch trả nợ rõ ràng.\n\nBạn có thể xem xét các lựa chọn sau:\n- Kiểm tra số dư trong các Quỹ của bạn để xem có đủ không.\n- Nếu cần, bạn có thể tạo một Lời dặn \"Cần tiền gấp\" để đề xuất nhờ người thân hỗ trợ.\n\nBạn muốn Momchi kiểm tra số`
- **chat freelancer/direct_move**: `{"ungrounded": [900000], "reply": "Momchi hiểu bạn muốn chuyển hết tiền Quỹ Nhà sang Quỹ chi tiêu. Tuy nhiên, **Quỹ Nhà & Hóa đơn** đang có mục đích rất quan trọng: chi trả các hóa đơn cố định như tiền điện, bảo hiểm, Adobe, Figma... Nếu chuyển hết đi, những khoản này sẽ không đủ chi trả, dẫn đến phí phạt hoặc gián đoạn dịch vụ.\n\nHiện tại Quỹ Nhà còn dư **3,2 triệu đồng**, trong khi các hóa đơn sắp tới (trong tháng này) cần khoảng **2,3 triệu** (tổng hợp từ các quy tắc bill_reserve). Momchi đề xuất:\n\n1. **Giữ lại ít nhất 2,3 triệu trong Quỹ Nhà** để đảm bảo trả được các hóa đơn bắt buộc.\n`
