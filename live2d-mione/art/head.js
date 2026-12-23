// 汐暮澪音：頭部圖層（臉、五官、頭髮）。原創角色。
import { W, rng, lerp, clamp, smooth, mirror, spline, trace, ribbon, ink, bounds, Sheet, form, gradY, glow } from './ink.js';

export const EYE = { L: [486, 332], R: [378, 332] }, MOUTH = [432, 400], NOSE = [432, 372];
export const SKIN = { base: '#ffe9dd', shade: '#f6bfab', deep: '#e09486', line: '#a3525a' };
const HAIR = [[0, '#ffd9b0'], [0.13, '#ffc09a'], [0.33, '#f79c95'], [0.55, '#dd7a9c'], [0.78, '#9e69b4'], [1, '#5f60a8']];
const HAIR_IN = [[0, '#c9786f'], [0.3, '#b2607c'], [0.6, '#874f8d'], [1, '#443f7d']];
const HAIR_LINE = [[0, '#a4504f'], [0.35, '#8d3b5b'], [0.7, '#5b3270'], [1, '#33305f']];
export const hairGrad = (c, s = HAIR) => gradY(c, s, 140, 900);
const hairLine = (c) => hairGrad(c, HAIR_LINE);

/** 一束頭髮：底色 → 背光側陰影 → 髮絲 → 描邊。 */
export function lock(target, spine, widths, { seed = 1, lit = -1, root = 0.16, streaks = 5, lw = 1.5, shade = 0.5, shine = 0.5, dark = 0, cast = 0.6 } = {}) {
  const r = rng(seed), rb = ribbon(spine, widths), n = rb.line.length - 1;
  const s = new Sheet(bounds(rb.poly, 6)), c = s.ctx;
  trace(c, rb.poly); c.fillStyle = hairGrad(c); c.fill();
  if (dark) s.over((k) => { k.fillStyle = hairGrad(k, HAIR_IN); k.fillRect(0, 0, W, 1200); }, { alpha: dark });
  const side = (a, b) => [...rb.at(a), ...rb.at(b).reverse()];
  s.over((k) => { trace(k, side(-lit * 0.25, -lit * 1.3)); k.fillStyle = hairGrad(k, HAIR_IN); k.fill(); }, { alpha: shade * 0.62, blur: 2.2 });
  s.over((k) => { trace(k, side(-lit * 0.62, -lit * 1.3)); k.fillStyle = hairGrad(k, HAIR_IN); k.fill(); }, { alpha: shade * 0.7, blur: 0.35 });
  s.over((k) => { trace(k, side(lit * 0.35, lit * 0.85)); k.fillStyle = '#fff2dc'; k.fill(); }, { alpha: shine * 0.34, blur: 2.4 });
  s.over((k) => {
    for (let i = 0; i < streaks; i++) {
      const u = lerp(-0.85, 0.85, (i + r()) / streaks), a = r() * 0.4, b = 0.62 + r() * 0.38;
      const l = rb.at(u).slice(Math.floor(a * n), Math.ceil(b * n));
      if (l.length < 6) continue;
      const bright = u * lit > 0.1 && r() < 0.55;
      k.globalAlpha = bright ? 0.5 * shine : 0.34;
      ink(k, l, bright ? 2.2 : 1.3, bright ? '#fff0d8' : hairLine(k), { raw: true, in: 0.45, out: 0.5, min: 0.02 });
    }
  });
  for (const u of [1, -1]) {
    const l = rb.at(u).slice(Math.floor(root * n));
    ink(c, l, u === -lit ? lw * 1.25 : lw * 0.85, hairLine(c), { raw: true, in: 0.3, out: 0.12, min: 0.03 });
  }
  if (root) {   // 髮根淡出，才能和頭頂接在一起
    const p = rb.line[0], q = rb.line[Math.floor(n * root)];
    c.save(); c.globalCompositeOperation = 'destination-out';
    const g = c.createLinearGradient(p[0], p[1], q[0], q[1]); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(s.box.x, s.box.y, s.box.w, s.box.h); c.restore();
  }
  if (cast) {                                    // 投在下層頭髮上的陰影
    const d = new Sheet(bounds(rb.poly, 14)); d.stamp(s, { blur: 3.4 });
    d.ctx.globalCompositeOperation = 'source-in'; d.ctx.fillStyle = hairGrad(d.ctx, HAIR_IN); d.ctx.fillRect(d.box.x, d.box.y, d.box.w, d.box.h);
    target.ctx.save(); d.box = { ...d.box, x: d.box.x - lit * 2.5, y: d.box.y + 2.5 }; target.stamp(d, { mode: 'source-atop', alpha: cast }); target.ctx.restore();
  }
  target.stamp(s);
}

/* ---------- 臉 ---------- */
const FACE_R = [[432, 176], [498, 192], [532, 238], [540, 292], [536, 334], [524, 368], [501, 399], [473, 423], [447, 438], [432, 441]];
export const facePoly = () => {
  const r = spline(FACE_R, false);
  return [...r, ...mirror(r).reverse()];
};

export function faceBase() {
  const s = new Sheet(), p = facePoly(), c = s.ctx;
  trace(c, p); c.fillStyle = SKIN.base; c.fill();
  s.over((k) => {                       // 右側與下顎的柔和陰影
    k.fillStyle = SKIN.shade;
    trace(k, spline([[546, 250], [532, 330], [513, 370], [484, 404], [450, 430], [432, 437], [432, 470], [580, 470], [580, 250]], true)); k.fill();
    trace(k, spline([[318, 280], [331, 345], [354, 383], [384, 412], [416, 434], [432, 439], [432, 470], [290, 470], [290, 280]], true)); k.fill();
  }, { alpha: 0.6, blur: 6 });
  s.over((k) => { glow(k, 432, 200, 150, 'rgba(236,150,140,.55)', 'rgba(236,150,140,0)', 1, 0.5); }, {});
  s.over((k) => { glow(k, 404, 350, 90, 'rgba(255,250,244,.75)', 'rgba(255,250,244,0)', 1.1, 1); });
  // 只描下半張臉，上半部藏在頭髮下
  const line = spline([[537, 322], [524, 368], [501, 399], [473, 423], [447, 438], [432, 441], [417, 438], [391, 423], [363, 399], [340, 368], [327, 322]], false);
  ink(c, line, 2.1, SKIN.line, { raw: true, in: 0.16, out: 0.16 });
  return s;
}

export function blush() {
  const s = new Sheet(), c = s.ctx;
  for (const sx of [-1, 1]) {
    const x = 432 + sx * 70, y = 378;
    glow(c, x, y, 31, 'rgba(247,120,112,.50)', 'rgba(247,120,112,0)', 1.05, 0.6);
    c.globalAlpha = 0.4;
    for (const d of [-9, 0, 9]) ink(c, [[x + d + 3, y - 4], [x + d - 3, y + 5]], 1.5, '#e0605f', {});
    c.globalAlpha = 1;
  }
  return s;
}

export function ear(sx) {
  const s = new Sheet(), m = (p) => (sx > 0 ? p : mirror(p));
  const p = spline(m([[528, 322], [546, 308], [560, 318], [558, 346], [546, 372], [530, 380]]), true);
  form(s, p, SKIN.base, (f) => {
    f.over((k) => { trace(k, spline(m([[534, 330], [547, 320], [552, 334], [546, 356], [536, 366]]), true)); k.fillStyle = SKIN.shade; k.fill(); }, { alpha: 0.9, blur: 1.2 });
    f.over((k) => ink(k, m([[536, 330], [548, 324], [551, 338], [543, 352]]), 1.3, SKIN.line), { alpha: 0.7 });
  }, { line: SKIN.line, lw: 1.7 });
  return s;
}

export function nose() {
  const s = new Sheet(), c = s.ctx, [x, y] = NOSE;
  glow(c, x + 3, y + 3, 9, 'rgba(226,128,112,.5)', 'rgba(226,128,112,0)', 1, 0.62);
  ink(c, [[x - 1, y + 3.4], [x + 2.4, y + 4.4], [x + 5.4, y + 2.4]], 1.8, '#b9605c', { in: 0.4, out: 0.5 });
  glow(c, x - 1.2, y - 3.6, 4, 'rgba(255,255,255,.95)', 'rgba(255,255,255,0)', 0.8, 1.2);
  return s;
}

/* ---------- 眼睛（以角色左眼為準，右眼鏡射）---------- */
const LID_UP = [[-31, 9], [-25, -7], [-10, -20], [11, -23], [28, -12], [37, 5]];
const LID_LO = [[37, 5], [31, 18], [13, 26], [-9, 25.5], [-24, 18], [-31, 9]];
const IRIS = { x: 1, y: 0, rx: 23, ry: 27 };
const place = (pts, sx) => pts.map(([x, y, k]) => { const e = sx > 0 ? EYE.L : EYE.R; return [e[0] + sx * x, e[1] + y, k]; });

export function sclera(sx) {
  const s = new Sheet(), up = spline(place(LID_UP, sx)), lo = spline(place(LID_LO, sx)), p = [...up, ...lo], c = s.ctx;
  trace(c, p); c.fillStyle = '#fffaf6'; c.fill();
  s.over((k) => { ink(k, up.map(([x, y]) => [x, y + 3]), 26, '#a88fb5', { raw: true, in: 0, out: 0 }); }, { alpha: 0.62, blur: 4 });
  s.over((k) => { const e = sx > 0 ? EYE.L : EYE.R; glow(k, e[0] - sx * 30, e[1] + 9, 9, 'rgba(238,128,124,.7)', 'rgba(238,128,124,0)'); });
  return s;
}

export function iris(sx) {
  const e = sx > 0 ? EYE.L : EYE.R, s = new Sheet(), c = s.ctx, x = e[0] + sx * IRIS.x, y = e[1] + IRIS.y, { rx, ry } = IRIS;
  const el = (k, kx, ky, dy = 0) => { k.beginPath(); k.ellipse(x, y + dy, rx * kx, ry * ky, 0, 0, 7); };
  el(c, 1, 1); c.fillStyle = gradY(c, [[0, '#0d2f4a'], [0.36, '#14647f'], [0.68, '#27b0ab'], [1, '#a4f6d8']], y - ry, y + ry); c.fill();
  s.over((k) => {                                          // 虹膜放射紋
    const r = rng(77);
    for (let i = 0; i < 64; i++) {
      const a = i / 64 * 6.283 + r() * 0.07, r0 = 0.44 + r() * 0.1, r1 = 0.78 + r() * 0.16;
      k.globalAlpha = 0.16 + r() * 0.24; k.lineWidth = 0.6 + r() * 0.8;
      k.strokeStyle = Math.sin(a) > -0.1 ? '#d6fff0' : '#3fa9b8';
      k.beginPath(); k.moveTo(x + Math.cos(a) * rx * r0, y + Math.sin(a) * ry * r0); k.lineTo(x + Math.cos(a) * rx * r1, y + Math.sin(a) * ry * r1); k.stroke();
    }
  });
  s.over((k) => { glow(k, x, y + ry * 0.62, 17, 'rgba(255,240,170,.95)', 'rgba(255,220,140,0)', 1, 0.55); });   // 燈火的反光
  el(c, 0.43, 0.46); c.fillStyle = '#08213a'; c.fill();
  s.over((k) => { el(k, 0.3, 0.3, 3); k.fillStyle = '#2a6f8b'; k.fill(); }, { alpha: 0.4, blur: 2 });
  s.over((k) => { k.fillStyle = '#071c33'; k.beginPath(); k.ellipse(x, y - ry * 0.98, rx * 1.5, ry * 0.72, 0, 0, 7); k.fill(); }, { alpha: 0.62, blur: 3.4 });
  s.over((k) => { el(k, 1, 1); k.lineWidth = 4; k.strokeStyle = '#0a2b45'; k.stroke(); }, { alpha: 0.85, blur: 0.5 });
  return s;
}

export function highlightMain(sx) {
  const e = sx > 0 ? EYE.L : EYE.R, s = new Sheet(), c = s.ctx, x = e[0] + sx, y = e[1];   // 光從左上來，兩眼同側
  c.fillStyle = '#ffffff';
  c.beginPath(); c.ellipse(x - 8, y - 9.5, 6.4, 7.8, 0.35, 0, 7); c.fill();
  c.beginPath(); c.ellipse(x + 8.5, y + 13, 2.5, 3, 0, 0, 7); c.fill();
  return s;
}
export function highlightSub(sx) {
  const e = sx > 0 ? EYE.L : EYE.R, s = new Sheet(), c = s.ctx, x = e[0] + sx, y = e[1] + 1;
  c.globalAlpha = 0.85;
  ink(c, [[x - 14, y + 13], [x - 6, y + 20], [x + 3, y + 21.5]], 3, '#d8fff0', { in: 0.5, out: 0.5 });
  c.globalAlpha = 0.6; c.fillStyle = '#9fd9f0'; c.beginPath(); c.ellipse(x + 9, y - 13, 4.6, 3, -0.4, 0, 7); c.fill();
  return s;
}
export function starry(sx) {
  const e = sx > 0 ? EYE.L : EYE.R, s = new Sheet(), c = s.ctx, star = (x, y, r, col) => {
    const p = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 - Math.PI / 2, k = i % 2 ? r * 0.26 : r; p.push([x + Math.cos(a) * k, y + Math.sin(a) * k]); }
    trace(c, p); c.fillStyle = col; c.fill();
  };
  glow(c, e[0] + sx, e[1] + 2, 22, 'rgba(255,226,140,.8)', 'rgba(255,226,140,0)');
  star(e[0] + sx - 3, e[1] - 1, 17, '#fff3bf'); star(e[0] + sx + 11, e[1] + 14, 7, '#fff'); star(e[0] + sx - 13, e[1] + 14, 5, '#fff');
  return s;
}

const LASH = '#4a2036';
export function lashesUpper(sx) {
  const s = new Sheet(), c = s.ctx;
  const lower = spline(place([[-32, 10], [-25, -6], [-10, -18.5], [11, -21.5], [28, -10], [38, 6]], sx));
  const upper = spline(place([[45, -2], [34, -19], [13, -30], [-11, -25.5], [-27, -10.5], [-34, 7]], sx));
  const g = gradY(c, [[0, '#6e2f45'], [0.45, LASH], [1, '#2f1430']], EYE.L[1] - 34, EYE.L[1] + 10);
  trace(c, [...lower, ...upper]); c.fillStyle = g; c.fill();
  // 外側睫毛
  for (const [a, b, d, w] of [[[33, -8], [45, -13], [54, -23], 6], [[37, -1], [48, -4], [58, -10], 5.5], [[25, -19], [34, -27], [40, -37], 5], [[12, -26], [18, -32], [22, -38], 3], [[36, 4], [43, 6], [50, 4], 3.6]])
    ink(c, place([a, b, d], sx), w, g, { in: 0, out: 0.95, min: 0.03 });
  s.over((k) => { ink(k, place([[-20, -14], [-4, -24], [12, -26]], sx), 3.4, '#b45a62', { in: 0.5, out: 0.5 }); }, { alpha: 0.55, blur: 1 });
  return s;
}
export function lashesLower(sx) {
  const s = new Sheet(), c = s.ctx;
  c.globalAlpha = 0.85;
  ink(c, place([[38, 6], [31, 19], [14, 28.4], [-4, 28.8], [-18, 24]], sx), 2.6, '#8a3f4d', { in: 0.1, out: 0.7, min: 0.04 });
  for (const [a, b] of [[[30, 20], [36, 26]], [[22, 25], [26, 32]], [[12, 28], [14, 34]]]) ink(c, place([a, b], sx), 2, '#8a3f4d', { in: 0, out: 0.9, min: 0.05 });
  return s;
}
export function crease(sx) {
  const s = new Sheet(), c = s.ctx;
  c.globalAlpha = 0.8; ink(c, place([[-24, -18], [-9, -30], [12, -35.5], [30, -27], [41, -14]], sx), 2, '#c0706a', { in: 0.45, out: 0.4, min: 0.05 });
  return s;
}
export function closed(sx) {
  const s = new Sheet(), c = s.ctx;
  ink(c, place([[-34, 6], [-20, 15], [2, 19], [24, 14], [40, 2]], sx), 6.4, LASH, { in: 0.35, out: 0.22, min: 0.12 });
  for (const [a, b, w] of [[[36, 5], [51, 5], 5], [[28, 11], [42, 17], 4.4], [[16, 16], [24, 25], 3.6], [[2, 19], [3, 27], 2.6]]) ink(c, place([a, b], sx), w, LASH, { in: 0, out: 0.95, min: 0.03 });
  return s;
}
export function brow(sx) {
  const s = new Sheet(), c = s.ctx;
  const poly = spline(place([[-29, -60], [-8, -64.5], [16, -61], [40, -46, 1], [15, -56], [-8, -58.8], [-29, -54.5]], sx), true);
  trace(c, poly); c.fillStyle = '#b8596a'; c.fill();
  s.over((k) => ink(k, place([[-25, -58], [-6, -62], [16, -59], [33, -51.5]], sx), 1.6, '#e88f8c'), { alpha: 0.7 });
  return s;
}

/* ---------- 嘴 ---------- */
const [MX, MY] = MOUTH;
const OPEN = [[-23, -3], [-11, -5.5], [0, -4], [11, -5.5], [23, -3], [19, 12], [9, 22], [0, 24], [-9, 22], [-19, 12]].map(([x, y]) => [MX + x, MY + y]);
export function mouthCavity() {
  const s = new Sheet(), p = spline(OPEN, true), c = s.ctx;
  trace(c, p); c.fillStyle = gradY(c, [[0, '#6d1f38'], [1, '#a83c4e']], MY - 5, MY + 24); c.fill();
  return s;
}
export function mouthTeeth() {
  const s = new Sheet(), c = s.ctx;
  trace(c, spline([[MX - 21, MY - 9], [MX + 21, MY - 9], [MX + 17, MY + 1], [MX, MY + 3.2], [MX - 17, MY + 1]], true)); c.fillStyle = '#fffaf3'; c.fill();
  return s;
}
export function mouthTongue() {
  const s = new Sheet(), c = s.ctx, p = spline([[MX - 14, MY + 15], [MX - 6, MY + 10], [MX, MY + 11.5], [MX + 6, MY + 10], [MX + 14, MY + 15], [MX + 13, MY + 28], [MX - 13, MY + 28]], true);
  trace(c, p); c.fillStyle = '#ee7f83'; c.fill();
  s.over((k) => glow(k, MX - 3, MY + 14, 9, 'rgba(255,190,180,.9)', 'rgba(255,190,180,0)', 1, 0.6));
  return s;
}
export function mouthLip() {
  const s = new Sheet(), c = s.ctx, p = spline(OPEN, true);
  s.outline(p, 2.5, '#93383f', { min: 0.6, light: [0, 1] });
  glow(c, MX, MY + 29, 11, 'rgba(228,120,112,.55)', 'rgba(228,120,112,0)', 1, 0.34);
  return s;
}
export function mouthPout() {
  const s = new Sheet(), c = s.ctx, p = spline([[0, -6], [9, -2], [10.5, 8], [5, 16], [0, 17.5], [-5, 16], [-10.5, 8], [-9, -2]].map(([x, y]) => [MX + x, MY + y]), true);
  trace(c, p); c.fillStyle = gradY(c, [[0, '#6d1f38'], [1, '#b9485a']], MY - 6, MY + 17); c.fill();
  s.outline(p, 2.6, '#93383f', { min: 0.65, light: [0, 1] });
  return s;
}
export function mouthClosed() {
  const s = new Sheet(), c = s.ctx;
  ink(c, [[MX - 17, MY - 3], [MX - 10, MY + 1.2], [MX - 3.5, MY + 2.1], [MX, MY + 1.6], [MX + 3.5, MY + 2.1], [MX + 10, MY + 1.2], [MX + 17, MY - 3]], 2.5, '#93383f', { in: 0.22, out: 0.22, min: 0.2 });
  glow(c, MX, MY + 9.5, 12, 'rgba(228,112,108,.62)', 'rgba(228,112,108,0)', 1, 0.36);
  glow(c, MX - 2, MY + 7.4, 4.6, 'rgba(255,255,255,.75)', 'rgba(255,255,255,0)', 1, 0.36);
  return s;
}

/* ---------- 頭髮 ---------- */
function halo(s, pts, w, seed, from = [456, 150]) {   // 頭頂的光澤：順著髮流的長短筆觸
  const r = rng(seed), line = spline(pts), n = line.length, count = 120;
  s.over((k) => ink(k, line, w * 3.2, '#ffeccd', { raw: true, in: 0.45, out: 0.45 }), { alpha: 0.4, blur: 7 });
  s.over((k) => {
    for (let i = 0; i < count; i++) {
      const t = (i + r()) / count, p = line[Math.floor(t * (n - 1))], e = Math.sin(t * Math.PI) ** 0.5;
      const cl = 0.68 + 0.32 * Math.sin(t * 27 + 1.3), d = [p[0] - from[0], p[1] - from[1]], l = Math.hypot(...d), u = [d[0] / l, d[1] / l + 0.35];
      const up = w * e * (0.35 + r() * 0.7) * cl, dn = w * e * (0.5 + r() * 1.5) * cl;
      k.globalAlpha = 0.35 + r() * 0.5;
      ink(k, [[p[0] - u[0] * up, p[1] - u[1] * up], p, [p[0] + u[0] * dn, p[1] + u[1] * dn]], 2.4 + r() * 4, '#fff8ea', { in: 0.5, out: 0.6, min: 0.02 });
    }
  }, { alpha: 0.62, blur: 0.6 });
}

const PART = [456, 158];
export function hairBangs() {
  const s = new Sheet(), c = s.ctx;
  const capL = [[292, 334], [287, 268], [303, 204], [346, 158], [402, 137], [454, 134], [512, 150], [557, 194], [578, 262], [573, 334]];
  const cap = spline([...capL, [540, 262, 1], [500, 226], [456, 216], [400, 222], [350, 244], [324, 270, 1]], true);
  form(s, cap, hairGrad(c), (f) => {
    f.over((k) => {
      const r = rng(5);
      for (let i = 0; i < 46; i++) {             // 從髮旋散開的髮絲
        const t = (i + r()) / 46, e = spline(capL)[Math.floor(t * 0.999 * spline(capL).length)];
        const a = [PART[0] + (r() - 0.5) * 8, PART[1] - 6 + r() * 8], m = [lerp(a[0], e[0], 0.55), lerp(a[1], e[1], 0.36)];
        k.globalAlpha = 0.16 + r() * 0.2;
        ink(k, [a, m, [e[0], e[1] + 30]], 1 + r() * 1.6, r() < 0.3 ? '#fff2dc' : hairLine(k), { in: 0.3, out: 0.5, min: 0.03 });
      }
    });
    f.over((k) => { trace(k, spline([[540, 170], [574, 250], [570, 330], [540, 330], [546, 240]], true)); k.fillStyle = hairGrad(k, HAIR_IN); k.fill(); }, { alpha: 0.5, blur: 9 });
    f.over((k) => { trace(k, spline([[300, 240], [292, 330], [330, 330], [322, 270]], true)); k.fillStyle = hairGrad(k, HAIR_IN); k.fill(); }, { alpha: 0.4, blur: 8 });
  }, {});
  ink(c, spline(capL), 2.3, hairLine(c), { raw: true, in: 0.12, out: 0.12 });
  // 瀏海：先外後內，最後是蓋住髮際的細束
  const L = (sp, w, o) => lock(s, sp, w, { root: 0.42, ...o });
  L([[430, 164], [352, 206], [313, 270], [307, 334], [322, 392]], [12, 25, 24, 16, 0.4], { seed: 11, shade: 0.35 });
  L([[478, 162], [530, 206], [554, 270], [557, 334], [543, 392]], [12, 25, 24, 16, 0.4], { seed: 12, lit: 1, shade: 0.35 });
  L([[438, 162], [374, 204], [341, 258], [334, 298], [342, 334]], [12, 26, 23, 13, 0.4], { seed: 13 });
  L([[474, 160], [520, 204], [533, 256], [533, 296], [524, 330]], [12, 25, 22, 12, 0.4], { seed: 14, lit: 1 });
  L([[446, 160], [404, 204], [378, 250], [370, 282], [376, 311]], [12, 25, 21, 12, 0.4], { seed: 15 });
  L([[468, 160], [496, 204], [503, 250], [498, 282], [485, 308]], [11, 22, 20, 11, 0.4], { seed: 16, lit: 1 });
  L([[452, 160], [432, 206], [416, 250], [412, 280], [420, 309]], [11, 21, 18, 10, 0.4], { seed: 17 });
  L([[458, 160], [464, 206], [462, 248], [454, 278], [442, 300]], [9, 13, 12, 7, 0.4], { seed: 18, lit: 1 });
  for (const [sp, seed] of [[[[442, 170], [392, 222], [358, 272], [352, 304], [357, 326]], 21], [[[470, 170], [512, 224], [519, 266], [514, 298], [505, 318]], 22], [[[448, 172], [420, 224], [398, 268], [397, 298]], 23], [[[420, 168], [334, 232], [320, 304], [324, 346], [332, 370]], 24], [[[486, 170], [540, 236], [548, 302], [544, 344], [536, 366]], 25]])
    L(sp, [2, 6, 5, 3, 0.3], { seed, streaks: 2, lw: 1.1 });
  halo(s, [[312, 262], [342, 218], [392, 194], [444, 190], [494, 196], [534, 220], [558, 262]], 13, 4);
  return s;
}

export function ahoge() {
  const s = new Sheet();
  lock(s, [[462, 166], [466, 138], [482, 121], [504, 118], [522, 127]], [4, 6.4, 6, 4, 0.3], { seed: 31, root: 0.3, streaks: 2, lw: 1.2 });
  return s;
}

export function hairSide(sx) {
  const s = new Sheet(), m = (p) => (sx > 0 ? p : mirror(p)), lit = sx > 0 ? 1 : -1, o = sx > 0 ? 0 : 40;
  const L = (sp, w, k) => lock(s, m(sp), w, { root: 0.1, ...k, lit: k.lit ?? lit });
  L([[536, 216], [570, 290], [572, 390], [596, 480], [584, 570], [602, 640]], [10, 22, 21, 19, 13, 0.4], { seed: 41 + o, streaks: 7, shade: 0.7 });
  L([[528, 218], [556, 300], [552, 396], [566, 486], [546, 566], [556, 616]], [10, 19, 18, 16, 11, 0.4], { seed: 42 + o, streaks: 6 });
  L([[534, 230], [562, 320], [562, 420], [580, 510], [566, 590], [576, 676]], [4, 9, 9, 8, 6, 0.3], { seed: 43 + o, streaks: 3, lw: 1.1 });
  L([[524, 240], [543, 320], [540, 400], [548, 470], [536, 530]], [3, 6, 5.5, 4, 0.3], { seed: 44 + o, streaks: 2, lw: 1.1 });
  return s;
}

export function backHair() {
  const s = new Sheet(), c = s.ctx;
  // 內側：臉後面是連續、偏暗的頭髮，轉頭時不會破洞
  const inner = [[432, 138], [500, 146], [550, 180], [581, 240], [594, 330], [610, 440], [618, 560], [610, 690], [588, 790], [540, 820], [432, 806]];
  const half = spline(inner), body = [...half, ...mirror(half).reverse()];
  trace(c, body); c.fillStyle = hairGrad(c, HAIR_IN); c.fill();
  s.over((k) => {
    const r = rng(9);
    for (let i = 0; i < 70; i++) {
      const u = (i + r()) / 70 * 2 - 1, x = 432 + u * 118, sp = [[432 + u * 90, 190], [x, 330], [432 + u * 150, 500], [432 + u * 168 + r() * 20, 700], [432 + u * 150, 810]];
      k.globalAlpha = 0.14 + r() * 0.2; ink(k, sp, 1.2 + r() * 2.6, r() < 0.4 ? hairGrad(k) : '#3a2a5c', { in: 0.3, out: 0.3, min: 0.05 });
    }
  });
  const pairs = [
    [[[528, 190], [586, 300], [606, 430], [650, 560], [640, 690], [668, 800], [650, 870]], [14, 24, 28, 28, 24, 14, 0.4], 51],
    [[[520, 190], [572, 310], [586, 450], [620, 580], [604, 720], [624, 830], [600, 900]], [14, 24, 28, 28, 25, 15, 0.4], 52],
    [[[500, 200], [548, 330], [560, 480], [586, 620], [566, 750], [580, 850], [556, 912]], [14, 24, 27, 27, 24, 14, 0.4], 53],
    [[[470, 210], [510, 350], [520, 520], [540, 660], [520, 780], [530, 860], [508, 906]], [14, 24, 26, 26, 23, 13, 0.4], 54],
  ];
  for (const [sx, seed] of [[1, 81], [-1, 82]]) {
    const sp = [[500, 164], [544, 200], [570, 262], [582, 350], [610, 460], [612, 580]];
    lock(s, sx > 0 ? sp : mirror(sp), [8, 14, 18, 22, 22, 6], { seed, lit: sx, root: 0.2, streaks: 7, shade: 0.8, lw: 1.8 });
  }
  const ctr = [[[440, 210], [456, 360], [462, 520], [474, 680], [458, 790], [462, 870]], [14, 24, 26, 26, 18, 0.4]];
  lock(s, ctr[0], ctr[1], { seed: 60, dark: 0.75, streaks: 8 }); lock(s, mirror(ctr[0]), ctr[1], { seed: 61, dark: 0.75, streaks: 8 });
  for (const [sp, w, seed] of pairs.reverse()) {
    const dark = { 54: 0.7, 53: 0.5, 52: 0.24, 51: 0 }[seed];
    lock(s, sp, w, { seed, dark, lit: 1, streaks: 9, root: 0.05, shade: 0.7, lw: 1.8 });
    lock(s, mirror(sp), w, { seed: seed + 20, dark, lit: -1, streaks: 9, root: 0.05, lw: 1.8 });
  }
  for (const [sp, seed] of [[[[590, 300], [622, 420], [668, 540], [664, 640], [692, 716]], 71], [[[600, 560], [632, 680], [628, 790], [652, 856]], 72]]) {
    lock(s, sp, [3, 9, 9, 6, 0.3], { seed, lit: 1, streaks: 2, lw: 1.2 }); lock(s, mirror(sp), [3, 9, 9, 6, 0.3], { seed: seed + 5, streaks: 2, lw: 1.2 });
  }
  // 頸後和臉後的陰影
  s.over((k) => glow(k, 432, 400, 170, 'rgba(70,34,84,.78)', 'rgba(70,34,84,0)', 0.86, 1.25));
  return s;
}

/* 燈塔光束髮夾：黃銅半日與三道光 */
export function hairpin() {
  const s = new Sheet(), c = s.ctx; c.save(); c.translate(545, 246); c.rotate(0.42);
  const brass = (y0, y1) => gradY(c, [[0, '#fff0b8'], [0.45, '#e9b24f'], [1, '#a4662a']], y0, y1);
  for (const [a, l] of [[-0.75, 25], [-0.25, 33], [0.25, 33], [0.75, 25]]) {
    c.save(); c.rotate(a); c.beginPath(); c.moveTo(-1.6, -8); c.lineTo(-4.4, -l); c.lineTo(4.4, -l); c.lineTo(1.6, -8); c.closePath();
    c.fillStyle = brass(-l, -6); c.fill(); c.lineWidth = 1.1; c.strokeStyle = '#7a4322'; c.stroke(); c.restore();
  }
  c.beginPath(); c.arc(0, 0, 10.5, 0, 7); c.fillStyle = brass(-11, 11); c.fill(); c.lineWidth = 1.4; c.strokeStyle = '#7a4322'; c.stroke();
  c.beginPath(); c.arc(0, 0, 6.6, 0, 7); c.fillStyle = gradY(c, [[0, '#c6fff0'], [0.6, '#2fb3ad'], [1, '#0f5b72']], -7, 7); c.fill(); c.strokeStyle = '#7a4322'; c.lineWidth = 1; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.ellipse(-2.2, -2.6, 2, 1.4, -0.6, 0, 7); c.fill();
  c.restore(); return s;
}
