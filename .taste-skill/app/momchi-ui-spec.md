# Momchi UI restyle spec (pastel-consumer, brand kept)

Source: design-taste-frontend skill, app-screens rules + dealt style `pastel-consumer` (seed 908541798,
`.taste-skill/app/direction.json`). Brand kept from design.md: Be Vietnam Pro, MoMo magenta, Momchi voice.
Every rule here is checked later by `inspect.mjs --app` (screenshots at 1440 / 768 / 390).

## 0. What is wrong now (measured, "before")
- Desktop shows a 430px phone column centred in a 1440 window: 30% of the first screen is empty ground (hero-void).
- Emoji everywhere (fund icons, nav, SOS, 📅, 🌸 avatar, section titles): banned on app screens.
- Cards nested 3 deep (Lời dặn), pink borders on everything, 8 type sizes, low-contrast pink brand line in the header.
- Header wastes ~120px: brand line + two large outlined pill buttons (Tạm dừng / Đặt lại demo).
- Log rows stack "Đổi Quỹ" + "Hoàn tác" buttons, so each row is ~180px tall.
- Simulate: the event list runs ~7 phone screens of "Chia tiền vào các Quỹ" rows and buries the approve step.

## 1. Tokens (src/index.css `@theme`) — replace the colour block, keep dark mode
Light:
- --color-ground #fbf6f8 (page ground, a breath of the brand pink, NOT a tinted panel)
- --color-surface #ffffff (cards, sidebar on desktop stays on ground)
- --color-raised #f7f0f3 (inner wells, key-value wells)
- --color-active #efe6ea (active nav pill, selected list row)
- --color-border #ede3e8 (card edges, 1px) · --color-rule #f4edf0 (row rules) · --color-control #d8cad1 (inputs/outlined buttons)
- --color-ink #2b2126 · --color-muted #6b5d64 (≥4.5:1 on white and on ground) · --color-faint #756870 (placeholders, ≥4.5:1)
- --color-brand #d82d8b (the ONE primary action per screen + active-state marks only) · --color-brand-text #b3206f (≥4.5:1 for brand text on white)
- Status: --positive #247b50 (text), pill-ok bg #dcfae5 ink #04250e · pill-watch bg #fffbeb ink #92400e (border #fde68a) · pill-tight bg #ffedea ink #831c1e · --negative #c4242a
Dark (prefers-color-scheme): true neutrals only (ground #111111, surface #1a1a1a, raised #222222, active #2a2a2a, border #2e2e2e, rule #232323, control #444, ink #f6f2f4, muted #b8adb2, faint #9a8f94, brand #f0569f, brand-text #f48fb1); fund tints become dark tints of the same hue (see §2) with the light tint as ink.
Remove the old mint/amber/coral "fill" tokens only if nothing uses them after the restyle.

Type scale (Be Vietnam Pro, tabular figures on every number): 12 / 14 / 16 / 20 / 24 / 32.
- h1 (screen title) 24/600 desktop, 20/600 phone. Card titles 16/600. Body 14/20 (16 on phone inputs). Labels/meta 12 grey.
- The answer figure (total money) 32/600 with "đ" as a 20px grey suffix. Fund balances 20/600. Nothing larger than 32.
Weights: 400, 500, 600 only.
Radius: cards 20, inner tiles 12, chips/pills 999, inputs 12, buttons 999 (soft style: pill buttons). Spacing base 4: gap 16, card padding 20, page gutter 32 desktop / 16 phone.
Shadows: none on resting cards. Only menus/sheets/dialogs float.

## 2. Fund identity (replaces every fund emoji) — `src/lib/fundStyle.ts` + `src/components/FundMark.tsx`
Each fund gets a pale tile with the dark of its own hue as ink (style move), chosen by fund id, then by type/categories:
| Fund (id or categories) | tile bg | ink | glyph |
|---|---|---|---|
| nha (bills) | #dcebff | #0b4a8f | house |
| an-uong / chi-tieu (food) | #ffe8d6 | #8a3c06 | bowl |
| di-chuyen (transport) | #d5f2ee | #0d5c55 | scooter |
| vui-choi (fun/shopping) | #ffe0ea | #8c1d43 | ticket |
| do-dung (personal care) | #f3efc8 | #5b5208 | bottle |
| du-phong (buffer) | #dff1fb | #0b5468 | shield |
| sinh-loi (saving) | #e2f4dc | #2f5d14 | sprout |
| goal funds (type goal, e.g. da-lat) | #ffe5dc | #8a2e14 | flag |
| wallet (ví MoMo) | #efe6ea | #2b2126 | wallet |
Dark mode: bg = ink at 22% over #1a1a1a (precompute), ink = light tint.
FundMark = 32px (rows) / 40px (cards) rounded-12 tile with a 18px outline glyph (stroke 1.6, currentColor) in the fund's ink. These are identity avatars (like people tints), not decoration; there is exactly one per fund row/card.
The same fund colour is used everywhere that fund appears: chart line in Simulate, legend dot, chips in the routing chooser, fund detail header. One subject = one hue.
Glyphs: draw them as simple 24-viewBox outline SVG paths in `src/components/icons.tsx` (one set, stroke 1.6, round caps): house, bowl, scooter, ticket, bottle, shield, sprout, flag, wallet, home(nav), funds(nav), chat, permissions(shield-check), lifebuoy (Cần tiền gấp), calendar, refresh, pause, play, chevron, check, alert, undo, swap, close, menu, more, send, copy. No emoji anywhere in the UI (grep the src for emoji ranges and remove; Momchi's own replies from the backend may still contain none).

## 3. Momchi mark and voice
- Mark: a 28px magenta (#d82d8b) rounded-10 tile with a drawn white lowercase "m" made of two arches (SVG path, stroke 2.2) — used at the top of the sidebar, in the phone top bar, and as Momchi's avatar in chat/insights bubbles (24px). Replace the 🌸 avatar.
- Wordmark "Momchi" 16/600 ink next to it; the tagline "Chi tiêu thông minh như mẹ" appears ONLY on the Login screen (not in every header).

## 4. Shell (`MobileShell.tsx` → rename/extend to `AppShell`)
Desktop/tablet ≥ 1024px — "open plane":
- Sidebar 240px on the page ground, no border (or one 1px hairline), padding 16:
  - top: mark + "Momchi"; under it the account switcher row: persona avatar (initial in a pale tint) + persona name ("An — nhân viên văn phòng") + chevron → navigates to "/" to switch profile.
  - nav on a 34px pitch, 16px outline icons, 14/400 labels in muted, active = neutral #efe6ea pill (radius 10, inset 8) with ink label: Tổng quan, Quỹ, Lời dặn (with a count badge ONLY when pending > 0, e.g. "Lời dặn 2"), Hỏi Momchi, Quyền của Momchi.
  - the ONE primary action of the app shell: a full-width magenta pill button "Cần tiền gấp" with the lifebuoy icon (brand fill, white label, 40px) under the nav.
  - bottom group under a 12px grey label "Bản demo": "Hôm nay 2/11/2026" (calendar icon, tabular), "Về ngày demo" text action when the clock differs, "Đặt lại demo" text action, and the Pause toggle as a 28x16 switch row "Momchi đang chạy / Đã tạm dừng". Then "Bản mô phỏng — không phải sản phẩm chính thức của MoMo" 12px muted.
- Canvas: fluid, padding 32px, max content width 1120px, left-aligned beside the sidebar (equal margins inside the canvas). Page title row: h1 24/600 + one 14px muted sentence (the finding/period) + actions only when real.
Phone/tablet < 1024px:
- Top bar 48px: mark + screen title (h1 20/600) on the left; a "more" button on the right opening a sheet with the "Bản demo" group (date, Về ngày demo, Đặt lại demo, Pause switch) and the profile switch.
- Bottom nav 64px + safe area: Tổng quan, Quỹ, [Cần tiền gấp: 52px magenta circle with lifebuoy, label "Cần tiền gấp" 12px brand-text], Hỏi Momchi, Quyền. Outline icons 20px, active = ink + 600, inactive muted. No emoji.
- Content margins 16px; first content within 64px of the top bar.

## 5. Components
- Card: white, 1px border, radius 20, padding 20, no shadow. NEVER nest a bordered card inside a card: inside a card use a raised well (#f7f0f3, radius 12) or just rows.
- Section header inside a card: 16/600 title left, optional right-aligned 14px brand-text link ("Xem tất cả").
- Buttons: primary = brand fill pill 40px (one per screen); secondary = white with 1px control border pill 36px; tertiary = text in brand-text 14/500. Controls in one row share one height.
- StatusBadge: pill 22px, 12/500, pale pair + 12px outline glyph (check / alert), never emoji.
- Money: tabular, "đ" or "k/tr" as a smaller grey suffix in KPI-size figures; signs on changes; income green with "+", spending in ink (no red on ordinary outgoings).
- ProposalCard (Lời dặn): ONE card level: title = the "làm gì" sentence 16/600; reason 14 muted (max 3 lines, "Vì sao" expandable); "Nếu không làm" as one 12px muted line; footer row: primary small pill "Duyệt", secondary "Sửa", tertiary "Bỏ qua". For routing_confirm: a row of fund chips (FundMark 24 + short name, pale tint of that fund when selected, 1px control border otherwise, 40px tall, wrap) and the "Lần sau … cũng vậy" checkbox; no inner bordered box.
- ActionLog row: one line: FundMark 32 · description (14/500, one line ellipsis) with a 12px muted meta line (time · amount detail) · on the right the amount, and ONE trailing text action "Hoàn tác" (14/500 brand-text); "Đổi Quỹ" moves into the row's "more" menu (kebab) or becomes a second text action on the meta line. Row pitch 56-64px, rules #f4edf0 between rows. Never stacked buttons.
- Empty/loading/error per app-screens §11: grey bars at real size, no shimmer; errors inside the block with "Thử lại".

## 6. Screens
### Tổng quan (/home)
Question: "Tiền của mình đang nằm đúng chỗ chưa, và có gì cần mình quyết?" Title row: h1 "Tổng quan", subline = the finding (e.g. "An tâm đến 5/11 · 2 lời dặn cần bạn duyệt").
Desktop grid (12 col, gap 16; write the sum in a comment): left 8 cols / right 4 cols.
- Left: (1) Balance card: "Tổng tiền trong các Quỹ" is implied by the title of the card; 32px figure; line under it: "Ví MoMo 104k · ví đệm 100k"; the "an tâm đến ngày" sentence with a check glyph in positive green. (2) Signature "Lịch tiền tới ngày lương": a horizontal time strip from today to the next certain income (+2 days), one row per upcoming money event from state rules/analysis (bill_reserve due dates with amount and FundMark, restock next_date, sale dates, certain income with "+"), marks on a shared day axis (today dot in ink, income tick in positive, bills in their fund ink), labels never colliding (stack in rows). On phone: a vertical list of dated rows. (3) Quỹ grid: 3 per row at desktop (2 at tablet, 1-col list on phone): each tile = FundMark 40 + name + balance 20/600 + StatusBadge + the fund's main rule sentence (2 lines max). Click → detail.
- Right (4 cols): Lời dặn (cap 3, "Xem tất cả (n)") then "Thử thanh toán" (demo payments as a compact list of 4 rows: merchant + amount + "Thử" text button; the result shows inline under it in a raised well) then Nhật ký vun vén (cap 5 rows, filter as text tabs Tất cả / Chi tiêu / Tiết kiệm on a 1px rule, "Xem tất cả").
- Every card in a row ends on the same bottom edge or the row aligns to start (no stretched blank cards).
Unapproved state: keep the shell and the title; one card in the left column: "Bạn chưa có kế hoạch Quỹ" + one sentence + primary "Bắt đầu: Momchi hiểu bạn" → /insights; right column shows the "Thử thanh toán" disabled with a sentence why.
### Quỹ (/funds) and fund detail (/funds/:id)
List: wallet row first, then funds as 64px rows (FundMark 40, name + rule sentence on line 2, balance right + StatusBadge), group "Quỹ nhóm" with its empty state sentence. Detail: header with FundMark 40 + name h1 + balance 32 + status sentence; two columns on desktop: left = rules (RuleSentence list, editable) + transactions (two-line rows, amount right, "Đổi Quỹ" text action); right = coverage explanation (need vs balance as a progress bar at the true ratio, both ends labelled) + open advances with countdown.
### Onboarding (/insights, /plan, /simulate)
- A 4-step progress as a text stepper (1 Momchi hiểu bạn · 2 Kế hoạch · 3 Mô phỏng · 4 Duyệt) with the current step in ink, others muted, no coloured bars.
- Insights: desktop two columns: left = Momchi's 3-5 observations as one card of rows (Momchi mark 24 + sentence), right = facts (income with upcoming list capped at 5 + "Xem thêm", fixed & recurring, spending by category as a thin bar list (2px grey bars, top item in ink — app-screens §7.9), rhythm & restock, unexpected). Primary "Xem kế hoạch" at the bottom-right of the title row (sticky on phone bottom).
- Plan: fund cards in a 2-col grid (desktop) with FundMark, name, monthly amount 20/600, rule sentences, "Vì sao" expandable, Giữ/Sửa/Xóa as text actions; the goal input in the title area; primary "Mô phỏng".
- Simulate: lead card states the result honestly (set_aside, bills covered, number of tight days) in one sentence + the numbers as 3 figures in one divided strip; the balance chart uses each fund's own hue (fund colours from §2, wallet dashed ink), legend as fund chips; the event list is GROUPED: per day, collapse an income + its split into one row "Tiền về 4,5tr · chia vào 6 Quỹ" (expandable), show by default only notable events (low_balance, shortfall, bill paid, sweep, restock), cap 8 rows with "Xem cả N sự kiện"; then the approve step (autonomy level radio cards + routing switch) and the primary "Duyệt kế hoạch". On phone the approve step must start within 3 screens.
### Cần tiền gấp (/rescue)
Desktop: two columns: left = the form (amount, reason, Cần/Muốn segmented control as a 2-option track, sample-scenario link as a raised well with one sentence + secondary button), right = what Momchi will do (empty state sentence before a plan; after a plan: the 1-sentence conclusion large (20/600), sources as rows with FundMark + slider + amount, repayment schedule, checkpoint, risks, primary "Gom & thanh toán"). Layer-2 messages as a raised well with "Sao chép".
### Hỏi Momchi (/chat), Lời dặn (/actions), Quyền (/permissions)
- Chat: max-width 760 column on desktop; Momchi bubbles = raised well with the mark 24, user bubbles = white with border, right-aligned; suggestion chips above the composer; proposals inline as ProposalCards; composer 48px pill input + send icon button.
- Lời dặn: text tabs "Đang chờ (n) / Đã xử lý" on a 1px rule; ProposalCards in one column max 760.
- Quyền: settings layout from the sheet (label column 360-450 + panel #f7f0f3 radius 16 no border, sections split by 1px rules): Mức tự động (per action rows with a 3-option segmented control), Không bao giờ tự làm (list with lock glyph), Quỹ khóa (fund rows with FundMark + switch), Hạn mức & ví đệm, Nhật ký (rows as §5 with undo).

## 7. Done when
- `node <skill>/scripts/inspect.mjs --app <url>` shows 0 FAIL on every screen at 1440/768/390 (emoji, edge-text, contrast, hero-void, ragged-row, panel-void…).
- `cd frontend && npx tsc -b --noEmit && npm test && npm run build` green; existing behaviour (API calls, routes, states) unchanged.
