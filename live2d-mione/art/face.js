// 汐暮澪音：會動的五官。照著主圖的臉一筆一筆重描，眨眼、張嘴才有乾淨的線可以變形。原創角色。
import { rng, spline, trace, ink, Sheet, gradY, glow } from './ink.js';

const U = 14.222;                                            // 描圖用的放大倍率：14.222 描圖像素 = 1 畫布像素
export const EYE = { L: [459.6, 187], R: [403, 187] }, MOUTH = [432.1, 227.6], NOSE = [431.8, 210.4];
const IRIS = [[0, '#25476a'], [0.3, '#30678a'], [0.52, '#418f9b'], [0.76, '#74c6b5'], [1, '#a8ecd0']];
const LASH = '#55202c', EDGE = '#260c16', LIP = '#8a3038';
const eyeAt = (sx) => (sx > 0 ? EYE.L : EYE.R);
const place = (pts, sx) => pts.map(([x, y, k]) => [eyeAt(sx)[0] + sx * x / U, eyeAt(sx)[1] + y / U, k]);   // x 往臉外側為正
const at = (o, pts) => pts.map(([x, y, k]) => [o[0] + x / U, o[1] + y / U, k]);
const u = (v) => v / U;

export function ear(sx) {
  const s = new Sheet(), c = s.ctx, m = (p) => p.map(([x, y]) => [432 + sx * x, y]);
  const p = spline(m([[49, 178], [55, 176], [58.5, 183], [57, 195], [52.5, 206], [48, 211], [45, 204]]), true);
  trace(c, p); c.fillStyle = '#fbd5c4'; c.fill();
  s.over((k) => ink(k, m([[53, 182], [55, 188], [52, 197]]), 3, '#e79d8d'), { alpha: 0.6, blur: 0.6 });
  s.outline(p, 1.5, '#5a2028', { min: 0.7 });
  return s;
}
export function blush() {
  const s = new Sheet(), c = s.ctx;
  for (const sx of [-1, 1]) {
    const [x, y] = [eyeAt(sx)[0] + sx * 5, 206];
    glow(c, x, y, 13, 'rgba(255,128,112,.5)', 'rgba(255,128,112,0)', 1, 0.5);
    for (const d of [-3.4, 0, 3.4]) ink(c, [[x + d + 1, y - 1.7], [x + d - 1, y + 1.7]], 0.75, 'rgba(226,96,92,.62)');
  }
  return s;
}
export function nose() {
  const s = new Sheet(), c = s.ctx;
  ink(c, at(NOSE, [[18, -52], [8, -8], [-3, 30]]), u(17), '#c9656a', { in: 0.85, out: 0.12, min: 0.05 });
  return s;
}

/* ---------- 眼睛 ---------- */
const UP = [[312, -10], [262, -32], [224, -76], [162, -140], [82, -169], [-8, -173], [-90, -156], [-148, -116], [-178, -72]];
const LOW = [[-178, -32], [-132, -84], [-83, -114], [-8, -129], [72, -115], [142, -76], [194, -20], [206, 22], [188, 102, 1], [222, 45], [262, 6], [312, -10]];
export function sclera(sx) {
  const s = new Sheet(), c = s.ctx;
  const up = spline(place([[212, 20], [150, -92], [72, -140], [-8, -150], [-90, -132], [-140, -84]], sx)), lo = spline(place([[-140, -84], [-152, 10], [-128, 100], [-70, 154], [10, 166], [96, 163], [150, 146], [188, 98], [212, 20]], sx));
  trace(c, [...up, ...lo]); c.fillStyle = '#fffdfb'; c.fill();
  s.over((k) => ink(k, up.map(([x, y]) => [x, y + 1.5]), 9, '#a99bbd', { raw: true, in: 0, out: 0 }), { alpha: 0.6, blur: 1.3 });
  return s;
}
export function iris(sx) {
  const e = eyeAt(sx), s = new Sheet(), c = s.ctx, x = e[0] + sx * 0.25, y = e[1] + 1.2, rx = u(121), ry = u(148);
  const el = (k, kx, ky, dy = 0) => { k.beginPath(); k.ellipse(x, y + dy, rx * kx, ry * ky, 0, 0, 7); };
  el(c, 1, 1); c.fillStyle = gradY(c, IRIS, y - ry, y + ry); c.fill();
  s.over((k) => {
    const r = rng(77);
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * 6.283 + r() * 0.1, r0 = 0.5 + r() * 0.08, r1 = 0.76 + r() * 0.14;
      k.globalAlpha = 0.14 + r() * 0.2; k.lineWidth = 0.3 + r() * 0.35; k.strokeStyle = Math.sin(a) > -0.1 ? '#e2fff2' : '#5fb0be';
      k.beginPath(); k.moveTo(x + Math.cos(a) * rx * r0, y + Math.sin(a) * ry * r0); k.lineTo(x + Math.cos(a) * rx * r1, y + Math.sin(a) * ry * r1); k.stroke();
    }
  });
  s.over((k) => { k.fillStyle = '#1b3557'; k.beginPath(); k.ellipse(x, y - ry, rx * 1.4, ry * 0.62, 0, 0, 7); k.fill(); }, { alpha: 0.6, blur: 1 });
  el(c, 0.4, 0.42, 0.4); c.fillStyle = '#152c4b'; c.fill();
  s.over((k) => { el(k, 0.22, 0.2, 1.9); k.fillStyle = '#4b93a6'; k.fill(); }, { alpha: 0.75, blur: 0.5 });
  s.over((k) => glow(k, x, y + ry * 0.66, 6.5, 'rgba(220,255,228,.9)', 'rgba(220,255,228,0)', 1, 0.5));
  s.over((k) => { el(k, 1, 1); k.lineWidth = u(26); k.strokeStyle = '#14263c'; k.stroke(); }, { alpha: 0.95, blur: 0.12 });
  return s;
}
export function highlightMain(sx) {
  const e = eyeAt(sx), s = new Sheet(), c = s.ctx, x = e[0] + sx * 0.25; c.fillStyle = '#fff';   // 光從左上來，兩眼同側
  c.beginPath(); c.ellipse(x - u(60), e[1] - u(56), u(35), u(37), 0.2, 0, 7); c.fill();
  return s;
}
export function highlightSub(sx) {
  const e = eyeAt(sx), s = new Sheet(), c = s.ctx, x = e[0] + sx * 0.25;
  c.globalAlpha = 0.9; c.fillStyle = '#f2fff8'; c.beginPath(); c.ellipse(x + u(54), e[1] + u(88), u(13), u(16), 0, 0, 7); c.fill();
  c.globalAlpha = 0.5; c.fillStyle = '#9fd3e0'; c.beginPath(); c.ellipse(x + u(48), e[1] - u(62), u(26), u(14), -0.4, 0, 7); c.fill();
  return s;
}
export function starry(sx) {
  const e = eyeAt(sx), s = new Sheet(), c = s.ctx, star = (x, y, r, col) => {
    const p = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 - Math.PI / 2, k = i % 2 ? r * 0.28 : r; p.push([x + Math.cos(a) * k, y + Math.sin(a) * k]); }
    trace(c, p); c.fillStyle = col; c.fill();
  };
  glow(c, e[0], e[1] + 1.6, 10, 'rgba(255,226,140,.85)', 'rgba(255,226,140,0)');
  star(e[0] - 0.6, e[1] + 0.4, 7.6, '#fff3bf'); star(e[0] + 5, e[1] + 6.6, 2.8, '#fff'); star(e[0] - 5, e[1] + 7, 2.2, '#fff');
  return s;
}
export function lashesUpper(sx) {
  const s = new Sheet(), c = s.ctx, up = spline(place(UP, sx)), lo = spline(place(LOW, sx)), p = [...up, ...lo];
  trace(c, p); c.fillStyle = LASH; c.fill();
  s.over((k) => ink(k, place([[150, -118], [80, -148], [-4, -152], [-80, -136]], sx), u(20), '#8d3f45'), { alpha: 0.55, blur: 0.4 });
  ink(c, up, u(15), EDGE, { raw: true, in: 0.1, out: 0.1 }); ink(c, lo, u(11), EDGE, { raw: true, in: 0.1, out: 0.1 });
  const g = LASH;                                            // 外側兩撮小睫毛
  ink(c, place([[196, -88], [222, -98], [240, -122]], sx), u(26), g, { in: 0, out: 0.95, min: 0.04 }); ink(c, place([[262, -14], [300, -6], [332, -14]], sx), u(22), EDGE, { in: 0, out: 0.95, min: 0.04 });
  return s;
}
export function lashesLower(sx) {
  const s = new Sheet(), c = s.ctx;
  ink(c, place([[186, 100], [150, 140], [118, 158]], sx), u(8), '#a5595a', { in: 0.3, out: 0.3 });
  ink(c, place([[92, 163], [30, 168], [-40, 163], [-92, 142]], sx), u(16), EDGE, { in: 0.35, out: 0.35, min: 0.05 });
  ink(c, place([[126, 153], [118, 166]], sx), u(17), LASH, { in: 0.1, out: 0.2 });
  return s;
}
export function crease(sx) {
  const s = new Sheet();
  ink(s.ctx, place([[136, -172], [70, -202], [-18, -213], [-112, -197], [-174, -154]], sx), u(12), '#93434a', { in: 0.45, out: 0.35, min: 0.06 });
  return s;
}
export function closed(sx) {
  const s = new Sheet(), c = s.ctx;
  ink(c, place([[262, 10], [180, 62], [70, 92], [-60, 82], [-172, 24]], sx), u(40), LASH, { in: 0.35, out: 0.4, min: 0.1 });
  for (const [a, b, w] of [[[236, 24], [320, 24], 30], [[190, 56], [262, 92], 26], [[120, 82], [160, 128], 20]]) ink(c, place([a, b], sx), u(w), LASH, { in: 0, out: 0.95, min: 0.04 });
  return s;
}
export function brow(sx) {
  const s = new Sheet(), c = s.ctx;
  trace(c, spline(place([[214, -316, 1], [122, -374], [-18, -406], [-120, -404], [-190, -390], [-190, -376], [-118, -384], [-18, -384], [118, -358]], sx), true)); c.fillStyle = '#8f4145'; c.fill();
  return s;
}

/* ---------- 嘴 ---------- */
const M = (pts) => at(MOUTH, pts), OPEN = [[-196, -28], [-96, -44], [0, -34], [96, -44], [196, -28], [164, 96], [84, 182], [0, 200], [-84, 182], [-164, 96]];
export function mouthCavity() { const s = new Sheet(), c = s.ctx; trace(c, spline(M(OPEN), true)); c.fillStyle = gradY(c, [[0, '#6d1f38'], [1, '#a83c4e']], MOUTH[1] - 3, MOUTH[1] + 14); c.fill(); return s; }
export function mouthTeeth() { const s = new Sheet(), c = s.ctx; trace(c, spline(M([[-180, -76], [180, -76], [146, 6], [0, 24], [-146, 6]]), true)); c.fillStyle = '#fffaf3'; c.fill(); return s; }
export function mouthTongue() {
  const s = new Sheet(), c = s.ctx; trace(c, spline(M([[-120, 128], [-52, 86], [0, 98], [52, 86], [120, 128], [110, 238], [-110, 238]]), true)); c.fillStyle = '#ee7f83'; c.fill();
  s.over((k) => glow(k, MOUTH[0] - 1.8, MOUTH[1] + 8.4, 5.4, 'rgba(255,190,180,.9)', 'rgba(255,190,180,0)', 1, 0.6)); return s;
}
export function mouthLip() { const s = new Sheet(); s.outline(spline(M(OPEN), true), 1.35, LIP, { min: 0.6, light: [0, 1] }); return s; }
export function mouthPout() {
  const s = new Sheet(), c = s.ctx, p = spline(M([[0, -50], [74, -16], [88, 66], [42, 134], [0, 146], [-42, 134], [-88, 66], [-74, -16]]), true);
  trace(c, p); c.fillStyle = gradY(c, [[0, '#6d1f38'], [1, '#b9485a']], MOUTH[1] - 4, MOUTH[1] + 10); c.fill(); s.outline(p, 1.4, LIP, { min: 0.65, light: [0, 1] }); return s;
}
export function mouthClosed() { const s = new Sheet(); ink(s.ctx, M([[-176, -26], [-106, 4], [0, 16], [106, 0], [177, -28]]), u(17), LIP, { in: 0.25, out: 0.25, min: 0.25 }); return s; }
