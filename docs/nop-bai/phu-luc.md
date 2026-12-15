# Phụ lục và tài liệu

> Phần 4 của bài nộp theo đề Fulbright × MoMo. Đây là mục lục các tài liệu đi kèm. Với dữ liệu nhóm tự thu thập, phụ lục ghi
> rõ cách thu thập và xử lý. Đường dẫn tính từ gốc repo.
> Đi cùng: `report.vi.md` (đề xuất), `docs/nop-bai/huong-giai-phap.md`, `docs/nop-bai/mvp.md`, `docs/nop-bai/validation-report.md`.

**Về quyền riêng tư:**
- Ghi âm gốc, phiên âm gốc và dữ liệu tracking thô có tên, giọng nói hoặc nội dung chat của người thật. Các tài liệu này chỉ
  để nhóm và hội đồng đánh giá đối chiếu khi cần, không công bố.
- Bảng trong phụ lục này dùng mã P01–P13 thay cho tên.

---

## A. Tài liệu nghiên cứu người dùng

### A1. Phỏng vấn sâu (13 người, 07–09/12/2026)

**Tuyển người.**
- Mẫu thuận tiện, tuyển qua mối quan hệ của nhóm. Không có bảng sàng lọc chính thức.
- Nhắm tới người trẻ (sinh viên, người mới đi làm) đã tự quản lý chi tiêu bằng ví điện tử hoặc app ngân hàng.
- Nhóm chủ động phân bổ đủ ba nhóm thu nhập: có người được ba mẹ chuyển tiền, có người đi làm lương tháng, có người làm thêm hoặc freelance.
- Giới hạn: không ai trong mẫu là chủ từ 2 Quỹ cá nhân trở lên, tức nhóm thí điểm chính trong đề xuất. Không phỏng vấn phụ huynh nào.

**Cách thu thập và xử lý.**

| Bước | Làm gì | Kết quả nằm ở |
|---|---|---|
| 1. Phỏng vấn | Bán cấu trúc, gọi video hoặc gặp mặt, có xin phép ghi âm. Mỗi buổi khoảng 5–25 phút, tổng khoảng 3 giờ | `interview/record/` (13 file, không công bố) |
| 2. Gỡ băng | Gỡ băng tự động ra phụ đề có mốc thời gian | `interview/transcripts/transcript-goc-*.srt` (không công bố) |
| 3. Biên tập | Bỏ từ đệm, câu lặp, câu chào; giữ nguyên nội dung câu trả lời; sửa tên sản phẩm bị nhận sai. Đoạn nghe không rõ đánh dấu **[?]**. Mỗi script có một mục "Ý chính rút ra" ở cuối | `interview/scripts/script-phong-van-*.md` (13 file) |
| 4. Tổng hợp | Gom ý theo chủ đề trên cả 13 script. Đếm "x/13" là số người **có nhắc tới** một ý, không phải tỉ lệ khảo sát, vì câu hỏi giữa các buổi không giống hệt nhau | `interview/tong-hop-insight.md` |
| 5. Phân khúc và câu chuyện | Xếp lại cùng dữ liệu thành phân khúc, nối nỗi đau với tính năng, chỉ ra chỗ tài liệu cũ nói lệch dữ liệu | `docs/research/bao-cao-nguoi-dung.md` |

**Bộ câu hỏi.** Khung chủ đề chung, thứ tự và câu hỏi cụ thể thay đổi theo câu chuyện của từng người:

1. Hiện bạn quản lý thu nhập và chi tiêu thế nào? Dùng công cụ gì (app, Excel, ghi nhớ trong đầu)?
2. Thu nhập về đâu (ngân hàng, MoMo, tiền mặt)? Bạn để tiền một chỗ hay chia nhiều chỗ?
3. Bạn có bao giờ tiêu lố hoặc hụt tiền cuối tháng không? Lúc đó bạn làm gì?
4. Bạn có xem lại chi tiêu cuối tháng không? Xem bằng cách nào?
5. Bạn đã dùng Quỹ MoMo chưa (Quỹ nhóm, Quỹ cá nhân)? Tiện hay bất tiện ở đâu?
6. Bạn có dùng tính năng theo dõi hoặc phân loại chi tiêu của MoMo không? Vì sao có, vì sao không?
7. Bạn có để dành cho một mục tiêu nào không? Làm thế nào?
8. Điều gì khiến bạn quay lại (hoặc bỏ) một app quản lý tiền? Bạn muốn cải thiện điều gì?

**Người tham gia** (rút gọn từ `interview/tong-hop-insight.md`):

| Mã | Tình trạng | Công cụ chính | Đã dùng Quỹ MoMo |
|---|---|---|---|
| P01 | Đi làm, lương tháng | Ngân hàng; nhiều ví chỉ làm kênh trả | Từng dùng, đã chuyển sang ví khác |
| P02 | Đi làm | Quỹ MoMo | Có, 1 Quỹ cá nhân |
| P03 | Ở với gia đình | Ngân hàng; MoMo để chặn gói đăng ký | Có, Quỹ nhóm và Quỹ cá nhân |
| P04 | Đi làm full time | App MISA (chia hũ, nhập tay) | Chưa |
| P05 | Không rõ | Ngân hàng; nhờ mẹ giữ tiền để dành | Không rõ; giữ một quỹ sinh hoạt chung |
| P06 | Sinh viên, làm thêm và freelance | Nhiều tài khoản ngân hàng | Có, Quỹ nhóm bạn bè |
| P07 | Được ba mẹ chuyển tiền | Ngân hàng; MoMo khi nơi bán bắt buộc | Chưa |
| P08 | Đi học kèm thực tập | Gửi tiết kiệm ngân hàng, ước lượng trong đầu | Biết sau khi đã dùng sheet |
| P09 | Sinh viên | MoMo, nhiều tài khoản ngân hàng | Có, Quỹ nhóm (không làm chủ) |
| P10 | Không rõ | Ngân hàng; MoMo và ví khác để lấy ưu đãi | Có, Quỹ nhóm câu lạc bộ |
| P11 | Sinh viên | Ngân hàng; MoMo giữ khoảng 50 nghìn | Từng tham gia Quỹ nhóm, nay bỏ |
| P12 | Sinh viên, làm thêm | MoMo (xếp chi tiêu vào mục) | Chưa |
| P13 | Không rõ | Google Sheets, nhập tay | Chưa |

**Phát hiện chính** (chi tiết ở `report.vi.md` mục 2.2–2.4):
- 9/13 kể đã lố hoặc hụt tiền cuối tháng.
- 8/13 thấy nhập tay, chia tay là gánh nặng. 3 người đang ghi bằng MISA, Excel hoặc Sheets. 2 người đã bỏ.
- Khoảng 8/13 nhận lương qua ngân hàng; với họ MoMo chỉ là kênh trả.

### A2. Khảo sát phụ huynh (13 phản hồi, 10–13/12/2026)

- **Cách làm:** Google Form 16 câu, gửi link qua người quen của nhóm. Mẫu thuận tiện, nên con số là tín hiệu, không phải tỉ lệ đại diện.
- **Dữ liệu gốc:** `interview/Momchi_Khảo sát Phụ Huynh (Câu trả lời) - Câu trả lời biểu mẫu 1.csv` (13 dòng, không có tên hay liên hệ).
- **Phân tích:** `docs/research/bao-cao-nguoi-dung.md` mục 4.1. Ở đó có bảng đối chiếu từng kết quả với thiết kế Nhà Mình: phần nào khớp, phần nào lệch, cần đổi gì.

**Bộ câu hỏi:**

| # | Câu hỏi | Dạng |
|---|---|---|
| 1 | Anh/chị có con đang ở độ tuổi nào? | Chọn nhiều |
| 2 | Hiện anh/chị có đưa tiền định kỳ cho con không? | Chọn một |
| 3 | Con có đang học hoặc sống xa nhà không? | Chọn một |
| 4 | Anh/chị thường đưa tiền cho con bằng cách nào? | Chọn nhiều |
| 5 | Anh/chị có biết con còn bao nhiêu tiền vào giữa tháng không? | Thang 1–5 |
| 6 | Khi muốn biết con tiêu thế nào, anh/chị thường làm gì? | Chọn một |
| 7 | Khi anh/chị hỏi về tiền, con thường phản ứng thế nào? | Chọn một |
| 8 | Đã bao giờ con hết tiền trước kỳ gửi tiếp theo mà anh/chị chỉ biết khi đã muộn chưa? | Chọn một |
| 9 | Khi con thiếu tiền, con thường làm gì? | Chọn một |
| 10 | Anh/chị muốn con báo khi thiếu tiền theo cách nào? | Chọn một |
| 11 | Lần gần nhất con kẹt tiền, chuyện diễn ra thế nào? Anh/chị biết bằng cách nào, và đã làm gì? | Mở |
| 12 | Nếu có ứng dụng cho xem chi tiêu của con, anh/chị muốn thấy đến mức nào? | Chọn một |
| 13 | Anh/chị đồng ý thế nào với câu: "Tôi sẵn sàng để con tự chọn mức độ chia sẻ chi tiêu… nếu điều đó giúp con biết cách quản lý chi tiêu và chia sẻ với ba mẹ hơn" | Thang 1–5 |
| 14 | Mỗi tuần, anh/chị muốn nhận tối đa bao nhiêu thông báo về chi tiêu của con trước khi thấy phiền? | Chọn một |
| 15 | Tiền lì xì Tết của con thường đi đâu? | Chọn một |
| 16 | Anh/chị thấy việc dạy con để dành tiền hiện nay khó ở đâu? | Mở |

**Kết quả chính:**
- 8/13 không biết số dư của con. 8/13 từng biết muộn khi con đã hết tiền.
- 8/13 muốn xem chi tiêu của con theo nhóm, chỉ 2 muốn xem từng giao dịch. 11/13 muốn tối đa 3 thông báo mỗi tuần.
- Điểm đồng ý cho con tự chọn mức chia sẻ: trung bình 3,15/5. 3/13 hoàn toàn không đồng ý.

### A3. Nghiên cứu thứ cấp và số liệu case

| Tài liệu | Nội dung | Đường dẫn |
|---|---|---|
| Danh mục nguồn có URL | Mỗi số liệu thị trường, đối thủ, pháp lý trong đề xuất, gắn nhãn: [K] khảo sát độc lập, [N] nghiên cứu, [D] doanh nghiệp tự công bố, [P] pháp lý | `report.vi.md` Phụ lục B |
| Báo cáo nghiên cứu thứ cấp | Thị trường ví, thói quen tài chính người trẻ | `docs/research/MoMo_Secondary_Research_Final.docx` |
| Phân tích case quản lý chi tiêu | Phân tích dữ liệu case MoMo × Fulbright về tính năng quản lý chi tiêu, có biểu đồ | `docs/case-qlct/case-qlct-phan-tich.md`, `docs/case-qlct/charts_vi/` |
| Đề bài | Đề Fulbright final project, số liệu Quỹ MoMo 9/2026 | `docs/[Fulbright, final project] - Quỹ MoMo (1).pdf` |
| Mức chi chuẩn | Mức chi theo nhóm thu nhập, từ Khảo sát mức sống dân cư 2024 (Tổng cục Thống kê). App dùng để gợi ý mức chi cho tài khoản mới | `backend/data/benchmarks/spending_vn.json` |

---

## B. Tài liệu thử nghiệm

### B1. Kịch bản và giả thuyết

| Tài liệu | Nội dung | Đường dẫn |
|---|---|---|
| Kịch bản test có người dẫn | Tiêu chí tuyển 5–8 người, câu sàng lọc, giả thuyết H1–H7 và ngưỡng (đưa vào repo 29/11/2026, trước khi có số liệu), kịch bản 30 phút 4 nhiệm vụ, bảng ghi P1–P5 | `docs/kich-ban-test.md` |
| Giả định và cách kiểm chứng | G1–G10 nối với H1–H7 | `report.vi.md` mục 4.5 |

Bảng ghi P1–P5 trong kịch bản test **chưa được điền**, vì vòng test có người dẫn chưa chạy (xem `validation-report.md` mục 1.2).

### B2. Tracking trong app

| Tài liệu | Nội dung | Đường dẫn |
|---|---|---|
| Kế hoạch tracking | Danh sách sự kiện, trường dữ liệu, cách nối từng sự kiện với H1–H7, những gì không ghi (tên, số điện thoại) | `docs/tracking-plan.md` |
| Script tính chỉ số | Đọc file sự kiện, in số người, phễu, H1–H7, độ trễ AI, lỗi, góp ý; xuất CSV | `scripts/tracking_report.py` |
| Dữ liệu thô | Sự kiện 10–15/12/2026 (chốt 10:52 ngày 15/12), 10.216 bản ghi sự kiện, 66 trình duyệt. Có nội dung chat của người dùng nên giữ trên server, không đưa vào repo | Server demo, `/data/events/*.jsonl` |

Cách chạy lại: sao chép thư mục sự kiện về máy rồi chạy `uv run python scripts/tracking_report.py <thư mục> --out <thư mục ra>`.

### B3. Bảng chỉ số

Định nghĩa từng chỉ số, cách tính và kết quả đo nằm ở `docs/nop-bai/validation-report.md`:

| Mục | Nội dung |
|---|---|
| 1.4 | Cách tính H1, H2, H3, H6 từ sự kiện; H4, H5, H7 từ khảo sát cuối |
| 2.2 | Phễu 7 bước, số trình duyệt và tỉ lệ |
| 2.3 | Kết quả từng giả thuyết so với ngưỡng, kèm đánh giá |
| 2.4 | Độ trễ và tỉ lệ lỗi AI theo loại việc |
| 4.4 | Chỉ số khi triển khai thật và chỉ số nào đã có tracking |

### B4. Kiểm thử AI (eval)

Mỗi lần chạy có một báo cáo `.md` (đọc được) và một file `.json` (số liệu đầy đủ) trong `docs/eval/`:

| Ngày | Model | Kiểm gì | File |
|---|---|---|---|
| 27/11 | Amazon Nova Lite, Nova 2 Lite, Nova Pro | So model cho lập kế hoạch, ứng cứu, chat | `2026-11-27-compare-*.md`, `2026-11-27-nova-lite-*.md` |
| 29/11 | Nova Lite, Nova Pro | Chat, kế hoạch không dùng cache; chi phí mỗi phiên (Nova Pro khoảng 0,016 USD) | `2026-11-29-*.md` |
| 30/11, 01/12 | Nova Lite; LLM giả lập | Chạy lại toàn bộ với Nova Lite; chạy chat với LLM giả lập để so | `2026-11-30-*.md`, `2026-12-01-*.md` |
| 09/12 | Model local (Jetson) | Phân loại 150 mô tả khó, kế hoạch 12 lần, ứng cứu 9 lần, chat 54 câu mẫu | `2026-12-09-momchi-local.md` |
| 09/12 | Model local | Luồng gom tiền khi cần gấp | `2026-12-09-momchi-local-gom-tien.md` |

Bộ kịch bản kiểm thử AI và quy tắc chấm: `backend/evals/`. Bản ghi phản hồi (cassette) để chạy lại kiểm thử không tốn chi phí gọi model: `backend/evals/cassettes/`.

### B5. Mô phỏng và kiểm thử logic tiền

| Tài liệu | Nội dung | Đường dẫn |
|---|---|---|
| Mô phỏng 10 hồ sơ | 10 hồ sơ thu nhập 5,1–30 triệu đồng chạy 30 ngày: Quỹ, tỉ lệ chia, số ngày ví âm | `docs/eval/2026-12-03-ho-so-mo-phong.json` |
| Mô phỏng Nhà Mình | Ba tình huống gia đình: con đi học, con kẹt tiền, tiền lì xì | `docs/eval/2026-12-03-nha-minh.json` |
| Script sinh dữ liệu | Sinh lịch sử 6 tháng cho hồ sơ demo | `scripts/gen_synthetic.py`, `backend/data/personas/` |
| Kiểm thử tự động | 1.635 kiểm thử backend (gồm bảo toàn tiền), 872 kiểm thử frontend, tất cả đều đạt ngày 13/12/2026 | `backend/tests/`, `frontend/tests/` |

### B6. Phiên bản MVP

| Tài liệu | Nội dung | Đường dẫn |
|---|---|---|
| Bản chạy thật | https://momchi.everus.pro (dùng thử bằng hồ sơ demo hoặc tạo tài khoản) | `docs/nop-bai/mvp.md` mục 3.1 |
| Hướng dẫn sử dụng | Từng bước cho người trải nghiệm | `docs/nop-bai/huong-dan-su-dung.pdf` |
| Ảnh màn hình | 10 màn hình của luồng cốt lõi | `docs/nop-bai/anh-mvp/` |
| Phần thật, phần mô phỏng | Phân biệt rõ cái đang chạy thật và cái giả lập | `docs/nop-bai/mvp.md` mục 3.2–3.3 |
| Lịch sử phiên bản | Mỗi thay đổi có commit. Các mốc chính: thêm tracking, khảo sát và góp ý (`2b76ca6`, 10/12); sửa theo góp ý beta (`f8e4ceb`, 12/12) | `git log` |
| Cách deploy | Docker Compose trên server tự host, AI chạy model local | `docs/docker.md` |

### B7. Góp ý và thay đổi tương ứng

Bảng trước và sau, từ phát hiện tới thay đổi kèm commit: `docs/nop-bai/validation-report.md` mục 3. Kế hoạch đơn giản hóa giao diện, có số chữ và số nút trước và sau: `plan.md`.

---

## C. Phân tích hỗ trợ

| Tài liệu | Nội dung | Đường dẫn |
|---|---|---|
| Hành trình người dùng | Luồng cốt lõi: lập kế hoạch → thanh toán → cần tiền gấp → chuyển tiền cho người lạ | `docs/nop-bai/mvp.md` mục 2 |
| Phân khúc và JTBD | Phân khúc A–E, việc người dùng cần làm | `report.vi.md` mục 2.3–2.4 |
| Phân tích đối thủ | Cách thay thế hiện nay (ngân hàng, app ghi chép, app AI tài chính); lợi thế cạnh tranh | `report.vi.md` mục 2.5 và 5.3 |
| Phương án đã cân nhắc | Các hướng A–E và trade-off | `report.vi.md` mục 4.4, `docs/nop-bai/huong-giai-phap.md` mục 3 và 5 |
| Business Model Canvas | 9 khối mô hình tạo giá trị gián tiếp cho MoMo, cấu trúc chi phí AI và đối tác | `README.md` mục "Business Model Canvas" |
| User story, backlog, roadmap | User story chính, backlog có ưu tiên, roadmap và phụ thuộc | `docs/nop-bai/mvp.md` mục 4 |
| Rủi ro | Rủi ro và cách giảm thiểu | `report.vi.md` mục 7 |
| Câu hỏi nghiên cứu đợt sau | Các câu hỏi cần kiểm chứng thêm với người trẻ và phụ huynh | `report.vi.md` Phụ lục C |

---

## D. Tóm tắt dữ liệu nhóm tự thu thập

| Dữ liệu | Ai, bao nhiêu | Thời gian | Cách thu | Cách xử lý | Giới hạn |
|---|---|---|---|---|---|
| Phỏng vấn | 13 người trẻ | 07–09/12/2026 | Bán cấu trúc, ghi âm | Gỡ băng, biên tập, mã hóa chủ đề, đếm số người có nhắc tới | Mẫu thuận tiện; câu hỏi không đồng nhất; không có chủ ≥ 2 Quỹ cá nhân |
| Khảo sát phụ huynh | 13 phụ huynh | 10–13/12/2026 | Google Form 16 câu | Đếm tần suất, trung bình thang điểm, đọc câu mở | Mẫu thuận tiện, nhỏ |
| Tracking beta | 66 trình duyệt, 10.216 sự kiện | 10–15/12/2026 | Sự kiện trong app, không định danh | `scripts/tracking_report.py` | Lẫn thành viên nhóm; đơn vị là trình duyệt; H1 trước 15/12 bỏ sót sửa quy tắc (đã sửa); H2 chỉ đo mặc định |
| Khảo sát cuối trong app | 7/14 người được hỏi | 10–15/12/2026 | 4 câu trong app | Đếm | n = 7 |
| Góp ý trong app | 7 lượt góp ý | 10–15/12/2026 | Nút góp ý, chấm sao | Đọc, nối với thay đổi | Số lượng ít (7 lượt góp ý), chưa đại diện rộng |
| Eval AI | 54 câu chat, 150 mô tả giao dịch, 12 kế hoạch, 9 ứng cứu | 27/11–09/12/2026 | Bộ kịch bản kiểm thử tự động | Chấm tự động theo luật, đọc tay các câu trượt | Bộ câu kiểm do nhóm tự viết |
| Mô phỏng | 10 hồ sơ × 30 ngày | 03/12/2026 | Chạy bằng code | Đọc số liệu Quỹ, số ngày ví âm | Dữ liệu tổng hợp, không phải giao dịch thật |
