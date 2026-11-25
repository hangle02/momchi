import { categoryTone, fundTone, toneStyle } from "../../lib/fundStyle";
import type { FundTone } from "../../lib/fundStyle";
import type { Fund } from "../../lib/types";
import Icon from "../ui/icons";

/** The Quỹ's identity tile (spec §2): its pale tint, its own glyph in the dark of the same hue.
 *  One per fund row or card — identity, like an avatar, not decoration. */
export default function FundMark({
  fund,
  tone,
  category,
  size = 40,
  className = "",
}: {
  fund?: Pick<Fund, "id" | "type" | "categories"> | null;
  /** Use a precomputed tone (e.g. the wallet) instead of a fund. */
  tone?: FundTone;
  /** Mark for a spending category instead of a fund. */
  category?: string | null;
  size?: 24 | 32 | 40;
  className?: string;
}) {
  const t = tone ?? (category !== undefined ? categoryTone(category) : fundTone(fund));
  const radius = size >= 40 ? 12 : size >= 32 ? 10 : 8;
  const glyph = size >= 40 ? 20 : size >= 32 ? 18 : 14;
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ ...toneStyle(t), width: size, height: size, borderRadius: radius }}
    >
      <Icon name={t.glyph} size={glyph} />
    </span>
  );
}
