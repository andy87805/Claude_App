// 場景：材質（依 Blender 材質名稱指定貼圖）、賽道網格與陰影代理。天空、植物與後製在 real/。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// 名稱 → 參數。tex：貼圖前綴（_albedo / _normal / _orm），smooth：光滑度（= 1 - 粗糙度）
const DEFS = {
  // 賽道
  // 地面材質的顏色與法線在 real/ground.js 用實拍貼圖重做，這裡只留圖層設定
  Road: { smooth: 0 },
  Kerb: { tex: 'kerb', smooth: 1, decal: true },
  Apron: { smooth: 0 },
  Grass: { smooth: 0 },
  Terrain: { smooth: 0 },
  Gravel: { smooth: 0 },
  Concrete: { smooth: 0 },
  TyreWall: { tex: 'tyrewall', smooth: 0.35 },
  Fence: { tex: 'fence', metal: 0.7, smooth: 0.45, alphaTest: 0.5, doubleSided: true },
  Metal: { color: C(0.6, 0.6, 0.62), metal: 1, smooth: 0.65 },
  LinePaint: { color: C(0.86, 0.86, 0.84), smooth: 0.45, decal: true },
  Roof: { color: C(0.85, 0.86, 0.88), metal: 0.6, smooth: 0.6 },
  Glass: { color: C(0.05, 0.07, 0.09), metal: 0.9, smooth: 0.95 },
  BuildingWhite: { color: C(0.82, 0.82, 0.8), smooth: 0.35 },
  Gantry: { color: C(0.12, 0.12, 0.14), metal: 0.8, smooth: 0.5 },
  Bark: { color: C(0.22, 0.15, 0.09), smooth: 0.1 },
  Foliage: { color: C(0.09, 0.2, 0.07), smooth: 0.08 },
  // 賽道設施與建築（發光材質的強度要壓低，不然 Bloom 會整片洗白）
  GarageLight: { color: C(0.75, 0.77, 0.8), smooth: 0.4, emissive: C(1, 0.98, 0.95), emissiveIntensity: 0.28 },
  GarageWall: { color: C(0.62, 0.63, 0.64), smooth: 0.5, emissive: C(0.62, 0.66, 0.7), emissiveIntensity: 0.55 },
  GarageFloor: { color: C(0.33, 0.34, 0.36), smooth: 0.6 },
  LightPanel: { color: C(0.02, 0.02, 0.02), smooth: 0.6, emissive: C(0.1, 0.9, 0.2), emissiveIntensity: 1.2 },
  TowerScreen: { color: C(0.01, 0.01, 0.015), smooth: 0.7, emissive: C(1, 1, 1), emissiveIntensity: 0.25 },
  Seat: { color: C(0.1, 0.22, 0.55), smooth: 0.45 },
  MarshalOrange: { color: C(0.95, 0.4, 0.05), smooth: 0.4 },
  TecProBlue: { color: C(0.06, 0.2, 0.6), smooth: 0.5 },
  KerbYellow: { color: C(0.95, 0.78, 0.05), smooth: 0.45 },
  AdBoard: { color: C(0.9, 0.9, 0.9), smooth: 0.4 },
  ArchBanner: { color: C(0.9, 0.9, 0.9), smooth: 0.4 },
  DistanceBoard: { color: C(0.95, 0.95, 0.95), smooth: 0.4 },
  // 賽車
  Paint_Primary: { color: C(0.02, 0.06, 0.2), metal: 0.3, smooth: 0.6, clearcoat: true },
  Paint_Accent: { color: C(1, 0.32, 0.02), metal: 0.15, smooth: 0.5, clearcoat: true },
  Paint_White: { color: C(0.85, 0.85, 0.85), smooth: 0.5, clearcoat: true },
  Carbon: { tex: 'carbon', tiling: 10, smooth: 1, normalScale: 0.6 },
  Black_Matte: { color: C(0.02, 0.02, 0.02), smooth: 0.25 },
  Inlet_Dark: { color: C(0, 0, 0), smooth: 0.05 },
  Tyre: { tex: 'rubber', smooth: 1 },
  TyreBand: { color: C(0.85, 0.05, 0.05), smooth: 0.3 },
  Rim: { color: C(0.06, 0.06, 0.065), metal: 0.9, smooth: 0.6 },
  BrakeDisc: { color: C(0.12, 0.11, 0.1), metal: 0.3, smooth: 0.35 },
  Caliper: { color: C(0.6, 0.6, 0.62), metal: 0.9, smooth: 0.65 },
  Helmet: { color: C(0.95, 0.85, 0.05), smooth: 0.6, clearcoat: true },
  Visor: { color: C(0.035, 0.03, 0.028), metal: 0.9, smooth: 0.93 },
  Suit: { color: C(0.024, 0.034, 0.075), smooth: 0.08 },
  Belt: { color: C(0.55, 0.13, 0.02), smooth: 0.25 },
  Foam: { color: C(0.03, 0.031, 0.034), smooth: 0.1 },
  Glove: { color: C(0.03, 0.033, 0.04), smooth: 0.15 },
  WheelFace: { color: C(1, 1, 1), smooth: 0.5 },
  RainLight: { color: C(0.3, 0, 0), emissive: C(1, 0.02, 0.02), emissiveIntensity: 2.5 },
  TCam: { color: C(1, 0.85, 0), smooth: 0.5 },
  Screen: { color: C(0, 0.05, 0.08), smooth: 0.9, emissive: C(0, 0.6, 0.9), emissiveIntensity: 1 },
};

/** 建立所有材質；textures：名稱 → THREE.Texture（albedo 要先設 sRGB） */
export function createMaterials(textures, quality) {
  const T = (name) => textures[name] || null;
  const mats = {};
  for (const [name, d] of Object.entries(DEFS)) {
    const params = {
      name,
      color: d.color ? d.color.clone() : new THREE.Color(1, 1, 1),
      metalness: d.metal ?? 0,
      roughness: 1 - (d.smooth ?? 0.5),
    };
    if (d.tex) {
      const a = T(d.tex + '_albedo'), n = T(d.tex + '_normal'), o = T(d.tex + '_orm');
      const tiling = d.tiling ?? 1;
      const tile = (t) => {
        if (!t) return null;
        if (tiling !== 1) { t = t.clone(); t.repeat.set(tiling, tiling); t.needsUpdate = true; }
        return t;
      };
      if (a) params.map = tile(a);
      if (n && quality > 0) {
        params.normalMap = tile(n);
        const s = d.normalScale ?? 1;
        params.normalScale = new THREE.Vector2(s, -s);
      }
      if (o) {
        params.roughnessMap = tile(o);
        params.metalnessMap = tile(o);
        params.aoMap = tile(o);
        params.aoMapIntensity = 0.8;
        // 金屬度與粗糙度完全由貼圖決定（同 Unity 的 Metallic/Smoothness 貼圖）
        params.metalness = 1;
        params.roughness = d.roughScale ?? 1;
      }
    }
    if (d.env !== undefined) params.envMapIntensity = d.env;
    if (d.emissive) { params.emissive = d.emissive; params.emissiveIntensity = d.emissiveIntensity; }
    if (d.alphaTest) { params.alphaTest = d.alphaTest; params.transparent = false; }
    if (d.doubleSided) params.side = THREE.DoubleSide;
    let m;
    if (d.clearcoat) {
      m = new THREE.MeshPhysicalMaterial({ ...params, clearcoat: 0.3, clearcoatRoughness: 0.2, envMapIntensity: 0.8 });
    } else m = new THREE.MeshStandardMaterial(params);
    if (d.decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
    mats[name] = m;
  }
  return mats;
}

/** 把 GLB 場景裡的材質換成上面做好的材質（依名稱） */
export function assignMaterials(root, mats) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => mats[m.name.split('.')[0]] || m;
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    // aoMap 需要第二組 UV；沒有的話共用第一組
    if (o.geometry.attributes.uv && !o.geometry.attributes.uv1) o.geometry.setAttribute('uv1', o.geometry.attributes.uv);
  });
}

const FLAT = /^(Road|Kerb|Apron|Gravel|Grass|Terrain|Mountains|StartLine|GridBox)/;

/** 遠山：一片片深色的樹林夾著草地（離賽道 450 公尺以上，不需要貼圖細節） */
function mountainMaterial(mesh) {
  const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
  const forest = new THREE.Color(0.022, 0.04, 0.018), meadow = new THREE.Color(0.115, 0.15, 0.055), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    const a = Math.sin(v.x / 173 + 1.3 * Math.sin(v.z / 241)) + Math.sin(v.z / 137 + 1.7 * Math.sin(v.x / 209)) + 0.6 * Math.sin((v.x + v.z) / 67);
    const k = Math.min(1, Math.max(0, (a + 1.1 + v.y / 160 + (1 - n.getY(i)) * 3) / 0.9)); // 越高、越陡越多樹
    c.copy(meadow).lerp(forest, k * k * (3 - 2 * k)).toArray(col, i * 3);
  }
  mesh.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.MeshStandardMaterial({ name: 'Mountains', vertexColors: true, roughness: 1, metalness: 0 });
}

/** 設定賽道物件（陰影、樹林），回傳 { root, ground, props }（props：模板名稱 → 模板物件，已從場景移除） */
export function setupTrack(gltf, mats, track, quality) {
  const root = gltf.scene;
  assignMaterials(root, mats);
  const ground = [];
  let tree = null;
  const remove = [];
  const props = new Map(); // 設施模板（Prop_*）：不直接顯示，給 trackside.js 用 InstancedMesh 擺放
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const name = o.name || '';
    if (/^Marker_/.test(name)) remove.push(o);
    if (/^TreeTemplate/.test(name) && o.parent === root) { tree = o; return; }
    if (/^Prop_/.test(name) && o.parent === root) { props.set(name, o); return; }
    if (!o.isMesh) return;
    const top = topName(o);
    if (/^(TreeTemplate|Prop_)/.test(top)) return;
    o.receiveShadow = true;
    o.castShadow = !FLAT.test(top) && quality > 0;
    o.matrixAutoUpdate = false;
    if (FLAT.test(top)) ground.push({ mesh: o, name: top });
  });
  for (const o of remove) o.removeFromParent();
  for (const o of props.values()) o.removeFromParent();
  if (tree) {
    tree.removeFromParent(); // 樹林改由 real/plants.js 種
  }
  const far = root.getObjectByName('Mountains');
  if (far) far.material = mountainMaterial(far);
  // 起跑線與發車格線：11 個小網格合成一個
  const lines = root.children.filter((o) => o.isMesh && /^(StartLine|GridBox)/.test(o.name));
  if (lines.length > 1) {
    const m = new THREE.Mesh(mergeGeometries(lines.map((o) => o.geometry.clone().applyMatrix4(o.matrixWorld))), lines[0].material);
    m.name = 'GridLines'; m.receiveShadow = true;
    for (const o of lines) o.visible = false;
    root.add(m);
  }
  return { root, ground, props };
}

/** 相鄰（中心相距 250 公尺內）的看台依材質合成一組：發車直線旁的三座本來各要七次 draw call。
 * 要在種樹之後呼叫（種樹用每座看台各自的外框避開建築） */
export function mergeStands(root, quality) {
  const stands = root.children.filter((o) => /^Grandstand/.test(o.name)).map((o) => ({ o, c: new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()) }));
  while (stands.length) {
    const near = [stands.shift()];
    for (let i = 0; i < near.length; i++) {
      for (let k = stands.length - 1; k >= 0; k--) if (stands[k].c.distanceTo(near[i].c) < 250) near.push(...stands.splice(k, 1));
    }
    if (near.length < 2) continue;
    const byMat = new Map(), group = new THREE.Group();
    group.name = near[0].o.name;
    for (const { o } of near) {
      o.traverse((m) => { if (m.isMesh) byMat.set(m.material, [...(byMat.get(m.material) || []), m.geometry.clone().applyMatrix4(m.matrixWorld)]); });
      o.removeFromParent();
    }
    for (const [mat, geos] of byMat) {
      const m = new THREE.Mesh(mergeGeometries(geos), mat);
      m.receiveShadow = true; m.castShadow = quality > 0;
      m.matrixAutoUpdate = false;
      group.add(m);
    }
    root.add(group);
  }
}

/** 影子專用圖層：主攝影機看不到，只有太陽的陰影攝影機會畫 */
export const SHADOW_ONLY_LAYER = 1;

const solidDepth = {};
/**
 * 不用鏤空的物件，影子各自用固定的材質畫。three.js 預設全場共用一個陰影材質，
 * 「一般物件」和「大量複製的物件」交錯時會重新選 shader，比賽中還會不定時多編譯一次而卡頓。
 */
export function setSolidShadow(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.customDepthMaterial || [].concat(o.material).some((m) => m.alphaTest > 0 || m.alphaToCoverage || m.alphaMap)) return;
    const k = (o.isInstancedMesh ? 1 : 0) + (o.instanceColor ? 2 : 0);
    o.customDepthMaterial = solidDepth[k] || (solidDepth[k] = new THREE.MeshDepthMaterial());
  });
}

/**
 * 把賽道上會投影的靜態網格（看台、維修區、牆、計時塔…）合成一個只畫進陰影貼圖的網格。
 * 多材質網格在陰影那一輪每個材質都要一次 draw call；合起來只要一次。原本的網格改成不投影。
 * 透明或 alphaTest 的材質（影子要鏤空）不合併。呼叫前先把不顯示的網格設成 visible = false。
 */
export function buildShadowProxy(root) {
  const geos = [];
  root.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.castShadow || !shown(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.transparent || m.alphaTest > 0)) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', o.geometry.getAttribute('position').clone());
    const n = g.getAttribute('position').count;
    g.setIndex(o.geometry.index ? Array.from(o.geometry.index.array) : Array.from({ length: n }, (_, k) => k));
    g.applyMatrix4(o.matrixWorld);
    geos.push(g);
    o.castShadow = false;
  });
  if (!geos.length) return null;
  // 依位置分格：頂點共用、每格各有自己的三角形清單，陰影範圍外的格子就不用畫
  const all = mergeGeometries(geos), P = all.getAttribute('position'), I = all.index.array, cells = new Map(), CELL = 160;
  for (let i = 0; i < I.length; i += 3) {
    const k = Math.floor((P.getX(I[i]) + P.getX(I[i + 1]) + P.getX(I[i + 2])) / 3 / CELL) + ',' + Math.floor((P.getZ(I[i]) + P.getZ(I[i + 1]) + P.getZ(I[i + 2])) / 3 / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(I[i], I[i + 1], I[i + 2]);
  }
  const proxy = new THREE.Group(), mat = new THREE.MeshBasicMaterial(), v = new THREE.Vector3();
  proxy.name = 'ShadowProxy';
  for (const idx of cells.values()) {
    const g = new THREE.BufferGeometry(), box = new THREE.Box3();
    g.setAttribute('position', P); g.setIndex(idx);
    for (const i of idx) box.expandByPoint(v.fromBufferAttribute(P, i));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = false; m.matrixAutoUpdate = false; m.layers.set(SHADOW_ONLY_LAYER);
    proxy.add(m);
  }
  return proxy;
}

function topName(o) {
  let n = o;
  while (n.parent && n.parent.parent) n = n.parent; // gltf.scene 的直接子物件
  return n.name || o.name;
}
