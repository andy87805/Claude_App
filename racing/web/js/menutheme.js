// 選單配色：整個選單漆成所選車隊的顏色（跟車身同一組顏色）。不碰瀏覽器 API，Node 測試也能用。
// 顏色一律是 sRGB 0–1 的陣列。

const WHITE = [1, 1, 1], DARK = [0.035, 0.043, 0.06];
const toSrgb = (c) => c.map((x) => Math.pow(x, 1 / 1.6)); // 比標準的 2.2 深一點：陽光下的車漆經過底片色調後就是這個濃度
const lum = (c) => { const [r, g, b] = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/** WCAG 對比值（1–21） */
export function contrast(a, b) {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const inkOn = (c) => (contrast(WHITE, c) >= contrast(DARK, c) ? WHITE : DARK);
export const css = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(' ')})`;

/** paint 底色、ink 文字、dim 說明字、mark 車號與主按鈕、markInk 主按鈕上的字、stripe 飾條 */
export function teamTheme(team) {
  const paint = toSrgb(team.primary), accent = toSrgb(team.accent), third = toSrgb(team.third);
  const ink = inkOn(paint);
  let dim = ink;
  for (let t = 0.3; t > 0; t -= 0.02) { const c = mix(ink, paint, t); if (contrast(c, paint) >= 4.5) { dim = c; break; } }
  const mark = [accent, third, ink].find((c) => contrast(c, paint) >= 3);
  return { paint, ink, dim, mark, markInk: inkOn(mark), stripe: mark === accent ? third : accent };
}

/** 把配色寫進 CSS 變數 */
export function applyTheme(team, el = document.documentElement) {
  const t = teamTheme(team);
  for (const [k, v] of [['paint', t.paint], ['ink', t.ink], ['dim', t.dim], ['mark', t.mark], ['mark-ink', t.markInk], ['stripe', t.stripe]]) el.style.setProperty(`--team-${k}`, css(v));
}
