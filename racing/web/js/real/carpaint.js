// 賽車材質的細節：烘焙環境遮蔽、分件線與快拆螺絲、灰塵與膠粒、漆面橘皮、碳纖維斜紋、輪胎磨耗。
// 全部用車身座標計算，不需要額外的貼圖。座標與 livery.js 相同：x 右、y 前、z 上（公尺）。
import { noise } from './noise.js';
import { RAIN } from './sun.js';

/** 在既有的 onBeforeCompile 後面再接一段（塗裝、胎壁字樣已經各用了一次） */
export function chain(material, key, fn) {
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey.bind(material);
  const base = material.userData.chained || Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey') ? prevKey() : '';
  material.userData.chained = true;
  material.onBeforeCompile = (s, r) => { if (prev) prev.call(material, s, r); fn(s); };
  material.customProgramCacheKey = () => base + '|' + key;
  material.needsUpdate = true;
  return material;
}

const VARY = 'varying vec3 vCarP;\nvarying vec3 vCarN;\nvarying float vAo;\n';
function vertex(s, offset = [0, 0, 0]) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao;\n' + VARY)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCarP = vec3(position.x, -position.z, position.y) + vec3(${offset.map((v) => v.toFixed(4)).join(', ')});\nvCarN = vec3(objectNormal.x, -objectNormal.z, objectNormal.y);\nvAo = ao;`);
}
const COMMON = VARY + `
uniform sampler2D uNoise;
float cSpec = 1.0, cRough = 0.0; vec3 cBump = vec3(0.0);
vec2 domUv(vec3 p, vec3 n) { vec3 a = abs(n); return a.z > a.x && a.z > a.y ? p.xy : a.x > a.y ? p.yz : p.xz; }
// 灰塵與膠粒：越低越髒，前輪後方與車尾最明顯，沿行車方向拉長
float grime(vec3 p, vec3 n) {
  vec4 a = texture2D(uNoise, vec2(p.y * 0.8, p.z * 5.0 + p.x * 4.0)), b = texture2D(uNoise, vec2(p.y * 1.9, p.z * 17.0 + p.x * 13.0));
  float low = smoothstep(0.52, 0.05, p.z);
  float wake = smoothstep(1.45, 0.7, p.y) * smoothstep(-0.6, 0.6, p.y) * smoothstep(0.30, 0.60, abs(p.x)) * 0.8 + smoothstep(-0.9, -2.3, p.y) * 0.8;
  float m = (0.03 + 0.42 * low + 0.22 * wake) * smoothstep(0.25, 0.95, a.r * 0.3 + b.g * 0.7);
  return clamp(m, 0.0, 0.6);
}
float specks(vec3 p, vec3 n) {
  vec2 q = domUv(p, n); vec4 t = texture2D(uNoise, q * vec2(7.0, 11.0)); float w = fwidth(q.x) + fwidth(q.y);
  return smoothstep(0.80, 0.86, t.r * 0.72 + t.b * 0.28) * smoothstep(0.012, 0.002, w) * smoothstep(0.85, 0.2, p.z);
}`;
const AO_FRAG = `
{
  float o = clamp(vAo, 0.0, 1.0); o *= o; // 頂點烘焙的環境遮蔽
  reflectedLight.indirectDiffuse *= mix(0.12, 1.0, o);
  float so = clamp(pow(clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0) + o, 1.0 + 3.0 * (1.0 - o)) - 1.0 + o, 0.0, 1.0);
  reflectedLight.indirectSpecular *= so;
  reflectedLight.directDiffuse *= mix(0.55, 1.0, o);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= so * cSpec; clearcoatSpecularDirect *= cSpec;
  #endif
}`;
const BUMP = `#include <normal_fragment_maps>
{
  vec3 b = cBump; // 車身座標 → 視角座標
  vec3 bo = vec3(b.x, b.z, -b.y);
  normal = normalize(normal + normalize(vCarToView * bo + vec3(1e-6)) * length(bo));
}`;

function hook(s, offset, body) {
  s.uniforms.uNoise = { value: noise() };
  vertex(s, offset);
  // normalMatrix 只在頂點著色器有：順便把車身座標轉到視角座標的矩陣傳下來
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying mat3 vCarToView;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarToView = normalMatrix;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying mat3 vCarToView;\n' + COMMON)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${body}\nroughnessFactor = clamp(roughnessFactor + cRough, 0.04, 1.0);`)
    .replace('#include <normal_fragment_maps>', BUMP)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + AO_FRAG);
  if (RAIN) s.fragmentShader = s.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normal;\n#endif');
}

// 分件線：[軸, 位置, 遮罩條件]
const PANELS = [
  ['P.y - 1.62', 'abs(P.x) < 0.30 && P.y > 1.0'],
  ['P.y + 0.055', 'P.z > 0.56 && abs(P.x) < 0.42 && P.y < 0.2'],
  ['P.z - 0.585', 'P.y < -0.055 && P.y > -1.72 && abs(P.x) < 0.33 && abs(N.x) > 0.25'],
  ['P.y + 1.72', 'P.z < 0.62 && abs(P.x) < 0.25'],
  ['abs(P.x) - 0.385', 'P.y > -0.95 && P.y < 0.90 && P.z > 0.42 && N.z > 0.3'],
  ['P.y - 0.90', 'abs(P.x) > 0.30 && P.z > 0.2 && P.z < 0.66'],
  ['P.z - 0.300', 'abs(P.x) > 0.24 && P.y > -1.10 && P.y < 0.90 && abs(N.x) > 0.3'],
  ['P.y + 0.95', 'abs(P.x) > 0.10 && P.z > 0.2 && P.z < 0.50 && abs(P.x) < 0.7'],
];

export function detailPaint(material, offset, painted) {
  return chain(material, 'detail' + (painted ? 'P' : 'F') + offset.join(','), (s) => hook(s, offset, `
{
  vec3 P = vCarP, N = normalize(vCarN);
  float px = max(length(fwidth(P)), 1e-5);
  float g = grime(P, N), sp = specks(P, N);
  ${painted ? `
  float cellP = floor(vMapUv.x * PALETTE_N);
  if (cellP < 0.5) {
    float ln = 0.0, bolt = 0.0; vec3 c; float along;
    ${PANELS.map(([d, m]) => `if (${m}) { float d = ${d}; float w = 0.0017; ln = max(ln, smoothstep(w + px * 0.7, w * 0.4, abs(d)) * min(1.0, w * 2.2 / px));
      ${d.includes('P.y') ? 'along = abs(N.x) > 0.6 ? P.z : P.x;' : 'along = P.y;'}
      vec2 q = vec2((fract(along / 0.115) - 0.5) * 0.115, d + 0.014); float r = length(q);
      bolt = max(bolt, smoothstep(0.0048 + px, 0.0048 - px, r) * min(1.0, 0.004 / px)); if (abs(q.y) < 0.001 && r < 0.0036) ln = max(ln, min(1.0, 0.002 / px)); }`).join('\n')}
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.16, 0.165), bolt * 0.8);
    metalnessBolt = bolt;
    diffuseColor.rgb *= 1.0 - 0.88 * ln; cSpec *= 1.0 - 0.9 * ln; cRough += 0.4 * ln;
  }
  // 漆面不是完美的平面：極輕微的橘皮
  vec2 q = domUv(P, N) * 9.0; vec4 op = texture2D(uNoise, q);
  cBump += (op.rgb - 0.5) * 0.022 * smoothstep(0.02, 0.003, px);
  g *= 0.6 * (1.0 - livVisor);
  if (cellP > 2.5) { g = 0.0; sp *= 0.5 * (1.0 - livVisor); cBump *= 1.0 - livVisor; cRough -= 0.35 * livVisor; }` : ''}
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.102, 0.085), g * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), sp * 0.85);
  cRough += g * 0.45 + sp * 0.4; cSpec *= 1.0 - max(g * 0.75, sp);
  ${RAIN ? `// 車身上的水珠與往後拉的水痕
  { vec2 w = domUv(P, N); vec2 gq = w * 85.0, gc = floor(gq); vec3 r3 = fract(sin(vec3(dot(gc, vec2(12.99, 78.23)), dot(gc, vec2(39.35, 11.14)), dot(gc, vec2(73.16, 52.24)))) * 43758.5453);
    vec2 e = fract(gq) - 0.3 - r3.xy * 0.4; float R = 0.10 + 0.22 * r3.z * r3.z, l = length(e), k = smoothstep(0.0045, 0.0012, px) * step(0.35, r3.x);
    vec3 a = abs(N), bd = a.z > a.x && a.z > a.y ? vec3(e, 0.0) : a.x > a.y ? vec3(0.0, e) : vec3(e.x, 0.0, e.y);
    cBump += bd / R * 0.55 * smoothstep(R, R * 0.75, l) * k; float st = texture2D(uNoise, vec2(P.y * 0.35, (P.x + P.z) * 7.0)).g;
    cBump += (st - 0.5) * vec3(0.10, 0.0, 0.08) * smoothstep(0.02, 0.004, px); cRough -= 0.18; diffuseColor.rgb *= 0.86; }` : ''}
}`.replaceAll('PALETTE_N', '21.0').replace('metalnessBolt = bolt;', '')));
}

/** 碳纖維 2×2 斜紋：每束紗的法線往不同方向傾斜，亮面會隨角度變化 */
export function detailCarbon(material, offset = [0, 0, 0]) {
  return chain(material, 'carbon' + offset.join(','), (s) => hook(s, offset, `
{
  vec3 P = vCarP, N = normalize(vCarN), a = abs(N);
  vec2 q = domUv(P, N) / 0.0042, f = fract(q) - 0.5; vec2 c = floor(q);
  float over = step(mod(c.x - c.y, 4.0), 1.5), fade = 1.0 - smoothstep(0.22, 0.75, max(fwidth(q.x), fwidth(q.y)));
  vec2 t = (over > 0.5 ? vec2(f.x * 0.55, 0.16) : vec2(0.16, f.y * 0.55)) * fade;
  cBump += a.z > a.x && a.z > a.y ? vec3(t, 0.0) : a.x > a.y ? vec3(0.0, t) : vec3(t.x, 0.0, t.y);
  vec2 big = domUv(P, N); vec4 bn = texture2D(uNoise, big * 1.4);
  diffuseColor.rgb = vec3(0.021, 0.0215, 0.0225) * mix(1.0, mix(0.62, 1.5, over), fade) * mix(0.8, 1.2, bn.r);
  float g = grime(P, N), sp = specks(P, N);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.09, 0.075), g * 0.42); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008), sp * 0.7);
  cRough += g * 0.4 + sp * 0.3; cSpec *= 1.0 - max(g * 0.8, sp);
}`));
}

/** 輪胎：胎面沿圓周的磨痕與起粒、胎壁細紋。車輪自己的座標：軸向是 x */
export function detailTyre(material) {
  return chain(material, 'tyre', (s) => hook(s, [0, 0, 0], `
{
  float r = length(vCarP.yz), an = atan(vCarP.z, vCarP.y) / 6.2831853, x = vCarP.x;
  float tread = smoothstep(0.349, 0.3575, r); float lum = dot(diffuseColor.rgb, vec3(0.333));
  vec4 a = texture2D(uNoise, vec2(x * 3.1, an * 1.0)), b = texture2D(uNoise, vec2(x * 21.0, an * 5.0)), c = texture2D(uNoise, vec2(x * 9.0, an * 38.0));
  vec3 rub = vec3(0.0165, 0.0162, 0.016) * mix(0.75, 1.3, a.r) * mix(0.82, 1.2, b.g);
  rub = mix(rub, vec3(0.036, 0.034, 0.031), smoothstep(0.55, 0.85, c.r * 0.6 + a.g * 0.4) * 0.55);
  vec3 side = vec3(0.0145) * mix(0.85, 1.15, texture2D(uNoise, vec2(r * 9.0, an * 3.0)).r);
  side = mix(side, vec3(0.05, 0.046, 0.04), smoothstep(0.5, 0.9, texture2D(uNoise, vec2(r * 2.0, an * 2.0)).b) * 0.3);
  vec3 base = mix(side, rub, tread);
  bool label = lum > 0.12 && vSideUv.y >= 0.0 && vSideUv.y <= 1.0;
  if (!label) diffuseColor.rgb = base; else diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.25)) * 0.62;
  roughnessFactor = mix(0.62, 0.86, tread) - (label ? 0.1 : 0.0);
  float rib = sin(r * 2600.0) * smoothstep(0.0009, 0.0002, fwidth(r)) * (1.0 - tread);
  cBump += vec3((b.r - 0.5) * 0.25 * tread, 0.0, 0.0) + vec3(0.0, cos(an * 6.2831853), sin(an * 6.2831853)) * (rib * 0.10 + (c.g - 0.5) * 0.22 * tread);
}`));
}

/** 每個網格都要有 ao 屬性（沒烘焙的補 1）；Blender 匯出的是頂點顏色 */
export function prepareAo(root, THREE) {
  root.traverse((o) => {
    if (!o.isMesh || o.geometry.attributes.ao) return;
    const g = o.geometry, n = g.attributes.position.count, c = g.attributes.color, a = new Float32Array(n).fill(1);
    if (c) { for (let i = 0; i < n; i++) a[i] = c.getX(i); g.deleteAttribute('color'); }
    g.setAttribute('ao', new THREE.BufferAttribute(a, 1));
  });
}
