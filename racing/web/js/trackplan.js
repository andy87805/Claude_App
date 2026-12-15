// 賽道設施的擺放規則（純資料，不碰 three.js，Node 測試可以直接載入）。
// 每個項目：i = 中心線索引（可為小數）、side = 1 左 / −1 右、offset = 離中心線的距離（公尺，正值）、
// yaw = 繞上方軸的角度（Three.js 座標，讓模板的「朝賽道」面對著賽道）、variant = 圖案編號、dz = 額外高度。
import { vehicleSpec } from './physics/spec.js';

/** 中心線曲率（左彎為正，1/公尺），前後各 3 點平滑 */
export function curvature(track) {
  const n = track.count, step = track.step;
  const head = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = track.center[track.wrap(i - 1)], b = track.center[track.wrap(i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    head[i * 2] = dx / l; head[i * 2 + 1] = dz / l;
  }
  const k = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = track.wrap(i - 3) * 2, q = track.wrap(i + 3) * 2, L = track.left[i];
    k[i] = ((head[q] - head[p]) * L.x + (head[q + 1] - head[p + 1]) * L.z) / (6 * step);
  }
  return k;
}

/** 煞車區：start = 開始減速的索引、apex = 最低速點；只收降幅 > 25% 的 */
export function brakingZones(track) {
  const n = track.count, v = track.lineSpeed, step = track.step;
  const ahead = (a, b) => track.wrap(b - a) * step;
  const mins = [];
  for (let i = 0; i < n; i++) {
    let isMin = true;
    for (let d = -25; d <= 25 && isMin; d++) if (v[track.wrap(i + d)] < v[i] - 1e-6) isMin = false;
    if (isMin && !mins.some((m) => ahead(m, i) < 60 || ahead(i, m) < 60)) mins.push(i);
  }
  const zones = [];
  for (const m of mins) {
    let j = m, guard = 0;
    while (v[track.wrap(j - 1)] < v[m] * 1.03 && guard++ < 100) j = track.wrap(j - 1); // 先跳過彎心的等速段（速度會微小振盪）
    while (v[track.wrap(j - 1)] > v[track.wrap(j)] + 0.01 && guard++ < 500) j = track.wrap(j - 1);
    if ((v[j] - v[m]) / v[j] > 0.25) zones.push({ start: j, apex: m, drop: (v[j] - v[m]) / v[j] });
  }
  return zones;
}

/** 模板的「朝賽道」方向（Blender +Y = Three.js −Z）轉到 −side × left */
function yawFor(track, i, side) {
  const L = track.left[track.wrap(Math.round(i))];
  return Math.atan2(side * L.x, side * L.z);
}

const BOARD = 3; // 看板 6 m = 3 個索引（每 2 m 一點）

/**
 * 依賽道資料決定每種設施的位置。quality 0 時數量大幅減少（沒有攝影機塔、圍網、輪胎牆模型）。
 * 回傳 { 模板名稱: [{ i, side, offset, yaw, variant, dz }] }
 */
export function planProps(track, quality) {
  if (!track.lineSpeed) track.computeRacingLine(vehicleSpec());
  const n = track.count, step = track.step, v = track.lineSpeed;
  const w = (i) => track.wrap(Math.round(i));
  const wall = (i, side) => (side > 0 ? track.wallLeft : track.wallRight)[w(i)];
  const barrier = (i, side) => (side > 0 ? track.barrierLeft : track.barrierRight)[w(i)];
  const k = curvature(track);
  const outside = (i) => (k[w(i)] > 0 ? -1 : 1);
  const out = {
    Prop_Billboard: [], Prop_MarshalPost: [], Prop_TyreStack: [], Prop_TecPro: [], Prop_FencePanel: [],
    Prop_CameraTower: [], Prop_DistanceBoard: [], Prop_LightPanel: [], Prop_SausageKerb: [],
  };
  const add = (name, i, side, offset, variant = 0, dz = 0) => {
    out[name].push({ i, side, offset, yaw: yawFor(track, i, side), variant, dz });
  };
  const flat = (i) => {
    for (let d = -5; d <= 5; d++) if (Math.abs(v[w(i + d)] - v[w(i)]) / v[w(i)] >= 0.02) return false;
    return true;
  };

  // 看板：直線段上 5 塊一組、組間隔 60 m，左右輪流（低畫質隔一組放一組）
  let group = 0;
  for (let i = 0; i < n; i += 5 * BOARD + 30) {
    const side = group % 2 === 0 ? 1 : -1;
    group++;
    if (quality === 0 && group % 2 === 0) continue;
    for (let b = 0; b < 5; b++) {
      const j = i + b * BOARD;
      if (j < n && flat(j)) add('Prop_Billboard', j, side, wall(j, side) + 1.0, (group * 5 + b) % 12, 1.0);
    }
  }

  // 崗亭：平均分布（約 245 m 一個），放在彎道外側；旁邊一塊燈號板
  const posts = Math.round(track.length / 250);
  for (let p = 0; p < posts; p++) {
    const i = Math.round((p * n) / posts + track.startIndex + 20) % n;
    const side = Math.abs(k[i]) > 1 / 400 ? outside(i) : 1;
    add('Prop_MarshalPost', i, side, wall(i, side) + 2.5, 0, -0.7);
    if (quality > 0 || p % 2 === 0) add('Prop_LightPanel', w(i + 3), side, wall(w(i + 3), side) + 0.8, 0, 1.0);
  }

  // 攝影機塔：每個彎道外側一座（低畫質不畫）
  if (quality > 0) {
    for (const c of track.cornerIndices) {
      const side = outside(c);
      add('Prop_CameraTower', c, side, wall(c, side) + 7.0, 0, -0.7);
    }
  }

  // 距離牌：煞車點前 200、100、0 m 放 300、200、100 m 牌（前一個彎太近就省略放不下的）
  const zones = brakingZones(track);
  const apexes = zones.map((z) => z.apex);
  for (const z of zones) {
    const side = outside(z.apex);
    const prev = apexes.filter((a) => a !== z.apex).reduce((best, a) => Math.min(best, track.wrap(z.start - a) * step), Infinity);
    for (let b = 0; b < 3; b++) {
      const back = (2 - b) * 100; // variant 2 = 300 m 牌，在煞車點前 200 m
      if (back + 20 > prev) continue;
      const i = w(z.start - back / step);
      // 立在緩衝區上：路緣石外 3 m，但離輪胎牆／混凝土牆至少 1 m
      const limit = Math.min(wall(i, side), barrier(i, side)) - 1;
      add('Prop_DistanceBoard', i, side, Math.min(track.halfWidth + 1.2 + 3.0, limit), 2 - b, 0);
    }
  }

  // 香腸路緣石：彎道出口外側的路緣石外，每 3 m 一段
  for (const z of zones) {
    const side = outside(z.apex);
    for (let d = 4; d <= 22; d += 1.5) {
      const i = z.apex + d;
      if (!track.kerb[w(i)]) continue;
      if (wall(i, side) - 1 < track.halfWidth + 1.5) continue;
      add('Prop_SausageKerb', i, side, track.halfWidth + 1.5);
    }
  }

  if (quality === 0) return out;

  // 圍網：沿兩側護牆後方，每 4 m 一片
  for (const side of [1, -1]) {
    for (let i = 0; i < n; i += 2) add('Prop_FencePanel', i, side, wall(i, side) + 0.65);
  }

  // 輪胎牆位置（碎石區後方、護欄線與混凝土牆之間）：慢彎用 TecPro 防撞塊，其餘用輪胎堆
  const cornerOf = (i) => track.cornerIndices.reduce((best, c, ci) => {
    const d = Math.min(track.wrap(c - i), track.wrap(i - c));
    return d < best.d ? { d, ci } : best;
  }, { d: Infinity, ci: 0 }).ci;
  for (const side of [1, -1]) {
    for (let s = 0; s < track.length; ) {
      const i = s / step;
      const zone = wall(i, side) - barrier(i, side) > 0.5;
      if (!zone) { s += 2; continue; }
      const tec = cornerOf(Math.round(i)) % 2 === 0;
      add(tec ? 'Prop_TecPro' : 'Prop_TyreStack', i, side, wall(i, side) - 0.5);
      s += tec ? 1.5 : 2.0;
    }
  }
  return out;
}
