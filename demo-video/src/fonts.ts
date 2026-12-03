// Be Vietnam Pro 400/600/800, tự host qua @fontsource (có dấu tiếng Việt). Cùng font với app (design.md §3).
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/800.css";

const SPECS = ['400 20px "Be Vietnam Pro"', '600 20px "Be Vietnam Pro"', '800 20px "Be Vietnam Pro"'];

export async function loadFonts(): Promise<void> {
  const sample = "Momchi ăâđêôơư ẮẰẲẴẶ ắệộữỹ Đường Hạ Vy “…”";
  await Promise.all(SPECS.flatMap((s) => [document.fonts.load(s, sample), document.fonts.load(s, "Momchi abc")]));
  await document.fonts.ready;
}
