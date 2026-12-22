// 寫實畫面模組的純邏輯測試。執行：node racing/web/test/real-test.mjs
import { readFileSync } from 'node:fs';
import { Track } from '../js/track.js';
import { planBankCrowd, planBanks, bankHeight, BANK_DEPTH } from '../js/trackplan.js';
import { AdaptiveScale, SCALES } from '../js/adaptive.js';

let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ---------------------------------------------------------------- 太陽：烘焙好的植物、建築裡的人影，都要和遊戲同一顆太陽
const num = (src, re) => { const m = src.match(re); return m ? +m[1] : NaN; };
const sun = read('../js/real/sun.js'), plants = read('../../tools/real/bake_plants.py'), blds = read('../../blender/buildings.py');
const az = num(sun, /SUN_AZ\s*=\s*([\d.]+)/), el = num(sun, /SUN_EL\s*=\s*([\d.]+)/);
check(az > 0 && el > 0, `遊戲的太陽：方位 ${az}°、仰角 ${el}°`);
const first = plants.match(/SUN_AZ\s*,\s*SUN_EL\s*=\s*([\d.]+)\s*,\s*([\d.]+)/);
const pAz = first ? +first[1] : num(plants, /SUN_AZ\s*=\s*(?:math\.radians\()?([\d.]+)/), pEl = first ? +first[2] : num(plants, /SUN_EL\s*=\s*(?:math\.radians\()?([\d.]+)/);
check(pAz === az && pEl === el, `植物貼片的太陽一致（${pAz}°、${pEl}°）`);
const b = blds.match(/SUN = \(math\.cos\(math\.radians\(([\d.]+)\)\) \* math\.sin\(math\.radians\(([\d.]+)\)\)/);
check(b && +b[1] === el && +b[2] === az, '看台觀眾的日照計算用同一顆太陽');

// ---------------------------------------------------------------- 觀眾資料
const track = new Track(JSON.parse(read('../assets/track.json')));
const P = track.people, m = P.length / 6;
check(Number.isInteger(m) && m > 4000 && m < 8000, `看台與維修區共 ${m} 人`);
let badKind = 0, badLit = 0, onRoad = 0, lit = 0;
for (let i = 0; i < P.length; i += 6) {
  if (!Number.isInteger(P[i + 4]) || P[i + 4] < 0 || P[i + 4] > 24) badKind++;
  if (P[i + 5] !== 0 && P[i + 5] !== 1) badLit++;
  lit += P[i + 5];
  if (i % 60) continue;
  let best = Infinity, bi = 0;
  track.center.forEach((c, k) => { const d = (c.x - P[i]) ** 2 + (c.z + P[i + 1]) ** 2; if (d < best) { best = d; bi = k; } });
  const c = track.center[bi], L = track.left[bi], off = (P[i] - c.x) * L.x + (-P[i + 1] - c.z) * L.z;
  if (Math.abs(off) < (off > 0 ? track.wallLeft : track.wallRight)[bi]) onRoad++;
}
check(!badKind && !badLit, '每個人的種類與日照旗標都有效');
check(lit > m * 0.1 && lit < m * 0.95, `有人在陽光下、有人在屋頂陰影裡（${lit} 人曬到）`);
check(!onRoad, `沒有人站在護牆內側（${onRoad} 個）`);

const bank = planBankCrowd(track, 1);
check(bank.length > 500 && bank.length < 9000, `彎道站票觀眾 ${bank.length} 人`);
check(bank.every(([i, s, d]) => i >= 0 && i < track.count && Math.abs(s) === 1 && d >= 1.5), '站票觀眾都在圍網後面');
check(bankHeight(0, 8.9) > 2.5 && bankHeight(0, 1) === 0 && bankHeight(0, BANK_DEPTH) === 0 && bankHeight(1, 8) === 0, '土坡中間高、四周收到地面');
let clash = 0;
for (const { mid, half, side } of planBanks(track)) for (let i = -half; i <= half; i++) for (const d of [3, 9, BANK_DEPTH]) {
  const w = track.wrap(mid + i), wall = (side > 0 ? track.wallLeft : track.wallRight)[w], c = track.center[w], L = track.left[w];
  const x = c.x + L.x * (wall + d) * side, z = c.z + L.z * (wall + d) * side;
  if (track.center.some((o, k) => Math.hypot(o.x - x, o.z - z) < Math.min(track.wallLeft[k], track.wallRight[k]))) clash++;
}
check(!clash, `土坡沒有壓到賽道的其他路段（${clash} 點）`);
check(JSON.stringify(planBankCrowd(track, 1)) === JSON.stringify(bank), '每次載入的位置都一樣');
check(planBankCrowd(track, 0.4).length < bank.length * 0.5, '低畫質人數較少');

// ---------------------------------------------------------------- 自動解析度
const run = (a, ms, sec) => { for (let t = 0; t < sec * 1000; t += ms) a.frame(ms); return a.scale; };
let a = new AdaptiveScale();
check(run(a, 16.7, 60) === 1, '60 fps 時維持完整解析度');
a = new AdaptiveScale();
check(run(a, 28, 4) < 1, '35 fps 撐幾秒就降解析度');
check(run(a, 28, 60) === SCALES[SCALES.length - 1] && a.floor, '一直太慢會停在最低一級並回報');
check(run(a, 16.7, 30) > SCALES[SCALES.length - 1], '變順之後會慢慢升回來');
a = new AdaptiveScale();
for (let k = 0; k < 20; k++) { run(a, 16.7, 2); a.frame(120); a.frame(3000); }
check(a.scale === 1, '偶發的單格卡頓、切換分頁不影響解析度');
a = new AdaptiveScale(); // 只有降一級才跑得動的電腦：不能每隔幾秒就來回跳
let changes = 0, last = 1;
for (let t = 0; t < 300000;) { const ms = a.scale > SCALES[1] ? 24 : 16.7; a.frame(ms); t += ms; if (a.scale !== last) { changes++; last = a.scale; } }
check(changes <= 11, `臨界的電腦 5 分鐘內只切換 ${changes} 次`);

console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
