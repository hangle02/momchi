"""Rules: Momchi giữ luật giúp người dùng.

- routing.py   ✅ trừ đúng Quỹ khi thanh toán, ví đệm đề xuất (spec: payment-routing)
- routing_llm.py ✅ LLM phân loại lô giao dịch lạ, cache theo merchant (spec: payment-routing)
- payment.py   ✅ áp dụng quyết định theo AutonomySettings → RouteResult (spec: payment-routing)
- engine.py    ✅ rule engine theo ngày, cổng quyền AutonomySettings, độ phủ (spec: rule-engine)
- simulator.py ✅ mô phỏng 30 ngày, bảo toàn tiền (spec: rule-engine)
- rescue.py    Cần tiền gấp, ứng cứu 2 lớp (spec: rescue)
"""
