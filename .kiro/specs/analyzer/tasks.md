# Tasks: analyzer

- [x] 1. `routing.KEYWORDS`: thêm nha khoa / phí gym / fitness / bảo hiểm → `suc_khoe`,
  "gửi tiền về nhà" → `chuyen_tien`; test routing cũ vẫn xanh. _(R3.1, R3.4)_
- [x] 2. `analyzer/text.py`: `norm()` bỏ dấu để khớp mô tả gõ không dấu. _(R6.1)_
- [x] 3. `analyzer/receivables.py`: khoản trả hộ nhóm, ghép tiền trả lại trong 7 ngày,
  `Receivable`. _(R6, R1.2)_
- [x] 4. `analyzer/categorize.py`: khoản thu / tiền trả lại, `classify()`, lô LLM (tool
  `inputSchema`, retry ≤ 2, fallback từ khóa, cache process). _(R3, R1.2)_
- [x] 5. `analyzer/recurring.py`: khoản định kỳ hằng tháng, loại merchant chu kỳ mua. _(R2)_
- [x] 6. `analyzer/income.py`: thu nhập theo tháng, CV → regular/variable, dự báo 30 ngày kèm
  certainty. _(R1)_
- [x] 7. `analyzer/analyze.py`: `label_transactions`, `analyze`, chi theo danh mục, rhythms,
  restock_cycles, chi bất thường, insight. _(R4, R5, R7)_
- [x] 8. `GET /api/users/{id}/analysis` thật (CurrentUser, `date <= today`); sửa test 501 trong
  `test_api_contracts.py` sang endpoint còn STUB. _(R8)_
- [x] 9. `tests/test_analyzer.py`: độ chính xác trên 3 persona (category ≥ 90%, recurring ≥ 95%),
  đủ is_unexpected + receivables, rhythms/restock khớp `patterns`, LLM (MockLLM: lô 1 lần, retry
  JSON hỏng, fallback + cache, cấm `thu_nhap`), insight 3–5, endpoint.
- [x] 10. Cập nhật `structure.md`, docstring `analyzer/__init__.py`.
