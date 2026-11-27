import { describe, expect, it } from "vitest";
import { callName, labSession, totals, traceSource } from "../../src/lib/aiLab";
import type { RequestTrace } from "../../src/lib/aiLab";

function trace(over: Partial<RequestTrace>): RequestTrace {
  return {
    at: "2026-11-26T12:00:00",
    method: "POST",
    endpoint: "chat",
    status: 200,
    ms: 1200,
    provider: "bedrock",
    model: "global.anthropic.claude-haiku-4-5-20251001-v1:0",
    calls: [{ label: "chat", in_tokens: 1000, out_tokens: 100, usd: 0.0015 }],
    notes: {},
    usd: 0.0015,
    ...over,
  };
}

describe("traceSource: ai viết ra kết quả", () => {
  it("kế hoạch theo plan_source", () => {
    expect(traceSource(trace({ endpoint: "plan", notes: { plan_source: "llm" } })).tone).toBe("ai");
    expect(traceSource(trace({ endpoint: "plan", notes: { plan_source: "cache" } })).tone).toBe(
      "ai",
    );
    expect(traceSource(trace({ endpoint: "plan", notes: { plan_source: "fallback" } }))).toEqual({
      label: "Kế hoạch mẫu (code)",
      tone: "template",
    });
  });

  it("chat: AI thật / giả lập / lỗi / không gọi", () => {
    expect(traceSource(trace({})).tone).toBe("ai");
    expect(traceSource(trace({ provider: "mock" })).tone).toBe("mock");
    expect(traceSource(trace({ calls: [{ label: "chat", error: "Throttling" }] })).tone).toBe(
      "template",
    );
    expect(traceSource(trace({ calls: [] })).tone).toBe("none");
  });

  it("rescue: không có lượt viết lời nào thành công thì là câu mẫu", () => {
    const t = trace({ endpoint: "rescue", notes: { rescue_text_llm_calls: 0 } });
    expect(traceSource(t).tone).toBe("template");
  });
});

describe("totals + tên lượt gọi + phiên", () => {
  it("cộng token, chi phí, request chậm nhất", () => {
    const sum = totals([trace({}), trace({ ms: 4000, usd: 0.01, calls: [] })]);
    expect(sum).toMatchObject({ requests: 2, calls: 1, inTokens: 1000, outTokens: 100 });
    expect(sum.usd).toBeCloseTo(0.0115, 6);
    expect(sum.slowestMs).toBe(4000);
  });

  it("tên dễ hiểu, phiên hợp lệ với backend", () => {
    expect(callName("submit_plan")).toBe("Lập kế hoạch Quỹ");
    expect(callName("khac")).toBe("khac");
    expect(labSession("freelancer")).toMatch(/^[A-Za-z0-9-]{1,64}$/);
  });
});
