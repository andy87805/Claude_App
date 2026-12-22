// 車隊塗裝：色塊圖案與貼花（贊助商、車號、代碼）用著色器依車身座標投影，不需要 UV 展開。
// 貼花字樣畫在一張共用的 canvas 圖集上（載入時畫一次）；胎壁字樣也在同一張圖集裡。
// 這個模組不 import three.js，讓 Node 測試可以直接載入。
//
// 座標：貼花位置用 Blender 的車身座標（x 右、y 前、z 上，公尺）；glTF 是 (x, z, −y)，著色器裡會換回來。

const ATLAS = 1024;
const TYRE_BRAND = 'VELTRA';

/** sRGB（0–1）→ 線性，給著色器 uniform 用 */
const toLinear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** 塗裝顏色：colors = [主色, 副色, 第三色]（sRGB）；ink = 貼花字樣的顏色（淺色車用深色字） */
export function liveryFor(team) {
  const ink = luminance(team.primary) > 0.45 ? [0.04, 0.04, 0.05] : [0.97, 0.97, 0.97];
  return { colors: [team.primary, team.accent, team.third], pattern: team.pattern, ink };
}

/** 三向投影權重：pow(|n|, 4) 再正規化，總和為 1。斜面主要落在一個軸上，不會出現拉長的條紋。 */
export function projectionWeights(n) {
  const w = n.map((v) => Math.pow(Math.abs(v), 4));
  const s = w[0] + w[1] + w[2] || 1;
  return w.map((v) => v / s);
}

// ---------------------------------------------------------------- 圖集
// 版面（0–1，y 由上往下）：
//   贊助商：左半邊，10 列 × 0.075 高
//   車號：右半邊上方，4 欄 × 3 列（每格 0.125）
//   代碼：右半邊中段，2 欄 × 5 列（0.25 × 0.075）
//   胎壁：最下方 0.25 高的整條
const SPONSOR_H = 0.075, NUM = 0.125, CODE_W = 0.25, CODE_H = 0.075;

function atlasRects(n) {
  const rects = { sponsor: {}, number: {}, code: {}, tyre: { x: 0, y: 0.75, w: 1, h: 0.25 } };
  for (let i = 0; i < n; i++) {
    rects.sponsor[i] = { x: 0, y: i * SPONSOR_H, w: 0.5, h: SPONSOR_H };
    rects.number[i] = { x: 0.5 + (i % 4) * NUM, y: Math.floor(i / 4) * NUM, w: NUM, h: NUM };
    rects.code[i] = { x: 0.5 + (i % 2) * CODE_W, y: 0.375 + Math.floor(i / 2) * CODE_H, w: CODE_W, h: CODE_H };
  }
  return rects;
}

/** 在指定框內畫置中、自動縮到放得下的字；白色字身＋黑色外框（著色器用 r 分辨字身與外框） */
function drawLabel(ctx, text, px, py, pw, ph, { weight = 800, scaleX = 1, outline = 0.08, italic = false } = {}) {
  const pad = ph * 0.12;
  let size = ph - pad * 2;
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px sans-serif`;
  const tw = ctx.measureText(text).width * scaleX;
  if (tw > pw - pad * 2) size *= (pw - pad * 2) / tw;
  ctx.save();
  ctx.translate(px + pw / 2, py + ph / 2);
  ctx.scale(scaleX, 1);
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (outline > 0) {
    ctx.lineWidth = size * outline;
    ctx.strokeStyle = '#000';
    ctx.strokeText(text, 0, size * 0.04);
  }
  ctx.fillStyle = '#fff';
  ctx.fillText(text, 0, size * 0.04);
  ctx.restore();
}

/**
 * 胎壁字樣條（u = 圓周、v 由上往下 = 由外圈到內圈）：品牌字沿圓周重複 2 次，加上配方色環。
 * 實際胎壁約 1.9 m × 0.125 m（15:1），條狀區域比例較寬，所以字要水平壓扁。
 */
function drawSidewall(ctx, px, py, pw, ph) {
  ctx.clearRect(px, py, pw, ph);
  const squash = (pw / ph) / 15;
  // 配方色環（軟胎紅）：靠輪圈那一側
  ctx.fillStyle = 'rgba(230, 30, 30, 1)';
  ctx.fillRect(px, py + ph * 0.68, pw, ph * 0.08);
  for (let k = 0; k < 2; k++) {
    const x0 = px + (k * pw) / 2;
    drawLabel(ctx, TYRE_BRAND, x0 + pw * 0.08, py + ph * 0.10, pw * 0.34, ph * 0.40, { weight: 900, scaleX: squash, outline: 0, italic: true });
    // 配方標記（小字）
    ctx.fillStyle = 'rgba(230, 30, 30, 1)';
    drawLabel(ctx, 'SOFT', x0 + pw * 0.30, py + ph * 0.50, pw * 0.12, ph * 0.16, { weight: 700, scaleX: squash, outline: 0 });
  }
}

/** 單獨的胎壁字樣 canvas（1024 × 256） */
export function makeSidewallTexture(makeCanvas) {
  const c = makeCanvas(1024, 256);
  drawSidewall(c.getContext('2d'), 0, 0, c.width, c.height);
  return c;
}

/** 建立貼花圖集。makeCanvas(w, h) 讓 Node 測試可以注入假的 canvas。 */
export function buildDecalAtlas(teams, makeCanvas) {
  const canvas = makeCanvas(ATLAS, ATLAS);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, ATLAS, ATLAS);
  const rects = atlasRects(teams.length);
  const px = (r) => [r.x * ATLAS, r.y * ATLAS, r.w * ATLAS, r.h * ATLAS];
  teams.forEach((t, i) => {
    drawLabel(ctx, t.sponsor, ...px(rects.sponsor[i]), { weight: 900, italic: true, outline: 0.06 });
    drawLabel(ctx, String(t.number), ...px(rects.number[i]), { weight: 900, outline: 0.1 });
    drawLabel(ctx, t.code, ...px(rects.code[i]), { weight: 800, outline: 0.08 });
  });
  drawSidewall(ctx, ...px(rects.tyre));
  return { canvas, rects };
}

// ---------------------------------------------------------------- 著色器
// 貼花位置（Blender 車身座標，公尺）：axis 0 = 從側面投影（左右對稱）、2 = 從上方投影
//   c：中心；size：寬 × 高；lo/hi：投影軸方向的有效深度範圍（避免穿到另一側）
const DECALS = [
  { kind: 'sponsor', axis: 0, c: [0, 0.15, 0.43], size: [0.85, 0.13], lo: 0.55, hi: 0.9 },    // 側箱兩側
  { kind: 'number', axis: 0, c: [0, -0.98, 0.56], size: [0.20, 0.20], lo: 0.05, hi: 0.32 },   // 引擎蓋兩側
  { kind: 'number', axis: 2, c: [0, 2.20, 0], size: [0.17, 0.17], lo: 0.30, hi: 0.70 },       // 鼻錐頂面
  { kind: 'sponsor', axis: 0, c: [0, -2.26, 0.86], size: [0.40, 0.06], lo: 0.45, hi: 0.56 },  // 尾翼端板外側
  { kind: 'code', axis: 0, c: [0, 2.58, 0.255], size: [0.24, 0.07], lo: 0.02, hi: 0.16 },     // 鼻錐兩側（前翼端板是碳纖維）
];

const vec3 = (a) => `vec3(${a.map((v) => v.toFixed(5)).join(', ')})`;

// 色塊圖案：P = 車身座標；回傳新的底色。edge(d) 在 d > 0 時為 1（抗鋸齒）。
const PATTERNS = [
  // 0 直條：車頂中線一條副色寬條，兩側第三色細線
  `float ax = abs(P.x);
   float top = edge(P.z - 0.30);
   col = mix(col, uLivC, top * edge(0.085 - ax));
   col = mix(col, uLivB, top * edge(0.065 - ax));`,
  // 1 斜切：斜線後方是副色，交界一條第三色
  `float d = P.y + 0.25 + 0.9 * (P.z - 0.40);
   col = mix(col, uLivC, edge(0.06 - d));
   col = mix(col, uLivB, edge(-d));`,
  // 2 雙色側箱：側箱下半部副色，上緣第三色細線
  `float sp = edge(abs(P.x) - 0.30) * edge(1.10 - P.y);
   col = mix(col, uLivC, sp * edge(0.425 - P.z));
   col = mix(col, uLivB, sp * edge(0.40 - P.z));`,
  // 3 鼻錐漸層：鼻錐往前漸變成副色，起點一圈第三色
  `float g = smoothstep(1.05, 2.70, P.y);
   col = mix(col, uLivC, edge(P.y - 0.95) * edge(1.0 - P.y));
   col = mix(col, uLivB, g);`,
  // 4 中線箭頭：車頂一串往前的 V 形
  `float v = P.y + 1.6 * abs(P.x);
   float s = fract(v / 0.85), sw = max(fwidth(v / 0.85), 1e-4); // 用連續的 v 算抗鋸齒寬度，接縫才不會出現虛線
   float on = edge(P.z - 0.33) * edge(P.y + 1.3) * edge(2.7 - P.y) * edge(0.42 - abs(P.x));
   col = mix(col, uLivB, on * smoothstep(0.05 - sw, 0.05 + sw, s) * smoothstep(0.24 + sw, 0.24 - sw, s));
   col = mix(col, uLivC, on * smoothstep(0.24 - sw, 0.24 + sw, s) * smoothstep(0.29 + sw, 0.29 - sw, s));`,
];

function decalGLSL(d, i) {
  const r = `uDec${i}`;
  if (d.axis === 0) {
    return `{
      float s = P.x >= 0.0 ? 1.0 : -1.0;
      float ax = abs(P.x);
      float k = W.x * step(${d.lo.toFixed(3)}, ax) * step(ax, ${d.hi.toFixed(3)}) * step(0.0, N.x * s);
      vec2 uv = vec2(s * (P.y - ${d.c[1].toFixed(3)}) / ${d.size[0].toFixed(3)}, (P.z - ${d.c[2].toFixed(3)}) / ${d.size[1].toFixed(3)}) + 0.5;
      col = livDecal(col, uv, ${r}, k);
    }`;
  }
  return `{
      float k = W.z * step(${d.lo.toFixed(3)}, P.z) * step(P.z, ${d.hi.toFixed(3)}) * step(0.0, N.z);
      vec2 uv = vec2(-P.x / ${d.size[0].toFixed(3)}, -(P.y - ${d.c[1].toFixed(3)}) / ${d.size[1].toFixed(3)}) + 0.5;
      col = livDecal(col, uv, ${r}, k);
    }`;
}

/**
 * 把色塊圖案與貼花加到車身塗裝材質（調色盤網格：u 落在第 0 格是主色、第 0–2 格是烤漆）。
 * opts.offset：網格原點在車身座標的位置（DRS 翼片是另一個節點）；opts.decals = false 時只畫色塊。
 */
export function applyLivery(material, team, atlasTexture, rects, opts = {}) {
  const { offset = [0, 0, 0], decals = true, paletteSize = 21 } = opts;
  const liv = liveryFor(team);
  const ti = opts.teamIndex ?? team.index ?? 0;
  const [a, b, c] = liv.colors.map(toLinear);
  const ink = toLinear(liv.ink);
  const outline = luminance(liv.ink) > 0.5 ? [0.004, 0.004, 0.005] : toLinear([0.9, 0.9, 0.9]);
  const rectVec = (r) => ({ value: { x: r.x, y: r.y, z: r.w, w: r.h, isVector4: true } });
  const uniforms = {
    uLivA: { value: { r: a[0], g: a[1], b: a[2], isColor: true } },
    uLivB: { value: { r: b[0], g: b[1], b: b[2], isColor: true } },
    uLivC: { value: { r: c[0], g: c[1], b: c[2], isColor: true } },
    uLivInk: { value: { r: ink[0], g: ink[1], b: ink[2], isColor: true } },
    uLivOutline: { value: { r: outline[0], g: outline[1], b: outline[2], isColor: true } },
    uLivAtlas: { value: atlasTexture },
  };
  DECALS.forEach((d, i) => { uniforms[`uDec${i}`] = rectVec(rects[d.kind][ti]); });
  const pattern = liv.pattern;
  material.userData.livery = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLivPos;\nvarying vec3 vLivNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLivPos = position;\nvLivNrm = objectNormal;');
    const decl = `
uniform vec3 uLivA, uLivB, uLivC, uLivInk, uLivOutline;
uniform sampler2D uLivAtlas;
${DECALS.map((_, i) => `uniform vec4 uDec${i};`).join('\n')}
varying vec3 vLivPos;
varying vec3 vLivNrm;
float livVisor = 0.0;
float edge(float d) { float w = max(fwidth(d), 1e-4); return smoothstep(-w, w, d); }
vec3 livDecal(vec3 col, vec2 uv, vec4 r, float k) {
  if (k <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return col;
  vec4 t = texture2D(uLivAtlas, r.xy + vec2(uv.x, 1.0 - uv.y) * r.zw);
  return mix(col, mix(uLivOutline, uLivInk, t.r), t.a * k);
}`;
    const body = `
{
  float cell = floor(vMapUv.x * ${paletteSize.toFixed(1)});
  if (cell < 3.5) {
    vec3 P = vec3(vLivPos.x, -vLivPos.z, vLivPos.y) + ${vec3(offset)};
    vec3 N = normalize(vec3(vLivNrm.x, -vLivNrm.z, vLivNrm.y));
    vec3 W = pow(abs(N), vec3(4.0));
    W /= (W.x + W.y + W.z);
    vec3 col = diffuseColor.rgb;
    if (cell > 2.5 && cell < 3.5) {
      // 安全帽：白底、頂部寬條、側面往後拉高的雙色飛翼
      vec3 H = P - vec3(0.0, 0.475, 0.762);
      col = vec3(0.72, 0.72, 0.70);
      float sweep = H.z + 0.62 * H.y;
      col = mix(col, uLivB, edge(-0.012 - sweep));
      col = mix(col, uLivC * 0.9, edge(-0.012 - sweep) * edge(sweep + 0.026));
      col = mix(col, uLivA, edge(-0.052 - sweep));
      col = mix(col, uLivA, edge(0.026 - abs(H.x)) * edge(H.z - 0.030));
      col = mix(col, uLivB, edge(0.012 - abs(H.x)) * edge(H.z - 0.030));
      // 鏡片：和 car_cockpit.py 的開口同一條曲線，外圈是黑色膠條，上緣是遮陽貼
      float th = atan(pow(abs(H.x) / 0.121, 1.087), sign(H.y) * pow(abs(H.y) / 0.146, 1.087)), ph = asin(clamp(H.z / 0.132, -1.0, 1.0));
      float vd = pow(pow(th / 1.36, 5.0) + pow(abs(ph - 0.10) / 0.25, 5.0), 0.2) - 1.0;
      livVisor = edge(-0.02 - vd);
      col = mix(col, vec3(0.012), edge(0.05 - vd));
      col = mix(col, vec3(0.03, 0.026, 0.022), livVisor);
      col = mix(col, uLivB, livVisor * edge(ph - 0.225));
      // 下巴與額頭的通風口
      vec2 v1 = (vec2(abs(H.x), H.z) - vec2(0.030, -0.066)) / vec2(0.015, 0.005), v2 = (vec2(abs(H.x), H.y) - vec2(0.040, 0.058)) / vec2(0.010, 0.014);
      col = mix(col, vec3(0.008), max(edge(1.0 - length(v1)) * step(0.1, H.y), edge(1.0 - length(v2)) * step(0.09, H.z)));
    }
    // halo 不畫色塊與貼花（座艙視角就在眼前）
    bool halo = P.z > 0.80 && P.y > 0.20 && P.y < 1.50;
    if (cell < 0.5) {
      col = uLivA;
      if (!halo) {
        ${PATTERNS[pattern] || ''}
      }
    }
    if (!halo && cell < 2.5) {
      ${decals ? DECALS.map(decalGLSL).join('\n') : ''}
    }
    diffuseColor.rgb = col;
  }
}`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + decl)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + body);
  };
  material.customProgramCacheKey = () => `livery-${pattern}-${decals ? 1 : 0}-${offset.join(',')}`;
  material.needsUpdate = true;
  return material;
}

/** 胎壁字樣：輪胎材質用第二組 UV（uv1；v 不在 0–1 的面不畫） */
export function applySidewall(material, atlasTexture, rect) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSideAtlas = { value: atlasTexture };
    shader.uniforms.uSideRect = { value: { x: rect.x, y: rect.y, z: rect.w, w: rect.h, isVector4: true } };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec2 vSideUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSideUv = uv1;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSideAtlas;\nuniform vec4 uSideRect;\nvarying vec2 vSideUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
if (vSideUv.y >= 0.0 && vSideUv.y <= 1.0) {
  vec4 t = texture2D(uSideAtlas, uSideRect.xy + vec2(fract(vSideUv.x), 1.0 - vSideUv.y) * uSideRect.zw);
  diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb * 0.85, t.a);
}`);
  };
  material.customProgramCacheKey = () => 'sidewall';
  material.needsUpdate = true;
  return material;
}
