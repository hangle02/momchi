import { toneKeyOf } from "./fundStyle";
import type { Fund, FundStatus } from "./types";

export type FundCoverId = "reward" | "food" | "saving" | "bills" | "transport" | "fun" | "sprout";

export interface FundCoverTheme {
  id: FundCoverId;
  label: string;
  /** Light mode gradient start -> end */
  bgFrom: string;
  bgTo: string;
  /** Dark mode gradient start -> end */
  darkFrom: string;
  darkTo: string;
  /** WCAG AA ink over bgFrom/bgTo (light) */
  ink: string;
  /** WCAG AA ink over darkFrom/darkTo (dark) */
  inkDark: string;
  /** Subtle border tint */
  border: string;
  borderDark: string;
}

export const FUND_COVERS: Record<FundCoverId, FundCoverTheme> = {
  reward: {
    id: "reward",
    label: "Tiền thưởng",
    bgFrom: "#FFF6CC",
    bgTo: "#FFFCEE",
    darkFrom: "#2C2410",
    darkTo: "#211B0D",
    ink: "#5C4100",
    inkDark: "#FCE89C",
    border: "#F0DF9B",
    borderDark: "#45391A",
  },
  food: {
    id: "food",
    label: "Ăn uống",
    bgFrom: "#FFE8D6",
    bgTo: "#FFF8F2",
    darkFrom: "#311E11",
    darkTo: "#23160E",
    ink: "#7C3304",
    inkDark: "#FFD5B3",
    border: "#F7CEAE",
    borderDark: "#4B2E1B",
  },
  saving: {
    id: "saving",
    label: "Hũ xu",
    bgFrom: "#D4EBFF",
    bgTo: "#F0F8FF",
    darkFrom: "#12263B",
    darkTo: "#0E1C2B",
    ink: "#0B4A8F",
    inkDark: "#BFE1FF",
    border: "#B7DCFC",
    borderDark: "#224264",
  },
  bills: {
    id: "bills",
    label: "Nhà cửa",
    bgFrom: "#DCEBFF",
    bgTo: "#F3F8FF",
    darkFrom: "#14243A",
    darkTo: "#101B2B",
    ink: "#0B4A8F",
    inkDark: "#C7E0FF",
    border: "#BDD7FB",
    borderDark: "#253D60",
  },
  transport: {
    id: "transport",
    label: "Di chuyển",
    bgFrom: "#D5F2EE",
    bgTo: "#EFFBF9",
    darkFrom: "#0F2A27",
    darkTo: "#0C1F1D",
    ink: "#0D5C55",
    inkDark: "#B3EFE7",
    border: "#B1E5DD",
    borderDark: "#1D4943",
  },
  fun: {
    id: "fun",
    label: "Mục tiêu",
    bgFrom: "#FFE0EA",
    bgTo: "#FFF3F7",
    darkFrom: "#331620",
    darkTo: "#251118",
    ink: "#8C1D43",
    inkDark: "#FFC2D6",
    border: "#F8C3D4",
    borderDark: "#512333",
  },
  sprout: {
    id: "sprout",
    label: "Sinh lời",
    bgFrom: "#E2F4DC",
    bgTo: "#F4FBF1",
    darkFrom: "#18281A",
    darkTo: "#121E14",
    ink: "#2F5D14",
    inkDark: "#C5EBB7",
    border: "#C3E4B8",
    borderDark: "#29452B",
  },
};

export const FUND_COVER_LIST: FundCoverTheme[] = [
  FUND_COVERS.reward,
  FUND_COVERS.food,
  FUND_COVERS.saving,
  FUND_COVERS.bills,
  FUND_COVERS.transport,
  FUND_COVERS.fun,
  FUND_COVERS.sprout,
];

const TONE_TO_COVER: Record<string, FundCoverId> = {
  bills: "bills",
  food: "food",
  transport: "transport",
  fun: "fun",
  care: "reward",
  buffer: "saving",
  saving: "sprout",
  goal: "fun",
  wallet: "saving",
};

export function defaultCoverForFund(
  fund: Pick<Fund, "id" | "type" | "categories">,
): FundCoverId {
  return TONE_TO_COVER[toneKeyOf(fund)] ?? "saving";
}

export function coverThemeFor(
  fund: Pick<Fund, "id" | "type" | "categories">,
  customCovers?: Record<string, string>,
): FundCoverTheme {
  const chosen = customCovers?.[fund.id] as FundCoverId | undefined;
  if (chosen && FUND_COVERS[chosen]) return FUND_COVERS[chosen];
  return FUND_COVERS[defaultCoverForFund(fund)];
}

export function coverStyleVars(theme: FundCoverTheme) {
  return {
    background: `linear-gradient(135deg, var(--cover-${theme.id}-from, ${theme.bgFrom}) 0%, var(--cover-${theme.id}-to, ${theme.bgTo}) 100%)`,
    color: `var(--cover-${theme.id}-ink, ${theme.ink})`,
    borderColor: `var(--cover-${theme.id}-border, ${theme.border})`,
  };
}

/** Dải mờ phía trái thẻ Quỹ giúp chữ nổi rõ trên hình minh họa (tương thích mọi bản Safari). */
export function coverFadeBackground(theme: FundCoverTheme, stop = "36%"): string {
  return `linear-gradient(90deg, var(--cover-${theme.id}-from, ${theme.bgFrom}) ${stop}, transparent 100%)`;
}

export type FundSortMode = "default" | "balance_desc" | "attention_first";

const STATUS_PRIORITY: Record<FundStatus, number> = {
  tight: 0,
  watch: 1,
  ok: 2,
};

export function sortFundsList(
  funds: Fund[],
  mode: FundSortMode,
  statusOf: (f: Fund) => FundStatus | null,
): Fund[] {
  if (mode === "default") return funds;
  const copy = [...funds];
  if (mode === "balance_desc") {
    return copy.sort((a, b) => b.balance - a.balance);
  }
  return copy.sort((a, b) => {
    const sa = statusOf(a);
    const sb = statusOf(b);
    const pa = sa ? STATUS_PRIORITY[sa] : 3;
    const pb = sb ? STATUS_PRIORITY[sb] : 3;
    return pa - pb || a.balance - b.balance;
  });
}
