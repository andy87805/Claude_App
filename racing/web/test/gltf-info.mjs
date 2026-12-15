// 讀 .gltf.json（不解 Draco，只看節點與 accessor 的計數）：給資源檢查測試用
import { readFileSync } from 'node:fs';

/** 回傳 { nodes: Map<名稱, {translation, mesh}>, meshTris: Map<網格名稱, 三角形數>, meshPrims: Map<網格名稱, primitive 數>, materials } */
export function gltfInfo(path) {
  const d = JSON.parse(readFileSync(path, 'utf8'));
  const nodes = new Map();
  for (const n of d.nodes || []) nodes.set(n.name, { translation: n.translation || [0, 0, 0], mesh: n.mesh });
  const meshTris = new Map(), meshPrims = new Map();
  for (const m of d.meshes || []) {
    let t = 0;
    for (const p of m.primitives) t += p.indices !== undefined ? d.accessors[p.indices].count / 3 : d.accessors[p.attributes.POSITION].count / 3;
    meshTris.set(m.name, t);
    meshPrims.set(m.name, m.primitives.length);
  }
  return { nodes, meshTris, meshPrims, materials: (d.materials || []).map((m) => m.name), meshes: d.meshes || [] };
}

/** 某個節點的網格三角形數 */
export function nodeTris(info, name) {
  const n = info.nodes.get(name);
  if (!n || n.mesh === undefined) return 0;
  return info.meshTris.get(info.meshes[n.mesh].name);
}
