---
name: run-demo
description: Bật app Momchi để xem/thử — backend FastAPI (:8000, LLM giả lập) và frontend Vite (:5173), rồi đưa link chọn sẵn hồ sơ. Dùng khi người dùng bảo chạy app, mở demo, xem thử giao diện.
---

# Bật demo Momchi

1. Kiểm tra cổng: `lsof -ti tcp:8000,5173`. Có tiến trình rồi thì hỏi người dùng dùng lại hay tắt đi bật lại; không tự kill tiến trình mình không bật.
2. Bật backend **chạy nền** (Bash `run_in_background: true`):
   `cd backend && LLM_PROVIDER=mock uv run uvicorn app.main:app --port 8000`
   Chỉ dùng `LLM_PROVIDER=bedrock` khi người dùng nói rõ (tốn tiền thật).
3. Bật frontend **chạy nền**:
   `cd frontend && npx vite --port 5173 --strictPort`
4. Chờ sẵn sàng rồi kiểm tra:
   - `curl -sf localhost:8000/api/health`
   - `curl -s -o /dev/null -w '%{http_code}' localhost:5173/` phải là 200
   - `curl -s localhost:5173/api/personas | head -c 100` (proxy chạy)
5. Báo người dùng:
   - Trang chọn hồ sơ: http://localhost:5173/
   - Vào thẳng hồ sơ:
     - An (văn phòng): `/home?as=vanphong`, thử thanh toán trên Tổng quan.
     - Bình (sinh viên): `/rescue?as=sinhvien`, thử "Cần tiền gấp" với tình huống mẫu.
     - Chi (freelancer): `/simulate?as=freelancer`, xem mô phỏng 30 ngày.
   - Thêm `&session=<tên>` để có dữ liệu riêng cho phiên đó.
   - Hôm nay của demo là 2/11/2026; nút "Đặt lại demo" ở thanh bên.
6. Ghi lại ID hai task nền. Người dùng bảo tắt thì dừng đúng hai task đó (TaskStop), rồi xác nhận cổng trống bằng `lsof`.
