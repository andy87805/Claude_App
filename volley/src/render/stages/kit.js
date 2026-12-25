// 場景共用的積木：平塗上色的幾何、畫布貼圖、天空、觀眾、彩帶
import * as THREE from 'three';
import {
  attribute, abs, cameraPosition, float, instancedBufferAttribute, max, mix, normalize, positionLocal, positionWorld,
  sin, smoothstep, step, texture, time, uniform, vec2, vec3, vec4, fract,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FULL_COURT } from '../../sim/constants.js';

export const FONT = '"Arial Rounded MT Bold", "Noto Sans TC", "Microsoft JhengHei UI", sans-serif';
export const rgb = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };

export function random(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

export function canvasTexture(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 把很多小零件併成一個網格：顏色存在頂點上，明暗依面的方向先算好 */
export class Solid {
  constructor(sun = [-0.42, 0.8, 0.42], dark = 0.72) {
    this.geos = [];
    this.sun = new THREE.Vector3(...sun).normalize();
    this.dark = dark;
  }

  /** @param color 顏色，或 (x, y, z) → 顏色 */
  add(geo, color, { at, turn, flat = false } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (turn) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)));
    if (at) g.translate(...at);
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      c.set(typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i)) : color);
      const d = n.getX(i) * this.sun.x + n.getY(i) * this.sun.y + n.getZ(i) * this.sun.z;
      c.multiplyScalar(flat ? 1 : this.dark + (1 - this.dark) * Math.min(1, Math.max(0, d * 0.75 + 0.45)));
      c.toArray(col, i * 3);
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g);
    return this;
  }

  box(x, y, z, w, h, d, color, opt) { return this.add(new THREE.BoxGeometry(w, h, d), color, { at: [x, y, z], ...opt }); }

  /** 四個角（逆時針朝外） */
  quad(a, b, c, d, color, opt) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    return this.add(g, color, opt);
  }

  /** 兩點之間的圓桿 */
  rod(a, b, r, color, sides = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), sides, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    return this.add(g, color, { at: A.add(B).multiplyScalar(0.5).toArray() });
  }

  /** @param haze {color, near, far} 遠處淡入的霧 */
  mesh(haze = null) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.colorNode = vec4(hazed(attribute('color', 'vec3'), haze), 1);
    const o = new THREE.Mesh(mergeGeometries(this.geos), m);
    o.matrixAutoUpdate = false;
    return o;
  }
}

export function hazed(col, haze) {
  if (!haze) return col;
  const d = positionWorld.sub(cameraPosition).length();
  return mix(col, rgb(haze.color), smoothstep(haze.near, haze.far, d).mul(haze.max ?? 1));
}

// 場地大小：每種模式不同，換模式時只改這三個數字，不用重建地板
const LEN = uniform(FULL_COURT.len), WID = uniform(FULL_COURT.wid), ATTACK = uniform(FULL_COURT.attack);
export function setCourtLines({ len, wid, attack }) { LEN.value = len; WID.value = wid; ATTACK.value = attack; }

/** 場地的線。@returns {inside, line} 節點；extend 為兩側與底線外的虛線 */
export function courtLines(extend = true, half = 0.03) {
  const p = positionWorld.xz, ax = abs(p.x), az = abs(p.y);
  const near = (d, w = half) => float(1).sub(smoothstep(w, w + 0.014, abs(d)));
  const inX = step(ax, LEN.add(half)), inZ = step(az, WID.add(half));
  const frame = max(near(ax.sub(LEN)).mul(inZ), near(az.sub(WID)).mul(inX));
  const cross = max(near(p.x), near(ax.sub(ATTACK))).mul(inZ);
  let line = max(frame, cross);
  if (extend) {
    const dashZ = near(ax.sub(ATTACK)).mul(step(WID, az)).mul(step(az, WID.add(2))).mul(step(0.42, fract(az.sub(WID).div(0.4))));
    const dashX = near(az.sub(WID)).mul(step(LEN, ax)).mul(step(ax, LEN.add(2.8))).mul(step(0.42, fract(ax.sub(LEN).div(0.4))));
    line = max(line, max(dashZ, dashX));
  }
  return { inside: step(ax, LEN).mul(step(az, WID)), line };
}

export function floorMesh(sizeX, sizeZ, colorNode) {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = vec4(colorNode, 1);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(sizeX, sizeZ).rotateX(-Math.PI / 2), m);
  o.matrixAutoUpdate = false;
  return o;
}

/** 只負責接影子的透明平面 */
export function shadowCatcher(color, opacity) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color, opacity }));
  m.position.y = 0.006;
  m.receiveShadow = true;
  return m;
}

// ── 雜訊貼圖（可無縫重複）：雲、草、沙、月面共用 ──
let noiseTex = null;
export function noiseTexture() {
  if (noiseTex) return noiseTex;
  const N = 256, rnd = random(77), data = new Uint8Array(N * N * 4);
  const grids = [4, 8, 16, 32, 64].map((g) => ({ g, v: Float32Array.from({ length: g * g }, rnd) }));
  const at = ({ g, v }, x, y) => {
    const fx = x * g, fy = y * g, ix = Math.floor(fx), iy = Math.floor(fy);
    const s = (t) => t * t * (3 - 2 * t), u = s(fx - ix), w = s(fy - iy);
    const q = (i, j) => v[(j % g) * g + (i % g)];
    return (q(ix, iy) * (1 - u) + q(ix + 1, iy) * u) * (1 - w) + (q(ix, iy + 1) * (1 - u) + q(ix + 1, iy + 1) * u) * w;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = grids.map((g) => at(g, x / N, y / N));
    const big = o[0] * 0.5 + o[1] * 0.27 + o[2] * 0.14 + o[3] * 0.06 + o[4] * 0.03;
    const fine = o[3] * 0.5 + o[4] * 0.5;
    data.set([big * 255, fine * 255, o[1] * 255, 255], (y * N + x) * 4);
  }
  noiseTex = new THREE.DataTexture(data, N, N);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.anisotropy = 8;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

/** 雲量（0–1）。p 為平面座標 */
export function clouds(p, amount = 0.5, scale = 0.05) {
  const t = noiseTexture();
  const warp = texture(t, p.mul(scale * 0.6)).r.sub(0.5).mul(0.35);
  const n = texture(t, p.mul(vec2(scale, scale * 1.7)).add(warp).add(vec2(time.mul(0.0012), 0))).r;
  return smoothstep(float(0.72 - amount * 0.4), float(0.8 - amount * 0.36), n);
}

/** 天空：上下漸層＋手繪感的雲 */
export function skyDome({ top, bottom, cloud = '#f7fbff', shade = '#d5e2fb', amount = 0.5, extra = null }) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  const d = normalize(positionLocal);
  let col = mix(rgb(bottom), rgb(top), smoothstep(0.0, 0.55, d.y));
  if (amount > 0) {
    const p = d.xz.div(d.y.max(0).add(0.42)).mul(4.6);
    const c = clouds(p, amount, 0.06).mul(smoothstep(0.02, 0.16, d.y));
    const under = clouds(p.add(vec2(0.35, 0.5)), amount * 0.86, 0.06);
    col = mix(col, mix(rgb(shade), rgb(cloud), under), c);
  }
  if (extra) col = extra(col, d);
  m.colorNode = vec4(col, 1);
  const o = new THREE.Mesh(new THREE.SphereGeometry(75, 32, 20), m);
  o.renderOrder = -10;
  o.frustumCulled = false;
  return o;
}

/** 發光的面：往外淡出的加色光暈（不用後製泛光） */
export function glowQuad(a, b, c, d, color, strength) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('fade', new THREE.Float32BufferAttribute([1, 1, 0, 1, 0, 0], 1));
  const k = new THREE.Color(color).multiplyScalar(strength);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 6 }, () => [k.r, k.g, k.b]).flat(), 3));
  return g;
}
export function glowMesh(geos) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  m.colorNode = vec4(attribute('color', 'vec3').mul(attribute('fade', 'float').pow(1.8)), 1);
  const o = new THREE.Mesh(mergeGeometries(geos), m);
  o.renderOrder = 2;
  return o;
}

// ── 觀眾：大頭小身體，和場上的描邊人物同一種畫風 ──
function fanGeometry(simple) {
  const parts = [], u = simple ? 5 : 7, v = simple ? 3 : 5;
  // part：0 皮膚、1 上衣、2 頭髮、3 褲子、4 舉起的手
  const add = (geo, part) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  add(new THREE.CylinderGeometry(0.11, 0.17, 0.34, simple ? 4 : 6, 1, true).translate(0, 0.2, 0), 1);
  add(new THREE.SphereGeometry(0.2, u, v).translate(0, 0.52, 0), 0);
  add(new THREE.SphereGeometry(0.225, u, simple ? 3 : 4, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.5).translate(0, 0.545, -0.015), 2);
  if (!simple) add(new THREE.BoxGeometry(0.28, 0.14, 0.26).translate(0, 0.05, 0.1), 3);
  for (const s of [-1, 1]) add((simple ? new THREE.TetrahedronGeometry(0.09) : new THREE.OctahedronGeometry(0.075)).translate(s * 0.25, 0.26, 0.06), 4);
  return mergeGeometries(parts);
}

/**
 * @param seats [{x, y, z, ry, team}]
 * @param look {light 亮度, haze, simple 遠處用的低面數}
 */
export function buildCrowd(seats, { light = 1, seed = 7, haze = null, simple = false } = {}) {
  const rnd = random(seed), n = seats.length;
  const mesh = new THREE.InstancedMesh(fanGeometry(simple), null, n);
  const shirt = new Float32Array(n * 3), hair = new Float32Array(n * 3), misc = new Float32Array(n * 4);
  const d = new THREE.Object3D(), c = new THREE.Color();
  const shirts = ['#e9574b', '#4f8fd6', '#f2d35a', '#8dd0a0', '#f3f0ea', '#b57bd0', '#555c70', '#f09a4a', '#ea8fb8', '#2f3a5a'];
  const hairs = ['#1d1a20', '#1d1a20', '#17161c', '#241c22', '#2b2026', '#33241f', '#2b2026', '#4a2f22', '#6b4028', '#14202c', '#b04a3a', '#d9b45a', '#3f7f6a', '#7a4ba0', '#e7e3e0'];
  const skins = [0.97, 0.92, 0.72, 0.5];
  seats.forEach((p, i) => {
    d.position.set(p.x, p.y, p.z);
    d.rotation.set(0, p.ry + (rnd() - 0.5) * 0.5, 0);
    d.scale.setScalar((p.scale ?? 1) * (0.92 + rnd() * 0.2));
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    c.set(shirts[Math.floor(rnd() * shirts.length)]).toArray(shirt, i * 3);
    c.set(hairs[Math.floor(rnd() * hairs.length)]).toArray(hair, i * 3);
    misc.set([rnd() * 6.28, p.team, 0.85 + rnd() * 0.3, skins[Math.floor(rnd() * skins.length)]], i * 4);
  });
  const cheer = [uniform(0), uniform(0)], level = [0, 0];
  const mat = new THREE.MeshBasicNodeMaterial();
  const part = attribute('part', 'float');
  const mi = instancedBufferAttribute(new THREE.InstancedBufferAttribute(misc, 4));
  const is = (k) => step(k - 0.5, part).mul(step(part, k + 0.5));
  const excite = mix(cheer[0], cheer[1], mi.y);
  const beat = max(sin(time.mul(mi.z.mul(9)).add(mi.x)), 0);
  const idle = sin(time.mul(1.4).add(mi.x)).mul(0.012);
  mat.positionNode = positionLocal.add(vec3(0, idle.add(beat.mul(excite).mul(0.2)).add(is(4).mul(excite).mul(0.42)), 0));
  const skin = vec3(0.93, 0.68, 0.5).mul(mi.w);
  let base = mix(skin, instancedBufferAttribute(new THREE.InstancedBufferAttribute(shirt, 3)), is(1));
  base = mix(base, instancedBufferAttribute(new THREE.InstancedBufferAttribute(hair, 3)), is(2));
  base = mix(base, vec3(0.03, 0.035, 0.06), is(3));
  // 兩隻眼睛：頭的正面、離中線一小段
  const eye = is(0).mul(step(0.12, positionLocal.z)).mul(step(abs(abs(positionLocal.x).sub(0.075)), 0.028)).mul(step(abs(positionLocal.y.sub(0.5)), 0.045));
  base = mix(base, vec3(0.02), eye);
  mat.colorNode = vec4(hazed(base.mul(light), haze), 1);
  mesh.material = mat;
  mesh.frustumCulled = false;
  mesh.computeBoundingSphere();
  return {
    mesh,
    cheer(team, seconds) { level[team] = Math.max(level[team], seconds); },
    update(dt) {
      for (const t of [0, 1]) {
        level[t] = Math.max(0, level[t] - dt);
        cheer[t].value += (Math.min(1, level[t]) - cheer[t].value) * (1 - Math.exp(-dt * 6));
      }
    },
  };
}

/** 一直飄落的彩帶 */
export function buildConfetti(count, box, seed = 5) {
  const rnd = random(seed), at = new Float32Array(count * 4), col = new Float32Array(count * 3), c = new THREE.Color();
  const colors = ['#f6e04c', '#ff6b57', '#5bb8ff', '#8ff59a', '#ffffff', '#f59ad0'];
  for (let i = 0; i < count; i++) {
    at.set([(rnd() - 0.5) * box[0], rnd(), (rnd() - 0.5) * box[2], rnd() * 6.28], i * 4);
    c.set(colors[Math.floor(rnd() * colors.length)]).toArray(col, i * 3);
  }
  const g = new THREE.PlaneGeometry(0.055, 0.19);
  const mesh = new THREE.InstancedMesh(g, null, count);
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const a = instancedBufferAttribute(new THREE.InstancedBufferAttribute(at, 4));
  const y = fract(a.y.sub(time.mul(0.045).mul(a.w.mul(0.12).add(0.7)))).mul(box[1]).add(0.3);
  const spin = time.mul(2.2).add(a.w.mul(9));
  const q = vec3(positionLocal.x.mul(sin(spin)), positionLocal.y.mul(sin(spin.mul(0.6).add(1)).mul(0.5).add(0.6)), positionLocal.x.mul(sin(spin.add(1.57))).add(positionLocal.y.mul(0.4)));
  const base = vec3(a.x.add(sin(time.mul(0.8).add(a.w)).mul(0.5)), y, a.z);
  m.positionNode = q.mul(smoothstep(4, 9, base.sub(cameraPosition).length())).add(base); // 太靠近鏡頭的不畫，免得擋住球
  m.colorNode = vec4(instancedBufferAttribute(new THREE.InstancedBufferAttribute(col, 3)), 1);
  mesh.material = m;
  mesh.frustumCulled = false;
  return mesh;
}

/** 看板上的隊徽字樣：小圖示＋兩行字。g 的原點為中心，h 為字高 */
export function drawMark(g, h, color = '#ffffff') {
  g.save();
  g.fillStyle = color;
  g.font = `900 ${h}px ${FONT}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.fillText('aozora', -h * 0.34, -h * 0.46);
  g.fillText('volleyball', 0, h * 0.5);
  const x = h * 1.95, y = -h * 0.5, r = h * 0.46;
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.fillStyle = '#1d49d8'; g.beginPath(); g.arc(x, y, r * 0.84, 0, 7); g.fill();
  g.strokeStyle = '#f6d84c'; g.lineWidth = r * 0.3;
  for (let k = 0; k < 3; k++) { const a = k * 2.094; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, a + 2.2, a + 4.0); g.stroke(); }
  g.restore();
}
