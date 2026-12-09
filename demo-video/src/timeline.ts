// Dàn cảnh dạng dữ liệu: bảng §4 của demo-video/README.md, chữ lấy từ cột "Chữ" và "Chip" của
// docs/video/kich-ban-video.md. Đây là nguồn sự thật duy nhất của nhịp video.
//
// - `beats` là số phách của cảnh (8 = một câu nhạc, 12 = cảnh nhiều thao tác, 4 = thẻ hồi). Giây `from`/`to`
//   không ghi tay: cộng dồn phách trên BEATS (src/music.json), nên đổi nhạc chỉ cần chạy lại scripts/make-music.mjs.
// - Id theo bảng "Câu chuyện" của docs/video/kich-ban-video.md (bản 2/12/2026: người dùng là cá nhân, Hồi 1 hai cảnh, Hồi 2 chín cảnh, 272 phách).
//   Câu chữ, cụm nhấn (accent = phần in nghiêng ***…***) và chip chép nguyên văn từ bảng đó.
// - Giữ mỗi cảnh bắt đầu bằng `{ id: "…", beats: N, kind: "…",` trên một dòng: scripts/make-music.mjs và
//   scripts/scan-clips.mjs đọc bảng này bằng regex.
import { BEATS, sec2f } from "./beats";

export type Rect = [number, number, number, number];
/** text: chỉ chữ động · app: một điện thoại · two: hai điện thoại (bạn trái, con phải). */
export type Kind = "text" | "app" | "two";
/** 0 mở đầu · 1 Hiểu bạn · 2 Tiền vào, tiền ra · 3 Nhà Mình (gồm cảnh chuyển B-1) · 4 Khi con hơi kẹt · 5 Tết · 6 kết. Thẻ hồi thuộc hồi mà nó mở. */
export type Act = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** Con trong cảnh: tên hiện ở nhãn khung điện thoại bên phải (cảnh "two") hoặc ở màn giữ chỗ (cảnh "app" là màn của con). */
export type Child = "Minh" | "Na" | "Bi";
/** Trạng thái huy hiệu "Trọ của Minh 5/12": ok = đủ (mint), short = thiếu 400k (amber). */
export type Badge = "ok" | "short";
/** Hai điện thoại của cảnh "two": bạn trái (`me`), con phải (`con`). Clip: <id>.me.mp4, <id>.con.mp4. */
export type Phone = "me" | "con";
/** Cột "Trên màn" của kịch bản. Cảnh "two" có thể tách chữ cho từng máy. */
export type OnScreen = string | { me: string; con: string };

/** Tên hiệu ứng trong demo-video/README.md §3 (src/components/kinetic/). */
export type EffectName =
  | "WordReveal"
  | "TinyLabel"
  | "MarkDraw"
  | "AmpPair"
  | "WordWall"
  | "SphereWipe"
  | "BoxZoom"
  | "GlitchSlice"
  | "Dots";

/** `accent` là cụm chữ tô hồng, phải nằm nguyên văn trong `text`. */
export type Caption = { text: string; accent?: string };

/** Hiệu ứng trong cảnh app, kiểu Lyris. `beat` tính từ đầu cảnh. Toạ độ theo màn 390 × 844.
 *  `target` là tên trong public/clips/<id>.fx.json (rects). Cảnh "two" thêm `phone` để chọn máy (mặc định: máy có target). */
export type Fx =
  | { type: "zoom"; beat: number; beats: number; scale: number; target?: string; x?: number; y?: number; phone?: Phone }
  | { type: "tap"; beat: number; target?: string; x?: number; y?: number; phone?: Phone }
  | { type: "punch"; beat: number };

export type SceneDef = {
  id: string;
  beats: 4 | 8 | 12;
  kind: Kind;
  act: Act;
  caption?: Caption;
  /** Nhãn kèm sau câu chính (vd logo "Chi tiêu thông minh như mẹ."). */
  tagline?: Caption;
  /** Dòng phụ nhỏ (vd "Trợ lý AI trên Quỹ MoMo", dòng mô phỏng ở cảnh kết). */
  note?: string;
  /** Tối đa một chip. */
  chip?: string;
  /** Cột "Trên màn" của docs/video/kich-ban-video.md: chữ của màn giữ chỗ khi chưa có clip (để duyệt nhịp). */
  screen?: OnScreen;
  /** Con xuất hiện trong cảnh: nhãn máy bên phải ("two") hoặc chủ của màn ("app", "máy của Minh/Bi"). Không có thì màn là của bạn. */
  child?: Child;
  /** Huy hiệu "Trọ của Minh 5/12" ở góc trên phải khung của con; chỉ ghi ở cảnh có khung của con, từ 3-3. */
  badge?: Badge;
  /** Hiệu ứng chữ chính của cảnh (README §3). Câu kể chuyện trong cảnh app mặc định là WordReveal. */
  effect?: EffectName;
  /** Hiệu ứng nối tiếp sau `effect`. */
  effectThen?: EffectName;
  /** Chữ của riêng hiệu ứng, khi khác `caption` (vd khung chữ "Hiểu bạn" của thẻ hồi "01 Hiểu bạn"). */
  effectText?: string;
  /** Hiệu ứng chiếm bao nhiêu phách đầu cảnh (mặc định cả cảnh). */
  effectBeats?: number;
  /** Cỡ chữ của WordReveal giữa màn (mặc định 128). */
  effectSize?: number;
  /** Số phách giữa hai chữ của WordReveal giữa màn (mặc định WORD_GAP). */
  effectGap?: number;
  /** WordReveal nhiều dòng (tách bằng "\n"): số phách giữa lúc dòng này và dòng sau bắt đầu hiện. */
  lineDelay?: number;
  /** Chữ của hiệu ứng nối tiếp (vd "Thôi, kệ." sau GlitchSlice "Phiền quá."). */
  thenText?: string;
  /** Phách (từ đầu cảnh) mà `Dots` bắt đầu nảy, khi cảnh kết thúc bằng Dots. */
  dotsAt?: number;
  fx?: Fx[];
};

export type Scene = SceneDef & {
  /** Giây trong nhạc. */
  from: number;
  to: number;
};

const DEFS: SceneDef[] = [
  // ───── Mở đầu: nỗi khổ ─────
  { id: "0-1", beats: 8, kind: "text", act: 0,
    caption: { text: "Lương vừa về,\ntiền đã mỗi nơi một ít.", accent: "mỗi nơi một ít." },
    effect: "WordReveal", effectSize: 112,
  },
  { id: "0-2", beats: 8, kind: "text", act: 0,
    caption: { text: "TIỀN ĐÂU RỒI?" },
    effect: "WordWall",
  },
  { id: "0-3", beats: 8, kind: "text", act: 0,
    caption: { text: "Phiền quá." },
    effect: "GlitchSlice", effectBeats: 4, effectThen: "WordReveal", thenText: "Thôi, kệ.", dotsAt: 6,
  },
  { id: "0-4", beats: 8, kind: "text", act: 0,
    caption: { text: "Momchi" },
    tagline: { text: "Trợ lý chi tiêu thông minh như mẹ.", accent: "như mẹ." },
    effect: "TinyLabel", effectThen: "MarkDraw", effectText: "GIỚI THIỆU",
  },

  // ───── Hồi 1: Hiểu bạn ─────
  { id: "H1", beats: 4, kind: "text", act: 1,
    caption: { text: "01 Hiểu bạn" },
    effect: "BoxZoom", effectText: "Hiểu bạn",
  },
  { id: "1-1", beats: 8, kind: "app", act: 1,
    screen: "Điều Momchi thấy: lương ngày 5, đi siêu thị chủ nhật, tiền nhà. Phóng vào nhịp chi",
    caption: { text: "Momchi hiểu nhịp chi của bạn." },
    chip: "Nhịp chi thật",
    fx: [{ type: "zoom", beat: 4, beats: 3, scale: 1.4, target: "rhythm" }],
  },
  { id: "1-2", beats: 8, kind: "app", act: 1,
    screen: "Mô phỏng 30 ngày → Duyệt",
    caption: { text: "Chia sẵn, bạn chỉ duyệt." },
    fx: [{ type: "zoom", beat: 5, beats: 3, scale: 1.4, target: "approved" }],
  },

  // ───── Hồi 2: Tiền vào, tiền ra ─────
  { id: "H2", beats: 4, kind: "text", act: 2,
    caption: { text: "02 Tiền vào, tiền ra" },
    effect: "SphereWipe", effectText: "Tiền vào, tiền ra",
  },
  { id: "2-1", beats: 8, kind: "app", act: 2,
    screen: "Lương 15 triệu về → Tổng quan: \"Hôm nay Momchi đã chia 15tr vào các Quỹ\", số dư từng Quỹ tăng. Phóng vào dòng đã chia",
    caption: { text: "Lương về, tự chia vào Quỹ." },
    chip: "Hoàn tác một chạm",
    fx: [{ type: "zoom", beat: 5, beats: 3, scale: 1.5, target: "split" }],
  },
  { id: "2-2", beats: 8, kind: "app", act: 2,
    screen: "Trang Quỹ: biểu đồ tròn + lưới Quỹ, mỗi Quỹ số dư và trạng thái màu. Chạm Quỹ Ăn uống",
    caption: { text: "Mỗi Quỹ một việc." },
    fx: [{ type: "zoom", beat: 2, beats: 3, scale: 1.4, target: "donut" }, { type: "tap", beat: 6.2, target: "fund" }],
  },
  { id: "2-3", beats: 8, kind: "app", act: 2,
    screen: "Quét QR Phở Thìn 60k → trừ Quỹ Ăn uống",
    caption: { text: "Trả tiền, trừ đúng Quỹ." },
    fx: [{ type: "tap", beat: 3, target: "qr" }],
  },
  { id: "2-4", beats: 8, kind: "app", act: 2,
    screen: "GrabFood 85k trừ ví → ví đệm nạp lại từ Quỹ Ăn uống",
    caption: { text: "Ví đệm tự nạp lại." },
    fx: [{ type: "zoom", beat: 4, beats: 3, scale: 1.4, target: "refill" }],
  },
  { id: "2-5", beats: 8, kind: "app", act: 2,
    screen: "Lịch tiền tới ngày lương: phóng vào ngày đóng tiền nhà, ngày tiền về",
    caption: { text: "Biết trước ngày phải đóng." },
    chip: "Lịch tiền",
    fx: [{ type: "zoom", beat: 2.2, beats: 2.6, scale: 1.4, target: "rent" }, { type: "zoom", beat: 5.2, beats: 2.8, scale: 1.4, target: "income" }],
  },
  { id: "2-6", beats: 8, kind: "app", act: 2,
    screen: "Quỹ Đồ dùng cá nhân: chu kỳ mua (VD Watsons ~31 ngày), đã để dành đủ, nhắc trước 5 ngày kèm ngày sale",
    caption: { text: "Sắp hết đồ? Tiền đã để sẵn." },
    chip: "Nhắc trước 5 ngày",
    fx: [{ type: "zoom", beat: 2.6, beats: 2.3, scale: 1.4, target: "cycle" }, { type: "zoom", beat: 6.2, beats: 1.8, scale: 1.4, target: "sale" }],
  },
  { id: "2-7", beats: 8, kind: "app", act: 2,
    screen: "Nhật ký vun vén: \"cất phần dư cuối tuần vào Quỹ sinh lời\", \"giữ tiền hóa đơn\"",
    caption: { text: "Tiền lẻ dư, tự cất vào Quỹ." },
    fx: [{ type: "zoom", beat: 4, beats: 3.5, scale: 1.5, target: "log" }],
  },
  { id: "2-8", beats: 8, kind: "app", act: 2,
    screen: "Cần tiền gấp: \"Điện thoại vỡ màn hình\", 1,5 triệu → Momchi gom từ các Quỹ lâu nữa mới cần, thanh gom đầy",
    caption: { text: "Cần gấp? Momchi gom giúp." },
    chip: "Không đụng tiền nhà",
    fx: [{ type: "zoom", beat: 5, beats: 3, scale: 1.4, target: "gather" }],
  },
  { id: "2-9", beats: 8, kind: "app", act: 2,
    screen: "Tin nhắn mượn tiền lạ → Momchi nhắc kiểm trước",
    caption: { text: "Tin nhắn lạ? Kiểm trước." },
    effect: "GlitchSlice", effectText: "Mượn gấp?", effectBeats: 2,
    fx: [{ type: "zoom", beat: 5, beats: 3, scale: 1.4, target: "check" }],
  },

  // ───── Chuyển ─────
  { id: "B-1", beats: 8, kind: "text", act: 3,
    caption: { text: "Không chỉ tiền của bạn.\nCòn những người bạn thương.", accent: "Còn những người bạn thương." },
    effect: "WordReveal", effectSize: 96, lineDelay: 3,
  },

  // ───── Hồi 3: Nhà Mình ─────
  { id: "H3", beats: 4, kind: "text", act: 3,
    caption: { text: "03 Nhà Mình" },
    effect: "AmpPair", effectText: "Bạn & con",
  },
  { id: "3-1", beats: 12, kind: "app", act: 3,
    screen: "Tổng quan có dải \"Tính năng mới: Nhà Mình\" → \"Thêm con\" → chọn Con học xa nhà cho Minh → sửa tiền tháng, trọ → QR mời",
    caption: { text: "Chọn tình huống, Momchi điền sẵn." },
    chip: "Lì xì · Học xa nhà · Tiêu vặt",
  },
  { id: "3-2", beats: 8, kind: "two", act: 3,
    child: "Minh",
    screen: {
      me: "Nhà Mình của bạn: chờ Minh nhận lời mời",
      con: "Minh nhận lời mời, chọn \"Chỉ tổng chi tiêu\"",
    },
    caption: { text: "Con chọn bạn thấy đến đâu." },
    chip: "Riêng tư theo tuổi",
  },
  { id: "3-3", beats: 12, kind: "two", act: 3,
    child: "Minh", badge: "ok",
    screen: {
      me: "Sang ngày 5: trọ tự trả, bạn nhận biên nhận",
      con: "Minh: \"Hôm nay còn tiêu được 85k\". Sang ngày 5: trọ tự trả, nhận biên nhận. Huy hiệu hiện (đủ)",
    },
    caption: { text: "Con thấy một con số. Trọ tự trả." },
    chip: "Bạn nhận biên nhận",
  },
  { id: "3-4", beats: 12, kind: "two", act: 3,
    child: "Na",
    screen: {
      me: "Bạn duyệt một chạm",
      con: "Na mua sách 300k vượt ngưỡng. Na nạp game bị chặn, gợi ý \"Xin ba mẹ?\"",
    },
    caption: { text: "Vượt ngưỡng? Duyệt một chạm." },
    chip: "Không báo lỗi, gợi ý hỏi",
  },

  // ───── Hồi 4: Khi con hơi kẹt ─────
  { id: "H4", beats: 4, kind: "text", act: 4,
    caption: { text: "04 Khi con hơi kẹt" },
    effect: "WordReveal", effectText: "Khi con hơi kẹt", effectGap: 0.3,
  },
  { id: "4-1", beats: 8, kind: "app", act: 4,
    child: "Minh", badge: "short",
    screen: "\"Chủ trọ báo giá mới\" → góc Minh: \"Ví có thể thiếu cho tiền trọ\". Huy hiệu vàng",
    caption: { text: "Trọ tăng giá. Con thấy trước." },
    chip: "Chỉ con thấy bước này",
  },
  { id: "4-2", beats: 8, kind: "app", act: 4,
    child: "Minh", badge: "short",
    screen: "Chọn \"Tháng này con hơi hụt chút ạ\", không kèm số tiền",
    caption: { text: "Con tự quyết có nói hay không." },
    chip: "Con hơi kẹt",
  },
  { id: "4-3", beats: 8, kind: "two", act: 4,
    child: "Minh", badge: "short",
    screen: {
      me: "Bạn nhận \"Dạo này con có vẻ bận rộn, ba mẹ gọi hỏi thăm con nhé.\" Nút chính Gọi con",
      con: "Minh đã chọn \"hơi hụt\", không kèm số tiền",
    },
    caption: { text: "Nhận lời nhắc, không phải hóa đơn." },
  },
  { id: "4-4", beats: 12, kind: "two", act: 4,
    child: "Minh", badge: "ok",
    screen: {
      me: "\"Gửi chút tiền\" kèm lời nhắn và sticker, trừ từ Quỹ của bạn",
      con: "Minh nhận \"Lời nhắn từ ba mẹ\". Huy hiệu xanh lại",
    },
    caption: { text: "Tiền đi kèm lời thương." },
    chip: "Trừ từ Quỹ của bạn",
  },

  // ───── Hồi 5: Tết ─────
  { id: "H5", beats: 4, kind: "text", act: 5,
    caption: { text: "05 Tết" },
    effect: "BoxZoom", effectText: "Tết",
  },
  { id: "5-1", beats: 8, kind: "app", act: 5,
    child: "Bi",
    screen: "Quỹ Lì Xì: họ hàng quét QR vài lần, Quỹ đầy dần kèm lời chúc",
    caption: { text: "Lì xì vào Quỹ, kèm lời chúc." },
    chip: "QR riêng",
  },
  { id: "5-2", beats: 12, kind: "two", act: 5,
    child: "Bi",
    screen: {
      me: "Bạn kéo chia 50/30/20 cùng Bi, chốt",
      con: "Bi kéo chia 50/30/20, chốt → Để dành khóa",
    },
    caption: { text: "Cùng chia, để dành thì khóa." },
    chip: "Rút cần ba mẹ duyệt",
  },
  { id: "5-3", beats: 8, kind: "two", act: 5,
    child: "Minh", badge: "ok",
    screen: {
      me: "Bạn bấm \"Thưởng thêm\": \"Con tiêu khéo quá, ba mẹ thưởng thêm nè\"",
      con: "Cuối tháng Minh dư tiền → Tiết kiệm",
    },
    caption: { text: "Tiêu khéo thì được khen." },
  },

  // ───── Kết ─────
  { id: "6-1", beats: 8, kind: "app", act: 6,
    screen: "Tổng quan của bạn: \"An tâm đến ngày…\", thẻ Nhà Mình \"Minh đang ổn\"",
    caption: { text: "Bạn an tâm. Con tự lập.", accent: "Con tự lập." },
  },
  { id: "6-2", beats: 8, kind: "text", act: 6,
    caption: { text: "Bạn đặt luật chơi, Momchi giữ luật giúp bạn.", accent: "Momchi giữ luật giúp bạn." },
    note: "Bản mô phỏng, không phải sản phẩm chính thức của MoMo",
    effect: "BoxZoom", effectThen: "MarkDraw",
  },
];

/** Cộng dồn phách trên BEATS để ra from/to của từng cảnh. */
function place(defs: SceneDef[]): Scene[] {
  let beat = 0;
  return defs.map((d) => {
    const from = BEATS[beat];
    const to = BEATS[beat + d.beats];
    if (from === undefined || to === undefined) {
      throw new Error(`Nhạc không đủ phách cho cảnh ${d.id} (cần phách ${beat + d.beats}, có ${BEATS.length}). Chạy lại npm run music.`);
    }
    beat += d.beats;
    return { ...d, from, to };
  });
}

export const SCENES: Scene[] = place(DEFS);

export const TOTAL_BEATS = DEFS.reduce((s, d) => s + d.beats, 0);
export const TOTAL_SECONDS = SCENES[SCENES.length - 1].to;
/** Độ dài video = hết cảnh cuối; nhạc còn dư 2 câu để về sau kéo dài cảnh. */
export const TOTAL_FRAMES = sec2f(TOTAL_SECONDS);

/** Cảnh đang chạy ở giây t (cảnh cuối nếu quá hạn). */
export const sceneAt = (t: number): Scene => SCENES.find((s) => t >= s.from && t < s.to) ?? SCENES[SCENES.length - 1];
