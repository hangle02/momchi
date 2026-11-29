---
name: run-demo
description: Bật app Momchi để xem/thử — backend FastAPI (:8000, LLM giả lập) và frontend Vite (:5173), rồi đưa link chọn sẵn hồ sơ. Dùng khi người dùng bảo chạy app, mở demo, xem thử giao diện.
---

# Bật demo Momchi

Mọi thứ nằm trong `scripts/bringup.sh`: kiểm tra công cụ và cổng, cài đặt lần đầu, bật hai server, chờ sẵn sàng, rồi in link.

1. Chạy **nền** (Bash `run_in_background: true`): `./scripts/bringup.sh`
   - Chỉ thêm `--bedrock` khi người dùng nói rõ, vì gọi Bedrock tốn tiền thật.
2. Nếu script báo cổng 8000/5173 đang bận: hỏi người dùng có dùng lại server đang chạy không, hay tắt đi rồi bật lại. Không tự kill tiến trình mình không bật.
3. Đọc output của task nền cho tới khi thấy dòng "Momchi đã chạy" (thường dưới 15 giây; lần đầu cài thư viện thì lâu hơn).
4. Gửi người dùng phần link script in ra:
   - Đăng nhập: `/` (tài khoản demo `demo_an` · `demo_binh` · `demo_chi`, mật khẩu `momchi2026`), hoặc Tạo tài khoản ở `/signup`.
   - Dùng thử không cần đăng nhập (deep link chọn sẵn hồ sơ):
   - An: `/home?as=vanphong`
   - Bình: `/rescue?as=sinhvien`
   - Chi: `/simulate?as=freelancer`
   - Hôm nay của demo là 2/11/2026 (tài khoản tự tạo đi theo ngày thật).
   - Script chạy store `file` (`backend/.local/store.json`): tài khoản, phiên đăng nhập, dữ liệu còn nguyên khi tắt hoặc `--reload`. Thêm `--reload` khi đang sửa backend. Xóa file đó để làm lại từ đầu.
5. Ghi lại ID task nền. Người dùng bảo tắt thì TaskStop task đó (script tự tắt cả hai server), rồi kiểm tra `lsof -ti tcp:8000,5173` không còn gì.
