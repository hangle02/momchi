# Eval LLM — apac.amazon.nova-lite-v1:0

- Thời điểm: 2026-11-27T19:55:02
- Tổng lượt gọi: 14 · chi phí: $0.0024
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.0017

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| classify_transactions | 2 | 0.0004 | 0.00019 | 3202 | 677 | 0 | 529 | 0 |
| submit_rescue_text | 1 | 0.0003 | 0.00029 | 2134 | 491 | 0 | 678 | 0 |
| chat | 11 | 0.0017 | 0.00016 | 11107 | 1483 | 22220 | 5865 | 0 |

## categorize

```json
{
 "n": 150,
 "keyword_acc": 0.073,
 "final_acc": 0.46,
 "sent_to_llm": 133,
 "still_uncertain": 0,
 "keyword_confident_wrong": 8,
 "llm_calls": 1,
 "latency_s": 3.91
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
 "pass_rate": 1.0,
 "p95_latency_s": 3.58,
 "with_ungrounded": 0
}
```

## Phân loại sai (bộ messy)

| merchant | mô tả | đúng | ra |
|---|---|---|---|
| ShopeePay | SPay*BUNCHAHN | an_uong | mua_sam |
| VNPAY | VNPAY*LAU DE 404 | an_uong | khac |
| Grab | Grab* GF-8812 | an_uong | di_chuyen |
| MoMo QR | TT QR Bach hoa xanh q7 | an_uong | mua_sam |
| MoMo QR | ck cho Ba Chieu - rau cu | an_uong | mua_sam |
| MoMo QR | QR cay xang Petrolimex 24 | di_chuyen | an_uong |
| VETC | nap tien ETC xe | di_chuyen | khac |
| Lê Văn Tài | ck xe om sang q1 | di_chuyen | an_uong |
| Hoàng Văn Nam | chuyen tien coc phong | nha_o | khac |
| MoMo QR | TT QR - sua ong nuoc nha | nha_o | an_uong |
| EVNHCMC | PE0400123456 KY 10/2026 | hoa_don | nha_o |
| SAWACO | Ma KH 1234567 T10 | hoa_don | khac |
| Viettel | nap DT 0987xxx | hoa_don | khac |
| FPT Telecom | SGH123456 cuoc thang 10 | hoa_don | khac |
| Apple | APPLE.COM/BILL | dang_ky | giai_tri |
| Google | GOOGLE*YouTubePremium | dang_ky | giai_tri |
| VNPAY | VNPAY*FPTPLAY GOI VIP | dang_ky | khac |
| ShopeePay | SPay*CANVA PRO | dang_ky | mua_sam |
| MoMo QR | hsk q10 | mua_sam | khac |
| MoMo QR | TT QR The Gioi Di Dong 1532 | mua_sam | khac |
| Đỗ Quang Huy | gop tien di Vung Tau | giai_tri | khac |
| MoMo QR | TT QR nha sach Fahasa NVC | hoc_tap | mua_sam |
| MoMo QR | photo tai lieu tiem Thanh Tung | hoc_tap | khac |
| MoMo QR | TT QR nha thuoc Long Chau 3/2 | suc_khoe | mua_sam |
| Nguyễn Văn Bình | gui me tien thang | chuyen_tien | khac |
