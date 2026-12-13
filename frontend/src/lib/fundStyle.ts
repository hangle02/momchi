/** Fund identity (spec §2): each Quỹ has a pale tile with the dark of its own hue as ink, and a
 *  drawn glyph. One subject = one hue across every screen (cards, rows, chart lines, chips).
 *  Colours use CSS custom properties (index.css) so dark mode works reliably on every Safari version. */
import type { IconName } from "../components/ui/icons";
import type { Category, Fund } from "./types";

export interface FundTone {
  /** token key matching --tone-<key>-* in index.css */
  key?: ToneKey;
  /** pale tile background (light) */
  bg: string;
  /** dark of the same hue: text, glyph and chart line on white (≥ 4.5:1 on bg) */
  ink: string;
  /** dark-mode tile background */
  bgDark: string;
  /** soft pastel fill for charts / rings (matches Momchi pastel-consumer theme) */
  pastel: string;
  pastelDark: string;
  glyph: IconName;
}

const TONES = {
  bills: { key: "bills", bg: "#dcebff", ink: "#0b4a8f", bgDark: "#14263b", pastel: "#9ec5fe", pastelDark: "#6ea8fe", glyph: "house" },
  food: { key: "food", bg: "#ffe8d6", ink: "#8a3c06", bgDark: "#33200f", pastel: "#fdc49b", pastelDark: "#f5a973", glyph: "bowl" },
  transport: { key: "transport", bg: "#d5f2ee", ink: "#0d5c55", bgDark: "#0f2a27", pastel: "#8cdcd1", pastelDark: "#5ecbc0", glyph: "scooter" },
  fun: { key: "fun", bg: "#ffe0ea", ink: "#8c1d43", bgDark: "#331620", pastel: "#f5a3be", pastelDark: "#f082a7", glyph: "ticket" },
  care: { key: "care", bg: "#f3efc8", ink: "#5b5208", bgDark: "#2a2710", pastel: "#f2de88", pastelDark: "#e3ca62", glyph: "bottle" },
  buffer: { key: "buffer", bg: "#dff1fb", ink: "#0b5468", bgDark: "#11272f", pastel: "#94d4f2", pastelDark: "#64bde8", glyph: "piggy" },
  saving: { key: "saving", bg: "#e2f4dc", ink: "#2f5d14", bgDark: "#18281a", pastel: "#93db9f", pastelDark: "#67c979", glyph: "sprout" },
  goal: { key: "goal", bg: "#ffe5dc", ink: "#8a2e14", bgDark: "#331a12", pastel: "#f9b39d", pastelDark: "#f29274", glyph: "flag" },
  wallet: { key: "wallet", bg: "#efe6ea", ink: "#2b2126", bgDark: "#2a2a2a", pastel: "#d9c6cf", pastelDark: "#8f7e87", glyph: "wallet" },
} as const;

export type ToneKey = keyof typeof TONES;

const BY_ID: Record<string, ToneKey> = {
  nha: "bills",
  "an-uong": "food",
  "chi-tieu": "food",
  "di-chuyen": "transport",
  "vui-choi": "fun",
  "do-dung": "care",
  "du-phong": "buffer",
  "sinh-loi": "saving",
  vi: "wallet",
};

const BY_CATEGORY: Partial<Record<Category, ToneKey>> = {
  nha_o: "bills",
  hoa_don: "bills",
  dang_ky: "bills",
  an_uong: "food",
  di_chuyen: "transport",
  giai_tri: "fun",
  mua_sam: "fun",
  cham_soc_ca_nhan: "care",
};

const BY_TYPE: Record<string, ToneKey> = {
  bills: "bills",
  spending: "food",
  goal: "goal",
  saving: "saving",
  buffer: "buffer",
};

export function toneKeyOf(fund: Pick<Fund, "id" | "type" | "categories"> | null | undefined): ToneKey {
  if (!fund) return "wallet";
  if (BY_ID[fund.id]) return BY_ID[fund.id];
  for (const c of fund.categories ?? []) {
    const k = BY_CATEGORY[c as Category];
    if (k) return k;
  }
  return BY_TYPE[fund.type] ?? "goal";
}

export function fundTone(fund: Pick<Fund, "id" | "type" | "categories"> | null | undefined): FundTone {
  return TONES[toneKeyOf(fund)];
}

/** Tone for a fund id when only the id is known (e.g. "vi", or a fund from a list). */
export function toneForId(id: string | null | undefined, funds: Fund[] = []): FundTone {
  if (!id || id === "vi") return TONES.wallet;
  return fundTone(funds.find((f) => f.id === id) ?? { id, type: "spending", categories: [] });
}

/** Inline style values that switch with the colour scheme via CSS variables. */
export function toneStyle(t: FundTone): { background: string; color: string } {
  if (!t.key) return { background: t.bg, color: t.ink };
  return {
    background: `var(--tone-${t.key}-bg, ${t.bg})`,
    color: `var(--tone-${t.key}-ink, ${t.ink})`,
  };
}

/** Chart line / legend colour for a fund (its ink; readable on white and on dark). */
export function toneLine(t: FundTone): string {
  return t.key ? `var(--tone-${t.key}-ink, ${t.ink})` : t.ink;
}

/** Soft pastel fill for ring/donut charts. */
export function tonePastel(t: FundTone): string {
  return t.key ? `var(--tone-${t.key}-pastel, ${t.pastel})` : t.pastel;
}

/** Glyph for a spending category (lists of transactions, category bars). */
export const CATEGORY_GLYPH: Record<Category, IconName> = {
  thu_nhap: "coins",
  an_uong: "bowl",
  di_chuyen: "scooter",
  nha_o: "house",
  hoa_don: "receipt",
  dang_ky: "tv",
  mua_sam: "bag",
  giai_tri: "ticket",
  hoc_tap: "book",
  suc_khoe: "medical",
  chuyen_tien: "swap",
  cham_soc_ca_nhan: "bottle",
  sua_chua: "wrench",
  khac: "box",
};

export function categoryTone(c: string | null | undefined): FundTone {
  const k = c ? BY_CATEGORY[c as Category] : undefined;
  const base = k ? TONES[k] : TONES.wallet;
  return { ...base, glyph: (c && CATEGORY_GLYPH[c as Category]) || "box" };
}
