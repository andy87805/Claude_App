// 體育館：烘焙好的場館、反射地板、球網、看板、會動的記分板、觀眾
import * as THREE from 'three';
import {
  attribute, float, fract, max, mix, positionLocal, positionWorld, reflector, sin, smoothstep,
  step, texture, time, uniform, uv, vec2, vec3, vec4, abs, instancedBufferAttribute, normalWorld, dot,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial, toonLight, addOutline } from './toon.js';
import { drawCrest } from './outfit.js';
import { DETAIL_LAYER, REFLECT_LAYER } from './layers.js';
import { TEAM_STYLE } from '../data/roster.js';
import { COURT_HALF_LEN, COURT_HALF_WID, NET_HEIGHT, NET_BOTTOM, ATTACK_LINE } from '../sim/constants.js';

const LM_SCALE = 3.0; // 與 blender/build_arena.py 一致
const HALF_X = 18, HALF_Z = 13.5;
const POST_BASE = 0.09, POST_TOP = 2.5; // 與 blender/build_arena.py 一致
const FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Hiragino Sans", sans-serif';
const asset = (p) => new URL(`../../assets/${p}`, import.meta.url).href;

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function loadTexture(path, srgb = true) {
  return new THREE.TextureLoader().loadAsync(asset(path)).then((t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
}

// ── 地板 ──
function floorMaterial(wood, light, quality) {
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshBasicNodeMaterial();
  const p = positionWorld.xz;
  const w = texture(wood, p.div(4)).rgb;
  const lx = float(COURT_HALF_LEN), lz = float(COURT_HALF_WID);
  const box = (hx, hz, soft = 0.012) => smoothstep(0, soft, float(hx).sub(abs(p.x))).mul(smoothstep(0, soft, float(hz).sub(abs(p.y))));
  // 場內暖木色、前排區稍深、場外漆成青綠（木紋仍透得出來）
  const inside = box(lx, lz);
  const front = box(ATTACK_LINE, COURT_HALF_WID);
  const courtCol = w.mul(mix(vec3(1.06, 0.93, 0.8), vec3(1.08, 0.76, 0.58), front));
  const free = box(14.6, 7.4);
  const freeCol = mix(w.mul(vec3(0.98, 0.94, 0.88)), w.dot(vec3(0.5, 0.4, 0.1)).mul(vec3(0.24, 0.53, 0.57)).mul(1.4), free);
  let col = mix(freeCol, courtCol, inside);
  // 白線：外框 5 公分含在界內
  const bar = (d, half = 0.025) => float(1).sub(smoothstep(half, half + 0.012, abs(d)));
  const frame = inside.mul(float(1).sub(box(COURT_HALF_LEN - 0.05, COURT_HALF_WID - 0.05)));
  const cross = max(bar(p.x), bar(abs(p.x).sub(ATTACK_LINE))).mul(box(lx, lz));
  const dash = bar(abs(p.x).sub(ATTACK_LINE)).mul(step(0.5, fract(abs(p.y).sub(COURT_HALF_WID).div(0.35)))).mul(step(COURT_HALF_WID, abs(p.y))).mul(step(abs(p.y), 6.3));
  col = mix(col, vec3(0.96), max(max(frame, cross), dash));
  const lm = texture(light, vec2(p.x.add(HALF_X).div(HALF_X * 2), p.y.add(HALF_Z).div(HALF_Z * 2))).rgb.mul(LM_SCALE);
  col = col.mul(lm.mul(0.92).add(vec3(0.05, 0.055, 0.07)));
  if (quality.reflection > 0) {
    // 亮面漆的倒影
    const r = reflector({ resolutionScale: quality.reflection, bounces: false });
    r.target.rotateX(-Math.PI / 2);
    const base = r.reflector, original = base.getVirtualCamera.bind(base);
    base.getVirtualCamera = (camera) => { const v = original(camera); v.layers.set(0); v.layers.enable(REFLECT_LAYER); return v; };
    // 上下左右各取一點平均，漆面的倒影不會像鏡子一樣銳利
    const around = [[0.0016, 0.004], [-0.0016, -0.004], [-0.0034, 0.009], [0.0034, -0.009]].map(([x, y]) => r.sample(r.uvNode.add(vec2(x, y))).rgb);
    const blurred = around.reduce((a, b) => a.add(b)).div(4);
    m.userData.reflector = r;
    col = col.mul(0.93).add(blurred.mul(0.13).mul(float(1).sub(step(14.6, abs(p.x)).mul(0.3))));
  }
  m.colorNode = vec4(col, 1);
  return m;
}

// ── 球網 ──
function buildNet() {
  const g = new THREE.Group();
  const width = COURT_HALF_WID * 2 + 1.0, deep = NET_HEIGHT - NET_BOTTOM, mid = (NET_HEIGHT + NET_BOTTOM) / 2;
  const mesh = canvasTexture(128, 128, (c) => {
    c.clearRect(0, 0, 128, 128);
    c.strokeStyle = '#1c2030'; c.lineWidth = 11;
    c.strokeRect(0, 0, 128, 128);
  });
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping;
  mesh.repeat.set(width / 0.1, Math.round(deep / 0.1));
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const sway = uniform(0); // 球打到網時的晃動
  const swayZ = uniform(0);
  const near = float(1).sub(smoothstep(0, 1.6, abs(positionLocal.x.add(swayZ))));
  mat.positionNode = positionLocal.add(vec3(0, 0, near.mul(sway).mul(smoothstep(-0.6, 0.45, positionLocal.y.negate().div(deep)).add(0.35))));
  const t = texture(mesh);
  mat.colorNode = vec4(t.rgb, t.a.mul(0.9));
  const net = new THREE.Mesh(new THREE.PlaneGeometry(width, deep, 40, 6), mat);
  net.rotation.y = Math.PI / 2;
  net.position.set(0, mid, 0);
  g.add(net);
  const band = (y, h) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.028, h, width), toonMaterial('#ffffff'));
    b.position.set(0, y, 0);
    b.castShadow = true;
    addOutline(b, 0.004);
    g.add(b);
  };
  band(NET_HEIGHT - 0.035, 0.07);
  band(NET_BOTTOM, 0.035);
  for (const z of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.03, deep, 0.05), toonMaterial('#ffffff'));
    side.position.set(0, mid, z * COURT_HALF_WID);
    g.add(side);
    for (const y of [NET_HEIGHT - 0.03, NET_BOTTOM + 0.01]) { // 拉繩
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.55, 6), toonMaterial('#e8ecf2'));
      rope.rotation.x = Math.PI / 2;
      rope.position.set(0, y, z * (width / 2 + 0.25));
      g.add(rope);
    }
    const stripes = [];
    for (let i = 0; i < 9; i++) stripes.push(new THREE.CylinderGeometry(0.011, 0.011, 0.15, 8).translate(0, NET_BOTTOM + 0.075 + i * 0.15, z * (COURT_HALF_WID + 0.03)));
    g.add(new THREE.Mesh(mergeGeometries(stripes.filter((_, i) => i % 2 === 0)), toonMaterial('#e8344e')));
    g.add(new THREE.Mesh(mergeGeometries(stripes.filter((_, i) => i % 2 === 1)), toonMaterial('#ffffff')));
  }
  let vel = 0;
  return {
    group: g,
    hit(z, strength) { swayZ.value = z; vel = strength * 1.2; },
    update(dt) {
      // 阻尼彈簧
      const steps = Math.max(1, Math.ceil(dt / 0.01));
      for (let i = 0; i < steps; i++) { vel += (-sway.value * 260 - vel * 5) * (dt / steps); sway.value += vel * (dt / steps); }
    },
  };
}

// ── 看板與布條（虛構品牌）──
const BRANDS = [
  ['霧峰麵包', '#f6d68b', '#6a3b12'], ['KUMO 運動', '#1f6fb5', '#ffffff'], ['晴日鮮乳', '#ffffff', '#2478b8'], ['橡實文具行', '#e9574b', '#ffffff'],
  ['青空物流', '#1d8f78', '#ffffff'], ['星瀨鐵道', '#26304d', '#ffd25e'], ['TOKIWA 眼鏡', '#efe9dc', '#33404f'], ['貓尾咖啡', '#7a4b34', '#ffe9c9'],
];

function buildBoards(scene) {
  const n = BRANDS.length;
  const atlas = canvasTexture(1024, 128 * n, (g, w) => {
    BRANDS.forEach(([name, bg, fg], i) => {
      g.fillStyle = bg; g.fillRect(0, i * 128, w, 128);
      g.fillStyle = fg; g.globalAlpha = 0.14;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(k * 70 - 20, i * 128 + 128); g.lineTo(k * 70 + 50, i * 128); g.lineTo(k * 70 + 80, i * 128); g.lineTo(k * 70 + 10, i * 128 + 128); g.fill(); }
      g.globalAlpha = 1;
      g.font = `900 84px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, w / 2, i * 128 + 68, w - 120);
    });
  });
  const geos = [];
  const board = (i, w, x, z, ry) => {
    const q = new THREE.PlaneGeometry(w, 0.84);
    const a = q.attributes.uv;
    for (let k = 0; k < a.count; k++) a.setY(k, 1 - (i % n + 1 - a.getY(k)) / n);
    q.rotateY(ry);
    q.translate(x, 0.47, z);
    geos.push(q);
  };
  let i = 0;
  for (const s of [-1, 1]) {
    for (let x = -12; x <= 12.1; x += 3) board(i++, 2.86, x, s * 7.895, s < 0 ? 0 : Math.PI);
    for (let z = -5.4; z < 5.5; z += 2.7) board(i++, 2.56, s * 15.54, z, s < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = vec4(texture(atlas).rgb.mul(vec3(0.94, 0.93, 0.95)), 1);
  scene.add(new THREE.Mesh(mergeGeometries(geos), mat));

  // 二樓欄杆的加油布條
  const cloth = (text, style, x, z, w) => {
    const t = canvasTexture(1024, 160, (g, cw, ch) => {
      const gr = g.createLinearGradient(0, 0, cw, 0);
      gr.addColorStop(0, style.dark); gr.addColorStop(0.5, style.jersey); gr.addColorStop(1, style.dark);
      g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      g.strokeStyle = style.accent; g.lineWidth = 8; g.strokeRect(8, 8, cw - 16, ch - 16);
      drawCrest(g, 92, ch / 2, 52, style);
      g.fillStyle = '#ffffff'; g.font = `900 92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, cw / 2 + 60, ch / 2 + 6, cw - 260);
    });
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = positionLocal.add(vec3(0, 0, sin(positionLocal.x.mul(2.1).add(time.mul(1.1))).mul(0.03).mul(float(0.55).sub(positionLocal.y))));
    m.colorNode = vec4(texture(t).rgb.mul(0.88), 1);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.156, 24, 2), m);
    p.position.set(x, 4.66, z);
    p.rotation.y = z < 0 ? 0 : Math.PI;
    scene.add(p);
  };
  for (const z of [-11.88, 11.88]) {
    cloth('霧散見晴', TEAM_STYLE[0], -8.6, z, 7.4);
    cloth('電光一擊', TEAM_STYLE[1], 8.6, z, 7.4);
  }
}

// ── 記分板 ──
function buildScoreboards(scene) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 416;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicNodeMaterial();
  const dots = smoothstep(0.15, 0.45, abs(fract(uv().mul(vec2(256, 104))).sub(0.5)).x.max(abs(fract(uv().mul(vec2(256, 104))).sub(0.5)).y)).mul(0.22);
  mat.colorNode = vec4(texture(tex).rgb.mul(float(1.12).sub(dots)), 1);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7.1, 2.88), mat);
    m.position.set(s * (HALF_X - 0.25), 6.4, 0);
    m.rotation.y = -s * Math.PI / 2;
    scene.add(m);
  }
  let last = '';
  return (m) => {
    const key = m ? `${m.score.points}|${m.score.sets}|${m.servingTeam}|${m.score.setIndex}` : 'idle';
    if (key === last) return;
    last = key;
    g.fillStyle = '#0a0f1c'; g.fillRect(0, 0, 1024, 416);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const t of [0, 1]) {
      const x = t ? 768 : 256, st = TEAM_STYLE[t];
      g.fillStyle = st.dark; g.fillRect(t ? 520 : 12, 12, 492, 92);
      g.fillStyle = st.jersey; g.fillRect(t ? 520 : 12, 96, 492, 8);
      drawCrest(g, t ? 950 : 74, 56, 32, st);
      g.fillStyle = '#ffffff'; g.font = `900 60px ${FONT}`; g.fillText(st.name, x, 60);
      g.fillStyle = m && m.servingTeam === t ? '#ffd25e' : '#f4f7ff';
      g.font = '900 236px "Arial Narrow", Impact, sans-serif';
      g.fillText(m ? String(m.score.points[t]) : '–', x, 238);
      g.fillStyle = '#9fb0d0'; g.font = `800 40px ${FONT}`; g.fillText(`局 ${m ? m.score.sets[t] : 0}`, x, 380);
    }
    g.fillStyle = '#ffd25e'; g.font = `800 38px ${FONT}`; g.fillText(m ? `第 ${m.score.setIndex + 1} 局` : '', 512, 380);
    g.fillStyle = '#33405e'; g.fillRect(509, 130, 6, 200);
    tex.needsUpdate = true;
  };
}

// ── 觀眾 ──
function spectatorGeometry() {
  // part：0 皮膚、1 上衣、2 頭髮、3 褲子、4 手臂
  const parts = [];
  const add = (geo, part) => {
    const n = geo.attributes.position.count;
    geo.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    geo.deleteAttribute('uv');
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  };
  add(new THREE.CylinderGeometry(0.13, 0.17, 0.42, 7, 1).translate(0, 0.32, 0), 1);
  add(new THREE.SphereGeometry(0.17, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 0.55, 0.8).translate(0, 0.52, 0), 1);
  add(new THREE.SphereGeometry(0.115, 9, 7).scale(0.95, 1.1, 1).translate(0, 0.74, 0.01), 0);
  add(new THREE.SphereGeometry(0.13, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.45).translate(0, 0.765, -0.012), 2);
  add(new THREE.BoxGeometry(0.32, 0.15, 0.42).translate(0, 0.12, 0.2), 3);
  add(new THREE.BoxGeometry(0.28, 0.32, 0.13).translate(0, -0.1, 0.38), 3);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.014, 5, 4).scale(1, 1.5, 0.6).translate(s * 0.045, 0.745, 0.12), 3);
  for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.042, 0.3, 2, 6).rotateX(-0.95).translate(s * 0.2, 0.36, 0.13), 4 + (s > 0 ? 0.25 : 0));
  return mergeGeometries(parts);
}

function buildCrowd(scene, density) {
  const seats = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const s of [-1, 1]) for (let r = 0; r < 5; r++) for (let k = -13; k <= 13; k++) {
    if (k === -7 || k === 0 || k === 7 || rnd() > density) continue;
    seats.push({ x: k + (rnd() - 0.5) * 0.12, y: 0.42 * (r + 1) + 0.25, z: s * (8.9 + 0.82 * r + 0.1), ry: s > 0 ? Math.PI : 0, team: k < 0 ? 0 : 1 });
  }
  const n = seats.length;
  const mesh = new THREE.InstancedMesh(spectatorGeometry(), null, n);
  const shirt = new Float32Array(n * 3), hair = new Float32Array(n * 3), misc = new Float32Array(n * 3);
  const d = new THREE.Object3D(), c = new THREE.Color();
  const casual = ['#f2efe8', '#d9674f', '#4f87c4', '#f0c35a', '#8fb58a', '#565f78', '#e79bb0'];
  const hairs = ['#2b2430', '#4a3226', '#1f2a3a', '#6b4630', '#8a8f9c'];
  seats.forEach((p, i) => {
    d.position.set(p.x, p.y, p.z);
    d.rotation.set(0, p.ry + (rnd() - 0.5) * 0.4, 0);
    d.scale.setScalar(0.92 + rnd() * 0.16);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    c.set(rnd() < 0.62 ? TEAM_STYLE[p.team].jersey : casual[Math.floor(rnd() * casual.length)]).toArray(shirt, i * 3);
    c.set(hairs[Math.floor(rnd() * hairs.length)]).toArray(hair, i * 3);
    misc.set([rnd() * 6.28, p.team, 0.85 + rnd() * 0.3], i * 3);
  });
  const cheer = [uniform(0), uniform(0)];
  const mat = new THREE.MeshBasicNodeMaterial();
  const part = attribute('part', 'float');
  const mi = instancedBufferAttribute(new THREE.InstancedBufferAttribute(misc, 3));
  const excite = mix(cheer[0], cheer[1], mi.y);
  const beat = sin(time.mul(mi.z.mul(9)).add(mi.x));
  const jump = max(beat, 0).mul(excite).mul(0.2).add(sin(time.mul(1.3).add(mi.x)).mul(0.008));
  // 歡呼時手臂往上舉：用高度線性外推
  const isArm = step(3.9, part);
  const raise = isArm.mul(excite).mul(smoothstep(0.25, 0.5, positionLocal.z.mul(1.2).add(0.25))).mul(0.55);
  mat.positionNode = positionLocal.add(vec3(0, jump.add(raise), raise.mul(-0.2)));
  const shirtN = instancedBufferAttribute(new THREE.InstancedBufferAttribute(shirt, 3));
  const hairN = instancedBufferAttribute(new THREE.InstancedBufferAttribute(hair, 3));
  const skin = vec3(0.92, 0.68, 0.54);
  let base = mix(skin, shirtN, step(0.5, part).mul(step(part, 1.5)));
  base = mix(base, hairN, step(1.5, part).mul(step(part, 2.5)));
  base = mix(base, vec3(0.06, 0.07, 0.12), step(2.5, part).mul(step(part, 3.5)));
  const lit = smoothstep(-0.05, 0.05, dot(normalWorld, toonLight.dir));
  // 看台稍暗，讓焦點留在場上
  mat.colorNode = vec4(base.mul(mix(vec3(0.42, 0.38, 0.52), vec3(0.8, 0.77, 0.74), lit)), 1);
  mesh.material = mat;
  mesh.frustumCulled = false;
  mesh.layers.set(DETAIL_LAYER);
  scene.add(mesh);
  const level = [0, 0];
  return {
    /** 某隊得分或打出好球：該隊觀眾歡呼 seconds 秒 */
    cheer(team, seconds) { level[team] = Math.max(level[team], seconds); },
    update(dt) {
      for (const t of [0, 1]) {
        level[t] = Math.max(0, level[t] - dt);
        const want = Math.min(1, level[t]);
        cheer[t].value += (want - cheer[t].value) * (1 - Math.exp(-dt * 6));
      }
    },
  };
}

// 窗外斜射進來的光束（體積感，加色平面）
function buildShafts(scene) {
  const geos = [];
  for (let i = 0; i < 9; i++) {
    const x = -16 + i * 4;
    const a = new THREE.BufferGeometry();
    const top = 7.9, bot = 5.8, L = 11;
    const dx = 0.42 * L * 0.55, dz = -L;
    a.setAttribute('position', new THREE.Float32BufferAttribute([x, top, 13.3, x + 1.9, top, 13.3, x + 1.9 + dx, top - 6.6, 13.3 + dz, x + dx, bot - 7.2, 13.3 + dz], 3));
    a.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    a.setIndex([0, 1, 2, 0, 2, 3]);
    geos.push(a);
  }
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const u = uv();
  const drift = sin(u.x.mul(9).add(time.mul(0.25))).mul(0.18).add(0.82);
  m.colorNode = vec4(vec3(1.0, 0.84, 0.58).mul(smoothstep(0, 0.25, u.x)).mul(smoothstep(1, 0.75, u.x)).mul(float(1).sub(u.y).pow(1.6)).mul(drift).mul(0.13), 1);
  const mesh = new THREE.Mesh(mergeGeometries(geos), m);
  mesh.renderOrder = 5;
  scene.add(mesh);
}

/** 場館模型裡的球柱是照 2.24 公尺的網做的：把 (0, ±5.5) 那兩根連同底座以上的部分壓矮 */
function lowerPosts(geometry) {
  const p = geometry.attributes.position;
  const k = (NET_HEIGHT + 0.12 - POST_BASE) / (POST_TOP - POST_BASE);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (Math.abs(p.getX(i)) < 0.2 && Math.abs(Math.abs(p.getZ(i)) - 5.5) < 0.2 && y > POST_BASE && y <= POST_TOP + 0.01) p.setY(i, POST_BASE + (y - POST_BASE) * k);
  }
  p.needsUpdate = true;
}

/** @param quality src/render/quality.js 的設定 */
export async function buildArena(scene, quality) {
  const [gltf, light, floorLight, wood] = await Promise.all([
    new GLTFLoader().loadAsync(asset('models/arena.glb')),
    loadTexture('textures/arena_light.jpg'), loadTexture('textures/floor_light.jpg'), loadTexture('textures/wood.jpg'),
  ]);
  light.flipY = false; light.generateMipmaps = false; light.minFilter = THREE.LinearFilter;
  floorLight.flipY = false;
  const mats = {};
  mats.Struct = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const albedo = attribute('color', 'vec4').rgb;
  mats.Struct.colorNode = vec4(albedo.mul(albedo).mul(texture(light, uv()).rgb.mul(LM_SCALE).add(vec3(0.05, 0.055, 0.075))), 1);
  // 窗：上藍下暖的晴空，加一點飄動的雲
  mats.Window = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const wy = positionWorld.y.sub(5.6).div(2.5);
  const cloud = smoothstep(0.35, 0.9, sin(positionWorld.x.mul(0.55).add(time.mul(0.03))).mul(0.5).add(sin(positionWorld.x.mul(1.3).add(wy.mul(3))).mul(0.3)).add(wy.oneMinus().mul(0.6)));
  mats.Window.colorNode = vec4(mix(mix(vec3(1.0, 0.86, 0.68), vec3(0.42, 0.72, 1.0), smoothstep(0, 0.8, wy)), vec3(1.15, 1.1, 1.05), cloud.mul(0.75)).mul(1.15), 1);
  mats.Lamp = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mats.Lamp.colorNode = vec4(1.9, 1.8, 1.6, 1);
  for (const m of gltf.scene.children.slice()) {
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.material = mats[o.material.name] ?? mats.Struct;
      if (o.material === mats.Struct) lowerPosts(o.geometry);
    });
    m.matrixAutoUpdate = false;
    scene.add(m);
  }

  const floorMat = floorMaterial(wood, floorLight, quality);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2).rotateX(-Math.PI / 2), floorMat);
  if (floorMat.userData.reflector) floor.add(floorMat.userData.reflector.target);
  scene.add(floor);
  // 只負責接影子的透明平面
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(30, 16).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#2a1a3a', opacity: 0.42 }));
  shadow.position.y = 0.006;
  shadow.receiveShadow = true;
  scene.add(shadow);

  buildBoards(scene);
  const net = buildNet();
  scene.add(net.group);
  const score = buildScoreboards(scene);
  const crowd = buildCrowd(scene, quality.crowd);
  if (quality.shafts) buildShafts(scene);
  return {
    net, crowd,
    updateScore: score,
    update(dt) { net.update(dt); crowd.update(dt); },
  };
}
