// 繪圖工具：曲線、筆壓線條、上色。所有座標都用角色畫布的像素（864 × 1152）。
export const W = 864, H = 1152;
export let S = 3;
export const setScale = (s) => { S = s; };

/** 可重現的亂數，同一個種子每次畫出一樣的圖。 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mirror = (pts) => pts.map((p) => [W - p[0], ...p.slice(1)]);

/** 平滑曲線（centripetal Catmull-Rom）。點的第三個值為 1 時是尖角。 */
export function spline(pts, closed = false, step = 1.2) {
  const n = pts.length, out = [];
  const segs = closed ? n : n - 1;
  const at = (i) => closed ? pts[(i % n + n) % n] : pts[clamp(i, 0, n - 1)];
  for (let i = 0; i < segs; i++) {
    const p1 = at(i), p2 = at(i + 1);
    const ref = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]];
    let p0 = at(i - 1), p3 = at(i + 2);
    if (p1[2] || (!closed && i === 0)) p0 = ref(p1, p2);
    if (p2[2] || (!closed && i === segs - 1)) p3 = ref(p2, p1);
    const d = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(2, Math.ceil(len / step));
    for (let j = 0; j < k; j++) {
      const t = lerp(t1, t2, j / k);
      const mix = (a, b, ta, tb) => [0, 1].map((c) => (a[c] * (tb - t) + b[c] * (t - ta)) / (tb - ta));
      const a1 = mix(p0, p1, t0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
      const b1 = mix(a1, a2, t0, t2), b2 = mix(a2, a3, t1, t3);
      out.push(mix(b1, b2, t1, t2));
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}

export function trace(ctx, poly, close = true) {
  ctx.beginPath();
  poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (close) ctx.closePath();
}

export function normals(line) {
  return line.map((_, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
}

/** 沿曲線兩側展開成帶狀；widths 是沿途的半寬。 */
export function ribbon(spine, widths, step = 1.2) {
  const line = spline(spine, false, step), nn = normals(line), n = line.length - 1;
  const w = (t) => {
    const f = clamp(t) * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(f));
    const u = f - i; return lerp(widths[i], widths[i + 1], u * u * (3 - 2 * u));
  };
  const at = (u) => line.map((p, i) => { const k = w(i / n) * u; return [p[0] + nn[i][0] * k, p[1] + nn[i][1] * k]; });
  return { line, w, at, poly: [...at(1), ...at(-1).reverse()] };
}

/** 有筆壓的線：兩頭收細。 */
export function ink(ctx, pts, width, color, { in: a = 0.3, out: b = 0.4, raw = false, min = 0.12 } = {}) {
  const line = raw ? pts : spline(pts, false, 1), nn = normals(line), n = line.length - 1;
  const w = (t) => width / 2 * Math.max(min, Math.min(a ? smooth(0, a, t) : 1, b ? smooth(0, b, 1 - t) : 1));
  const l = line.map((p, i) => [p[0] + nn[i][0] * w(i / n), p[1] + nn[i][1] * w(i / n)]);
  const r = line.map((p, i) => [p[0] - nn[i][0] * w(i / n), p[1] - nn[i][1] * w(i / n)]);
  trace(ctx, [...l, ...r.reverse()]);
  ctx.fillStyle = color; ctx.fill();
}

export function bounds(poly, pad = 0) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: Math.floor(x0 - pad), y: Math.floor(y0 - pad), w: Math.ceil(x1 - x0 + 2 * pad) + 1, h: Math.ceil(y1 - y0 + 2 * pad) + 1 };
}

/** 一張透明的紙。box 是它在角色畫布上的範圍。 */
export class Sheet {
  constructor(box = { x: 0, y: 0, w: W, h: H }) {
    this.box = box;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(1, Math.round(box.w * S));
    this.canvas.height = Math.max(1, Math.round(box.h * S));
    this.ctx = this.canvas.getContext('2d');
    this.ctx.setTransform(S, 0, 0, S, -box.x * S, -box.y * S);
    this.ctx.lineCap = this.ctx.lineJoin = 'round';
  }
  stamp(sheet, { mode = 'source-over', alpha = 1, blur = 0 } = {}) {
    const c = this.ctx; c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = mode; c.globalAlpha = alpha;
    if (blur) c.filter = `blur(${blur * S}px)`;
    c.drawImage(sheet.canvas, Math.round((sheet.box.x - this.box.x) * S), Math.round((sheet.box.y - this.box.y) * S));
    c.restore(); return this;
  }
  /** 只畫在已經有顏色的地方（剪裁圖層）。 */
  over(paint, { mode = 'source-atop', alpha = 1, blur = 0 } = {}) {
    const t = new Sheet(this.box);
    if (blur) { const u = new Sheet(this.box); paint(u.ctx); t.stamp(u, { blur }); } else paint(t.ctx);
    t.ctx.save(); t.ctx.setTransform(1, 0, 0, 1, 0, 0); t.ctx.globalCompositeOperation = 'destination-in';
    t.ctx.drawImage(this.canvas, 0, 0); t.ctx.restore();
    return this.stamp(t, { mode: mode === 'source-atop' ? 'source-atop' : mode, alpha });
  }
  /** 沿外形描邊：背光側較粗。 */
  outline(poly, width, color, { light = [-0.55, -0.83], min = 0.45, from = 0, to = 1, fade = 0.06, closed = true } = {}) {
    const c = this.ctx, n = poly.length;
    const last = closed ? n : n - 1;
    c.strokeStyle = color;
    for (let i = 0; i < last; i++) {
      const t = i / last; if (t < from || t > to) continue;
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-4) continue;
      const k = Math.abs(dy / l * light[0] - dx / l * light[1]);
      const dark = (-(dy / l) * light[0] + dx / l * light[1]);
      const e = from > 0 || to < 1 ? Math.min(smooth(from, from + fade, t), smooth(to, to - fade, t)) : 1;
      c.lineWidth = width * lerp(min, 1, 0.5 + 0.5 * Math.sign(dark) * k) * e;
      if (c.lineWidth < 0.02 || e <= 0.02) continue;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    return this;
  }
  bake() { return this.canvas; }
}

/** 一個有底色、內部陰影和描邊的形狀。 */
export function form(target, poly, base, paint, { line, lw = 1.4, min, light, pad = 8 } = {}) {
  const s = new Sheet(bounds(poly, pad));
  trace(s.ctx, poly); s.ctx.fillStyle = base; s.ctx.fill();
  if (paint) paint(s);
  if (line) s.outline(poly, lw, line, { min, light });
  target.stamp(s); return s;
}

export function gradY(ctx, stops, y0, y1, x0 = 0, x1 = 0) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}
export function glow(ctx, x, y, r, inner, outer = 'rgba(255,255,255,0)', sx = 1, sy = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r); ctx.restore();
}
