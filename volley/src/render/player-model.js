// 載入 player.glb，合併成省繪圖指令的幾何；各角色共用幾何、各自有顏色與貼圖
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FLAT = ['Head', 'Arms', 'Legs', 'Collar', 'Kneepad', 'Socks', 'Shoe', 'Sole']; // 單色部位
export const HAIR_STYLES = ['pony', 'bob', 'twin', 'side', 'wolf', 'bun'];

let model = null;

/** @returns {Promise<PlayerModel>} 只載入一次 */
export function loadPlayerModel() {
  model ??= new GLTFLoader().loadAsync(new URL('../../assets/models/player.glb', import.meta.url).href).then(prepare);
  return model;
}

function prepare(gltf) {
  const byMat = {}, hair = {};
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const style = o.name.match(/^Hair_([a-z]+)/)?.[1] ?? o.parent.name.match(/^Hair_([a-z]+)/)?.[1];
    if (style) (hair[style] ??= {})[o.material.name] = o.geometry;
    else byMat[o.material.name] = o.geometry;
  });
  const skeleton = findSkeleton(gltf.scene);
  // 單色部位合併，記住每段的頂點範圍，之後依角色填色
  const merge = (list) => {
    const geo = mergeGeometries(list.map(([, g]) => g), false);
    let start = 0;
    const ranges = list.map(([name, g]) => { const r = { name, start, count: g.attributes.position.count }; start += r.count; return r; });
    return { geo, ranges };
  };
  const pick = (names) => names.filter((n) => byMat[n]).map((n) => [n, byMat[n]]);
  const styles = Object.fromEntries(Object.entries(hair).map(([name, h]) => {
    const tie = h.Tie ? [['Tie', h.Tie]] : [];
    return [name, {
      hair: h.Hair,
      flat: merge([...pick(FLAT), ...tie]),
      shadow: mergeGeometries([byMat.Shadow, h.Shadow]),
      shell: merge([...pick([...FLAT, 'Face', 'Jersey', 'Shorts']), ['Hair', h.Hair], ...tie]),
    }];
  }));
  return { scene: gltf.scene, clips: gltf.animations, skeleton, face: byMat.Face, jersey: byMat.Jersey, shorts: byMat.Shorts, styles };
}

function findSkeleton(root) {
  let s = null;
  root.traverse((o) => { if (o.isSkinnedMesh && !s) s = o.skeleton; });
  return s;
}

/** 複製一副骨架（骨頭各自獨立、共用反綁定矩陣） */
export function cloneSkeleton(src) {
  const map = new Map(src.bones.map((b) => [b, new THREE.Bone()]));
  let root = null;
  for (const [a, b] of map) {
    b.name = a.name;
    b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale);
    const p = map.get(a.parent);
    if (p) p.add(b); else root = b;
  }
  return { root, skeleton: new THREE.Skeleton([...map.values()], src.boneInverses), bones: Object.fromEntries([...map.values()].map((b) => [b.name, b])) };
}

/** 幾何共用、只多一份頂點顏色 */
export function toned(part, colors) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(part.geo.attributes)) g.setAttribute(k, a);
  g.setIndex(part.geo.index);
  const tone = new Uint8Array(part.geo.attributes.position.count * 4);
  const c = new THREE.Color();
  for (const r of part.ranges) {
    c.set(colors[r.name] ?? '#ff00ff');
    // 著色器直接拿線性值；8 位元存 sqrt 會比較準，但卡通平塗用線性已足夠
    const v = [c.r, c.g, c.b, 1].map((x) => Math.round(x * 255));
    for (let i = r.start; i < r.start + r.count; i++) tone.set(v, i * 4);
  }
  g.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
  return g;
}
