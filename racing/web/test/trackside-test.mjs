// 賽道設施擺放規則測試。執行：node racing/web/test/trackside-test.mjs
import { readFileSync } from 'node:fs';
import { Track } from '../js/track.js';
import { vehicleSpec } from '../js/physics/spec.js';
import { planProps } from '../js/trackplan.js';

let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };

const track = new Track(JSON.parse(readFileSync(new URL('../assets/track.json', import.meta.url))));
track.computeRacingLine(vehicleSpec());
const n = track.count, step = track.step, v = track.lineSpeed;
const wrap = (i) => track.wrap(Math.round(i));
const ahead = (a, b) => track.wrap(Math.round(b) - Math.round(a)) * step; // a 到 b 往前的距離

const plan1 = planProps(track, 1);
const plan0 = planProps(track, 0);
const total = (p) => Object.values(p).reduce((s, a) => s + a.length, 0);
for (const [k, a] of Object.entries(plan1)) console.log(`       ${k.padEnd(20)} ${a.length}`);

// 曲率（左彎為正）：由中心線方向的變化算出，和 planProps 無關
const heading = [];
for (let i = 0; i < n; i++) {
  const a = track.center[track.wrap(i - 1)], b = track.center[track.wrap(i + 1)];
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  heading.push([dx / l, dz / l]);
}
const curv = (i) => {
  i = wrap(i);
  const f0 = heading[track.wrap(i - 3)], f1 = heading[track.wrap(i + 3)], L = track.left[i];
  return ((f1[0] - f0[0]) * L.x + (f1[1] - f0[1]) * L.z) / (6 * step);
};

// ---------------------------------------------------------------- 看板：只在直線段
const boards = plan1.Prop_Billboard || [];
check(boards.length > 20, `看板數量 ${boards.length} > 20`);
const flat = (i) => { for (let d = -3; d <= 3; d++) if (Math.abs(v[wrap(i + d)] - v[wrap(i)]) / v[wrap(i)] >= 0.02) return false; return true; };
const badBoard = boards.filter((b) => !flat(b.i));
check(!badBoard.length, `看板都在 lineSpeed 變化 < 2% 的直線段（不符合 ${badBoard.length} 個）`);

// ---------------------------------------------------------------- 距離牌：每個降幅 > 25% 的煞車區之前，順序 300、200、100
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
  if ((v[j] - v[m]) / v[j] > 0.25) zones.push({ start: j, apex: m });
}
check(zones.length >= 4, `找到 ${zones.length} 個降幅 > 25% 的煞車區`);
const db = plan1.Prop_DistanceBoard || [];
const sortedApex = zones.map((z) => z.apex).sort((a, b) => a - b);
for (const z of zones) {
  const prevApex = sortedApex.filter((a) => a !== z.apex).reduce((best, a) => (ahead(a, z.start) < ahead(best, z.start) ? a : best), sortedApex[0] === z.apex ? sortedApex[1] : sortedApex[0]);
  if (ahead(prevApex, z.start) < 220) continue; // 前一個彎太近，放不下三塊
  const near = db.filter((b) => ahead(b.i, z.start) <= 260 && ahead(b.i, z.start) >= 0);
  const by = (k) => near.find((b) => b.variant === k);
  const b3 = by(2), b2 = by(1), b1 = by(0);
  const ok = b3 && b2 && b1 && ahead(b3.i, b2.i) > 0 && ahead(b2.i, b1.i) > 0 && ahead(b1.i, z.start) <= 20;
  check(!!ok, `煞車區 #${z.start}（${(v[z.start] * 3.6).toFixed(0)}→${(v[z.apex] * 3.6).toFixed(0)} km/h）之前依序有 300、200、100 m 牌`);
}

// ---------------------------------------------------------------- 崗亭間距 200–300 m
const posts = (plan1.Prop_MarshalPost || []).map((p) => p.i).sort((a, b) => a - b);
let gapOk = posts.length > 5;
for (let k = 0; k < posts.length; k++) {
  const g = ahead(posts[k], posts[(k + 1) % posts.length]);
  if (g < 200 || g > 300) gapOk = false;
}
check(gapOk, `崗亭 ${posts.length} 個，間距都在 200–300 m`);

// ---------------------------------------------------------------- 攝影機塔在彎道外側
const towers = plan1.Prop_CameraTower || [];
check(towers.length >= 5, `攝影機塔 ${towers.length} 座`);
const badTower = towers.filter((t) => Math.sign(curv(t.i)) !== -t.side);
check(!badTower.length, `攝影機塔都在彎道外側（不符合 ${badTower.length} 座）`);

// ---------------------------------------------------------------- 不在牆內
const wallAt = (i, side) => (side > 0 ? track.wallLeft : track.wallRight)[wrap(i)];
const barrierAt = (i, side) => (side > 0 ? track.barrierLeft : track.barrierRight)[wrap(i)];
for (const [name, list] of Object.entries(plan1)) {
  let bad = 0;
  for (const p of list) {
    const w = wallAt(p.i, p.side);
    if (name === 'Prop_SausageKerb') { if (p.offset < track.halfWidth + 1.2 || p.offset > w - 1) bad++; }
    else if (name === 'Prop_DistanceBoard') { if (p.offset < track.halfWidth + 2.7 || p.offset > Math.min(w, barrierAt(p.i, p.side)) - 1 + 1e-6) bad++; }
    else if (name === 'Prop_TecPro' || name === 'Prop_TyreStack') { if (p.offset - 0.5 < barrierAt(p.i, p.side) - 1e-6 || p.offset + 0.5 > w + 1e-6) bad++; }
    else if (p.offset <= w + 0.5) bad++;
  }
  const rule = name === 'Prop_SausageKerb' ? '在路緣石外、牆內 1 m 以上'
    : name === 'Prop_DistanceBoard' ? '立在緩衝區上（路緣石外 1.5 m 起、輪胎牆前 1 m 以上），車手看得到'
    : name === 'Prop_TecPro' || name === 'Prop_TyreStack' ? '在輪胎牆的位置（護欄線與混凝土牆之間）' : '在牆後 0.5 m 以外';
  check(bad === 0, `${name} ${rule}（不符合 ${bad} 個）`);
}

// ---------------------------------------------------------------- 低畫質
check(total(plan0) < total(plan1) * 0.6, `低畫質設施總數 ${total(plan0)} < 中畫質 ${total(plan1)} 的 60%`);
check(!(plan0.Prop_CameraTower || []).length, '低畫質沒有攝影機塔');
check(Object.values(plan1).every((a) => a.every((p) => Number.isFinite(p.i) && (p.side === 1 || p.side === -1) && Number.isFinite(p.yaw) && Number.isInteger(p.variant))),
  '每個項目都有 i、side、offset、yaw、variant');

console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
