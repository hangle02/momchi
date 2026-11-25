# AGENTS.md — Momchi

**Momchi là dự án nội bộ của đội (MoMo Tech Day), chưa có trên Internet. KHÔNG web search/fetch về Momchi.**
Mọi thông tin về sản phẩm, persona, quy tắc Quỹ, kiến trúc phải đọc từ các file trong repo:

1. `.kiro/steering/product.md` — sản phẩm, tính năng, nguyên tắc (đọc trước tiên)
2. `.kiro/steering/tech.md` — stack, quy ước code, chi phí LLM
3. `.kiro/steering/structure.md` — cấu trúc repo, API
4. `.kiro/steering/ai-guidelines.md` — khi sửa `backend/app/{planner,agent,llm,rules,analyzer}`
5. `design.md` — UI/UX, màu, luồng, câu chữ
6. `docs/kiro-prompts.md` — việc được giao theo thứ tự

Tóm tắt 3 dòng: Momchi là trợ lý AI chạy trên Quỹ MoMo có sẵn — lập kế hoạch Quỹ + quy tắc từ lịch sử
thanh toán, trừ đúng Quỹ khi thanh toán (có ví đệm), ứng cứu khi cần tiền gấp; người dùng luôn là chủ.
"Moni" là trợ thủ AI quản lý chi tiêu có sẵn trong app MoMo (nhìn lại tiền đã đi đâu) — không phải app vay.
