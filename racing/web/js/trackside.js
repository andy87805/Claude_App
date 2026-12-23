// 賽道周邊：把 Blender 做的設施模板（Prop_*）依 trackplan.js 的規則用 InstancedMesh 擺上去，
// 並畫出廣告看板、距離牌、拱門橫幅、計時塔螢幕（canvas，載入時畫好）與路面細節（膠痕、胎痕、路邊白線、緩衝區條紋）。
// 全部在載入時建好，比賽中不再配置新物件。
import { RAIN } from './real/sun.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './real/noise.js';
import { planProps, brakingZones, curvature } from './trackplan.js';
import { TEAMS } from './race.js';

export { planProps };

// 12 個虛構品牌（車隊贊助商、輪胎品牌、賽道本身）
const ADS = [
  ...TEAMS.map((t) => ({ text: t.sponsor, bg: t.primary, fg: t.accent })),
  { text: 'VELTRA TYRES', bg: [0.05, 0.05, 0.06], fg: [0.95, 0.85, 0.1] },
  { text: 'APEX VALLEY', bg: [0.9, 0.9, 0.92], fg: [0.05, 0.1, 0.35] },
];
const css = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;

function canvasTexture(canvas, opts = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false; // glTF 的 UV 原點在左上
  t.anisotropy = 4;
  Object.assign(t, opts);
  return t;
}

function fitText(ctx, text, maxW, size, weight = 900, italic = true) {
  let s = size;
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${s}px sans-serif`;
  const w = ctx.measureText(text).width;
  if (w > maxW) { s *= maxW / w; ctx.font = `${italic ? 'italic ' : ''}${weight} ${s}px sans-serif`; }
}

/** 一則廣告畫在 (x, y, w, h) */
function drawAd(ctx, ad, k, x, y, w, h) {
  ctx.fillStyle = css(ad.bg);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = css(ad.fg);
  if (k % 3 === 0) ctx.fillRect(x, y + h * 0.82, w, h * 0.08);            // 底部色條
  if (k % 3 === 1) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + h * 0.9, y); ctx.lineTo(x, y + h); ctx.fill(); } // 左側斜角
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitText(ctx, ad.text, w * 0.8, h * 0.62);
  ctx.fillText(ad.text, x + w / 2, y + h * 0.48);
}

/** 看板圖集：12 則廣告由上往下排（每格 1024 × 170） */
function adAtlas(makeCanvas) {
  const c = makeCanvas(1024, 2048);
  const ctx = c.getContext('2d');
  ADS.forEach((ad, k) => drawAd(ctx, ad, k, 0, (k * 2048) / 12, 1024, 2048 / 12));
  return c;
}

/** 看台前緣的橫幅：4 則廣告橫向排列（UV 每 6 m 一則） */
function bannerStrip(makeCanvas) {
  const c = makeCanvas(2048, 256);
  const ctx = c.getContext('2d');
  for (let k = 0; k < 4; k++) drawAd(ctx, ADS[(k * 3 + 1) % ADS.length], k, k * 512, 0, 512, 256);
  return c;
}

function distanceAtlas(makeCanvas) {
  const c = makeCanvas(256, 768);
  const ctx = c.getContext('2d');
  ['100', '200', '300'].forEach((t, k) => {
    const y = k * 256;
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(0, y, 256, 256);
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 斜線條數 = 百位數（真實賽道的距離牌也是這樣）
    for (let s = 0; s <= k; s++) ctx.fillRect(28 + s * 34, y + 196, 22, 40);
    fitText(ctx, t, 220, 150, 900, false);
    ctx.fillText(t, 128, y + 104);
  });
  return c;
}

function archBanner(makeCanvas) {
  const c = makeCanvas(2048, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 2048, 0);
  g.addColorStop(0, '#0a1a3c'); g.addColorStop(0.5, '#123a7a'); g.addColorStop(1, '#0a1a3c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2048, 256);
  ctx.fillStyle = '#ff5a14';
  ctx.fillRect(0, 214, 2048, 18);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitText(ctx, 'APEX VALLEY GRAND PRIX', 1500, 150);
  ctx.fillText('APEX VALLEY GRAND PRIX', 1024, 112);
  return c;
}

/** 計時塔：10 格名次（代碼＋隊色），內容變了才重畫 */
class TowerScreen {
  constructor(makeCanvas) {
    this.canvas = makeCanvas(256, 960);
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.key = '';
    this.draw(TEAMS.map((t) => ({ code: t.code, color: t.primary })));
  }

  draw(rows) {
    const key = rows.map((r) => r.code).join(',');
    if (key === this.key) return;
    this.key = key;
    const c = this.ctx;
    c.fillStyle = '#05070c';
    c.fillRect(0, 0, 256, 960);
    c.fillStyle = '#ff5a14';
    c.fillRect(0, 0, 256, 70);
    c.fillStyle = '#fff';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = 'italic 900 46px sans-serif';
    c.fillText('APEX', 128, 37);
    rows.slice(0, 10).forEach((r, k) => {
      const y = 84 + k * 87;
      c.fillStyle = k % 2 ? '#0d1220' : '#121a2c';
      c.fillRect(0, y, 256, 82);
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.font = '800 44px sans-serif';
      c.fillText(String(k + 1), 34, y + 42);
      c.fillStyle = css(r.color);
      c.fillRect(70, y + 14, 12, 54);
      c.fillStyle = '#fff';
      c.textAlign = 'left';
      c.font = '800 48px sans-serif';
      c.fillText(r.code, 98, y + 43);
    });
    this.texture.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- 擺放
/** 模板裡的網格（幾何轉到模板自己的座標系） */
function templateParts(obj) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const parts = [];
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (mats.length === 1) parts.push({ geo, mat: mats[0] });
    else for (const g of geo.groups) {
      // 多材質網格拆成每個材質一份（InstancedMesh 不支援 groups 的陰影最佳化，拆開比較單純）
      const sub = geo.clone();
      sub.clearGroups();
      sub.setIndex(Array.from(geo.index.array.slice(g.start, g.start + g.count)));
      parts.push({ geo: sub, mat: mats[g.materialIndex] });
    }
  });
  return mergePlainParts(parts);
}

/** 沒有貼圖、不透明、不發光的零件，用頂點顏色＋逐頂點粗糙度／金屬度合成一個網格（省 draw call，連陰影也一起省） */
const TEXTURED_LATER = new Set(['AdBoard', 'DistanceBoard']);
const isPlain = (m) => m.isMeshStandardMaterial && !m.map && !m.normalMap && !m.emissiveMap && !m.transparent
  && m.emissive.r + m.emissive.g + m.emissive.b === 0 && !TEXTURED_LATER.has((m.name || '').split('.')[0]);
let plainMaterial = null;
function getPlainMaterial() {
  if (plainMaterial) return plainMaterial;
  plainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  plainMaterial.name = 'PropPlain';
  plainMaterial.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aRM;\nvarying vec2 vRM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = aRM;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRM;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vRM.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vRM.y;');
  };
  plainMaterial.customProgramCacheKey = () => 'prop-plain-rm';
  return plainMaterial;
}
function mergePlainParts(parts) {
  const plain = parts.filter((p) => isPlain(p.mat));
  if (plain.length < 2) return parts;
  const geos = plain.map(({ geo, mat }) => {
    const g = new THREE.BufferGeometry();
    g.setIndex(geo.index ? Array.from(geo.index.array) : null);
    g.setAttribute('position', geo.getAttribute('position'));
    g.setAttribute('normal', geo.getAttribute('normal'));
    const n = geo.getAttribute('position').count;
    const col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) {
      col.set([mat.color.r, mat.color.g, mat.color.b], k * 3);
      rm.set([mat.roughness, mat.metalness], k * 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRM', new THREE.BufferAttribute(rm, 2));
    return g;
  });
  return [...parts.filter((p) => !isPlain(p.mat)), { geo: mergeGeometries(geos), mat: getPlainMaterial() }];
}

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

function placeMatrix(track, p) {
  const i0 = Math.floor(p.i), t = p.i - i0;
  const a = track.center[track.wrap(i0)], b = track.center[track.wrap(i0 + 1)];
  const L = track.left[track.wrap(Math.round(p.i))];
  const bank = track.bank[track.wrap(i0)];
  const d = p.side * p.offset;
  const ground = p.dz < 0; // 站在地形上的設施（地形不跟著傾斜）
  _p.set(a.x + (b.x - a.x) * t + L.x * d, a.y + (b.y - a.y) * t + (ground ? 0 : -d * Math.tan(bank)) + p.dz, a.z + (b.z - a.z) * t + L.z * d);
  _q.setFromAxisAngle(_up, p.yaw);
  return _m.compose(_p, _q, _s);
}

/** 看板、距離牌：用實例屬性 aVariant 選圖集裡的一格（圖集由上往下排 cells 格） */
function variantMaterial(base, texture, cells) {
  const m = base.clone();
  m.map = texture;
  m.color.setRGB(1, 1, 1);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aVariant;\nvarying float vVariant;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVariant = aVariant;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vVariant;')
      .replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D( map, vec2( vMapUv.x, ( clamp( vMapUv.y, 0.002, 0.998 ) + vVariant ) / ${cells.toFixed(1)} ) );
diffuseColor *= sampledDiffuseColor;`);
  };
  m.customProgramCacheKey = () => `variant-${cells}`;
  return m;
}

const CHUNK = 260; // 公尺
/** 數量多的設施依「第幾段賽道」分組，回傳索引的集合；數量少的整批一組 */
function chunks(list, track) {
  if (list.length < 120) return [new Set(list.keys())];
  const m = new Map(), n = Math.max(1, Math.round(track.length / CHUNK));
  list.forEach((p, k) => { const c = Math.floor((track.wrap(Math.round(p.i)) / track.count) * n); if (!m.has(c)) m.set(c, new Set()); m.get(c).add(k); });
  return [...m.values()];
}
const SHADOW_CASTERS = new Set(['Prop_MarshalPost', 'Prop_CameraTower']);

/**
 * 建立所有設施。props：setupTrack 回傳的模板；mats：createMaterials 的材質表（看台橫幅、拱門、計時塔要換貼圖）。
 * 回傳 Group，userData.tower 是計時塔螢幕（tower.draw(rows)）。
 */
export function buildTrackside(track, props, quality, makeCanvas, mats = {}) {
  const group = new THREE.Group();
  group.name = 'Trackside';
  const plan = planProps(track, quality), boards = [];
  const ads = canvasTexture(adAtlas(makeCanvas));
  const dist = canvasTexture(distanceAtlas(makeCanvas));
  for (const [name, list] of Object.entries(plan)) {
    const tpl = props.get(name);
    if (!tpl || !list.length) continue;
    const variants = new Float32Array(list.map((p) => p.variant));
    for (const part of templateParts(tpl)) {
      let mat = part.mat;
      const mname = (mat.name || '').split('.')[0];
      if (mname === 'AdBoard') boards.push(mat = variantMaterial(mat, ads, 12));
      if (mname === 'DistanceBoard') mat = variantMaterial(mat, dist, 3);
      // 依位置分段，鏡頭看不到的那幾段就不畫（圍網和輪胎牆整條賽道加起來有 30 萬面）
      for (const ks of chunks(list, track)) {
        const geo = new THREE.BufferGeometry(); // 頂點資料共用，只有每段的 aVariant 不同
        geo.setIndex(part.geo.index);
        for (const [k, a] of Object.entries(part.geo.attributes)) geo.setAttribute(k, a);
        geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(variants.filter((_, k) => ks.has(k)), 1));
        const inst = new THREE.InstancedMesh(geo, mat, ks.size);
        let n = 0;
        for (const k of ks) inst.setMatrixAt(n++, placeMatrix(track, list[k]));
        inst.name = name;
        inst.castShadow = quality > 0 && SHADOW_CASTERS.has(name);
        inst.receiveShadow = quality > 0;
        inst.computeBoundingSphere();
        group.add(inst);
      }
    }
  }
  // 固定建築上的貼圖：看台橫幅、拱門、計時塔
  if (mats.AdBoard) {
    mats.AdBoard.map = canvasTexture(bannerStrip(makeCanvas), { wrapS: THREE.RepeatWrapping });
    mats.AdBoard.map.repeat.set(0.25, 1);
    mats.AdBoard.color.setRGB(1, 1, 1);
    mats.AdBoard.needsUpdate = true;
  }
  if (RAIN) for (const m of [mats.AdBoard, ...boards]) if (m && m.map) { // 雨夜：廣告看板是發光的 LED 牆，顏色會倒映在路面
    m.emissive.setRGB(1, 1, 1); m.emissiveMap = m.map; m.emissiveIntensity = 0.75; m.color.setScalar(0.35); m.needsUpdate = true;
  }
  if (mats.ArchBanner) {
    mats.ArchBanner.map = canvasTexture(archBanner(makeCanvas));
    mats.ArchBanner.color.setRGB(1, 1, 1);
    mats.ArchBanner.needsUpdate = true;
  }
  const tower = new TowerScreen(makeCanvas);
  if (mats.TowerScreen) {
    mats.TowerScreen.emissiveMap = tower.texture;
    mats.TowerScreen.emissiveIntensity = 1.0;
    mats.TowerScreen.needsUpdate = true;
  }
  group.userData.tower = tower;
  group.userData.posts = plan.Prop_MarshalPost;
  return group;
}

// ---------------------------------------------------------------- 路面細節
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** 收集「沿賽道的帶狀」幾何：每列 (i, 橫向位置陣列, 顏色 RGBA 陣列) */
class Strips {
  constructor() { this.pos = []; this.col = []; this.idx = []; }

  /** rows：[{ i, d: [橫向...], c: [[r,g,b,a]...] }]，相鄰兩列連成四邊形 */
  add(track, rows, lift) {
    const base = this.pos.length / 3;
    const m = rows[0].d.length;
    for (const r of rows) {
      const i0 = Math.floor(r.i), t = r.i - i0;
      const a = track.center[track.wrap(i0)], b = track.center[track.wrap(i0 + 1)];
      const L = track.left[track.wrap(Math.round(r.i))], tb = Math.tan(track.bank[track.wrap(i0)]);
      for (let j = 0; j < m; j++) {
        const d = r.d[j];
        this.pos.push(a.x + (b.x - a.x) * t + L.x * d, a.y + (b.y - a.y) * t - d * tb + lift, a.z + (b.z - a.z) * t + L.z * d);
        this.col.push(...r.c[j]);
      }
    }
    for (let k = 0; k < rows.length - 1; k++) {
      for (let j = 0; j < m - 1; j++) {
        const p = base + k * m + j, q = p + m;
        // 法線朝上：d 往左增加、i 往前增加，前 × 左 = 上
        this.idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  }

  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/**
 * 路面細節（≤ 4 個網格）：賽車線膠痕、煞車區胎痕（半透明壓暗）、路邊白線，以及彎道外側緩衝區的紅白條紋（不透明）。
 */
export function buildSurfaceDetail(track) {
  if (!track.lineSpeed) planProps(track, 1); // 會順便算出賽車線
  const n = track.count, step = track.step, off = track.lineOffset;
  const k = curvature(track);
  const rand = rng(20261215);
  const dark = new Strips();
  // 膠痕：沿賽車線，彎道越急越黑
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const w = track.wrap(i);
    const a = Math.min(0.42, 0.14 + Math.abs(k[w]) * 30);
    const o = off[w];
    rows.push({ i, d: [o - 1.0, o - 0.55, o, o + 0.55, o + 1.0], c: [[0.02, 0.02, 0.02, 0], [0.02, 0.02, 0.02, a], [0.02, 0.02, 0.02, a * 1.15], [0.02, 0.02, 0.02, a], [0.02, 0.02, 0.02, 0]] });
  }
  dark.add(track, rows, 0.012);
  // 煞車區胎痕：每個煞車區 4–6 道（左右輪一對）
  for (const z of brakingZones(track)) {
    const pairs = 2 + Math.floor(rand() * 2);
    for (let p = 0; p < pairs; p++) {
      const len = 15 + rand() * 35;
      const end = z.apex - 4 - rand() * 12;
      const start = end - len / step;
      const lat = (rand() - 0.5) * 1.2;
      for (const wheel of [-0.8, 0.8]) {
        const r = [];
        const alpha = 0.3 + rand() * 0.25;
        for (let i = start; i <= end; i += 1) {
          const u = (i - start) / (end - start);
          const a = alpha * Math.min(1, u * 4) * Math.min(1, (1 - u) * 6);
          const o = off[track.wrap(Math.round(i))] + lat + wheel;
          r.push({ i, d: [o - 0.14, o + 0.14], c: [[0, 0, 0, a], [0, 0, 0, a]] });
        }
        if (r.length > 1) dark.add(track, r, 0.014);
      }
    }
  }
  const darkMat = new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  // 緩衝區條紋：彎道出口外側，路緣石外 2.5 m 寬，每 2 m 紅白交替
  const stripes = new Strips();
  for (const z of brakingZones(track)) {
    const side = k[track.wrap(z.apex)] > 0 ? -1 : 1;
    for (let i = Math.round(z.apex - 12); i < z.apex + 30; i++) {
      const w = track.wrap(i);
      const wall = side > 0 ? track.wallLeft[w] : track.wallRight[w];
      if (!track.kerb[w] || wall < track.halfWidth + 1.2 + 2.5 + 0.5) continue;
      const c = (i & 1) ? [0.8, 0.06, 0.05, 1] : [0.9, 0.9, 0.88, 1];
      const d0 = side * (track.halfWidth + 1.2), d1 = side * (track.halfWidth + 3.7);
      const [lo, hi] = side > 0 ? [d0, d1] : [d1, d0];
      stripes.add(track, [{ i, d: [lo, hi], c: [c, c] }, { i: i + 1, d: [lo, hi], c: [c, c] }], 0.01);
    }
  }
  const stripeMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // 路邊白線：寬 15 公分，磨損與胎痕由雜訊決定
  const lines = new Strips();
  for (const side of [1, -1]) {
    const r = [];
    for (let i = 0; i <= n; i++) { const e = side * (track.halfWidth - 0.12), f = side * (track.halfWidth - 0.27); r.push({ i, d: side > 0 ? [f, e] : [e, f], c: [[1, 1, 1, 1], [1, 1, 1, 1]] }); }
    lines.add(track, r, 0.008);
  }
  const lineMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.5, 0.47), roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  lineMat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noise() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLP; uniform sampler2D tNoise;')
      .replace('#include <map_fragment>', 'float lw = texture2D( tNoise, vLP * 0.9 ).r * 0.5 + texture2D( tNoise, vLP * 0.06 ).g * 0.5; diffuseColor.a *= mix( 0.92, 0.25, smoothstep( 0.45, 0.72, lw ) ); diffuseColor.rgb *= mix( 0.75, 1.1, texture2D( tNoise, vLP * 0.23 ).b );');
  };
  const group = new THREE.Group();
  group.name = 'SurfaceDetail';
  group.add(lines.mesh(lineMat));
  group.add(dark.mesh(darkMat));
  if (stripes.idx.length) group.add(stripes.mesh(stripeMat));
  return group;
}
