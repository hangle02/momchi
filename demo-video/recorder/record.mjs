#!/usr/bin/env node
// Quay app Momchi THẬT cho video demo (VD-5). Xuất public/clips/<id>.mp4 (30 fps, 780 × 1688 = màn 390 × 844 @2x)
// và <id>.fx.json { rects } cho mọi cảnh kind "app" / "two" của src/timeline.ts.
//
//   node recorder/record.mjs            → quay tất cả
//   node recorder/record.mjs 2-4 2-5    → chỉ ghi lại các cảnh này (vẫn chạy cả luồng để có đúng trạng thái dữ liệu,
//                                         nhưng các cảnh khác chạy nhanh, không quay)
//
// Tên file: cảnh "app" → <id>.mp4. Cảnh "two" → <id>.me.mp4 (máy ba mẹ, trái) + <id>.con.mp4 (máy con, phải)
// cùng <id>.me.fx.json / <id>.con.fx.json, đúng tên mà src/components/PhoneLayer.tsx và scripts/scan-clips.mjs đọc.
// Cảnh "app" có `child` trong timeline (4-1, 4-2, 5-1) là màn của con: quay trang /con vào <id>.mp4.
//
// Cách chạy: tự bật backend (LLM_PROVIDER=mock, STORE_BACKEND=memory, cổng 8020) và Vite (cổng 5180, API_TARGET),
// mở Chrome headless, đăng nhập demo_an / momchi2026 (An, persona vanphong), xóa localStorage trước khi quay.
// Cảnh "two": hai trang cùng browser context (chung localStorage, tự đồng bộ qua sự kiện storage):
// ba mẹ ở /family?viewer=parent, con ở /con?code=<mã mời>. Mọi thứ tắt khi xong.
//
// Thứ tự quay theo timeline (các cảnh sau cần trạng thái do các cảnh trước dựng nên: luôn chạy cả luồng).
// Các bước chuẩn bị không quay (tạo Na, Bi, "nhảy" tới 1/12, đổi trang) nằm trong `prep` của từng cảnh.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SCREEN, VIDEO, connectCdp, launchChrome, openPage, scanBackendLog, sleep, startServers, stopAll } from "./cdp.mjs";
import { Cam, Scene, readTimeline } from "./clip.mjs";

const BACKEND_PORT = 8020;
const FRONTEND_PORT = 5180;
const OUT = path.join(VIDEO, "public", "clips");
const CREDS = { username: "demo_an", password: "momchi2026" };
const ONLY = new Set(process.argv.slice(2).filter((a) => !a.startsWith("-")));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ───────────────────────── Selector ngắn ─────────────────────────
const NAV = (href) => ({ css: `nav[aria-label="Điều hướng chính"] a[href="${href}"]` });
const BTN = (text, o = {}) => ({ css: "button", text, ...o });
const LINK = (text, o = {}) => ({ css: "a", text, ...o });

// ───────────────────────── Trợ giúp dữ liệu Nhà Mình (bước chuẩn bị, không quay) ─────────────────────────
/** Chạy trong trang: nạp family.ts thật của Vite và biến đổi state Nhà Mình lưu ở localStorage. */
async function famEdit(page, body) {
  await page.eval(`(async () => {
    const F = await import('/src/lib/family.ts');
    const owner = localStorage.getItem('momchi:user');
    const key = 'momchi:family:' + owner;
    let s = JSON.parse(localStorage.getItem(key));
    ${body}
    localStorage.setItem(key, JSON.stringify(s));
  })()`);
}
const famRead = (page) => page.eval(`JSON.parse(localStorage.getItem('momchi:family:' + localStorage.getItem('momchi:user')))`);

// ───────────────────────── Các cảnh ─────────────────────────
// Mỗi cảnh: prep (không quay) + act (quay). `W` = { P: máy ba mẹ, C: máy con, base, codes, soft }.
const SCENES = {
  "1-1": {
    // Momchi hiểu bạn: đọc các nhận xét, cuộn tới "Nhịp chi & chu kỳ mua".
    act: async ({ P }, S) => {
      await S.at(1.0);
      await P.reveal({ text: "Nhịp chi & chu kỳ mua" }, { topFrac: 0.1, ms: 1100, force: true });
    },
  },

  "1-2": {
    // Kế hoạch Quỹ → Mô phỏng 30 ngày → Hỏi trước khi làm → Duyệt kế hoạch.
    // Bước "Xem kế hoạch" (chờ kế hoạch ra) nằm ở prep, không quay: clip bắt đầu từ trang Kế hoạch (như clip 1-3 cũ).
    prep: async ({ P }) => {
      await P.click(BTN("Xem kế hoạch"));
      await P.waitFor(BTN("Vì sao?"), 60000);
      await P.scrollTo(0);
    },
    act: async ({ P }, S) => {
      await S.at(0.1);
      await P.click(BTN("Mô phỏng", { exact: true }));
      await S.skip(() => P.waitText("Nếu áp dụng từ tháng trước", 60000));
      await P.scrollTo(0);
      await S.at(1.3);
      await P.reveal({ text: "Bước cuối: Momchi được làm gì?" }, { topFrac: 0.1, ms: 1100, force: true });
      await S.at(3.6);
      await P.click(BTN("Duyệt kế hoạch"));
      await S.skip(() => P.waitText("Các Quỹ của bạn", 60000));
      await P.scrollTo(0);
    },
  },

  "2-1": {
    // Lương về: Tổng quan → "Có tiền về? Ghi tiền vào" → 15.000.000 "Lương công ty" → Ghi lại → về Tổng quan:
    // "Hôm nay Momchi đã chia 15tr vào 6 Quỹ", số dư đổi. Không tua đồng hồ.
    // Chuẩn bị (không quay): đặt "Chia tiền khi có tiền về" và "Quét phần dư cuối ngày" thành "Tự làm, báo sau"
    // (mặc định "Hỏi trước" thì khoản lương chỉ thành Lời dặn chờ duyệt, không có dòng "Hôm nay Momchi đã chia").
    prep: async ({ P }) => {
      await P.goto(`${W.base}/permissions`);
      await P.waitText("Chia tiền khi có tiền về");
      await P.click(BTN("Tự làm, báo sau", { nth: 4 }));
      await sleep(200);
      await P.click(BTN("Tự làm, báo sau", { nth: 3 }));
      await sleep(200);
      await P.click(BTN("Lưu quyền"));
      await P.waitText("đã lưu quyền", 8000);
      await P.goto(`${W.base}/home`);
      await P.waitText("Lịch tiền tới ngày lương", 20000);
      await sleep(1200);
      await P.scrollTo(0);
    },
    act: async ({ P }, S) => {
      await S.at(0.1);
      await P.reveal({ css: "a", text: "Có tiền về? Ghi tiền vào" }, { topFrac: 0.45, ms: 900, force: true });
      await S.at(1.5);
      await P.click({ css: "a", text: "Có tiền về? Ghi tiền vào" });
      await P.waitFor({ css: "input[inputmode=numeric]" });
      await P.scrollTo(0);
      await S.at(2.0);
      await P.type({ css: "input[inputmode=numeric]" }, "15000000", { delay: 22 });
      await S.at(2.6);
      await P.type({ fieldLabel: "Nhận từ" }, "Lương công ty", { delay: 14 });
      await S.at(3.5);
      await P.click(BTN("Ghi lại"));
      await W.soft("ghi lương", () => P.waitText("Momchi chia vào", 10000));
      await S.at(4.4);
      await P.click(NAV("/home"));
      await W.soft("dòng đã chia", () => P.waitText("Hôm nay Momchi đã", 10000));
      await P.scrollTo(0);
      await sleep(100);
      await S.rect("split", P, { css: "section[aria-label='Việc Momchi đã làm hôm nay']" });
    },
  },

  "2-2": {
    // Trang Quỹ: lưới Quỹ, cuộn tới biểu đồ tròn "Tiền đang nằm ở đâu", lên lại, chạm Quỹ Ăn uống.
    act: async ({ P }, S) => {
      await S.at(0.1);
      await P.click(NAV("/funds"));
      await P.waitText("Danh sách quỹ");
      await P.scrollTo(0);
      await S.at(1.4);
      await P.reveal({ text: "Tiền đang nằm ở đâu" }, { topFrac: 0.1, ms: 700, force: true });
      await sleep(80);
      await S.rect("donut", P, { css: "section", text: "Tiền đang nằm ở đâu" });
      await S.at(5.0);
      await P.smoothScroll(0, 600);
      await sleep(80);
      await S.rect("fund", P, LINK("Quỹ Ăn uống"));
      await S.at(6.6);
      await P.click(LINK("Quỹ Ăn uống"));
    },
  },

  "2-3": {
    // Quét QR Phở Thìn 60k → Quỹ Ăn uống (chọn sẵn). (Clip dùng lại từ clips-old/v2/2-1; bước này chỉ chạy để dựng trạng thái.)
    act: async ({ P }, S) => {
      await S.at(0.05);
      await P.click(NAV("/pay"));
      await P.waitText("Quét mã QR");
      await P.scrollTo(0);
      await S.at(0.6);
      await P.click(BTN("Quét mã QR"));
      await P.waitFor(BTN("Phở Thìn"));
      await S.rect("qr", P, BTN("Phở Thìn"));
      await S.at(3);
      await P.click(BTN("Phở Thìn"));
      await P.waitFor({ css: "section[aria-labelledby=qr-title] button", text: "Thanh toán" });
      await S.at(5);
      await P.click({ css: "section[aria-labelledby=qr-title] button", text: "Thanh toán" });
      await W.soft("QR đã thanh toán", () => P.waitText("Đã thanh toán", 8000));
    },
  },

  "2-4": {
    // GrabFood 85k tự trừ ví → ví đệm trả trước, Momchi nạp lại từ đúng Quỹ. (Clip dùng lại từ clips-old/v2/2-2.)
    act: async ({ P }, S) => {
      await P.reveal(BTN("", { label: "Giả lập đơn GrabFood 85k" }), { topFrac: 0.3, ms: 400, force: true });
      await S.at(1.5);
      await P.click(BTN("", { label: "Giả lập đơn GrabFood 85k" }));
      await W.soft("ví đệm nạp lại", () => P.waitText("trả trước, Momchi nạp lại", 8000));
      await sleep(250);
      await P.reveal({ text: "trả trước, Momchi nạp lại" }, { topFrac: 0.3, ms: 500 });
    },
  },

  "2-5": {
    // Tổng quan: Lịch tiền tới ngày lương → chạm ngày đóng tiền nhà (6/11) rồi ngày tiền về (5/11).
    prep: async ({ P }) => {
      await P.click(NAV("/home"));
      await P.waitText("Lịch tiền tới ngày lương", 20000);
      await sleep(900);
      await P.scrollTo(0);
    },
    act: async ({ P }, S) => {
      await S.at(0.1);
      await P.reveal({ text: "Lịch tiền tới ngày lương" }, { topFrac: 0.07, ms: 900, force: true });
      await S.at(1.8);
      await P.click({ css: "button[aria-label^='Ngày 6/11']" });
      await sleep(150);
      await S.rect("rent", P, { css: "section[aria-labelledby=money-calendar] .well" });
      await S.at(4.8);
      await P.click({ css: "button[aria-label^='Ngày 5/11']" });
      await sleep(150);
      await S.rect("income", P, { css: "section[aria-labelledby=money-calendar] .well" });
    },
  },

  "2-6": {
    // Chi tiết Quỹ Đồ dùng cá nhân: chu kỳ Watsons (lần tới 7/11), đã để dành, nhắc trước 5 ngày; rồi Tổng quan: thẻ nhắc
    // "Đồ dùng sắp hết" có ngày sale (Chi tiết Quỹ không có ngày sale, ngày sale chỉ nằm ở thẻ Lời dặn trên Tổng quan).
    prep: async ({ P }) => { await P.goto(`${W.base}/funds/do-dung`); await P.waitText("Quy tắc của Quỹ"); await sleep(600); await P.scrollTo(0); },
    act: async ({ P }, S) => {
      await S.at(0.9);
      await P.reveal({ text: "Quy tắc của Quỹ" }, { topFrac: 0.12, ms: 800, force: true });
      await sleep(80);
      await S.rect("cycle", P, { css: "li, p", text: "thường hết sau" });
      await S.at(5.0);
      await P.click(NAV("/home"));
      await S.skip(() => P.waitText("Sale gần nhất", 15000));
      await P.reveal({ text: "Đồ dùng ở Watsons sắp hết" }, { topFrac: 0.2, ms: 700, force: true });
      await sleep(80);
      await S.rect("sale", P, { css: "dl", text: "Sale gần nhất" });
    },
  },

  "2-7": {
    // Nhật ký vun vén trên Tổng quan: việc Momchi đã làm (chia lương có bù tiền hóa đơn, trừ đúng Quỹ, cất phần dư), lọc "Tiết kiệm".
    // Ứng dụng không có nút "sang ngày" cho người dùng cá nhân và không tự chạy quy tắc buổi tối, nên bước chuẩn bị
    // gọi chính API của app (POST /tick, phase "evening", ngày demo 2/11) để quy tắc "quét phần dư" chạy một lượt.
    prep: async ({ P }) => {
      await P.eval(`(async () => { const { api } = await import('/src/lib/api.ts'); const u = localStorage.getItem('momchi:user'); await api.tick(u, { phase: 'evening' }); })()`);
      await P.goto(`${W.base}/home`);
      await P.waitText("Nhật ký vun vén", 20000);
      await sleep(1200);
      await P.scrollTo(0);
    },
    act: async ({ P }, S) => {
      await S.at(0.2);
      await P.reveal({ text: "Nhật ký vun vén" }, { topFrac: 0.1, ms: 1100, force: true });
      await S.at(2.6);
      await P.click({ css: "section[aria-labelledby=home-log] button[aria-pressed]", text: "Tiết kiệm" });
      await sleep(150);
      await S.rect("log", P, { css: "section[aria-labelledby=home-log] ol > li", nth: 0 });
    },
  },

  "2-8": {
    // Cần tiền gấp: "Điện thoại vỡ màn hình", 1,5 triệu, "Cần" → phương án → Xem chi tiết → "Lấy từ đâu" (thanh gom đầy).
    // Chỉ xem phương án, không bấm "Gom & thanh toán".
    prep: async ({ P }) => { await P.goto(`${W.base}/rescue`); await P.scrollTo(0); },
    act: async ({ P }, S) => {
      await S.at(0.2);
      await P.type({ placeholder: "VD 1,5tr" }, "1500000", { delay: 18 });
      await S.at(0.9);
      await P.type({ placeholder: "VD điện thoại" }, "Điện thoại vỡ màn hình", { delay: 14 });
      await S.at(1.9);
      await P.click(BTN("Cần", { exact: true }));
      await S.at(2.4);
      await P.click(BTN("Momchi tìm cách giúp"));
      await S.skip(() => P.waitText("Gom & thanh toán", 60000));
      await P.scrollTo(0);
      await S.at(3.3);
      await P.click(BTN("Xem chi tiết"));
      await sleep(250);
      await W.soft("lấy từ đâu", () => P.reveal({ text: "Lấy từ đâu" }, { topFrac: 0.12, ms: 800, force: true }));
      await sleep(80);
      await S.rect("gather", P, { css: "#rescue-details > div", nth: 0 });
      const t = await P.pageText();
      if (!t.includes("Đã gom")) W.note("2-8: không thấy khối 'Đã gom' (thanh gom)");
    },
  },

  "2-9": {
    // Chat: tin nhắn mượn tiền lạ → Momchi nhắc kiểm trước. Hai phách đầu bị chữ GlitchSlice "Mượn gấp?" che.
    prep: async ({ P }) => { await P.goto(`${W.base}/chat`); await P.waitFor({ css: "textarea" }); await P.scrollTo(0); },
    act: async ({ P }, S) => {
      await S.at(2.0);
      await P.type({ css: "textarea" }, "Bạn thân nhắn Zalo mượn gấp 2 triệu, chuyển giúp mình không?", { delay: 14 });
      await S.at(3.7);
      await P.click(BTN("", { label: "Gửi" }));
      await W.soft("Momchi trả lời mượn gấp", () => P.waitText("Nghe gấp vậy", 15000));
      await sleep(250);
      await P.scrollTo(0);
      await S.at(4.8);
      await S.rect("check", P, { text: "Nghe gấp vậy", up: "[class*='rounded']" });
    },
  },

  "3-1": {
    // Tổng quan có dải "Tính năng mới: Nhà Mình" → Khám phá → "Con học xa nhà" → tên, tuổi → sửa tiền tháng, trọ
    // → Tạo và mời con → lời mời QR. (Hai cảnh cũ 2-1 + 2-2 gộp thành 12 phách.)
    act: async ({ P }, S) => {
      await S.at(0.05);
      await P.click(NAV("/home"));
      await P.waitText("Các Quỹ của bạn");
      await P.scrollTo(0);
      await S.at(0.7);
      await P.reveal({ css: "section[aria-label='Tính năng mới: Nhà Mình']" }, { topFrac: 0.3, ms: 500 });
      await S.at(1.9);
      await P.click(LINK("Khám phá"));
      await P.waitText("Bạn muốn dùng Nhà Mình cho việc gì?");
      await P.scrollTo(0);
      await S.at(3.0);
      await P.click({ css: "label", text: "Con học xa nhà" });
      await P.waitText("Momchi điền sẵn");
      await S.at(3.9);
      await P.type({ fieldLabel: "Tên con" }, "Minh", { delay: 35 });
      await S.at(4.6);
      await P.type({ fieldLabel: "Tuổi" }, "18", { delay: 35, clear: true });
      await S.at(5.4);
      await P.click(BTN("Sửa", { exact: true }));
      await P.waitText("Tiền mỗi tháng");
      await S.at(6.0);
      await P.type({ fieldLabel: "Tiền mỗi tháng" }, "4500000", { delay: 25, clear: true });
      await S.at(7.1);
      await P.type({ fieldLabel: "Tiền trọ" }, "1800000", { delay: 25, clear: true });
      await S.at(8.3);
      await P.click(BTN("Xong", { exact: true }));
      await sleep(120);
      await P.reveal(BTN("Tạo và mời con"), { topFrac: 0.6, ms: 350 });
      await S.at(9.2);
      await P.click(BTN("Tạo và mời con"));
      await P.waitText("Mời Minh");
      await P.scrollTo(0);
    },
    after: async (W) => {
      const t = await W.P.pageText();
      W.codes.Minh = t.match(/NM-[A-Z0-9]+/)?.[0];
      log("Mã mời Minh:", W.codes.Minh);
    },
  },

  "3-2": {
    // Hai máy: bạn chờ; Minh nhận lời, chọn "Chỉ tổng chi tiêu".
    prep: async (W) => { await openPair(W, "Minh"); },
    act: async ({ P, C }, S) => {
      await S.at(1.2);
      await C.click({ css: "label", text: "Chỉ tổng chi tiêu" });
      await S.at(3.6);
      await C.click(BTN("Nhận lời mời"));
      await C.waitText("Hôm nay còn tiêu được");
      await S.at(5.0);
      await C.scrollTo(0);
      await P.waitText("Minh đang ổn");
    },
  },

  "3-3": {
    // Minh thấy một con số; bạn bấm "Sang ngày mai" tới ngày 5: trọ tự trả, biên nhận cho cả hai.
    act: async ({ P }, S) => {
      await S.at(1.2);
      for (let i = 0; i < 3; i++) {
        await P.click(BTN("Sang ngày mai"));
        await S.at(2.2 + i * 1.3);
      }
      await W.soft("biên nhận trọ", () => P.waitText("2 biên nhận", 5000));
      await S.at(7.0);
      await P.reveal({ css: "button[aria-expanded]", text: "Biên nhận" }, { topFrac: 0.35, ms: 800, force: true });
      await S.at(8.8);
      await P.click({ css: "button[aria-expanded]", text: "Biên nhận" });
    },
  },

  "3-4": {
    // Na (tiêu vặt): mua sách 300k vượt ngưỡng → bạn duyệt một chạm; rồi nạp game bị chặn, gợi ý "Xin ba mẹ?".
    // (Hai cảnh cũ 2-5 + 2-6 gộp thành 12 phách.) Tạo Na (13 tuổi) ở bước chuẩn bị, không ghi hình.
    prep: async (W) => {
      await addChildPrep(W, { scenario: "Tiền tiêu vặt", name: "Na", age: "13" });
      await openPair(W, "Na", { accept: true });
    },
    act: async ({ P, C }, S) => {
      await S.at(0.3);
      await C.reveal(BTN("Sách tham khảo"), { topFrac: 0.35, ms: 500, force: true });
      await S.at(1.3);
      await C.click(BTN("Sách tham khảo"));
      await P.waitFor(BTN("Duyệt", { exact: true }), 8000);
      await S.at(2.9);
      await P.click(BTN("Duyệt", { exact: true }));
      await S.at(4.0);
      await C.reveal({ css: "[role=status]" }, { topFrac: 0.3, ms: 400 });
      await S.at(5.6);
      await C.reveal(BTN("Nạp game"), { topFrac: 0.35, ms: 400, force: true });
      await S.at(6.6);
      await C.click(BTN("Nạp game"));
      await C.waitFor(BTN("Xin ba mẹ?"));
      await S.at(8.2);
      await C.click(BTN("Xin ba mẹ?"));
    },
  },

  "4-1": {
    // Máy của Minh: chủ trọ báo giá mới (bạn cập nhật ngầm) → "Ví có thể thiếu cho tiền trọ".
    prep: async (W) => { await jumpToDec(W); },
    act: async ({ P, C }, S) => {
      await S.at(1.4);
      await P.click(BTN("Cập nhật giá trọ"));
      await C.waitText("Ví có thể thiếu cho tiền trọ", 8000);
      await C.scrollTo(0);
    },
  },

  "4-2": {
    // Máy của Minh: chọn "Tháng này con hơi hụt chút ạ", không kèm số tiền → Nhắn ba mẹ.
    act: async ({ C }, S) => {
      await S.at(0.5);
      await C.reveal({ css: "button[role=radio]", text: "Tháng này con hơi hụt chút ạ" }, { topFrac: 0.4, ms: 450, force: true });
      await S.at(1.4);
      await C.click({ css: "button[role=radio]", text: "Tháng này con hơi hụt chút ạ" });
      await S.at(3.0);
      await C.click(BTN("Nhắn ba mẹ"));
      await C.waitText("Đã nhắn ba mẹ");
      await C.scrollTo(0);
    },
  },

  "4-3": {
    // Hai máy: bạn nhận lời nhắc (không phải hóa đơn), nút chính "Gọi con". Con: đã nhắn, không kèm số.
    prep: async ({ P }) => { await P.waitText("Gọi con"); },
    act: async ({ P, C }, S) => {
      await S.at(1.0);
      await P.reveal(BTN("Gọi con"), { topFrac: 0.45, ms: 600, force: true });
      await S.at(3.0);
      await C.smoothScroll(300, 800);
    },
  },

  "4-4": {
    // Bạn "Gửi chút tiền" kèm lời nhắn + sticker, chọn Quỹ để lấy → Minh nhận "Lời nhắn từ ba mẹ".
    // Chuẩn bị: hạn mức tự động mặc định 300k < 500k bạn gửi (khi đó khoản gửi thành Lời dặn chờ duyệt), nên nâng tạm lên 500k.
    prep: async (W) => {
      await W.P.goto(`${W.base}/permissions`);
      await W.P.click(BTN("500k", { nth: 0 }));
      await sleep(600);
      await W.P.click(BTN("Lưu quyền"));
      await sleep(700);
      await W.P.goto(`${W.base}/family?viewer=parent&child=c1`);
      await W.P.scrollTo(0);
    },
    act: async ({ P, C }, S) => {
      await S.at(0.4);
      await P.click(BTN("Gửi chút tiền"));
      await P.waitText("Lấy từ Quỹ của bạn");
      await S.at(2.0);
      await P.reveal({ css: "button[role=radio]", label: "Ngôi sao" }, { topFrac: 0.3, ms: 400, force: true });
      await P.click({ css: "button[role=radio]", label: "Ngôi sao" });
      await S.at(3.4);
      await P.click({ css: "button[role=radio]", text: "Ăn uống" });
      await S.at(4.6);
      await P.click(BTN("Gửi con"));
      await W.soft("bạn gửi tiền (trừ Quỹ)", () => P.waitFor(BTN("Gửi con"), 8000, { gone: true }));
      await S.at(6.6);
      await C.reveal({ text: "Lời nhắn từ ba mẹ" }, { topFrac: 0.15, ms: 900, force: true });
    },
  },

  "5-1": {
    // Máy của Bi: Quỹ Lì Xì, họ hàng quét QR vài lần, Quỹ đầy dần kèm lời chúc.
    // Chuẩn bị (không ghi hình): tạo Bi (7 tuổi, Lì xì), tua đồng hồ Nhà Mình tới 30/1/2027 để "Tết còn 7 ngày".
    prep: async (W) => {
      await addChildPrep(W, { scenario: "Lì xì", name: "Bi", age: "7" });
      await openPair(W, "Bi", { accept: true });
      await tuaToTet(W);
      const bi = (await famRead(W.P)).children.find((c) => c.name === "Bi");
      await W.P.goto(`${W.base}/family?viewer=parent&child=${bi.id}`);
      await W.P.scrollTo(0);
      await W.C.goto(`${W.base}/con?code=${encodeURIComponent(bi.invite)}`);
      await W.C.scrollTo(0);
    },
    act: async ({ C }, S) => {
      for (const t of [0.4, 1.3, 2.2]) {
        await S.at(t);
        await C.click({ css: "button", text: "Thử:" });
      }
      await S.at(2.9);
      await C.reveal({ text: "Lời chúc" }, { topFrac: 0.35, ms: 900, force: true });
    },
  },

  "5-2": {
    // Ra Giêng: bạn và Bi cùng kéo chia 50/30/20, cả hai chốt → Để dành khóa.
    prep: async (W) => { await W.P.scrollTo(0); await W.C.scrollTo(0); },
    act: async ({ P, C }, S) => {
      await S.at(0.4);
      await P.click(BTN("Ra Giêng, cùng chia Quỹ"));
      await C.waitText("Ra Giêng, cùng chia Quỹ Lì Xì", 8000);
      await S.at(1.8);
      await P.dragRange({ css: "input[type=range]", label: "Phần trăm Tiêu dần" }, 40);
      await S.at(3.8);
      await C.dragRange({ css: "input[type=range]", label: "Phần trăm Để dành" }, 40);
      await S.at(6.2);
      await P.click(BTN("Chốt cách chia này"));
      await S.at(7.6);
      await C.click(BTN("Chốt cách chia này"));
      await W.soft("Quỹ Lì Xì đã chia", () => P.waitText("Quỹ Lì Xì đã chia", 6000));
    },
  },

  "5-3": {
    // Minh dư tiền cuối tháng → Tiết kiệm; bạn bấm "Thưởng thêm".
    prep: async (W) => { await openPair(W, "Minh", { parentChild: "c1" }); },
    act: async ({ P, C }, S) => {
      await S.at(0.2);
      await P.reveal(BTN("Thưởng thêm"), { topFrac: 0.3, ms: 500, force: true });
      await S.at(1.0);
      await P.click(BTN("Thưởng thêm"));
      await P.waitFor(BTN("Thưởng", { exact: true }));
      await S.at(2.4);
      await P.click(BTN("Thưởng", { exact: true }));
      await W.soft("thưởng thêm", () => P.waitFor(BTN("Thưởng", { exact: true }), 8000, { gone: true }));
      await S.at(3.6);
      await C.scrollTo(0);
    },
  },

  "6-1": {
    // Tổng quan của bạn: "An tâm đến ngày…", thẻ Nhà Mình "Minh đang ổn".
    // Chuẩn bị: bạn bấm "Để sau nói chuyện" với lời xin nạp game của Na (3-4) để thẻ Nhà Mình không còn "1 cần ba mẹ".
    prep: async (W) => {
      const { P } = W;
      const na = (await famRead(P)).children.find((c) => c.name === "Na");
      await P.goto(`${W.base}/family?viewer=parent&child=${na.id}`);
      await W.soft("Để sau nói chuyện (Na)", async () => {
        await P.click(BTN("Để sau nói chuyện"), { timeout: 5000 });
        await P.waitText("Na đang ổn", 5000);
      });
      await P.goto(`${W.base}/funds`);
      await P.scrollTo(0);
    },
    act: async ({ P }, S) => {
      await S.at(0.1);
      await P.click(NAV("/home"));
      await P.waitText("Các Quỹ của bạn");
      await P.scrollTo(0);
      await S.at(1.8);
      await P.reveal({ css: "section[aria-labelledby=home-family]" }, { topFrac: 0.3, ms: 1100, force: true });
    },
  },
};

// ───────────────────────── Chuẩn bị chung (không quay) ─────────────────────────
const W = { base: "", P: null, C: null, codes: {}, notes: [], failed: [] };
W.note = (m) => { W.notes.push(m); log("  ! " + m); };
/** Bước phụ: lỗi thì ghi chú (cảnh không đúng kịch bản) rồi quay tiếp. */
W.soft = async (label, fn) => {
  try { await fn(); return true; } catch (e) {
    W.note(`${W.cur}: không làm được "${label}" (${String(e.message).slice(0, 120)})`);
    await W.dump();
    return false;
  }
};
/** Gỡ lỗi: in chữ đang hiện trên hai máy (chỉ khi đặt MOMCHI_REC_DEBUG=1). */
W.dump = async () => {
  if (!process.env.MOMCHI_REC_DEBUG) return;
  for (const p of [W.P, W.C]) console.log(`    [${p.label}] ${await p.url().catch(() => "?")}: ${(await p.pageText().catch(() => "")).slice(0, 900)}`);
};

/** Thêm con qua giao diện ba mẹ (máy P), lấy mã mời. */
async function addChildPrep(W, { scenario, name, age }) {
  const { P } = W;
  await P.goto(`${W.base}/family?viewer=parent`);
  await P.waitFor({ css: "button", text: "Thêm con" });
  await P.click({ css: "button", text: "Thêm con" });
  await P.waitText("Bạn muốn dùng Nhà Mình cho việc gì?");
  await P.click({ css: "label", text: scenario });
  await P.waitText("Momchi điền sẵn");
  await P.type({ fieldLabel: "Tên con" }, name, { delay: 10 });
  await P.type({ fieldLabel: "Tuổi" }, age, { delay: 10, clear: true });
  await P.click(BTN("Tạo và mời con"));
  await P.waitText(`Mời ${name}`);
  W.codes[name] = (await P.pageText()).match(/NM-[A-Z0-9]+/)?.[0];
  log(`Mã mời ${name}:`, W.codes[name]);
}

/** Đặt hai máy cho một con: ba mẹ ở /family?viewer=parent&child=…, con ở /con?code=…. accept: con nhận lời trước. */
async function openPair(W, name, { accept = false, parentChild } = {}) {
  const { P, C } = W;
  const state = await famRead(P);
  const kid = state.children.find((c) => c.name === name);
  const code = W.codes[name] ?? kid?.invite;
  await P.goto(`${W.base}/family?viewer=parent&child=${parentChild ?? kid.id}`);
  await P.scrollTo(0);
  await C.goto(`${W.base}/con?code=${encodeURIComponent(code)}`);
  if (accept) {
    await C.click(BTN("Nhận lời mời"));
    await C.waitText("Nhà Mình của " + name);
    await sleep(300);
  }
  await C.scrollTo(0);
  await P.scrollTo(0);
}

/** "Nhảy" Nhà Mình tới 1/12 bằng chính hàm advanceDay của app (không có dự báo thiếu trọ ngày 30/11), rồi dựng sẵn ô giá trọ mới. */
async function jumpToDec(W) {
  const { P, C } = W;
  await famEdit(P, `
    while (s.today < '2026-12-01') {
      s = F.advanceDay(s);
      for (const c of s.children) c.stuck = c.stuck.filter((k) => !(k.source === 'forecast' && k.status === 'asked_child'));
    }`);
  const state = await famRead(P);
  const minh = state.children.find((c) => c.name === "Minh");
  log("Đã nhảy tới", state.today, "· Minh tiết kiệm", minh.pockets.find((p) => p.id === "saving")?.balance);
  await P.goto(`${W.base}/family?viewer=parent&child=${minh.id}`);
  await P.scrollTo(0);
  await C.goto(`${W.base}/con?code=${encodeURIComponent(minh.invite)}`);
  await C.scrollTo(0);
  // Dựng sẵn ô "Chủ trọ báo giá mới?" = 2,2tr; trong cảnh chỉ bấm "Cập nhật giá trọ".
  await P.click({ css: "button[aria-expanded]", text: "Tiền trọ" });
  await P.type({ fieldLabel: "Chủ trọ báo giá mới?" }, "2200000", { delay: 5, clear: true });
}

/** Tua đồng hồ Nhà Mình tới 30/1/2027 bằng chính hàm advanceDay của app (như bấm "Sang ngày mai" nhiều lần), để dải
 *  "Tết còn N ngày" của Quỹ Lì Xì hợp lý (Tết 6/2/2027 → còn 7 ngày). Qua từng ngày nên Minh được nạp tiền tháng, trả trọ
 *  và đóng tháng (phần dư vào Tiết kiệm). Dự báo thiếu tiền tự sinh giữa chừng thì bỏ đi để không làm bẩn cảnh. */
async function tuaToTet(W) {
  await famEdit(W.P, `
    let n = 0;
    while (s.today < '2027-01-30' && n++ < 120) {
      s = F.advanceDay(s);
      for (const c of s.children) c.stuck = c.stuck.filter((k) => !(k.source === 'forecast' && k.status === 'asked_child'));
      s.notices = s.notices.map((x) => (x.kind === 'stuck' || x.kind === 'stuck_generic') ? { ...x, done: true } : x);
    }`);
  const state = await famRead(W.P);
  const minh = state.children.find((c) => c.name === "Minh");
  log("Đã tua Nhà Mình tới", state.today, "· Minh tiết kiệm", minh?.pockets.find((p) => p.id === "saving")?.balance);
}

async function login(P) {
  await P.goto(`${W.base}/`);
  await P.eval("localStorage.clear(); sessionStorage.clear()");
  await P.goto(`${W.base}/`);
  await P.type({ fieldLabel: "Tên đăng nhập" }, CREDS.username, { delay: 5 });
  await P.type({ fieldLabel: "Mật khẩu" }, CREDS.password, { delay: 5 });
  await P.click({ css: "button[type=submit]" });
  await P.waitFor({ text: "Momchi hiểu bạn" }, 20000);
  await sleep(500);
}

// ───────────────────────── Chạy ─────────────────────────
async function main() {
  const timeline = readTimeline();
  const phone = timeline.filter((s) => s.kind !== "text");
  const missing = phone.filter((s) => !SCENES[s.id]).map((s) => s.id);
  if (missing.length) throw new Error(`Chưa có kịch bản quay cho: ${missing.join(", ")}`);
  for (const id of ONLY) if (!phone.some((s) => s.id === id)) throw new Error(`Cảnh "${id}" không phải cảnh app/two của timeline.ts`);
  let order = phone.map((s) => s.id);
  // Chỉ chạy tới cảnh cuối cùng cần quay: các cảnh sau (Nhà Mình…) không cần chạy để dựng trạng thái.
  if (ONLY.size) order = order.slice(0, Math.max(...[...ONLY].map((id) => order.indexOf(id))) + 1);
  const byId = Object.fromEntries(phone.map((s) => [s.id, s]));

  const work = mkdtempSync(path.join(tmpdir(), "momchi-rec-"));
  const logDir = path.join(work, "log");
  mkdirSync(OUT, { recursive: true });
  let exitCode = 0;
  const done = [];
  try {
    log("Bật backend (mock, bộ nhớ) cổng", BACKEND_PORT, "và Vite cổng", FRONTEND_PORT);
    W.base = await startServers({ backendPort: BACKEND_PORT, frontendPort: FRONTEND_PORT, logDir });
    const cdp = await connectCdp(await launchChrome());
    W.P = await openPage(cdp, { label: "ba mẹ" });
    W.C = await openPage(cdp, { label: "con" });
    await login(W.P);
    log(`Đã đăng nhập ${CREDS.username}; quay ${ONLY.size ? [...ONLY].join(", ") : "tất cả"} (${order.length} cảnh chạy luồng)`);

    for (const id of order) {
      const def = byId[id];
      const sc = SCENES[id];
      const record = ONLY.size === 0 || ONLY.has(id);
      W.cur = id;
      const cams = [];
      if (record) {
        const dir = path.join(work, "frames", id);
        if (def.kind === "two") cams.push(new Cam(W.P, `${dir}-me`, "me"), new Cam(W.C, `${dir}-con`, "con"));
        else cams.push(new Cam(def.child ? W.C : W.P, dir, ""));
      }
      try {
        await sc.prep?.(W);
        const S = new Scene(def, cams, record);
        await S.begin();
        try {
          await sc.act(W, S);
        } catch (e) {
          W.note(`${id}: lỗi giữa chừng, quay phần đã làm được (${String(e.message).slice(0, 160)})`);
          await W.dump();
          W.failed.push(id);
          await W.P.screenshot(path.join(work, `loi-${id}-me.png`)).catch(() => {});
        }
        await S.finish();
        await sc.after?.(W);
        const errs = [...W.P.errors.splice(0), ...W.C.errors.splice(0)].filter((e) => !/ResizeObserver/.test(e));
        if (errs.length) W.note(`${id}: lỗi JS trong trang: ${errs[0].slice(0, 140)}`);
        if (record) {
          const r = S.build(OUT);
          done.push(id);
          log(`✓ ${id}  ${r.outs.map((o) => path.basename(o)).join(" + ")}  (${r.dur.toFixed(2)}s, thao tác ${r.used.toFixed(2)}s${r.note ? ", " + r.note : ""})`);
          for (const n of S.notes) W.note(`${id}: ${n}`);
        } else log(`· ${id} (chạy luồng, không quay)`);
      } catch (e) {
        W.note(`${id}: THẤT BẠI ${String(e.message).slice(0, 200)}`);
        W.failed.push(id);
        await W.P.screenshot(path.join(work, `loi-${id}.png`)).catch(() => {});
        exitCode = 1;
      }
    }
  } catch (e) {
    console.error("LỖI:", e.message);
    exitCode = 1;
  } finally {
    await stopAll();
    scanBackendLog(logDir);
    if (exitCode) console.log(`(Log và ảnh lỗi: ${work})`);
    else rmSync(work, { recursive: true, force: true });
  }
  console.log(`\nĐã quay ${done.length} cảnh: ${done.join(", ")}`);
  if (W.notes.length) {
    console.log("Ghi chú / cảnh chưa đúng kịch bản:");
    for (const n of W.notes) console.log("  - " + n);
  }
  process.exit(exitCode);
}

void SCREEN;
main();
