# Eval LLM — apac.amazon.nova-pro-v1:0

- Thời điểm: 2026-11-27T19:55:53
- Tổng lượt gọi: 13 · chi phí: $0.0274
- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): $0.0191

| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |
|---|---|---|---|---|---|---|---|---|
| classify_transactions | 2 | 0.0052 | 0.00258 | 3202 | 677 | 0 | 529 | 0 |
| submit_rescue_text | 1 | 0.0035 | 0.00349 | 2134 | 389 | 0 | 678 | 0 |
| chat | 10 | 0.0187 | 0.00187 | 8240 | 1112 | 20765 | 5516 | 0 |

## categorize

```json
{
 "n": 150,
 "keyword_acc": 0.073,
 "final_acc": 0.553,
 "sent_to_llm": 133,
 "still_uncertain": 0,
 "keyword_confident_wrong": 8,
 "llm_calls": 1,
 "latency_s": 5.06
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
 "p95_latency_s": 3.1,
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
| VETC | nap tien ETC xe | di_chuyen | dang_ky |
| MoMo QR | gui xe thang - toa nha Bitexco | di_chuyen | khac |
| Phạm Thị Hồng | tra tien nha thang 10 | nha_o | khac |
| Phạm Thị Hồng | dien nuoc phong 302 t10 | nha_o | khac |
| Hoàng Văn Nam | chuyen tien coc phong | nha_o | khac |
| MoMo QR | TT QR - sua ong nuoc nha | nha_o | mua_sam |
| Viettel | nap DT 0987xxx | hoa_don | dang_ky |
| FPT Telecom | SGH123456 cuoc thang 10 | hoa_don | dang_ky |
| ShopeePay | SPay*CANVA PRO | dang_ky | mua_sam |
| MoMo QR | hsk q10 | mua_sam | khac |
| Đỗ Quang Huy | gop tien di Vung Tau | giai_tri | khac |
| MoMo QR | TT QR nha sach Fahasa NVC | hoc_tap | mua_sam |
| MoMo QR | photo tai lieu tiem Thanh Tung | hoc_tap | khac |
| Nguyễn Văn Bình | gui me tien thang | chuyen_tien | khac |
| Trần Thu Hà | tra no hom truoc nha | chuyen_tien | khac |
| Lý Gia Hân | mung cuoi Hân | chuyen_tien | khac |
