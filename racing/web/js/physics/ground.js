// 地面碰撞：把賽道路面的三角形放進 XZ 平面的格子，懸吊射線只檢查所在格子的三角形。
import { V3 } from '../math.js';

const CELL = 4;
const _n = new V3(), _o = new V3(), DOWN = new V3(0, -1, 0);

export class Ground {
  /** meshes：[{ positions: Float32Array(世界座標), index: Uint32Array|null, surface }] */
  constructor(meshes) {
    let count = 0;
    for (const m of meshes) count += (m.index ? m.index.length : m.positions.length / 3) / 3;
    const tris = new Float32Array(count * 9);
    const surf = new Uint16Array(count);
    this.surfaces = [];
    let t = 0;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const m of meshes) {
      let si = this.surfaces.indexOf(m.surface);
      if (si < 0) { si = this.surfaces.length; this.surfaces.push(m.surface); }
      const P = m.positions, I = m.index;
      const n = I ? I.length : P.length / 3;
      for (let k = 0; k < n; k += 3) {
        for (let c = 0; c < 3; c++) {
          const vi = I ? I[k + c] : k + c;
          const x = P[vi * 3], y = P[vi * 3 + 1], z = P[vi * 3 + 2];
          tris[t * 9 + c * 3] = x; tris[t * 9 + c * 3 + 1] = y; tris[t * 9 + c * 3 + 2] = z;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        surf[t] = si;
        t++;
      }
    }
    this.tris = tris;
    this.surf = surf;
    this.minX = minX - CELL; this.minZ = minZ - CELL;
    this.nx = Math.ceil((maxX - this.minX) / CELL) + 2;
    this.nz = Math.ceil((maxZ - this.minZ) / CELL) + 2;
    // 兩次掃描建立 CSR 結構：cellStart[c]..cellStart[c+1] 是格子 c 的三角形
    const cells = this.nx * this.nz;
    const counts = new Uint32Array(cells + 1);
    const each = (ti, fn) => {
      const o = ti * 9;
      const x0 = Math.min(tris[o], tris[o + 3], tris[o + 6]), x1 = Math.max(tris[o], tris[o + 3], tris[o + 6]);
      const z0 = Math.min(tris[o + 2], tris[o + 5], tris[o + 8]), z1 = Math.max(tris[o + 2], tris[o + 5], tris[o + 8]);
      const cx0 = Math.floor((x0 - this.minX) / CELL), cx1 = Math.floor((x1 - this.minX) / CELL);
      const cz0 = Math.floor((z0 - this.minZ) / CELL), cz1 = Math.floor((z1 - this.minZ) / CELL);
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) fn(cz * this.nx + cx);
    };
    for (let i = 0; i < count; i++) each(i, (c) => counts[c + 1]++);
    for (let c = 0; c < cells; c++) counts[c + 1] += counts[c];
    const fill = counts.slice();
    const list = new Uint32Array(counts[cells]);
    for (let i = 0; i < count; i++) each(i, (c) => { list[fill[c]++] = i; });
    this.cellStart = counts;
    this.cellList = list;
    this.triangleCount = count;
    this.hit = { dist: 0, point: new V3(), normal: new V3(), surface: null };
  }

  cellOf(x, z) {
    const cx = Math.floor((x - this.minX) / CELL), cz = Math.floor((z - this.minZ) / CELL);
    if (cx < 0 || cz < 0 || cx >= this.nx || cz >= this.nz) return -1;
    return cz * this.nx + cx;
  }

  /** 射線檢測，回傳最近的命中（共用同一個物件，呼叫端要立刻取用）或 null */
  raycast(o, d, maxDist) {
    let best = maxDist, bestTri = -1;
    const c0 = this.cellOf(o.x, o.z);
    const c1 = this.cellOf(o.x + d.x * maxDist, o.z + d.z * maxDist);
    const T = this.tris;
    for (let s = c0 === c1 ? 1 : 0; s < 2; s++) {
      const c = s ? c1 : c0;
      if (c < 0) continue;
      for (let k = this.cellStart[c]; k < this.cellStart[c + 1]; k++) {
        const ti = this.cellList[k], b = ti * 9;
        // Möller–Trumbore
        const e1x = T[b + 3] - T[b], e1y = T[b + 4] - T[b + 1], e1z = T[b + 5] - T[b + 2];
        const e2x = T[b + 6] - T[b], e2y = T[b + 7] - T[b + 1], e2z = T[b + 8] - T[b + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det;
        const tx = o.x - T[b], ty = o.y - T[b + 1], tz = o.z - T[b + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t >= 0 && t < best) { best = t; bestTri = ti; }
      }
    }
    if (bestTri < 0) return null;
    const h = this.hit, b = bestTri * 9;
    h.dist = best;
    h.point.set(o.x + d.x * best, o.y + d.y * best, o.z + d.z * best);
    const n = h.normal.set(T[b + 3] - T[b], T[b + 4] - T[b + 1], T[b + 5] - T[b + 2]);
    n.setCross(n, _n.set(T[b + 6] - T[b], T[b + 7] - T[b + 1], T[b + 8] - T[b + 2])).inorm();
    if (n.y < 0) n.imul(-1);
    h.surface = this.surfaces[this.surf[bestTri]];
    return h;
  }

  /** 正上方往下打的地面高度（沒有地面時回傳 null） */
  heightAt(x, y, z) {
    const h = this.raycast(_o.set(x, y + 3, z), DOWN, 8);
    return h ? h.point.y : null;
  }
}
