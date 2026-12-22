// 賽道資料測試：兩條賽道的幾何、起跑格、觀眾、設施，以及第一條賽道不能變。
//   node racing/web/test/track-test.mjs
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { gltfInfo } from './gltf-info.mjs';
import { loadTrack } from './util.mjs';
import { vehicleSpec } from '../js/physics/spec.js';

let fails = 0;
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const file = (p) => fileURLToPath(new URL('../assets/' + p, import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);

const FILES = {
  apex: ['track.json', 'models/track.gltf.json'],
  spielberg: ['track_spielberg.json', 'models/track_spielberg.gltf.json'],
};

for (const [id, [data, model]] of Object.entries(FILES)) {
  console.log(id);
  const j = JSON.parse(readFileSync(file(data)));
  const n = j.points.length / 3;
  const P = Array.from({ length: n }, (_, i) => j.points.slice(i * 3, i * 3 + 3));
  const L = Array.from({ length: n }, (_, i) => j.left.slice(i * 2, i * 2 + 2));
  const w = (i) => ((i % n) + n) % n;
  const gaps = P.map((p, i) => Math.hypot(p[0] - P[w(i + 1)][0], p[1] - P[w(i + 1)][1]));
  check(Math.min(...gaps) > 1.9 && Math.max(...gaps) < 2.1, '中心線首尾相接、間距平均');

  // 沿 2 公尺取樣的每個點找最近的中心線
  const nearest = (x, y) => {
    let b = 0, d = Infinity;
    for (let i = 0; i < n; i++) { const q = (P[i][0] - x) ** 2 + (P[i][1] - y) ** 2; if (q < d) { d = q; b = i; } }
    return [b, Math.sqrt(d)];
  };
  const sideOf = (i, x, y) => Math.sign((x - P[i][0]) * L[i][0] + (y - P[i][1]) * L[i][1]);
  const wallAt = (i, side) => (side > 0 ? j.wallLeft[i] : j.wallRight[i]);

  // 護牆：任何一點離「任何路段」都不能比那一段自己的護牆近（反折或蓋到別段路時就會）
  let worst = Infinity, at = 0;
  for (let i = 0; i < n; i++) for (const side of [1, -1]) {
    const d = wallAt(i, side), x = P[i][0] + L[i][0] * d * side, y = P[i][1] + L[i][1] * d * side;
    const [k, dist] = nearest(x, y), slack = dist - wallAt(k, sideOf(k, x, y));
    if (slack < worst) { worst = slack; at = i; }
  }
  check(worst > -2.5, `護牆沒有反折或蓋到別的路段（最多侵入 ${(-worst).toFixed(1)} 公尺，在第 ${at * 2} 公尺）`);
  const heading = P.map((_, i) => Math.atan2(P[w(i + 1)][1] - P[w(i - 1)][1], P[w(i + 1)][0] - P[w(i - 1)][0]));
  const turn = (i) => { const d = heading[w(i + 3)] - heading[w(i - 3)]; return Math.atan2(Math.sin(d), Math.cos(d)) / 12; };
  check(P.every((_, i) => { const k = turn(i); return Math.abs(k) < 1e-4 || wallAt(i, Math.sign(k)) < 1 / Math.abs(k) - 1; }), '彎道內側的護牆在轉彎圓心以內');

  // 起跑格
  let ok = j.grid.length === 40;
  for (let g = 0; g < 10; g++) {
    const [x, y, z, h] = j.grid.slice(g * 4, g * 4 + 4);
    const [k, d] = nearest(x, y);
    const dh = h * Math.PI / 180 - heading[k];
    ok &&= d < j.roadHalfWidth - 2 && Math.cos(dh) > 0.999 && Math.abs(z - P[k][2]) < 0.6 && w(j.startIndex - k) * 2 < 100;
  }
  check(ok, '10 個發車格都在路面上、朝前進方向、在起跑線後方');

  // 觀眾與工作人員都在護牆外
  let inside = 0;
  for (let i = 0; i < j.people.length; i += 6) {
    const [x, y] = [j.people[i], j.people[i + 1]], [k, d] = nearest(x, y);
    if (d < wallAt(k, sideOf(k, x, y))) inside++;
  }
  check(j.people.length > 0 && inside === 0, `${j.people.length / 6} 個觀眾與工作人員都在護牆外（在裡面的有 ${inside} 人）`);

  const g = gltfInfo(file(model)), names = [...g.nodes.keys()];
  check(['Road', 'Kerb_L', 'Wall_L', 'Terrain', 'PitComplex', 'TimingTower', 'Arch', 'Gantry', 'Prop_Billboard', 'Prop_MarshalPost', 'Prop_TyreStack',
    'Prop_TecPro', 'Prop_FencePanel', 'Prop_CameraTower', 'Prop_DistanceBoard', 'Prop_LightPanel', 'Prop_SausageKerb']
    .every((p) => names.some((x) => x === p || x.startsWith(p + '.') || x.startsWith(p + '_'))), '模型的物件齊全');

  if (id === 'apex') {
    check(sha(readFileSync(file(data))) === 'fb8739a77257f237', '第一條賽道的資料檔沒有變');
    check(sha(readFileSync(file(model))) === '619c1fde4fc5b106', '第一條賽道的模型檔沒有變');
  } else {
    const z = P.map((p) => p[2]);
    check(n * j.step > 4270 && n * j.step < 4350, `一圈 ${n * j.step} 公尺`);
    check(j.roadHalfWidth === 7, '路寬 14 公尺');
    check(j.cornerNames.length === 10 && j.cornerIndices.every((v, i, a) => !i || v > a[i - 1]), '10 個彎，照順序');
    check(j.drsZones.length === 6, '三段 DRS');
    check(j.sectors.length === 3 && j.sectors[0] === j.startIndex, '三個計時段');
    check(j.line === 'mincurv', '使用外－內－外的賽車線');
    check(Math.max(...z) - Math.min(...z) > 60, `高低差 ${(Math.max(...z) - Math.min(...z)).toFixed(0)} 公尺`);
    check([0, 1, 2, 3, 4, 5].every((k) => names.some((x) => x.startsWith(`Grandstand_${k}`))), '六座看台');
    const mb = (statSync(file(data)).size + statSync(file(model)).size) / 1e6;
    check(mb <= 4, `兩個檔案合計 ${mb.toFixed(2)} MB ≤ 4 MB`);
  }
}
// ---- 選單的賽道目錄
console.log('賽道目錄');
{
  const { TRACKS, trackFor } = await import('../js/tracks.js');
  check(TRACKS.map((t) => t.id).join() === 'apex,spielberg', '兩條賽道，第一條是預設');
  for (const t of TRACKS) {
    check('assets/' + FILES[t.id][0] === t.data && 'assets/' + FILES[t.id][1] === t.model, `${t.name} 的檔案路徑`);
    const { center: C, count, step, cornerNames } = loadTrack(t.id), span = (k) => Math.max(...C.map((p) => p[k])) - Math.min(...C.map((p) => p[k]));
    const n = [...t.outline.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]), sp = (k) => Math.max(...n.map((p) => p[k])) - Math.min(...n.map((p) => p[k]));
    check(Math.abs(sp(0) / sp(1) / (span('x') / span('z')) - 1) < 0.02 && t.outline.length < 1500, `${t.name} 的輪廓和賽道一致`);
    check(t.info === `${(count * step / 1000).toFixed(2)} 公里，${cornerNames.length} 個彎，高低差 ${Math.round(span('y'))} 公尺`, `${t.name}：${t.info}`);
  }
  check(!/red bull|grand prix|ring|f1|circuit/i.test(TRACKS.map((t) => t.name + t.info).join()), '名稱只有地名');
  check(trackFor({}, '').id === 'apex' && trackFor({ track: 'x' }, '#y').id === 'apex', '沒選過或不認得時用第一條');
  check(trackFor({ track: 'spielberg' }, '').id === 'spielberg', '記得上次選的賽道');
  check(trackFor({ track: 'apex' }, '#spielberg').id === 'spielberg', '存不了設定時改看網址的 #');
}

// ---- 賽車線
console.log('賽車線');
{
  const a = loadTrack('apex');
  a.computeRacingLine(vehicleSpec());
  check(sha(Array.from(a.lineOffset, (x) => x.toFixed(3)).join()) === 'a941b69a24510c2d', '第一條賽道的賽車線沒有變');
  const t = loadTrack('spielberg');
  t.computeRacingLine(vehicleSpec());
  check(t.lineOffset.every((o) => Math.abs(o) <= 5.3 + 1e-3), '賽車線不會壓到路緣石外');
  const min = (name, r = 25) => { const c = t.cornerIndices[t.cornerNames.indexOf(name)]; let m = c; for (let i = c - r; i <= c + r; i++) if (t.lineSpeed[t.wrap(i)] < t.lineSpeed[t.wrap(m)]) m = i; return t.wrap(m); };
  const slow = t.lineSpeed[min('T3')] * 3.6;
  check(slow >= 55, `T3 髮夾彎最低 ${slow.toFixed(0)} km/h ≥ 55`);
  for (const c of ['T1', 'T3', 'T4', 'T9', 'T10']) {
    const i = min(c), first = t.cornerIndices[t.cornerNames.indexOf(c)];
    // 右彎：彎心在右（負），入彎前 60 公尺附近要在左（正）
    const apex = Math.min(...Array.from({ length: 31 }, (_, k) => t.lineOffset[t.wrap(first - 15 + k)]));
    const entry = Math.max(...Array.from({ length: 31 }, (_, k) => t.lineOffset[t.wrap(first - 45 + k)]));
    check(apex < -1.5 && entry > 1.5, `${c} 外進內切（入彎 ${entry.toFixed(1)}、彎心 ${apex.toFixed(1)}、最低 ${(t.lineSpeed[i] * 3.6).toFixed(0)} km/h）`);
  }
}
console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
