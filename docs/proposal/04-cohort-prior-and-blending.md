# Đề xuất: Ước tính ban đầu theo nhóm người + tự chỉnh khi có dữ liệu thật

**Trạng thái:** Bản nháp cho đội bàn (11/12/2026). Bước 1 và bước 2 đã được làm thử trên nhánh
hiện tại theo đúng spec này; bước 3 chưa làm.
**Phạm vi:** Chỉ **tài khoản thật** (người dùng mới, chưa có lịch sử). Khách và tài khoản demo
không đổi.

## Vì sao

Tài khoản mới trả lời bảng hỏi (`ProfileSpec`), `synth._fill_declared` dựng **nền ước tính** 6
tháng, planner chia Quỹ dựa trên nền đó. Hai chỗ yếu:

1. **Tỉ lệ cố định cho mọi người.** `SPEND_BASE_WEIGHTS` = ăn uống 60, đi lại 15, mua sắm 15,
   giải trí 10, ai cũng như ai. Sinh viên ở Hà Nội và công nhân ở Bình Dương có cùng tỉ lệ.
   Người dùng còn phải tự đoán "chi mỗi ngày khoảng bao nhiêu", câu khó trả lời nhất.
2. **Dữ liệu thật vào chậm.** `build_context` lấy trung bình đều theo tháng trên 6 tháng nền +
   các tháng thật, nên phải ~6 tháng dữ liệu thật mới chiếm một nửa. Ngày người dùng *không ghi*
   bị tính là ngày *không tiêu* (tiền mặt hay quên ghi), kéo số thật xuống sai.

## Bước 1: Ước tính ban đầu theo nhóm người giống mình

### Câu hỏi mới (đều tùy chọn, bỏ qua được)

Thêm vào form "Thu chi của bạn" (`CreateProfile.tsx`) một nhóm "Về bạn", sau phần thu nhập và
**ngay trước** khối "Tiền nhà mỗi tháng" / "Chi tiêu mỗi ngày" (tiền nhà cũng dùng để tính gợi ý):

| Trường `ProfileSpec` | Câu hỏi | Lựa chọn |
|---|---|---|
| `region` | Bạn đang sống ở đâu? | `ha_noi` Hà Nội · `tp_hcm` TP.HCM · `thanh_thi` Thành phố, thị xã khác · `nong_thon` Nông thôn |
| `age_band` | Bạn bao nhiêu tuổi? | `duoi_23` Dưới 23 · `23_30` 23–30 · `31_45` 31–45 · `tren_45` Trên 45 |
| `occupation` | Bạn đang làm gì? | `sinh_vien` Đi học · `van_phong` Văn phòng · `cong_nhan` Công nhân, lao động · `tu_do` Tự do, freelancer · `kinh_doanh` Buôn bán, kinh doanh · `khac` Khác |

Không hỏi gì thì mọi thứ như cũ (tỉ lệ gốc 60/15/15/10).

Số người trong nhà, giới tính: **không hỏi** (thêm câu, nhạy cảm, ít giá trị cho bản đầu).

### Bảng nhóm (`backend/data/benchmarks/spending_vn.json`)

Một file dữ liệu, **mọi con số chính thức có nguồn**, đọc bằng `app/benchmarks.py` (thuần, không LLM).
Nguồn chính: Khảo sát mức sống dân cư (KSMS/VHLSS) **2024** của Cục Thống kê. KSMS 2025 chỉ công bố
thu nhập; chi tiêu chỉ khảo sát vào năm chẵn, nên 2024 là năm chi tiêu mới nhất.

- `level`: chi tiêu **đời sống** bình quân 1 người/tháng và thu nhập bình quân 1 người/tháng của
  thành thị, nông thôn, cả nước.
- `quintiles`: 5 nhóm thu nhập (cả nước): thu nhập bình quân và cơ cấu chi đời sống (%).
- `occupation`, `age_band`: hệ số điều chỉnh. **Giả định của đội** (KSMS không có số chi tiêu theo
  nghề/tuổi), ghi `"basis": "assumption"` để sau thay bằng số thật (VD số liệu gộp ẩn danh của MoMo).

**KSMS không có số chi tiêu riêng cho Hà Nội, TP.HCM** (chỉ đại diện tới cả nước, thành thị/nông
thôn, 6 vùng). Bản này coi Hà Nội, TP.HCM là thành thị. Vẫn hỏi riêng để sau có số thì dùng ngay.

### Cách tính (`app/benchmarks.py`)

```
cohort_prior(monthly_income, rent=0, fixed_monthly=0, region=None, age_band=None, occupation=None)
  → CohortPrior { daily_spend, cohort_daily, capped, weights{an_uong, di_chuyen, mua_sam, giai_tri},
                  income_group, area, basis, source }
```

API không trả câu chữ: frontend tự dựng câu gợi ý (`suggestionText`).

1. **Nhóm thu nhập**: chọn nhóm (1–5) có thu nhập bình quân gần thu nhập của bạn nhất (so theo
   log). Giả định: thu nhập khai là thu nhập của một người (bản này không hỏi số người trong nhà).
2. **Tỉ lệ 4 nhóm chi** từ cơ cấu chi của nhóm thu nhập đó, quy đổi:
   ăn uống = "ăn uống, hút"; đi lại = "đi lại và bưu điện"; mua sắm = "may mặc" + "thiết bị, đồ dùng
   gia đình" + "đồ dùng, dịch vụ khác"; giải trí = "văn hóa, thể thao, giải trí". Bỏ nhà ở/điện nước,
   giáo dục, y tế (đã khai riêng hoặc là hóa đơn). Chuẩn hóa về đúng 100 (chia phần dư lớn nhất, như
   `spend_weights`). Ví dụ nhóm 5: 57/20/19/4; nhóm 3: 65/15/19/1 (KSMS gộp ăn uống ngoài, cafe vào
   "ăn uống").
3. **Mức chi biến đổi/tháng** = chi đời sống/người của khu vực (thành thị hoặc nông thôn) ×
   (thu nhập của bạn / thu nhập/người của khu vực)^β × **78,6%** (tổng tỉ trọng 4 nhóm, chung cả
   nước). Không dùng tỉ trọng riêng của từng nhóm thu nhập ở đây: nó đổi bậc ở ranh giới nhóm, làm
   gợi ý *giảm* khi thu nhập tăng thêm 1.000đ (reviewer phát hiện).
   **β = 0,56**, suy từ KSMS 2024: nhóm 5 có thu nhập gấp 7,42 lần nhóm 1 và chi đời sống gấp 3,10
   lần → β = ln 3,10 / ln 7,42. Tỉ số thu nhập chặn trong [0,2; 8].
4. **Theo nghề, tuổi**: × hệ số trong bảng (giả định của đội, 0,9–1,05).
5. `cohort_daily` = mức/tháng ÷ 30, làm tròn 5.000đ: **số của nhóm**.
6. `daily_spend` = `cohort_daily`, nhưng **chặn trên** để kế hoạch không âm: ≤ 80% × (tổng thu − tiền
   nhà − khoản trả hằng tháng), làm tròn *xuống* khi bị chặn. Chặn dưới 20.000đ/ngày (giới hạn của
   `ProfileSpec.daily_spend`). `capped` = hai số khác nhau.

Thiếu `region` → cả nước. Thiếu nghề/tuổi → hệ số 1.

Kiểm tra nhanh: văn phòng, Hà Nội, 23–30 tuổi, thu nhập 15tr → khoảng 160.000đ/ngày; sinh viên,
dưới 23, thu nhập 4tr → khoảng 60.000đ/ngày. Cơ cấu thành thị quy đổi về 4 nhóm ≈ 59/17/19/5, gần
tỉ lệ cố định cũ (60/15/15/10): bảng mới không làm lệch mạnh so với trước.

### Dùng ở đâu

- **Gợi ý trên form:** `POST /api/benchmarks/suggest` (không cần đăng nhập, không gọi LLM) trả
  `CohortPrior`. Dưới ô "Chi tiêu mỗi ngày" hiện một dòng: "Người ở Hà Nội, làm văn phòng, 23–30
  tuổi có thu nhập như bạn thường chi khoảng 160.000 đ mỗi ngày." + nút chữ "Dùng số này". Khi bị
  chặn (`capped`), câu nói số của nhóm rồi thêm "Sau tiền nhà và các khoản trả hằng tháng của bạn,
  Momchi gợi ý 105.000 đ." (không gán số đã chặn cho nhóm). Không tự điền đè số người dùng đã gõ.
  Chỉ gọi khi đã có thu nhập và ít nhất một câu nhóm.
- **Nền ước tính:** `_fill_declared` dùng `weights` của nhóm (theo nhóm thu nhập) thay cho
  `SPEND_BASE_WEIGHTS` khi hồ sơ có ít nhất một câu nhóm. Không trả lời câu nào thì giữ tỉ lệ cũ, để
  tài khoản đang có không bị đổi nền ước tính giữa chừng. Câu "tiền đi nhiều nhất vào đâu"
  (`spend_focus`, ×1,8) vẫn áp lên trên.
  Mức chi mỗi ngày vẫn là số người dùng điền (gợi ý chỉ là gợi ý).
- **Mã hồ sơ khách (`u_…`)** không chứa 3 trường mới (như các câu hỏi thêm): khách không đổi.
- Seed của bộ sinh không đổi (`_seed_key` chỉ mã hóa trường cũ): hồ sơ cũ ra đúng lịch sử cũ.

### Câu chữ

Theo `design.md`: không emoji, nút "Dùng số này" là nút chữ (không phải nút hồng, nút hồng của màn
vẫn là "Tiếp tục"). Dòng gợi ý nói rõ là số của *nhóm người giống bạn*, không phải của bạn.

## Bước 2: Trộn dần ước tính với dữ liệu thật

### Công thức

Với mỗi danh mục chi **hằng ngày** `c` ∈ {ăn uống, đi lại, mua sắm, giải trí}:

```
w        = n / (n + K)                     K = 30 ngày (độ tin của ước tính ban đầu)
chi[c]   = (1 − w) × ước_tính[c] + w × thật[c]          (đơn vị: đồng/tháng)
```

- `ước_tính[c]`: từ **nền ước tính** (giao dịch `h-…`): tổng chi của `c` ÷ số ngày của nền × 30.
- `thật[c]`: từ giao dịch người dùng tự ghi sau `history_end`: tổng chi của `c` ÷ `n` × 30.
- `n`: **số ngày có ghi chép**: ngày đã qua (sau `history_end`, trước hôm nay) có ít nhất một
  khoản chi thật. Ngày không ghi gì **không** tính là ngày không tiêu, để quên ghi không kéo số
  xuống. (Giả định: ngày đã ghi thì ghi đủ. Ghi thiếu trong ngày vẫn làm số thấp đi, xem Rủi ro.)
- `n < 7` → `w = 0` (chưa đủ để tin, giữ ước tính).
- **Khoản bất thường ở phía dữ liệu thật:** analyzer đánh dấu bất thường khi ≥ 3 × trung vị của
  danh mục, mà trung vị đó lấy từ nền ước tính. Người tiêu thật nhiều hơn câu trả lời sẽ bị đánh dấu
  *mọi* khoản ghi tay, đúng lúc cần trộn nhất (phát hiện khi viết test). Nên phía thật chỉ bỏ khoản
  bất thường ≥ 1tr (ngưỡng tuyệt đối). Khoản chỉ vượt ngưỡng tương đối được tính là chi hằng ngày
  (`reclaimed`), và `build_context` bỏ chúng khỏi chi bất thường để không tính hai lần.

Ví dụ `K = 30`: 7 ngày ghi → 19% dữ liệu thật; 30 ngày → 50%; 90 ngày → 75%.

Bỏ ra khỏi cả hai phía: khoản định kỳ (`is_recurring`), khoản chỉ để theo dõi tiền mặt
(`_tracking_only`), khoản bất thường (phía thật: xem trên).

**Không trộn**: thu nhập, tiền nhà, hóa đơn, khoản đăng ký, khoản bất thường. Các khoản này theo
tháng, chia theo ngày sẽ sai (trả tiền nhà trong 10 ngày đầu thành ×3). Chúng vẫn do analyzer tính
như hiện nay.

### Ở đâu trong code

- `app/planner/blend.py` (mới, thuần): `observed_spend(labeled_txs, history_end, today) →
  ObservedSpend{days, prior_monthly, observed_monthly}` và `blend_spend(spend_avg, obs) → dict`.
- `build_context(..., observed: ObservedSpend | None = None)`: thay `spend_avg[c]` của 4 danh mục
  bằng số đã trộn, **trước** khi tính `buffer_target` (dùng ăn uống + đi lại).
- `POST /users/{id}/plan` (`api/routes.py`): chỉ với tài khoản thật có `history_end`, gắn nhãn
  giao dịch bằng `label_transactions(..., allow_llm=False)` (giống analyze trong route này, không
  tốn lượt LLM), tính `ObservedSpend`, truyền xuống `generate_plan(..., observed=...)`.
- `cache_key` của planner thêm `observed` (an toàn, dù analysis đã đổi khi có giao dịch mới).
- Khách và tài khoản demo: `observed=None`, kết quả và plan cache không đổi.
- **Câu chữ:** đã trộn thì lý do của Quỹ nói "Theo câu trả lời và N ngày bạn ghi lại," (bản mẫu) và
  prompt planner nói rõ số liệu trộn với N ngày tự ghi (`PlanContext.observed_days`). Chưa trộn thì
  giữ đúng câu "Theo câu trả lời," và chuỗi prompt cũ (khóa cassette eval không đổi).

### Bảo toàn tiền

Bước 2 không di chuyển tiền: nó chỉ đổi con số đầu vào của planner. Tỉ lệ chia vẫn qua
`shares()` (tổng đúng 100) và validator. Kế hoạch đã duyệt **không** tự đổi: muốn áp số mới thì là
bước 3 (đề xuất chia lại, người dùng duyệt).

## Kèm theo: chia đúng số cần lúc duyệt (tài khoản thật)

Quyết định của người dùng (11/12/2026), sau khi thử tài khoản mới: thu 5tr, nhà 2,5tr, chi
100k/ngày, ví 5tr → Quỹ Chi tiêu nhận 4,7tr, Dự phòng 186k. Nguyên nhân: đi lại 495k/tháng dưới
ngưỡng 500k nên ăn uống và đi lại bị gộp, và tiền dư lúc duyệt chia theo tỉ lệ chia lương (Chi tiêu
94%). "Ăn uống riêng, đi lại riêng, chia đúng số nó cần thôi."

- **Bố cục:** tài khoản thật có chi đi lại là tách Quỹ Ăn uống và Quỹ Đi lại
  (`SPLIT_TRANSPORT_MIN_DECLARED`); chỉ gộp khi vượt 6 Quỹ.
- **Chia tiền trong ví lúc duyệt** (`approve._distribute`, `exact=True`): bước 1–3 như cũ (chi
  thiết yếu tới kỳ thu nhập, hóa đơn đến hạn, đồ dùng sắp mua), rồi
  4a. Quỹ chi tiêu khác (Vui chơi…) nhận phần theo tỉ lệ chia lương tính tới kỳ thu nhập;
  4b. bù Quỹ Dự phòng tới mục tiêu (thẻ ghi "Tiền dư sau khi các Quỹ đủ chi tới …");
  4c. phần còn lại chia giữa các Quỹ không phải chi tiêu (Dự phòng, Mục tiêu), không có thì Dự phòng.
  Ví dụ trên: Ăn uống 994k, Đi lại 224k, Vui chơi 11k, Dự phòng 3,72tr, Nhà 0 (lương 27/12 bù trước
  hạn 5/1). Tổng không đổi.
- **Hồ sơ demo giữ cách cũ** (Bình dựa trên Quỹ Chi tiêu chung + hạn mức ngày; plan cache, fixture
  và nhiều luồng demo cần Quỹ chi tiêu có sẵn tiền). Áp cho demo là việc riêng, cần ghi lại plan
  cache bằng AI local.
- Test: `backend/tests/test_exact_split.py`.

## Bước 3 (chưa làm): đề xuất chia lại Quỹ

Sau 2 tuần / 1 tháng / 3 tháng, hoặc khi một danh mục lệch > 20% so với kế hoạch, `app.jobs` tạo
một **Proposal** chia lại tỉ lệ (người dùng duyệt mới đổi). Cần spec riêng: đụng quy tắc đã duyệt
và câu chữ thông báo.

## Rủi ro và việc đội cần quyết

| Vấn đề | Cách xử lý trong bản này | Cần đội quyết |
|---|---|---|
| Riêng tư (tuổi, nghề, nơi sống) | Tùy chọn, chỉ lưu trong hồ sơ tài khoản, không gửi LLM | Có cần câu giải thích "vì sao hỏi" không |
| Rập khuôn theo nhóm | Chỉ là điểm xuất phát, hiện rõ "người giống bạn", không tự điền | |
| Hệ số nghề/tuổi là giả định | Đánh dấu `basis: assumption` trong file | Thay bằng số liệu gộp của MoMo khi có |
| Ghi thiếu trong ngày | `n` = ngày có ghi, không chặn được ghi thiếu | Có muốn hỏi "hôm nay ghi đủ chưa" không |
| `K = 30` | Hằng số trong `blend.py` | Nhanh hơn/chậm hơn? |

## Kiểm thử

- Bước 1: hồ sơ không có câu nhóm → lịch sử y hệt trước (so từng giao dịch); `weights` luôn tổng
  100; `daily_spend` gợi ý nằm trong [20.000; 2.000.000], không vượt chặn trên (quét, không dung
  sai); thu nhập cao hơn → gợi ý không thấp hơn (quét từng 1.000đ qua mọi ranh giới nhóm); API suggest 200 không cần đăng nhập, 422 khi sai giá trị.
- Bước 2: `n < 7` → `spend_avg` y hệt trước; `n` lớn → tiến về số thật; ngày không ghi không làm
  giảm số; tiền nhà/định kỳ/bất thường không bị trộn; khách/demo không đổi (plan cache vẫn hợp lệ).

## Phụ lục A: Số liệu và nguồn

Mọi số dưới đây đã được một agent tìm và một agent khác soát lại trên nguồn gốc (11/12/2026).
Đơn vị: nghìn đồng/người/tháng, giá hiện hành, năm 2024.

**Mức chi và thu nhập** (Biểu 9, 11, thu nhập theo nhóm, KSMS 2024):

| Khu vực | Chi đời sống/người | Thu nhập/người |
|---|---:|---:|
| Cả nước | 2.814,3 | 5.415,0 |
| Thành thị | 3.587,6 | 6.889,5 |
| Nông thôn | 2.336,9 | 4.504,5 |
| Hà Nội (chỉ có thu nhập) | – | 7.550,0 |
| TP.HCM (chỉ có thu nhập, địa giới cũ) | – | 7.105,9 |

**5 nhóm thu nhập, cả nước** (sách KSMS 2024, % của chi đời sống):

| | Nhóm 1 | Nhóm 2 | Nhóm 3 | Nhóm 4 | Nhóm 5 |
|---|---:|---:|---:|---:|---:|
| Thu nhập/người | 1.592,2 | 3.068,8 | 4.490,4 | 6.112,3 | 11.811,9 |
| Chi đời sống/người | 1.464,9 | 2.170,1 | 2.650,7 | 3.202,7 | 4.542,0 |
| Ăn uống, hút | 56,2 | 51,6 | 51,0 | 48,9 | 44,6 |
| Đi lại và bưu điện | 10,2 | 12,9 | 12,0 | 12,8 | 15,6 |
| May mặc | 3,7 | 3,7 | 3,9 | 3,7 | 3,7 |
| Thiết bị, đồ dùng gia đình | 5,6 | 5,9 | 6,2 | 5,9 | 6,4 |
| Đồ dùng, dịch vụ khác | 4,2 | 4,5 | 4,7 | 4,4 | 4,7 |
| Văn hóa, thể thao, giải trí | 0,7 | 0,9 | 1,2 | 1,6 | 3,1 |

**Tỉ trọng 4 nhóm chi hằng ngày, cả nước** (dùng cho mức chi ở bước 3): ăn uống, hút 49,1 + đi
lại và bưu điện 13,3 + may mặc 3,7 + thiết bị, đồ dùng 6,1 + đồ dùng, dịch vụ khác 4,6 + văn hóa,
thể thao, giải trí 1,8 = **78,6%** chi đời sống.

**Tham khảo (không dùng trong công thức):**
- Sinh viên ĐH Hà Nội + TP.HCM chi trung bình 6,4tr/tháng (sống một mình ~6,9tr; cùng bố mẹ ~4,2tr):
  khảo sát thị trường Q&Me 5/2025, 200 sinh viên. Dùng để soát hệ số nghề "Đi học".
- Công nhân: 54,3% chỉ vừa đủ chi tiêu cơ bản (Tổng LĐLĐ, 3–4/2026).

**Nguồn:**
- Cục Thống kê, *Biểu số liệu công bố KSMS 2024*:
  https://www.nso.gov.vn/wp-content/uploads/2025/05/bieu-so-lieu-cong-bo-ksms2024.xlsx
- Cục Thống kê, *Kết quả Khảo sát mức sống dân cư Việt Nam năm 2024* (sách, 03/2026):
  https://www.nso.gov.vn/wp-content/uploads/2026/03/Sach-Khao-sat-muc-song-dan-cu-2024.pdf
- Cục Thống kê, *Thông cáo báo chí KSMS 2024*:
  https://www.nso.gov.vn/wp-content/uploads/2025/05/thong-cao-bao-chi-ksms2024.pdf
- Q&Me qua CafeF (2025): https://cafef.vn/sinh-vien-dai-hoc-viet-nam-tieu-trung-binh-64-trieu-vnd-thang-nhung-thuong-xuyen-an-mi-goi-188250625142733243.chn
