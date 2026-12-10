import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import { ChatBubbleView } from "../../src/components/chat/ChatBubble";
import { ProposalLink } from "../../src/components/chat/ChatMessageList";
import { SessionList } from "../../src/components/chat/ChatSessions";
import { sessionTime } from "../../src/lib/chat";
import {
  bubbleHiddenOnMobile,
  isBubbleOpen,
  setBubbleOpen,
  shouldShowBubble,
} from "../../src/lib/chatBubble";
import type { ChatMessage, ChatSessionInfo, Proposal } from "../../src/lib/types";
import { useChatThread } from "../../src/lib/useChatThread";

function Harness({ open, messages = [], unread = false, loading = false, hiddenOnMobile = false }: {
  open: boolean;
  messages?: ChatMessage[];
  unread?: boolean;
  loading?: boolean;
  hiddenOnMobile?: boolean;
}) {
  const thread = useChatThread("sinhvien", messages);
  return (
    <ChatBubbleView
      open={open}
      unread={unread}
      loading={loading}
      thread={thread}
      hiddenOnMobile={hiddenOnMobile}
    />
  );
}

const html = (el: JSX.Element) => renderToStaticMarkup(<StaticRouter location="/home">{el}</StaticRouter>);

const prop = (id: string, status: Proposal["status"]): Proposal => ({
  id,
  kind: "create_fund",
  payload: {},
  reason: "",
  if_not: "",
  status,
});

describe("Bong bóng chat Momchi", () => {
  it("đóng: chỉ có nút tròn aria-label, không có khung hội thoại", () => {
    const out = html(<Harness open={false} />);
    expect(out).toContain('aria-label="Chat với Momchi"');
    expect(out).toContain('aria-expanded="false"');
    expect(out).toContain("size-14");
    expect(out).toContain("fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+88px)]");
    expect(out).toContain("lg:right-6 lg:bottom-6");
    expect(out).not.toContain('role="dialog"');
    expect(out).not.toContain("<textarea");
  });

  it("mở: khung hội thoại có tên, 3 nút ở đầu, gợi ý khi chưa có tin, ô nhập", () => {
    const out = html(<Harness open />);
    expect(out).toContain('role="dialog"');
    expect(out).toContain('aria-label="Chat với Momchi"');
    for (const l of ["Cuộc trò chuyện mới", "Mở toàn màn hình", "Thu nhỏ"]) {
      expect(out).toContain(`aria-label="${l}"`);
    }
    for (const s of [
      "Tháng này mình tiêu nhiều nhất vào đâu?",
      "Còn đủ tiền tới kỳ lương không?",
      "Ghi giúp mình 50k tiền mặt ăn trưa",
    ]) {
      expect(out).toContain(s);
    }
    expect(out).toContain("<textarea");
    expect(out).toContain('aria-label="Gửi"');
    expect(out).toContain("lg:w-[360px]");
    expect(out).toContain("lg:h-[520px]");
    expect(out).toContain("h-[80dvh]");
  });

  it("có tin nhắn: không còn gợi ý; Lời dặn hiện gọn kèm link Xem để duyệt", () => {
    const out = html(
      <Harness
        open
        messages={[
          { role: "user", text: "Ghi 50k ăn trưa", proposals: [] },
          { role: "assistant", text: "Momchi soạn xong rồi.", proposals: [prop("p1", "pending")] },
        ]}
      />,
    );
    expect(out).not.toContain("Còn đủ tiền tới kỳ lương không?");
    expect(out).toContain("Ghi 50k ăn trưa");
    expect(out).toContain("Momchi soạn 1 việc cần bạn duyệt.");
    expect(out).toContain("Xem để duyệt");
    expect(out).toContain('href="/actions"');
  });

  it("chưa đọc: chấm báo chỉ hiện khi khung đóng; màn có thanh đáy: ẩn ở điện thoại", () => {
    expect(html(<Harness open={false} unread />)).toContain("chat-unread");
    expect(html(<Harness open unread />)).not.toContain("chat-unread");
    expect(html(<Harness open={false} hiddenOnMobile />)).toContain("max-lg:hidden");
    expect(html(<Harness open={false} />)).not.toContain("max-lg:hidden");
  });

  it("đang tải: báo đang mở cuộc trò chuyện, chưa gợi ý", () => {
    const out = html(<Harness open loading />);
    expect(out).toContain("Momchi đang mở cuộc trò chuyện");
    expect(out).not.toContain("Gợi ý câu hỏi");
  });

  it("không emoji", () => {
    const out = html(<Harness open />);
    expect(out).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("shouldShowBubble", () => {
  const ok = { loggedIn: true, planApproved: true };
  it("hiện ở các màn trong ứng dụng", () => {
    for (const p of ["/home", "/funds", "/funds/an-uong", "/history", "/actions", "/me", "/family", "/rescue"]) {
      expect(shouldShowBubble(p, ok)).toBe(true);
    }
    expect(shouldShowBubble("/home/", ok)).toBe(true);
  });
  it("ẩn ở /chat, /start và màn công khai", () => {
    for (const p of ["/chat", "/chat/", "/start", "/", "/signup", "/con", "/qr-demo"]) {
      expect(shouldShowBubble(p, ok)).toBe(false);
    }
  });
  it("ẩn khi chưa chọn hồ sơ", () => {
    expect(shouldShowBubble("/home", { loggedIn: false, planApproved: true })).toBe(false);
  });
  it("onboarding: ẩn khi chưa duyệt kế hoạch, hiện sau khi duyệt", () => {
    for (const p of ["/insights", "/plan", "/simulate"]) {
      expect(shouldShowBubble(p, { loggedIn: true, planApproved: false })).toBe(false);
      expect(shouldShowBubble(p, ok)).toBe(true);
    }
    // chưa duyệt kế hoạch vẫn chat được ở các màn thường
    expect(shouldShowBubble("/home", { loggedIn: true, planApproved: false })).toBe(true);
  });
  it("điện thoại: ẩn ở màn có thanh hành động dính đáy", () => {
    for (const p of ["/plan", "/insights", "/simulate", "/transfer", "/pay"]) expect(bubbleHiddenOnMobile(p)).toBe(true);
    expect(bubbleHiddenOnMobile("/home")).toBe(false);
  });
  it("trạng thái mở / đóng giữ ở mức module", () => {
    expect(isBubbleOpen()).toBe(false);
    setBubbleOpen(true);
    expect(isBubbleOpen()).toBe(true);
    setBubbleOpen(false);
    expect(isBubbleOpen()).toBe(false);
  });
});

describe("Danh sách cuộc trò chuyện", () => {
  const sessions: ChatSessionInfo[] = [
    { id: "s-abc", title: "Tháng này mình tiêu nhiều nhất", started_at: "2026-11-02T09:00:00", last_at: "2026-11-02T09:30:00", count: 4, current: true },
    { id: "legacy", title: "Cuộc trò chuyện", started_at: null, last_at: null, count: 2, current: false },
  ];
  it("mỗi cuộc là một nút: tiêu đề, giờ, số tin, đánh dấu đang dùng", () => {
    const out = html(<SessionList sessions={sessions} onOpen={() => undefined} />);
    expect(out).toContain('aria-label="Các cuộc trò chuyện"');
    expect(out).toContain("Tháng này mình tiêu nhiều nhất");
    expect(out).toContain("02/11 09:30 · 4 tin · Đang dùng");
    expect(out).toContain("2 tin");
    expect((out.match(/<button/g) ?? []).length).toBe(2);
  });
  it("chưa có cuộc nào: báo trống", () => {
    expect(html(<SessionList sessions={[]} onOpen={() => undefined} />)).toContain("Chưa có cuộc trò chuyện nào");
  });
  it("sessionTime", () => {
    expect(sessionTime("2026-11-02T09:05:00+07:00")).toBe("02/11 09:05");
    expect(sessionTime(null)).toBe("");
    expect(sessionTime("hỏng")).toBe("");
  });
  it("ProposalLink: đã xử lý thì không còn link", () => {
    const out = html(<ProposalLink proposals={[prop("p", "approved")]} />);
    expect(out).toContain("đã được xử lý");
    expect(out).not.toContain("Xem để duyệt");
  });
});
