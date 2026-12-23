// 汐暮澪音：身體、服裝、提燈。
import { W, rng, lerp, mirror, spline, trace, ribbon, ink, bounds, Sheet, form, gradY, glow } from './ink.js';
import { SKIN } from './head.js';

const NAVY = { lit: '#3f5b8f', base: '#2b4070', dark: '#17233f', line: '#0f1830' };
const KNIT = { base: '#fff6e8', shade: '#dcc3bd', deep: '#b48f9b', line: '#8a6671' };
const BRASS = [[0, '#fff2bd'], [0.45, '#e9b24f'], [1, '#9a5b26']], BRASS_LINE = '#6b3a1d';
const AMBER = { base: '#f0a44a', dark: '#b8622f', line: '#7a3a20' };
const both = (half) => { const r = spline(half); return [...r, ...mirror(r).reverse()]; };
const side = (sx) => (p) => (sx > 0 ? p : mirror(p));

function button(c, x, y, r) {
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = gradY(c, BRASS, y - r, y + r); c.fill(); c.lineWidth = 1.2; c.strokeStyle = BRASS_LINE; c.stroke();
  c.beginPath(); c.arc(x, y, r * 0.62, 0, 7); c.lineWidth = 0.9; c.globalAlpha = 0.6; c.stroke(); c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.ellipse(x - r * 0.32, y - r * 0.4, r * 0.24, r * 0.16, -0.6, 0, 7); c.fill();
}
/** 布料皺褶：深色收尾線加一道柔邊陰影。 */
function fold(f, pts, w, color, alpha = 0.55) {
  f.over((k) => ink(k, pts, w * 2.6, color, { in: 0.5, out: 0.5, min: 0.02 }), { alpha: alpha * 0.6, blur: w * 0.6 });
  f.over((k) => ink(k, pts, w * 0.75, color, { in: 0.35, out: 0.6, min: 0.03 }), { alpha });
}

/* 內搭：脖子 + 粗針織高領毛衣 */
export function bodyInner() {
  const s = new Sheet();
  const neck = both([[432, 396], [460, 398], [461, 440], [463, 480], [486, 520], [432, 530]]);
  form(s, neck, SKIN.base, (f) => {
    f.over((k) => { k.fillStyle = SKIN.shade; k.fillRect(380, 396, 110, 140); }, { alpha: 0.55 });
    f.over((k) => ink(k, [[466, 410], [460, 450], [470, 510]], 14, SKIN.deep, { in: 0.2, out: 0.2 }), { alpha: 0.4, blur: 4 });
  }, { line: SKIN.line, lw: 1.6 });
  const torso = both([[432, 492], [474, 496], [520, 520], [532, 580], [524, 650], [512, 720], [514, 790], [432, 800]]);
  form(s, torso, KNIT.base, (f) => {
    f.over((k) => {                                                      // 直向羅紋與麻花
      k.globalAlpha = 0.5;
      for (const x of [22, 52, 80]) for (const sx of [-1, 1]) ink(k, [[432 + sx * x, 500], [432 + sx * (x + 5), 590], [432 + sx * (x - 1), 690], [432 + sx * (x - 5), 800]], 1.7, KNIT.deep, { in: 0.1, out: 0.1 });
      const cable = (cx, w, h) => { for (let y = 506; y < 800; y += h) { ink(k, [[cx - w, y], [cx - w * 0.2, y + h * 0.35], [cx + w, y + h * 0.95]], 2.3, KNIT.deep, { in: 0.35, out: 0.35 }); ink(k, [[cx + w, y + h * 0.12], [cx + w * 0.45, y + h * 0.32]], 1.8, KNIT.deep, { in: 0.2, out: 0.6 }); ink(k, [[cx - w * 0.4, y + h * 0.66], [cx - w, y + h * 0.95]], 1.8, KNIT.deep, { in: 0.6, out: 0.2 }); } };
      cable(432, 14, 23); cable(395, 9, 18); cable(469, 9, 18);
    });
    f.over((k) => { for (const sx of [-1, 1]) { trace(k, spline([[432 + sx * 74, 500], [432 + sx * 62, 600], [432 + sx * 58, 720], [432 + sx * 60, 800], [432 + sx * 130, 800], [432 + sx * 130, 500]], true)); k.fillStyle = KNIT.shade; k.fill(); } }, { alpha: 0.85, blur: 9, mode: 'source-atop' });
    f.over((k) => glow(k, 432, 520, 74, 'rgba(150,104,130,.62)', 'rgba(150,104,130,0)', 1, 0.5));
    f.over((k) => glow(k, 414, 610, 66, 'rgba(255,255,255,.75)', 'rgba(255,255,255,0)', 0.8, 1.2));
  }, { line: KNIT.line, lw: 1.6 });
  // 反摺高領
  const collar = both([[432, 460], [456, 461], [474, 468], [482, 492], [478, 512], [432, 522]]);
  form(s, collar, KNIT.base, (f) => {
    f.over((k) => { k.globalAlpha = 0.6; for (let i = -7; i <= 7; i++) ink(k, [[432 + i * 5.8, 462], [432 + i * 6.8, 490], [432 + i * 6.5, 520]], 1.7, KNIT.deep, { in: 0.1, out: 0.15 }); });
    f.over((k) => { trace(k, spline([[456, 456], [492, 456], [492, 526], [440, 526], [462, 496]], true)); k.fillStyle = KNIT.shade; k.fill(); }, { alpha: 0.8, blur: 5 });
    f.over((k) => ink(k, [[384, 466], [432, 474], [480, 466]], 9, KNIT.deep, { in: 0.1, out: 0.1 }), { alpha: 0.5, blur: 3 });
  }, { line: KNIT.line, lw: 1.8 });
  // 領口內緣：蓋住脖子根部
  ink(s.ctx, [[391, 468], [410, 462.5], [432, 461], [454, 462.5], [473, 468]], 2, KNIT.line, { in: 0.2, out: 0.2 });
  return s;
}

export function neckShadow() {
  const s = new Sheet(), c = s.ctx;
  trace(c, spline([[396, 396], [468, 396], [470, 436], [452, 458], [432, 464], [410, 458], [394, 436]], true));
  c.fillStyle = 'rgba(196,96,104,.62)'; c.filter = 'blur(7px)'; c.fill(); c.filter = 'none';
  return s;
}

/* 裙子：深海綠百褶高腰裙 + 皮帶 */
export function skirt() {
  const s = new Sheet();
  const p = both([[432, 742], [508, 744], [530, 800], [566, 900], [594, 1030], [612, 1151], [432, 1151]]);
  form(s, p, '#2f6f78', (f) => {
    f.over((k) => { k.fillStyle = gradY(k, [[0, '#3b8287'], [0.5, '#2c6470'], [1, '#1f4659']], 742, 1152); k.fillRect(200, 740, 460, 420); });
    f.over((k) => {
      for (let i = -5; i <= 5; i++) {
        const a = 432 + i * 14.5, b = 432 + i * 34;
        trace(k, [[a, 742], [a + 7, 742], [b + 15, 1152], [b - 2, 1152]]); k.fillStyle = gradY(k, [[0, 'rgba(16,40,58,.35)'], [1, 'rgba(14,34,54,.85)']], 742, 1152); k.fill();
        ink(k, [[a, 746], [lerp(a, b, 0.5), 950], [b, 1152]], 1.9, '#10283c', { in: 0.1, out: 0 });
        ink(k, [[a - 2.5, 760], [lerp(a, b, 0.5) - 4, 950], [b - 6, 1152]], 1.5, '#86c4bd', { in: 0.5, out: 0.1 });
      }
    });
    f.over((k) => { for (const [y, w, col] of [[1092, 3.4, '#e9b24f'], [1104, 1.6, '#e9b24f']]) ink(k, [[250, y - 24], [340, y - 4], [432, y], [524, y - 4], [614, y - 24]], w, col, { in: 0, out: 0 }); }, { alpha: 0.9 });
    f.over((k) => ink(k, [[352, 752], [432, 762], [512, 752]], 30, '#10283c', { in: 0, out: 0 }), { alpha: 0.55, blur: 9 });
  }, { line: '#10283c', lw: 1.8 });
  form(s, both([[432, 734], [510, 732], [513, 758], [432, 764]]), '#7a4630', (f) => {
    f.over((k) => { k.fillStyle = gradY(k, [[0, '#a3654a'], [1, '#54291f']], 734, 764); k.fillRect(340, 730, 190, 40); });
    f.over((k) => { k.setLineDash([4, 3]); k.lineWidth = 0.9; k.strokeStyle = '#e6b48c'; for (const y of [738.5, 757]) { k.beginPath(); k.moveTo(350, y - 1); k.quadraticCurveTo(432, y + 4, 514, y - 1); k.stroke(); } }, { alpha: 0.7 });
  }, { line: '#3a1a16', lw: 1.6 });
  const c = s.ctx; c.lineWidth = 5; c.strokeStyle = gradY(c, BRASS, 732, 768); c.strokeRect(416, 735, 32, 29); c.lineWidth = 1; c.strokeStyle = BRASS_LINE; c.strokeRect(413.5, 732.5, 37, 34); c.strokeRect(418.5, 737.5, 27, 24);
  return s;
}

/* 守燈外套（敞開的長版大衣） */
export function coat() {
  const s = new Sheet(), c = s.ctx;
  for (const sx of [-1, 1]) {
    const m = side(sx);
    // 琥珀色內裡
    form(s, spline(m([[474, 500, 1], [486, 640], [494, 760], [522, 920], [556, 1151, 1], [660, 1151, 1], [560, 760], [526, 530, 1]]), true), AMBER.base, (f) => {
      f.over((k) => { k.fillStyle = gradY(k, [[0, AMBER.dark], [1, '#e8953f']], 500, 1152); k.fillRect(150, 480, 570, 680); }, { alpha: 0.8 });
    }, { line: AMBER.line, lw: 1.5 });
    const p = spline(m([[470, 494, 1], [500, 560], [510, 660], [512, 756], [548, 900], [596, 1151, 1], [668, 1151, 1], [630, 960], [572, 760], [564, 640], [556, 556], [522, 516]]), true);
    form(s, p, NAVY.base, (f) => {
      f.over((k) => { k.fillStyle = gradY(k, [[0, '#30477b'], [0.45, NAVY.base], [1, '#223358']], 494, 1152); k.fillRect(150, 480, 570, 680); });
      f.over((k) => { trace(k, spline(m([[560, 500], [548, 640], [546, 760], [596, 960], [636, 1160], [720, 1160], [720, 500]]), true)); k.fillStyle = NAVY.dark; k.fill(); }, { alpha: 0.75, blur: 8 });
      f.over((k) => { trace(k, spline(m([[512, 540], [526, 640], [528, 760], [566, 920], [606, 1160], [622, 1160], [580, 920], [540, 760], [538, 640], [526, 540]]), true)); k.fillStyle = '#5a7bb5'; k.fill(); }, { alpha: 0.45, blur: 6 });
      fold(f, m([[566, 742], [540, 752], [518, 750]]), 3, NAVY.line, 0.8); fold(f, m([[552, 764], [580, 860], [598, 980]]), 5, NAVY.line, 0.65);
      fold(f, m([[536, 768], [560, 900], [586, 1080]]), 3.4, NAVY.line, 0.5); fold(f, m([[528, 670], [548, 720], [560, 744]]), 3, NAVY.line, 0.5);
      f.over((k) => ink(k, m([[506, 560], [516, 660], [518, 757], [554, 900], [602, 1152]]), 1.7, '#e9b24f', { in: 0.02, out: 0 }), { alpha: 0.95 });
    }, { line: NAVY.line, lw: 2.1 });
    for (const y of [690, 726, 790]) { const x = y > 760 ? 541 : 530; button(c, sx > 0 ? x : W - x, y, 7); }
    // 口袋
    form(s, spline(m([[556, 856, 1], [610, 848, 1], [617, 868, 1], [562, 877, 1]]), true), NAVY.lit, (f) => f.over((k) => { k.fillStyle = gradY(k, [[0, '#4a68a0'], [1, NAVY.base]], 846, 878); k.fillRect(200, 840, 480, 44); }), { line: NAVY.line, lw: 1.6 });
  }
  return s;
}

/* 手臂 */
function sleeve(s, sx) {
  const m = side(sx), rb = ribbon(m([[556, 578], [584, 630], [612, 740], [630, 830], [636, 890]]), [12, 36, 34, 31, 33]);
  form(s, rb.poly, NAVY.base, (f) => {
    f.over((k) => { trace(k, [...rb.at(sx > 0 ? -0.1 : 0.1), ...rb.at(sx > 0 ? 1.2 : -1.2).reverse()].map((p) => p)); k.fillStyle = NAVY.dark; k.fill(); }, { alpha: 0.6, blur: 8 });
    f.over((k) => ink(k, rb.at(sx > 0 ? -0.45 : -0.4), 15, '#5a7bb5', { raw: true, in: 0.3, out: 0.3 }), { alpha: 0.5, blur: 6 });
    fold(f, m([[584, 700], [606, 716], [638, 706]]), 4, NAVY.line, 0.75); fold(f, m([[588, 726], [612, 738], [640, 728]]), 3, NAVY.line, 0.6);
    fold(f, m([[652, 760], [630, 778], [602, 776]]), 3.4, NAVY.line, 0.6); fold(f, m([[600, 846], [622, 856], [656, 842]]), 3, NAVY.line, 0.5);
  }, { line: NAVY.line, lw: 2.1 });
  // 琥珀色反摺袖口
  form(s, spline(m([[596, 866, 1], [636, 872], [676, 862, 1], [682, 906, 1], [640, 916], [596, 908, 1]]), true), AMBER.base, (f) => {
    f.over((k) => { trace(k, m([[646, 850], [700, 850], [700, 930], [652, 930]])); k.fillStyle = AMBER.dark; k.fill(); }, { alpha: 0.65, blur: 6 });
    f.over((k) => ink(k, m([[594, 901], [640, 909], [684, 899]]), 1.6, '#fff0c0', { in: 0, out: 0 }), { alpha: 0.8 });
  }, { line: AMBER.line, lw: 1.9 });
  button(s.ctx, sx > 0 ? 610 : W - 610, 888, 5.6);
}
const finger = (s, pts, w) => { const rb = ribbon(pts, [w, w * 1.03, w * 0.95, w * 0.62]); form(s, spline(rb.poly.filter((_, i) => i % 6 === 0), true), SKIN.base, (f) => {
  f.over((k) => ink(k, rb.at(0.75), w * 1.1, SKIN.shade, { raw: true, in: 0.1, out: 0.1 }), { alpha: 0.85, blur: 1.4 });
  f.over((k) => glow(k, pts.at(-1)[0], pts.at(-1)[1], w * 1.7, 'rgba(240,130,120,.55)', 'rgba(240,130,120,0)'));
}, { line: SKIN.line, lw: 1.5 }); };

export function armL() {                       // 自然垂下的手
  const s = new Sheet();
  finger(s, [[626, 906], [612, 930], [606, 950], [610, 964]], 7.4);
  form(s, spline([[620, 900], [660, 900], [667, 926], [664, 948], [646, 956], [624, 948], [616, 926]], true), SKIN.base, (f) => { f.over((k) => { trace(k, [[650, 890], [690, 890], [690, 970], [652, 970]]); k.fillStyle = SKIN.shade; k.fill(); }, { alpha: 0.8, blur: 5 }); }, { line: SKIN.line, lw: 1.5 });
  finger(s, [[659, 938], [664, 962], [662, 982], [656, 994]], 6.4); finger(s, [[649, 942], [652, 970], [649, 992], [643, 1005]], 6.9);
  finger(s, [[638, 943], [638, 972], [635, 994], [630, 1007]], 7); finger(s, [[627, 940], [624, 966], [622, 986], [619, 998]], 6.8);
  const c = s.ctx; c.save(); trace(c, spline([[618, 922], [664, 920], [664, 944], [622, 944]], true)); c.fillStyle = SKIN.base; c.filter = 'blur(4px)'; c.fill(); c.restore();
  sleeve(s, 1); return s;
}
export const GRIP = [228, 949];
export function armR() {                       // 握住提燈的手
  const s = new Sheet();
  form(s, spline([[206, 896], [252, 896], [258, 922], [254, 944], [204, 944], [198, 922]], true), SKIN.base, (f) => { f.over((k) => { trace(k, [[196, 890], [214, 890], [212, 960], [190, 960]]); k.fillStyle = SKIN.shade; k.fill(); }, { alpha: 0.7, blur: 4 }); f.over((k) => ink(k, [[208, 912], [230, 918], [252, 911]], 12, SKIN.deep), { alpha: 0.35, blur: 4 }); }, { line: SKIN.line, lw: 1.5 });
  [[205, 962], [220, 967], [235, 967], [249, 961]].forEach(([x, y], i) => finger(s, [[x + (228 - x) * 0.1, 931], [x, 944], [x, y - 7], [x + 0.5, y]], 7.6 - (i === 0 || i === 3 ? 0.7 : 0)));
  finger(s, [[256, 916], [263, 932], [258, 948], [247, 955]], 7);
  sleeve(s, -1); return s;
}

/* 提燈：握把在手心，燈身垂在下面 */
export function lantern() {
  const s = new Sheet(), c = s.ctx, x = GRIP[0], y0 = 1000;
  glow(c, x, y0 + 72, 96, 'rgba(255,196,92,.55)', 'rgba(255,196,92,0)');
  const wire = (w, col) => { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(x - 33, y0 + 34); c.bezierCurveTo(x - 42, y0 - 20, x - 26, GRIP[1] - 3, x, GRIP[1] - 1); c.bezierCurveTo(x + 26, GRIP[1] - 3, x + 42, y0 - 20, x + 33, y0 + 34); c.stroke(); };
  wire(5.2, BRASS_LINE); wire(3, '#e9b24f'); 
  const metal = (pts, a, b) => form(s, spline(pts.map(([u, v, k]) => [x + u, y0 + v, k]), true), '#e0a648', (f) => {
    f.over((k) => { const g = k.createLinearGradient(x - 40, 0, x + 40, 0); [[0, '#8a4e22'], [0.24, '#ffe9a6'], [0.42, '#e6ac48'], [0.75, '#b06f2d'], [1, '#6f3a1c']].forEach(([t, q]) => g.addColorStop(t, q)); k.fillStyle = g; k.fillRect(x - 60, y0 + a - 4, 120, b - a + 8); });
  }, { line: BRASS_LINE, lw: 1.8 });
  metal([[-9, 6, 1], [9, 6, 1], [12, 18, 1], [-12, 18, 1]], 6, 18);
  metal([[-13, 17, 1], [13, 17, 1], [32, 34, 1], [-32, 34, 1]], 17, 34);
  form(s, spline([[x - 25, y0 + 36], [x - 34, y0 + 70], [x - 25, y0 + 106], [x + 25, y0 + 106], [x + 34, y0 + 70], [x + 25, y0 + 36]], true), 'rgba(255,214,120,.92)', (f) => {
    f.over((k) => glow(k, x, y0 + 78, 40, 'rgba(255,255,236,1)', 'rgba(250,160,56,.65)', 1, 1.1));
    f.over((k) => { trace(k, spline([[x, y0 + 50, 1], [x + 9, y0 + 74], [x + 7, y0 + 90], [x, y0 + 95], [x - 7, y0 + 90], [x - 9, y0 + 74]], true)); k.fillStyle = '#ff9d3c'; k.fill(); }, { blur: 0.8 });
    f.over((k) => { trace(k, spline([[x, y0 + 66, 1], [x + 4.6, y0 + 82], [x, y0 + 92], [x - 4.6, y0 + 82]], true)); k.fillStyle = '#fffbe0'; k.fill(); }, { blur: 0.6 });
    f.over((k) => { ink(k, [[x - 22, y0 + 46], [x - 27, y0 + 70], [x - 21, y0 + 96]], 5, '#ffffff'); ink(k, [[x + 25, y0 + 56], [x + 27, y0 + 72], [x + 24, y0 + 88]], 2.4, '#ffffff'); }, { alpha: 0.85 });
  }, { line: BRASS_LINE, lw: 1.5 });
  for (const u of [-13, 13]) ink(c, [[x + u, y0 + 34], [x + u * 1.4, y0 + 70], [x + u, y0 + 108]], 2.6, BRASS_LINE, { in: 0, out: 0 });
  metal([[-30, 33, 1], [30, 33, 1], [30, 40, 1], [-30, 40, 1]], 33, 40);
  metal([[-30, 104, 1], [30, 104, 1], [36, 116, 1], [36, 130, 1], [-36, 130, 1], [-36, 116, 1]], 104, 130);
  return s;
}

/* 短披肩：蓋住肩膀和手臂根部 */
export function cape() {
  const s = new Sheet(), c = s.ctx;
  for (const sx of [-1, 1]) {
    const m = side(sx);
    const p = spline(m([[462, 496, 1], [500, 502], [548, 522], [592, 560], [622, 620], [636, 676, 1], [590, 694], [540, 690], [500, 668, 1], [488, 600], [474, 540]]), true);
    form(s, p, NAVY.base, (f) => {
      f.over((k) => { k.fillStyle = gradY(k, [[0, '#476399'], [0.5, NAVY.base], [1, '#22335c']], 496, 694); k.fillRect(200, 480, 470, 230); });
      f.over((k) => { trace(k, spline(m([[570, 520], [588, 600], [596, 700], [670, 700], [670, 520]]), true)); k.fillStyle = NAVY.dark; k.fill(); }, { alpha: sx > 0 ? 0.62 : 0.4, blur: 10 });
      f.over((k) => { trace(k, spline(m([[506, 506], [556, 536], [592, 580], [580, 590], [540, 552], [500, 526]]), true)); k.fillStyle = '#7d9bd0'; k.fill(); }, { alpha: 0.5, blur: 7 });
      fold(f, m([[520, 534], [534, 610], [536, 690]]), 4.6, NAVY.line, 0.6); fold(f, m([[554, 556], [576, 620], [584, 692]]), 5, NAVY.line, 0.65); fold(f, m([[500, 540], [508, 600], [512, 672]]), 3, NAVY.line, 0.45); fold(f, m([[590, 580], [608, 630], [616, 684]]), 3.4, NAVY.line, 0.5);
      f.over((k) => { ink(k, m([[482, 540], [495, 600], [507, 662], [544, 681], [590, 685], [632, 668]]), 2.3, '#e9b24f', { in: 0.02, out: 0 }); });
    }, { line: NAVY.line, lw: 2.2 });
    // 立領翻片
    form(s, spline(m([[456, 498, 1], [486, 486, 1], [528, 508, 1], [510, 548, 1], [480, 540, 1]]), true), NAVY.lit, (f) => {
      f.over((k) => { k.fillStyle = gradY(k, [[0, '#5674ad'], [1, '#2c4272']], 486, 550); k.fillRect(300, 480, 270, 80); });
      f.over((k) => ink(k, m([[482, 535], [508, 542], [523, 509]]), 1.8, '#e9b24f', { in: 0, out: 0 }));
    }, { line: NAVY.line, lw: 2 });
  }
  // 兩顆鈕扣之間的細鍊
  for (const d of [0, 7]) { c.lineWidth = 2.6; c.strokeStyle = BRASS_LINE; c.beginPath(); c.moveTo(492, 560); c.quadraticCurveTo(432, 596 + d * 1.6, 372, 560); c.stroke(); c.lineWidth = 1.4; c.strokeStyle = '#ffd98a'; c.setLineDash([3, 2]); c.stroke(); c.setLineDash([]); }
  button(c, 493, 560, 8.6); button(c, 371, 560, 8.6);
  return s;
}

/* 珊瑚色領結 */
const CORAL = { base: '#f2706a', dark: '#b23d56', line: '#7a2440' };
export function bowTails() {
  const s = new Sheet();
  for (const [sp, w] of [[[[430, 520], [416, 560], [410, 610], [396, 652]], [5, 10, 12, 13]], [[[434, 520], [450, 562], [450, 616], [464, 664]], [5, 10, 12, 13]]]) {
    const rb = ribbon(sp, w), a = rb.at(1), b = rb.at(-1), e = rb.line.at(-1);
    form(s, [...a, [e[0], e[1] - 11], ...b.reverse()], CORAL.base, (f) => {
      f.over((k) => { trace(k, [...rb.at(-0.1), ...rb.at(-1.3).reverse()]); k.fillStyle = CORAL.dark; k.fill(); }, { alpha: 0.6, blur: 2.4 });
      f.over((k) => glow(k, 432, 522, 40, 'rgba(120,30,64,.8)', 'rgba(120,30,64,0)'));
      f.over((k) => ink(k, rb.at(0.62), 1.3, '#ffd6c0', { raw: true, in: 0.2, out: 0 }), { alpha: 0.8 });
    }, { line: CORAL.line, lw: 1.7 });
  }
  return s;
}
export function bow() {
  const s = new Sheet();
  for (const sx of [-1, 1]) {
    const m = side(sx);
    form(s, spline(m([[434, 520], [456, 502], [484, 500], [490, 520], [482, 542], [456, 536]]), true), CORAL.base, (f) => {
      f.over((k) => { trace(k, spline(m([[438, 524], [462, 520], [492, 528], [484, 548], [450, 544]]), true)); k.fillStyle = CORAL.dark; k.fill(); }, { alpha: 0.65, blur: 3 });
      fold(f, m([[440, 519], [458, 514], [472, 512]]), 2.4, CORAL.line, 0.6); fold(f, m([[440, 523], [458, 526], [470, 531]]), 2.2, CORAL.line, 0.55);
      f.over((k) => ink(k, m([[452, 507], [470, 503], [484, 507]]), 3, '#ffc3b0'), { alpha: 0.75, blur: 0.8 });
    }, { line: CORAL.line, lw: 1.8 });
  }
  form(s, spline([[423, 511], [441, 511], [444, 521], [441, 532], [423, 532], [420, 521]], true), CORAL.base, (f) => { f.over((k) => glow(k, 428, 516, 9, 'rgba(255,214,196,.9)', 'rgba(255,214,196,0)')); f.over((k) => ink(k, [[440, 510], [444, 521], [438, 534]], 7, CORAL.dark), { alpha: 0.6, blur: 2 }); }, { line: CORAL.line, lw: 1.7 });
  return s;
}
