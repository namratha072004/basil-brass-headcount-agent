// WCAG contrast check for every text/background pair in the design tokens. Exit 1 if any pair is below AA (4.5:1).
import { palette, textPairs } from "../src/design/tokens";
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
export const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
let bad = 0;
for (const p of textPairs) {
  const r = ratio(palette[p.fg], palette[p.bg]); const ok = r >= 4.5; if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"} ${r.toFixed(2)}:1  ${p.fg} on ${p.bg}  (${p.use})`);
}
console.log(bad ? `\n${bad} pair(s) below 4.5:1` : "\nAll text pairs meet WCAG AA (4.5:1).");
process.exit(bad ? 1 : 0);
