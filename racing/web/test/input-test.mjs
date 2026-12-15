// 手把轉向曲線（靈敏度、死區）：node racing/web/test/input-test.mjs
import { padSteer } from '../js/driverinput.js';

let fails = 0;
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// 預設值（靈敏度 1、死區 0.06）要和改版前寫死的曲線完全相同，玩家手感不變
let same = true;
for (let s = -1; s <= 1; s += 0.01) {
  const old = Math.abs(s) < 0.06 ? 0 : Math.sign(s) * ((Math.abs(s) - 0.06) / 0.94) ** 1.4;
  if (!near(padSteer(s, 1, 0.06), old)) same = false;
}
check(same, '預設（靈敏度 100%、死區 6%）和原本的曲線相同');

for (const sens of [0.5, 1, 1.5, 2]) {
  check(near(padSteer(1, sens, 0.06), 1) && near(padSteer(-1, sens, 0.06), -1), `靈敏度 ${sens * 100}%：搖桿推到底一定打滿`);
  let mono = true, prev = -Infinity;
  for (let s = -1; s <= 1.0001; s += 0.005) { const v = padSteer(s, sens, 0.06); if (v < prev - 1e-12) mono = false; prev = v; }
  check(mono, `靈敏度 ${sens * 100}%：輸出隨搖桿單調增加`);
  check(near(padSteer(0.3, sens, 0.06), -padSteer(-0.3, sens, 0.06)), `靈敏度 ${sens * 100}%：左右對稱`);
}
const mid = [0.5, 1, 2].map((k) => padSteer(0.3, k, 0.06));
check(mid[0] < mid[1] && mid[1] < mid[2], `推到 30% 時，靈敏度越高轉越多（${mid.map((v) => v.toFixed(3)).join(' < ')}）`);
check(near(padSteer(0.06 + 0.94 / 2, 2, 0.06), 1), '靈敏度 200%：扣掉死區後推到一半就打滿');

for (const dz of [0, 0.06, 0.2]) {
  check(padSteer(dz * 0.99, 1, dz) === 0 && padSteer(-dz * 0.99, 1, dz) === 0, `死區 ${dz * 100}%：死區內輸出 0`);
  check(padSteer(dz + 0.02, 1, dz) > 0, `死區 ${dz * 100}%：剛超過死區就有輸出`);
}
check(padSteer(0.5, 1, 0) > padSteer(0.5, 1, 0.2), '死區越大，同樣推法轉得越少');
check(near(padSteer(1.2, 1, 0.06), 1), '搖桿值超過 1（部分手把會這樣）也不會超過 1');

console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
