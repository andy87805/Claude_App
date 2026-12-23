// 賽車的畫面：從 car.glb 複製一份、換上車隊塗裝、建立車輪/DRS/方向盤的樞軸，並跟著物理狀態更新。
import { RAIN } from './real/sun.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V3 } from './math.js';
import { SHADOW_ONLY_LAYER, setSolidShadow } from './scene.js';
import { TEAMS } from './race.js';
import { buildDecalAtlas, applyLivery, applySidewall } from './livery.js';
import { detailPaint, detailCarbon, detailTyre, prepareAo } from './real/carpaint.js';
import { drawWheelFace } from './wheelface.js';

const WHEELS = ['FL', 'FR', 'RL', 'RR'];

// ---------------------------------------------------------------- 減少 draw call
// 每個材質就是一次 draw call，原本一台車 39 次、10 台車加上陰影將近 800 次，是卡頓的主因之一。
// 作法：沒有貼圖的純色零件，全部合併成一個網格，顏色與粗糙度/金屬度改從一張很小的「調色盤貼圖」讀（UV 指到調色盤的格子）。
// 遠處的車再換成整台只有一次 draw call 的簡化版（LOD）。
const PALETTE = ['Paint_Primary', 'Paint_Accent', 'Paint_White', 'Helmet', 'Black_Matte', 'Inlet_Dark', 'TCam', 'Metal', 'Visor',
  'Rim', 'BrakeDisc', 'TyreBand', 'Caliper', 'Carbon', 'Tyre', 'RainLight', 'Screen', 'Suit', 'Belt', 'Foam', 'Glove'];
const PAINT = new Set(['Paint_Primary', 'Paint_Accent', 'Paint_White', 'Helmet']); // 有透明漆層（clearcoat）
const FLAT = new Set(['Black_Matte', 'Inlet_Dark', 'TCam', 'Metal', 'Visor', 'Rim', 'BrakeDisc', 'TyreBand', 'Suit', 'Belt', 'Foam', 'Glove']);
// 三層 LOD（公尺）：完整 → 中距離在 18 m（回到 15 m 內換回）；中距離 → 遠距離在 60 m（回到 52 m 內換回）
const LOD_UP = [12, 60], LOD_DOWN = [10, 52];

// 車底接觸陰影：陰影貼圖解析度不夠，車底與地面之間會「浮起來」；加一片柔和的暗影貼在地上（所有車共用）
let blobAssets = null;
function contactShadowAssets() {
  if (blobAssets) return blobAssets;
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // 圓角矩形距離場 → 平滑衰減
    const u = Math.abs((x + 0.5) / n * 2 - 1), v = Math.abs((y + 0.5) / n * 2 - 1);
    const dx = Math.max(u - 0.45, 0) / 0.55, dy = Math.max(v - 0.6, 0) / 0.4;
    const d = Math.min(1, Math.hypot(dx, dy));
    const a = Math.pow(1 - d * d * (3 - 2 * d), 1.6);
    const i = (y * n + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 0; data[i + 3] = Math.round(a * 255);
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, depthWrite: false, color: 0x000000,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.name = 'ContactShadow';
  blobAssets = { geo, mat };
  return blobAssets;
}

const matName = (m) => (m && m.name ? m.name.split('.')[0] : '');

function mergeToPalette(parts, toSpace) {
  const geos = [];
  const m4 = new THREE.Matrix4();
  for (const mesh of parts) {
    const idx = PALETTE.indexOf(matName(mesh.material));
    const keepUv = !!mesh.userData.palette; // 已經是調色盤網格：UV 本來就指到正確的格子
    let g = mesh.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'ao' && !(keepUv && k === 'uv')) g.deleteAttribute(k);
    g.applyMatrix4(m4.multiplyMatrices(toSpace, mesh.matrixWorld));
    if (!keepUv) {
      const n = g.attributes.position.count;
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { uv[i * 2] = (Math.max(0, idx) + 0.5) / PALETTE.length; uv[i * 2 + 1] = 0.5; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    if (!g.index) g = g.toNonIndexed(); // 先統一，等下再全部轉成非索引
    geos.push(g);
  }
  const allIndexed = geos.every((g) => g.index);
  return mergeGeometries(allIndexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
}

/** 粗糙度/金屬度調色盤（所有車共用）：R=遮蔽、G=粗糙度、B=金屬度 */
function ormPalette(mats) {
  const data = new Uint8Array(PALETTE.length * 4);
  PALETTE.forEach((n, i) => {
    const m = mats[n];
    const textured = n === 'Carbon' || n === 'Tyre';
    data.set([255, Math.round((textured ? 0.6 : m.roughness) * 255), Math.round((textured ? 0 : m.metalness) * 255), 255], i * 4);
  });
  const t = new THREE.DataTexture(data, PALETTE.length, 1);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** 每台車的顏色調色盤（車隊塗裝不同） */
function colorPalette(mats, team) {
  const data = new Uint8Array(PALETTE.length * 4);
  const c = new THREE.Color();
  PALETTE.forEach((n, i) => {
    if (n === 'Paint_Primary') c.setRGB(...team.primary, THREE.SRGBColorSpace);
    else if (n === 'Paint_Accent') c.setRGB(...team.accent, THREE.SRGBColorSpace);
    else if (n === 'Carbon') c.setRGB(0.045, 0.045, 0.05, THREE.SRGBColorSpace);
    else if (n === 'Tyre') c.setRGB(0.06, 0.06, 0.06, THREE.SRGBColorSpace);
    else c.copy(mats[n].color);
    const srgb = c.clone().convertLinearToSRGB();
    data.set([Math.round(srgb.r * 255), Math.round(srgb.g * 255), Math.round(srgb.b * 255), 255], i * 4);
  });
  const t = new THREE.DataTexture(data, PALETTE.length, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * 把 GLB 範本整理成少量網格（所有車共用同一份幾何）：
 * - 車身、DRS、車輪裡的純色零件合併成「paint」（有透明漆）與「flat」兩種調色盤網格
 * - 另外做一個整台合併的 LOD 網格（車輪不轉，給遠處的車用）
 */
let liveryAssets = null;

export function optimizeCarTemplate(template, mats) {
  // 塗裝貼花圖集（所有車共用，載入時畫一次）；輪胎換成有胎壁字樣的專用材質（賽道上的輪胎牆不受影響）
  const { canvas, rects } = buildDecalAtlas(TEAMS, (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.flipY = false;
  atlas.anisotropy = 4;
  liveryAssets = { atlas, rects };
  const carTyre = applySidewall(mats.Tyre.clone(), atlas, rects.tyre);
  carTyre.name = 'Tyre';
  // 第二組 UV 在車輪上是胎壁字樣用的，遮蔽貼圖改回第一組 UV
  for (const k of ['aoMap', 'normalMap', 'roughnessMap', 'metalnessMap']) carTyre[k] = null; // 磨耗與胎壁細紋改由著色器計算
  carTyre.metalness = 0; carTyre.color.setRGB(1, 1, 1);
  detailTyre(carTyre);
  const carbon = new THREE.MeshPhysicalMaterial({ name: 'Carbon', roughness: 0.42, clearcoat: 0.65, clearcoatRoughness: 0.16 });
  carbon.envMap = mats.Carbon.envMap;
  detailCarbon(carbon);
  const drsCarbon = carbon.clone(); drsCarbon.envMap = mats.Carbon.envMap; drsCarbon.onBeforeCompile = () => {}; delete drsCarbon.customProgramCacheKey; drsCarbon.userData = {};
  detailCarbon(drsCarbon, [0, -2.30, 0.92]);
  const face = new THREE.CanvasTexture(drawWheelFace((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })));
  face.flipY = false; face.colorSpace = THREE.SRGBColorSpace; face.anisotropy = 8;
  const wheelFace = new THREE.MeshStandardMaterial({ name: 'WheelFace', map: face, roughness: 0.48 });
  prepareAo(template, THREE);
  template.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material === mats.Tyre) o.material = carTyre;
    else if (o.material === mats.Carbon) { let p = o; while (p && p.name !== 'DRS_Flap') p = p.parent; o.material = p ? drsCarbon : carbon; }
    else if (matName(o.material) === 'WheelFace') { o.material = wheelFace; }
  });
  template.updateMatrixWorld(true);
  const inv = new THREE.Matrix4();
  const replace = (node) => {
    // node 底下（不含其他可動零件）的純色網格依類別合併，放回 node 自己的座標系
    const meshes = [];
    node.traverse((o) => { if (o.isMesh && (o === node || o.parent === node)) meshes.push(o); });
    inv.copy(node.matrixWorld).invert();
    for (const [kind, set] of [['paint', PAINT], ['flat', FLAT]]) {
      const parts = meshes.filter((m) => set.has(matName(m.material)));
      if (!parts.length) continue;
      const merged = new THREE.Mesh(mergeToPalette(parts, inv), parts[0].material);
      merged.userData.palette = kind;
      merged.name = node.name + '_' + kind;
      for (const p of parts) {
        if (p === node) { p.geometry = new THREE.BufferGeometry(); p.visible = false; } else p.removeFromParent();
      }
      node.add(merged);
    }
  };
  for (const name of ['Body', 'CarMid', 'DRS_Flap', 'DriverArms', ...WHEELS.map((w) => 'Wheel_' + w)]) {
    const n = template.getObjectByName(name);
    if (n) replace(n);
  }
  // 中距離版：靜態車身的減面版（車輪、DRS 照用完整版的）；遠距離版：模型裡的 CarLOD，UV 本來就指到調色盤
  const mid = template.getObjectByName('CarMid');
  if (mid) mid.visible = false;
  const lod = template.getObjectByName('CarLOD');
  if (lod) {
    lod.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.palette = 'lod';
      o.userData.lod = true;
    });
    lod.userData.lod = true;
    lod.visible = false;
  }
  template.ormPalette = ormPalette(mats); // 不放 userData：clone 時 userData 會被轉成 JSON
  return template;
}

/** 從 GLB 範本讀出車輪輪轂位置（Unity 慣例：x 右、y 上、z 前）與車身尺寸 */
export function readCarLayout(template) {
  template.updateMatrixWorld(true);
  const hubs = WHEELS.map((w) => {
    const o = template.getObjectByName('Wheel_' + w);
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    return new V3(p.x, p.y, -p.z);
  });
  const box = new THREE.Box3().setFromObject(template.getObjectByName('Body'));
  const size = box.getSize(new THREE.Vector3());
  return { hubs, hull: { length: size.z, width: Math.max(size.x, 1.9) } };
}

export class CarView {
  constructor(template, mats, car, quality) {
    this.car = car;
    const root = template.clone(true);
    this.root = root;
    // 車隊塗裝
    const team = TEAMS[car.team];
    const primary = mats.Paint_Primary.clone();
    primary.color.setRGB(...team.primary, THREE.SRGBColorSpace);
    const accent = mats.Paint_Accent.clone();
    accent.color.setRGB(...team.accent, THREE.SRGBColorSpace);
    const rain = mats.RainLight.clone();
    this.rainLight = rain;
    if (RAIN) { // 雨夜：鼻翼上兩條白色定位燈，迎面來車時會在濕地上拉出兩道倒影
      const box = new THREE.Box3().setFromObject(root), g = new THREE.PlaneGeometry(0.2, 0.03).rotateY(Math.PI);
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(20, 22, 25) });
      for (const x of [-0.3, 0.3]) { const l = new THREE.Mesh(g, m); l.position.set(x, 0.24, box.min.z - root.position.z - 0.012); l.name = 'NoseLight'; root.add(l); }
    }
    // 調色盤材質：每台車一張顏色調色盤，粗糙度/金屬度共用
    const pal = colorPalette(mats, team), orm = template.ormPalette;
    const palMats = {
      paint: new THREE.MeshPhysicalMaterial({ name: 'CarPaint', map: pal, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05 }),
      flat: new THREE.MeshStandardMaterial({ name: 'CarFlat', map: pal, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 }),
      lod: new THREE.MeshStandardMaterial({ name: 'CarLOD', map: pal, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 }),
    };
    // 場景環境貼圖時 three.js 會忽略材質自己的 envMapIntensity，要明確指定 envMap 才有效
    // 色塊圖案＋貼花；DRS 翼片是另一個節點（原點在車身座標 (0, −2.30, 0.92)），只畫色塊
    palMats.paintDrs = palMats.paint.clone();
    applyLivery(palMats.paint, team, liveryAssets.atlas, liveryAssets.rects);
    applyLivery(palMats.paintDrs, team, liveryAssets.atlas, liveryAssets.rects, { offset: [0, -2.30, 0.92], decals: false });
    detailPaint(palMats.paint, [0, 0, 0], true);
    detailPaint(palMats.paintDrs, [0, -2.30, 0.92], true);
    detailPaint(palMats.flat, [0, 0, 0], false);
    for (const k of ['paint', 'paintDrs', 'flat', 'lod']) if (mats.Paint_Primary.envMap) palMats[k].envMap = mats.Paint_Primary.envMap;
    if (RAIN) { palMats.paint.envMapIntensity = palMats.paintDrs.envMapIntensity = 2.2; palMats.flat.envMapIntensity = palMats.lod.envMapIntensity = 1.6; }
    this.palMats = palMats;
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.palette) o.material = palMats[o.userData.palette === 'paint' && o.parent && o.parent.name === 'DRS_Flap' ? 'paintDrs' : o.userData.palette];
      else {
        const swap = (m) => ({ Paint_Primary: primary, Paint_Accent: accent, RainLight: rain }[m.name] || m);
        o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      }
      // 小零件（卡鉗、尾燈、螢幕、輪框）的影子看不出來，不畫可以省下陰影那一輪的 draw call
      const tiny = /^(Caliper|RainLight|Screen)/.test(matName(o.material)) || /^Caliper_/.test(o.name) || (o.userData.palette === 'flat' && /^Wheel_/.test(o.name));
      o.castShadow = quality > 0 && !tiny;
      o.receiveShadow = quality > 0;
    });
    this.lod = root.getObjectByName('CarLOD');
    this.mid = root.getObjectByName('CarMid');
    // 對手車的影子一律用簡化版畫（輪廓一樣），每台從十幾萬面降到一萬面。只有近的車才用完整版的話，
    // 車一靠近，陰影那兩輪就突然多出幾十萬面，顯示卡會掉格
    if (!car.isPlayer && this.lod && quality > 0) {
      root.traverse((o) => { o.castShadow = false; });
      const src = this.lod.isMesh ? this.lod : this.lod.getObjectByProperty('isMesh', true);
      const sh = new THREE.Mesh(src.geometry, src.material);
      sh.position.copy(this.lod.position); sh.quaternion.copy(this.lod.quaternion); sh.scale.copy(this.lod.scale);
      sh.castShadow = true;
      sh.layers.set(SHADOW_ONLY_LAYER);
      root.add(sh);
      this.shadow = sh;
    }
    this.body = root.getObjectByName('Body');
    // 玩家的車離鏡頭最近，影子用減面車身加真的車輪：14 萬面 → 4 萬面
    if (car.isPlayer && this.mid && this.body && quality > 0) {
      const src = [];
      this.mid.traverse((o) => { if (o.isMesh && o.castShadow) src.push(o); });
      this.body.traverse((o) => { o.castShadow = false; });
      this.near = new THREE.Group();
      this.near.position.copy(this.mid.position); this.near.quaternion.copy(this.mid.quaternion); this.near.scale.copy(this.mid.scale);
      for (const o of src) {
        const m = new THREE.Mesh(o.geometry, o.material);
        if (o !== this.mid) { m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); }
        m.castShadow = true; m.layers.set(SHADOW_ONLY_LAYER); this.near.add(m);
      }
      root.add(this.near);
    }
    // 只有玩家看得到方向盤（座艙視角）
    if (!car.isPlayer) { const sw = root.getObjectByName('SteeringWheel'); if (sw) sw.visible = false; }
    else { const a = root.getObjectByName('DriverArms'); if (a) a.visible = false; } // 玩家的手臂會動（real/driver.js）
    setSolidShadow(root);
    this.level = 0;
    // 車輪：轉向樞軸（在輪轂）→ 轉動的車輪
    this.calipers = [];
    this.wheels = WHEELS.map((w) => {
      const wheel = root.getObjectByName('Wheel_' + w);
      const caliper = root.getObjectByName('Caliper_' + w);
      const steer = new THREE.Group();
      steer.position.copy(wheel.position);
      root.add(steer);
      steer.add(wheel);
      wheel.position.set(0, 0, 0);
      if (caliper) { steer.add(caliper); caliper.position.set(0, 0, 0); this.calipers.push(caliper); }
      return { steer, spin: wheel, base: steer.position.clone() };
    });
    // 接觸陰影：放在車身座標系的地面高度（輪轂高度 − 輪胎半徑）
    {
      const { geo, mat } = contactShadowAssets();
      const b = this.wheels.map((w) => w.base);
      const zs = b.map((p) => p.z), xs = b.map((p) => Math.abs(p.x));
      const blob = new THREE.Mesh(geo, mat);
      const len = Math.max(...zs) - Math.min(...zs) + 1.9, wid = Math.max(...xs) * 2 + 0.25;
      blob.scale.set(wid, 1, len);
      blob.position.set(0, (b[0].y + b[2].y) / 2 - car.spec.wheelRadius + 0.03, (Math.max(...zs) + Math.min(...zs)) / 2);
      blob.renderOrder = -1;
      blob.castShadow = blob.receiveShadow = false;
      root.add(blob);
      this.blob = blob;
    }
    this.drs = root.getObjectByName('DRS_Flap');
    this.steering = root.getObjectByName('SteeringWheel');
    this.steeringBase = this.steering ? this.steering.quaternion.clone() : null;
    this.tmpQ = new THREE.Quaternion();
    this.axisZ = new THREE.Vector3(0, 0, 1);
  }

  /** 方向盤螢幕改用即時畫的貼圖（只有玩家車） */
  setScreen(texture) {
    const scr = this.root.getObjectByName('SteeringScreen');
    if (!scr) return;
    scr.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material.clone();
      m.color.setRGB(0, 0, 0);
      m.map = null;
      m.emissive.setRGB(1, 1, 1);
      m.emissiveMap = texture;
      m.emissiveIntensity = 1.1;
      o.material = m;
    });
  }

  /** 0 = 完整版、1 = 中距離版（減面車身＋完整車輪）、2 = 遠距離版（整台一個網格） */
  setLevel(level) {
    if (level === this.level) return;
    if (!this.full) this.full = this.root.children.filter((o) => o !== this.lod && o !== this.mid && o !== this.blob && o !== this.shadow && o !== this.near && o.name !== 'NoseLight' && o.visible); // 完整版的各個節點（不含隱藏的方向盤）
    this.level = level;
    for (const o of this.full) o.visible = level === 0 || (level === 1 && o !== this.body && o !== this.steering);
    if (this.mid) this.mid.visible = level === 1;
    for (const c of this.calipers) c.visible = level === 0; // 卡鉗在輪框裡面，25 m 外看不到
    if (this.lod) this.lod.visible = level === 2;
  }

  /** alpha：物理步之間的內插比例；cam：攝影機位置（決定用不用簡化版） */
  update(alpha, cam) {
    const c = this.car, b = c.body;
    if (cam && !c.isPlayer) {
      const dx = b.pos.x - cam.x, dy = b.pos.y - cam.y, dz = b.pos.z - cam.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let L = this.level;
      while (L < 2 && d > LOD_UP[L]) L++;
      while (L > 0 && d < LOD_DOWN[L - 1]) L--;
      this.setLevel(L);
    }
    if (this.level === 2) {
      const q = c.prevQ.slerp(b.q, alpha);
      const pos = c.prevPos.lerp(b.pos, alpha);
      const comW = q.rotate(new V3(c.com.x, c.com.y, -c.com.z));
      this.root.position.set(pos.x - comW.x, pos.y - comW.y, pos.z - comW.z);
      this.root.quaternion.set(q.x, q.y, q.z, q.w);
      return; // 遠處：車輪、DRS 都不用動
    }
    // 內插質心位置與姿態，再換算成車身原點
    const q = c.prevQ.slerp(b.q, alpha);
    const pos = c.prevPos.lerp(b.pos, alpha);
    const comW = q.rotate(new V3(c.com.x, c.com.y, -c.com.z));
    this.root.position.set(pos.x - comW.x, pos.y - comW.y, pos.z - comW.z);
    this.root.quaternion.set(q.x, q.y, q.z, q.w);

    for (let i = 0; i < 4; i++) {
      const w = c.wheels[i], v = this.wheels[i];
      v.steer.position.set(v.base.x, v.base.y + c.wheelOffset(w), v.base.z);
      v.steer.rotation.set(0, (-w.steerAngle * Math.PI) / 180, 0);
      v.spin.rotation.set(-w.spinAngle, 0, 0);
    }
    if (this.drs) this.drs.rotation.x = (-22 * Math.PI / 180) * c.drsLerp;
    if (this.steering) {
      this.tmpQ.setFromAxisAngle(this.axisZ, -c.steerInput * Math.PI / 2);
      this.steering.quaternion.copy(this.steeringBase).multiply(this.tmpQ);
    }
    // 尾燈：ERS 回收時閃爍（真實賽車的規則）
    if (this.rainLight) {
      // 雨天全程閃爍；每台車錯開，水霧也會跟著變紅（spray.js 讀 rainOn）
      this.rainOn = (RAIN || c.powertrain.ersHarvesting) && Math.floor(c.time * 4 + (RAIN ? c.uid * 0.37 : 0)) % 2 === 0;
      this.rainLight.emissiveIntensity = this.rainOn ? (RAIN ? 26 : 8) : 1.5;
    }
  }
}
