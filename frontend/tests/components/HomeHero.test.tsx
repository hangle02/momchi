import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import type { ActionLog, Fund, UserState } from "../../src/lib/types";
import FundCarousel, { FundTile, fundStatusLine } from "../../src/components/home/FundCarousel";
import HeroBalance from "../../src/components/home/HeroBalance";
import ProposalsEmptyBar from "../../src/components/home/ProposalsEmptyBar";
import QuickActions from "../../src/components/home/QuickActions";
import { HomeApproved, MonthCompareLine, TodayBanner } from "../../src/pages/Home";

function fund(id: string, name: string, balance: number, over: Partial<Fund> = {}): Fund {
  return {
    id,
    name,
    emoji: "",
    type: "spending",
    balance,
    interest_on: false,
    categories: [],
    ai_locked: false,
    ...over,
  };
}

const funds: Fund[] = [
  fund("nha", "Quỹ Nhà & Hóa đơn", 1_442_000, { type: "bills", categories: ["nha_o"] }),
  fund("an-uong", "Quỹ Ăn uống", 2_100_000, { categories: ["an_uong"] }),
  fund("du-phong", "Quỹ Dự phòng", 3_000_000, { type: "buffer" }),
];

const wrap = (el: JSX.Element) => renderToStaticMarkup(<StaticRouter location="/home">{el}</StaticRouter>);

describe("Thẻ tổng tiền (hero)", () => {
  const html = wrap(
    <HeroBalance total={6_542_000} wallet={200_000} float={200_000}>
      <p>An tâm đến ngày 5/11, lúc có tiền về.</p>
    </HeroBalance>,
  );

  it("thẻ hồng nhạt theo design.md ở mọi cỡ màn: không gradient hồng tím, không chữ trắng", () => {
    expect(html).not.toContain("hero-from");
    expect(html).not.toContain("text-white");
    expect(html).toContain("radial-gradient(130%_140%_at_100%_0%,#f4bdd5");
    expect(html).toContain("text-ink");
    expect(html).toContain("Tổng tiền trong các Quỹ");
    expect(html).toContain("giữ sẵn");
  });

  it("không còn thanh chia màu dưới số tổng", () => {
    expect(html).not.toContain("data-share-bar");
    expect(html).not.toContain("data-seg");
  });
});

describe("Dòng Nhìn lại tháng trong thẻ", () => {
  it("có viền trên, chữ và mũi tên đứng sát nhau, cao tối thiểu 44px", () => {
    const html = wrap(
      <MonthCompareLine
        c={{ category: "giai_tri", label: "Giải trí", current: 1, previous: 2, pct: -50, mode: "full", currentLabel: "tháng 10", previousLabel: "tháng 9" }}
      />,
    );
    expect(html).toContain("border-t");
    expect(html).toContain("min-h-11");
    expect(html).not.toContain("flex-1");
  });
});

describe("Lối tắt trên điện thoại", () => {
  const html = wrap(<QuickActions className="lg:hidden" />);
  it("4 đường dẫn có tên, lưới 4 cột, ẩn từ lg", () => {
    expect(html).toContain("grid-cols-4");
    expect(html).toContain("lg:hidden");
    expect(html).toContain('href="/pay?mode=income"');
    expect(html).toContain('href="/transfer"');
    expect(html).toContain('href="/rescue"');
    expect(html).toContain('href="/family"');
    for (const l of ["Nạp tiền", "Chuyển quỹ", "Cần tiền gấp", "Nhà Mình"]) expect(html).toContain(l);
    expect((html.match(/<a /g) ?? []).length).toBe(4);
  });
  it("nút tròn 48px, trung tính (không hồng)", () => {
    expect(html).toContain("size-12");
    expect(html).not.toContain("bg-brand");
  });
});

describe("Dải Quỹ ngang", () => {
  const coverage = { nha: 1.4, "an-uong": 0.5, "du-phong": 2 };
  const needs = {
    nha: { need: 1_000_000, until: "2026-11-06", basis: "bills" as const, balance: 1_442_000 },
    "an-uong": { need: 3_000_000, until: "2026-11-05", basis: "rhythm" as const, balance: 2_100_000 },
    "du-phong": { need: 1_000_000, until: "2026-11-05", basis: "rhythm" as const, balance: 3_000_000 },
  };
  const html = wrap(<FundCarousel funds={funds} coverage={coverage} needs={needs} className="lg:hidden" />);

  it("mỗi thẻ là đường dẫn tới /funds/:id, có thẻ cuối Xem tất cả → /funds", () => {
    for (const f of funds) expect(html).toContain(`href="/funds/${f.id}"`);
    expect(html).toContain('href="/funds"');
    expect(html).toContain("Xem tất cả");
    expect(html).toContain("snap-x");
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("scroll-px-4");
    expect(html).toContain("Quỹ Ăn uống");
  });

  it("thẻ máy tính dùng chung FundTile (cùng kiểu thẻ ở màn Quỹ)", () => {
    const tile = wrap(<FundTile fund={funds[0]} coverage={1.4} need={needs.nha} />);
    expect(tile).toContain(`href="/funds/${funds[0].id}"`);
    expect(tile).toContain("linear-gradient(135deg");
    expect(tile).toContain("Đủ cho hóa đơn");
  });

  it("thẻ giống thẻ ở màn Quỹ: ảnh bìa pastel, logo MoMo, hình đã đổi được giữ", () => {
    expect(html).toContain("linear-gradient(135deg");
    expect(html).toContain("rounded-[20px]");
    const custom = wrap(<FundCarousel funds={funds} coverage={coverage} customCovers={{ nha: "fun" }} />);
    const plain = wrap(<FundCarousel funds={funds} coverage={coverage} />);
    expect(custom).not.toEqual(plain);
  });

  it("dòng trạng thái ngắn", () => {
    expect(fundStatusLine(funds[2], 2, needs["du-phong"])).toEqual({ status: "ok", text: "Đủ đến 5/11" });
    expect(fundStatusLine(funds[1], 0.5, needs["an-uong"])).toEqual({ status: "tight", text: "Cần vun vén" });
    expect(fundStatusLine(funds[0], 1.4, needs.nha)?.text).toBe("Đủ cho hóa đơn");
    expect(fundStatusLine(funds[0], undefined, undefined)).toBeNull();
    expect(html).toContain("Đủ đến 5/11");
  });
});

describe("Việc cần duyệt rỗng", () => {
  it("một dòng mỏng + lối tới lịch sử duyệt", () => {
    const html = wrap(<ProposalsEmptyBar className="hidden lg:flex" />);
    expect(html).toContain("Không có việc cần duyệt");
    expect(html).toContain('href="/actions"');
    expect(html).toContain(">Lịch sử<");
    expect(html).toContain("hidden lg:flex");
    expect(html).not.toContain("card");
  });
});

describe("Dải Hôm nay Momchi đã …", () => {
  const act: ActionLog = {
    id: "a1",
    at: "2026-11-02T08:00:00",
    action: "income_split",
    payload: { amount: 10_000_000, moves: [1, 2, 3] },
    undone: false,
    undo_until: null,
  } as unknown as ActionLog;
  const html = wrap(<TodayBanner user="vanphong" today="2026-11-02" actions={[act]} onUndone={() => {}} />);

  it("có dấu Momchi, nút Xem lại căn giữa, nút đóng, chỉ hiện dưới lg", () => {
    expect(html).toContain("Hôm nay Momchi đã chia 10tr vào 3 Quỹ");
    expect(html).toContain("<svg"); // MomchiMark
    expect(html).toContain('viewBox="0 0 28 28"');
    expect(html).toContain("items-center");
    expect(html).toContain("Xem lại");
    expect(html).toContain('aria-label="Đóng"');
    expect(html).toContain("lg:hidden");
  });

  it("không có việc hôm nay thì không hiện", () => {
    expect(wrap(<TodayBanner user="vanphong" today="2026-11-03" actions={[act]} onUndone={() => {}} />)).toBe("");
  });
});

describe("Thứ tự các khối trên Tổng quan", () => {
  const state = {
    user_id: "vanphong",
    today: "2026-11-02",
    funds,
    wallet_balance: 200_000,
    rules: [],
    advances: [],
    plan_approved: true,
  } as unknown as UserState;
  const html = wrap(<HomeApproved user="vanphong" state={state} />);

  it("thẻ tổng tiền → lối tắt → Các Quỹ của bạn → Sắp tới", () => {
    const at = (s: string) => html.indexOf(s);
    expect(at('id="total"')).toBeGreaterThan(-1);
    expect(at('aria-label="Lối tắt"')).toBeGreaterThan(at('id="total"'));
    expect(at('id="funds-grid"')).toBeGreaterThan(at('aria-label="Lối tắt"'));
    expect(at('id="home-upcoming"')).toBeGreaterThan(at('id="funds-grid"'));
  });

  it("dải Quỹ ngang cho điện thoại, lưới cho desktop; chưa dùng Nhà Mình thì không có thẻ Nhà Mình", () => {
    expect(html).toContain("snap-x");
    expect(html).toContain("hidden lg:block");
    expect(html).not.toContain('aria-label="Đóng thẻ Nhà Mình"');
    expect(html).not.toContain('aria-label="Nhà Mình"');
  });
});
