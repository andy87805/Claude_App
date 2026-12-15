// 卡通材質與描邊
import * as THREE from 'three';
import { positionLocal, normalLocal, float } from 'three/tsl';

// 3 階色階陰影（共用一張貼圖）
const gradient = (() => {
  const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

const toonCache = new Map();
export function toonMaterial(color, opts = {}) {
  const key = typeof color === 'string' && !opts.map ? color : null;
  if (key && toonCache.has(key)) return toonCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradient, ...opts });
  if (key) toonCache.set(key, m);
  return m;
}

// 反向外殼描邊：沿法線往外推，只畫背面
const outlineCache = new Map();
function outlineMaterial(thickness) {
  if (outlineCache.has(thickness)) return outlineCache.get(thickness);
  const m = new THREE.MeshBasicNodeMaterial({ color: '#1a1a1a', side: THREE.BackSide });
  m.positionNode = positionLocal.add(normalLocal.mul(float(thickness)));
  outlineCache.set(thickness, m);
  return m;
}

export function addOutline(mesh, thickness = 0.02) {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  o.name = 'outline';
  o.castShadow = false;
  mesh.add(o);
  return o;
}
