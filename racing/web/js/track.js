// 賽道資料：中心線、護牆、DRS 區、起跑格、賽車線與目標速度（Unity 版 TrackData.cs 的移植）。
// track.json 是 Blender 座標（Z 朝上），轉成 Three.js 座標：(x, y, z) → (x, z, -y)。
import { V3, clamp } from './math.js';

/** p 在 a→b 這一段上的位置（0 = a、1 = b） */
function along(p, a, b) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  return ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / (x * x + y * y + z * z);
}
const toWorld = (x, y, z) => new V3(x, z, -y);

export class Track {
  constructor(j) {
    this.name = j.name;
    this.lineMode = j.line || 'legacy'; // 賽車線的算法，見 computeRacingLine
    this.count = j.points.length / 3;
    this.length = j.length;
    this.step = this.length / this.count;
    this.halfWidth = j.roadHalfWidth;
    this.center = [];
    this.left = [];
    for (let i = 0; i < this.count; i++) {
      this.center.push(toWorld(j.points[i * 3], j.points[i * 3 + 1], j.points[i * 3 + 2]));
      this.left.push(toWorld(j.left[i * 2], j.left[i * 2 + 1], 0).norm());
    }
    this.bank = j.bank;
    this.wallLeft = j.wallLeft;
    this.wallRight = j.wallRight;
    this.barrierLeft = j.barrierLeft || j.wallLeft;
    this.barrierRight = j.barrierRight || j.wallRight;
    this.kerb = j.kerb;
    this.startIndex = j.startIndex;
    this.sectors = j.sectors;
    this.drsZones = [];
    for (let i = 0; i < j.drsZones.length; i += 2) this.drsZones.push([j.drsZones[i], j.drsZones[i + 1]]);
    this.grid = [];
    for (let i = 0; i < j.grid.length; i += 4) {
      const h = (j.grid[i + 3] * Math.PI) / 180;
      this.grid.push({
        pos: toWorld(j.grid[i], j.grid[i + 1], j.grid[i + 2]),
        fwd: toWorld(Math.cos(h), Math.sin(h), 0).norm(),
      });
    }
    const L = j.startLights, F = j.startLightsForward;
    this.startLights = toWorld(L[0], L[1], L[2]);
    this.startLightsForward = toWorld(F[0], F[1], F[2]).norm();
    this.tvCameras = [];
    for (let i = 0; i < j.tvCameras.length; i += 3)
      this.tvCameras.push(toWorld(j.tvCameras[i], j.tvCameras[i + 1], j.tvCameras[i + 2]));
    this.trees = [];
    for (let i = 0; i < j.trees.length; i += 5) {
      this.trees.push({ pos: toWorld(j.trees[i], j.trees[i + 1], j.trees[i + 2]), scale: j.trees[i + 3], yaw: j.trees[i + 4] });
    }
    this.treeCover = j.treeCover ?? 1; // 賽道旁樹林的覆蓋比例（1 = 整圈都是樹林；越小越開闊，露出草坡）
    this.people = j.people || []; // 觀眾與工作人員（Blender 座標，每 6 個數字一人，見 blender/buildings.py）；real/people.js 使用
    this.cornerNames = j.cornerNames || [];
    this.cornerIndices = j.cornerIndices || [];
  }

  wrap(i) { const n = this.count; return ((i % n) + n) % n; }

  distanceFromStart(index, frac) { return (this.wrap(index - this.startIndex) + frac) * this.step; }

  /**
   * 投影到中心線。hint = { v: 上次索引（-1 = 全域搜尋）}。
   * 回傳 { index, frac, lateral }（lateral 往左為正）；每步都呼叫的地方傳 out 進來重複使用
   */
  project(pos, hint, out = { index: 0, frac: 0, lateral: 0 }) {
    const C = this.center, n = this.count, px = pos.x, py = pos.y, pz = pos.z;
    let best = 0, bestD = Infinity;
    if (hint.v < 0) {
      for (let i = 0; i < this.count; i++) {
        const dx = C[i].x - pos.x, dy = C[i].y - pos.y, dz = C[i].z - pos.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    } else {
      for (let k = -40, i = this.wrap(hint.v - 40); k <= 60; k++, i = i + 1 === n ? 0 : i + 1) {
        const c = C[i], dx = c.x - px, dy = c.y - py, dz = c.z - pz;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (bestD > 60 * 60) { hint.v = -1; return this.project(pos, hint, out); }
    }
    hint.v = best;
    let a = C[best], b = C[this.wrap(best + 1)];
    let frac = clamp(along(pos, a, b), 0, 1);
    if (frac <= 0) {
      const pi = this.wrap(best - 1);
      const pf = along(pos, C[pi], a);
      if (pf < 1) { best = pi; frac = clamp(pf, 0, 1); hint.v = best; }
    }
    const c = C[best], e = C[this.wrap(best + 1)], l = this.left[best];
    out.index = best; out.frac = frac;
    out.lateral = (px - (c.x + (e.x - c.x) * frac)) * l.x + (py - (c.y + (e.y - c.y) * frac)) * l.y + (pz - (c.z + (e.z - c.z) * frac)) * l.z;
    return out;
  }

  tangent(i) { return this.center[this.wrap(i + 1)].sub(this.center[this.wrap(i - 1)]).norm(); }

  inDrsZone(i) {
    for (const [a, b] of this.drsZones) if (a <= b ? i >= a && i <= b : i >= a || i <= b) return true;
    return false;
  }

  // ------------------------------------------------------------ 賽車線
  /**
   * 迭代算出賽車線，再算出目標速度。
   * legacy：「彈性帶」（最短路徑），第一條賽道用；全程貼著彎內側，遇到髮夾彎會太慢。
   * mincurv：最小彎度（外進、內切、外出），每一點取「讓前後 k 點的彎曲最小」的位置。
   */
  computeRacingLine(spec, margin = 1.7) {
    if (this.lineMode === 'mincurv') this.lineOffset = this.minCurvatureLine(margin);
    else this.lineOffset = this.elasticLine(margin);
    this.line = this.center.map((c, i) => c.addS(this.left[i], this.lineOffset[i]));
    this.lineSpeed = this.computeSpeedProfile(spec, 1);
  }

  minCurvatureLine(margin) {
    const n = this.count, C = this.center, Lf = this.left;
    const off = new Float32Array(n), max = this.halfWidth - margin;
    const X = Float64Array.from(C, (c) => c.x), Z = Float64Array.from(C, (c) => c.z);
    for (const [k, iters] of [[24, 400], [16, 300], [10, 300], [6, 300], [3, 200]]) {
      for (let it = 0; it < iters; it++) for (let i = 0; i < n; i++) {
        const a = this.wrap(i - k), b = this.wrap(i + k), aa = this.wrap(i - 2 * k), bb = this.wrap(i + 2 * k);
        const tx = (4 * (X[a] + X[b]) - X[aa] - X[bb]) / 6 - C[i].x, tz = (4 * (Z[a] + Z[b]) - Z[aa] - Z[bb]) / 6 - C[i].z;
        off[i] = clamp(tx * Lf[i].x + tz * Lf[i].z, -max, max);
        X[i] = C[i].x + Lf[i].x * off[i]; Z[i] = C[i].z + Lf[i].z * off[i];
      }
    }
    return off;
  }

  elasticLine(margin) {
    const n = this.count, C = this.center, Lf = this.left;
    const off = new Float32Array(n);
    const max = this.halfWidth - margin;
    for (const k of [24, 16, 10, 6, 3]) {
      for (let iter = 0; iter < 120; iter++) {
        for (let i = 0; i < n; i++) {
          const ip = this.wrap(i - k), inx = this.wrap(i + k);
          const ppx = C[ip].x + Lf[ip].x * off[ip], ppz = C[ip].z + Lf[ip].z * off[ip], ppy = C[ip].y;
          const pnx = C[inx].x + Lf[inx].x * off[inx], pnz = C[inx].z + Lf[inx].z * off[inx], pny = C[inx].y;
          const mx = (ppx + pnx) / 2 - C[i].x, my = (ppy + pny) / 2 - C[i].y, mz = (ppz + pnz) / 2 - C[i].z;
          const target = mx * Lf[i].x + my * Lf[i].y + mz * Lf[i].z;
          off[i] = clamp(off[i] + (target - off[i]) * 0.5, -max, max);
        }
      }
    }
    return off;
  }

  computeSpeedProfile(spec, gripScale) {
    const n = this.count, line = this.line;
    const v = new Float32Array(n);
    const m = spec.mass, g = 9.81, rho = spec.airDensity;
    const mu = 1.55 * gripScale;
    const vMax = 97;
    const curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = line[this.wrap(i - 4)], b = line[i], c = line[this.wrap(i + 4)];
      const ax = a.x, az = a.z, bx = b.x, bz = b.z, cx = c.x, cz = c.z;
      const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
      const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
      curv[i] = (4 * area) / Math.max(ab * bc * ca, 1e-3);
      const denom = m * curv[i] - mu * 0.5 * rho * spec.liftCoefArea;
      v[i] = denom <= 0 ? vMax : Math.min(vMax, Math.sqrt((mu * m * g) / denom));
    }
    const ds = this.step;
    const power = 680000 * spec.drivetrainEfficiency;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < n; k++) {
        const i = this.wrap(k + this.startIndex), nx = this.wrap(i + 1);
        const sp = Math.max(v[i], 5);
        const down = 0.5 * rho * spec.liftCoefArea * sp * sp;
        const latMax = mu * (m * g + down);
        const lat = m * sp * sp * curv[i];
        const avail = Math.sqrt(Math.max(0, 1 - (lat / latMax) ** 2));
        const drag = 0.5 * rho * spec.dragCoefArea * sp * sp;
        const acc = (Math.min(power / sp, latMax * avail) - drag) / m;
        const vn = Math.sqrt(Math.max(0, sp * sp + 2 * acc * ds));
        if (vn < v[nx]) v[nx] = vn;
      }
      for (let k = 0; k < n; k++) {
        const i = this.wrap(this.startIndex - k), pv = this.wrap(i - 1);
        const sp = v[i];
        const down = 0.5 * rho * spec.liftCoefArea * sp * sp;
        const latMax = mu * (m * g + down);
        const lat = m * sp * sp * curv[i];
        const avail = Math.sqrt(Math.max(0.05, 1 - (lat / latMax) ** 2));
        const drag = 0.5 * rho * spec.dragCoefArea * sp * sp;
        const dec = (latMax * avail * 0.92 + drag) / m;
        const vp = Math.sqrt(sp * sp + 2 * dec * ds);
        if (vp < v[pv]) v[pv] = vp;
      }
    }
    return v;
  }
}

/** 中心線上 i 到 i+n 兩點的連線，是不是一路都留在兩側護牆之間 */
export function clearView(track, i, n) {
  const a = track.center[track.wrap(i)], b = track.center[track.wrap(i + n)];
  for (let k = 1; k < n; k += 2) {
    const j = track.wrap(i + k), c = track.center[j], L = track.left[j], den = (b.x - a.x) * -L.z + (b.z - a.z) * L.x;
    if (Math.abs(den) < 1e-6) return false;
    const t = ((c.x - a.x) * -L.z + (c.z - a.z) * L.x) / den, d = (a.x + (b.x - a.x) * t - c.x) * L.x + (a.z + (b.z - a.z) * t - c.z) * L.z;
    if (t < 0 || t > 1 || d > track.wallLeft[j] - 1.2 || d < 1.2 - track.wallRight[j]) return false;
  }
  return true;
}
