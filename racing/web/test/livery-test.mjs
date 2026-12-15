// 塗裝系統測試：隊伍資料、圖集配置、三向投影權重。
// 執行：node racing/web/test/livery-test.mjs
import { TEAMS } from '../js/race.js';
import { buildDecalAtlas, liveryFor, projectionWeights, makeSidewallTexture } from '../js/livery.js';

let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const near = (a, b, eps = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < eps);

// 假的 canvas：只記錄尺寸，2D context 的方法全部是空函式
function fakeCanvas(w, h) {
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : () => {})),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { width: w, height: h, getContext: () => ctx };
}

// ---------------------------------------------------------------- 隊伍資料
check(TEAMS.length === 10, `共 10 隊（${TEAMS.length}）`);
const nums = TEAMS.map((t) => t.number);
check(new Set(nums).size === TEAMS.length && nums.every((n) => Number.isInteger(n) && n >= 2 && n <= 99), `車號 2–99 且互不重複：${nums.join(',')}`);
check(TEAMS.every((t) => /^[A-Z]{3}$/.test(t.code)), `代碼都是 3 個大寫字母：${TEAMS.map((t) => t.code).join(',')}`);
check(new Set(TEAMS.map((t) => t.code)).size === TEAMS.length, '代碼互不重複');
check(TEAMS.every((t) => Number.isInteger(t.pattern) && t.pattern >= 0 && t.pattern <= 4), '圖案編號 0–4');
check(TEAMS.every((t) => Array.isArray(t.third) && t.third.length === 3), '每隊有第三色');

// 真實 F1 相關名稱黑名單（車隊、車廠、贊助商、輪胎、賽事）
const BLACKLIST = ['ferrari', 'mercedes', 'red bull', 'redbull', 'mclaren', 'aston martin', 'alpine', 'williams', 'haas', 'sauber',
  'stake', 'racing bulls', 'visa', 'cash app', 'oracle', 'petronas', 'shell', 'aramco', 'pirelli', 'rolex', 'dhl', 'heineken',
  'crypto.com', 'moneygram', 'castrol', 'gulf', 'hilton', 'santander', 'mobil', 'honda', 'renault', 'audi', 'cadillac', 'ford',
  'lenovo', 'heuer', 'qatar', 'emirates', 'monster', 'bybit', 'puma', 'google', 'kick', 'bwt', 'aws', 'formula 1', 'f1', 'fia',
  'mastercard', 'ineos', 'tommy hilfiger', 'globant', 'mercado', 'msc', 'salesforce', 'tata', 'ups', 'oakley', 'kraken'];
const isBanned = (s) => {
  const low = s.toLowerCase();
  return BLACKLIST.find((b) => (b.length <= 4 ? new RegExp(`\\b${b.replace('.', '\\.')}\\b`).test(low) : low.includes(b)));
};
for (const t of TEAMS) {
  const hit = isBanned(t.sponsor) || isBanned(t.name);
  check(typeof t.sponsor === 'string' && t.sponsor.length > 0 && !hit, `${t.name} 贊助商「${t.sponsor}」是虛構名稱${hit ? `（命中 ${hit}）` : ''}`);
}

// ---------------------------------------------------------------- 塗裝顏色
for (const t of TEAMS) {
  const l = liveryFor(t);
  check(near(l.colors[0], t.primary, 1e-12) && near(l.colors[1], t.accent, 1e-12) && near(l.colors[2], t.third, 1e-12) && l.pattern === t.pattern,
    `${t.name}：塗裝主色 = 隊伍主色，圖案 ${l.pattern}`);
}

// ---------------------------------------------------------------- 圖集
const atlas = buildDecalAtlas(TEAMS, fakeCanvas);
const rects = [];
for (const kind of ['sponsor', 'number', 'code']) {
  for (let i = 0; i < TEAMS.length; i++) {
    const r = atlas.rects[kind][i];
    check(!!r, `圖集有 ${kind}[${i}]`);
    if (r) rects.push([`${kind}[${i}]`, r]);
  }
}
check(!!atlas.rects.tyre, '圖集有胎壁字樣區');
if (atlas.rects.tyre) rects.push(['tyre', atlas.rects.tyre]);
const inside = rects.every(([, r]) => r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9);
check(inside, '所有 Rect 都在 [0,1] 範圍內');
let overlap = null;
for (let i = 0; i < rects.length && !overlap; i++) {
  for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i][1], b = rects[j][1];
    if (a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9) { overlap = `${rects[i][0]} 與 ${rects[j][0]}`; break; }
  }
}
check(!overlap, `Rect 互不重疊${overlap ? `（${overlap}）` : ''}`);
check(atlas.canvas && atlas.canvas.width >= 512, `圖集 canvas ${atlas.canvas && atlas.canvas.width}×${atlas.canvas && atlas.canvas.height}`);
const side = makeSidewallTexture(fakeCanvas);
check(side && side.width > side.height, '胎壁貼圖是橫長條');

// ---------------------------------------------------------------- 投影權重
check(near(projectionWeights([1, 0, 0]), [1, 0, 0]), `projectionWeights([1,0,0]) = ${projectionWeights([1, 0, 0]).map((v) => v.toFixed(3))}`);
check(near(projectionWeights([0, 0, -1]), [0, 0, 1]), '法線朝下也是單一軸（取絕對值）');
check(near(projectionWeights([0.7071, 0.7071, 0]), [0.5, 0.5, 0]), `45° 法線平分兩軸 = ${projectionWeights([0.7071, 0.7071, 0]).map((v) => v.toFixed(3))}`);
// 30° 傾斜（例如側箱頂面）：pow 4 讓主要軸的權重明顯大於次要軸，避免拉長的條紋
const w30 = projectionWeights([Math.sin(Math.PI / 6), 0, Math.cos(Math.PI / 6)]);
check(w30[2] > 0.85, `30° 傾斜時主軸權重 ${w30[2].toFixed(3)} > 0.85`);
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
let sumOk = true;
for (let i = 0; i < 100; i++) {
  let n = [rnd(), rnd(), rnd()];
  const l = Math.hypot(...n) || 1;
  n = n.map((v) => v / l);
  const w = projectionWeights(n);
  if (Math.abs(w[0] + w[1] + w[2] - 1) > 1e-6 || w.some((v) => v < 0)) sumOk = false;
}
check(sumOk, '隨機 100 組法線的權重總和都是 1、且非負');

console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
