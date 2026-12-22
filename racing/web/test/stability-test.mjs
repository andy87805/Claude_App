// 防失控測試：平地上的固定情境（車速 × 路面 × 按鍵），開著輔助時不管怎麼按都不可以打轉。
//   node racing/web/test/stability-test.mjs [--all]（--all 列出每個情境）
// 失控多半是「一側輪子壓到草地，玩家還按著方向鍵」造成的，所以路面有一半是草地的情境。
import { V3 } from '../js/math.js';
import { Car } from '../js/physics/car.js';
import { Ground } from '../js/physics/ground.js';
import { SURFACES } from '../js/physics/spec.js';
import { KeyboardSmoother } from '../js/driverinput.js';
import { HUBS } from './util.mjs';

const ALL = process.argv.includes('--all');
const DT = 1 / 240, DEG = 180 / Math.PI;
const LIMIT = 25; // 側滑角超過這個就算失控

// 路面：x < edge 是柏油，x > edge 是草地（車頭朝 -z，所以草地在右邊）
function ground(edge) {
  const quad = (x0, x1) => {
    const z0 = -1300, z1 = 700;
    return new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0]);
  };
  const m = [];
  if (edge > -900) m.push({ positions: quad(-900, edge), index: null, surface: SURFACES.asphalt });
  if (edge < 900) m.push({ positions: quad(edge, 900), index: null, surface: SURFACES.grass });
  return new Ground(m);
}
const GROUNDS = { 柏油: ground(900), 右輪壓草: ground(0), 草地: ground(-900) };

// 按鍵隨時間變化；steer −1 左、+1 右
const KEYS = {
  左轉全油門: () => [-1, 1, 0],
  右轉全油門: () => [1, 1, 0],
  左轉煞車: () => [-1, 0, 1],
  右轉煞車: () => [1, 0, 1],
  左轉放油門: () => [-1, 0, 0],
  左右急切: (t) => [Math.floor(t / 0.5) % 2 ? 1 : -1, 1, 0],
  直線煞車: () => [0, 0, 1],
  轉彎再煞車: (t) => (t < 0.8 ? [-1, 1, 0] : [-1, 0, 1]),
};

/** kick：1 秒時車身被撞一下，多出的偏航角速度（度/秒） */
export function simulate(surface, kmh, keys, kick = 0, seconds = 4) {
  const car = new Car({ ground: GROUNDS[surface], cars: [] }, HUBS);
  car.resetTo(new V3(0, 0, 0), new V3(0, 0, -1));
  const v = kmh / 3.6;
  car.body.v.set(0, 0, -v);
  for (const w of car.wheels) { w.omega = v / car.spec.wheelRadius; w.brakeTemp = 500; }
  const pt = car.powertrain;
  while (pt.gear < 8 && w2rpm(car) > 11500) pt.gear++;
  const smooth = new KeyboardSmoother();
  let input = [0, 0, 0];
  car.driver = {
    getInput(c, dt) {
      const s = smooth.update({ steer: input[0], throttle: input[1], brake: input[2] }, c, dt);
      c.digitalInput = true;
      return { steer: s.steer, throttle: s.throttle, brake: s.brake, shiftUp: false, shiftDown: false, drs: false };
    },
  };
  let maxBeta = 0, rearSlip = 0, t = 0, kicked = !kick;
  while (t < seconds) {
    input = KEYS[keys](t);
    if (!kicked && t >= 1) { car.body.w.y += kick / DEG; kicked = true; }
    car.step(DT);
    t += DT;
    const vel = car.body.v, sp = vel.len();
    if (sp < 8) break; // 慢到停下來了，不算失控
    maxBeta = Math.max(maxBeta, Math.abs(Math.atan2(vel.dot(car.right), vel.dot(car.fwd))) * DEG);
    if (input[2]) rearSlip = Math.min(rearSlip, car.wheels[2].tire.slipRatio, car.wheels[3].tire.slipRatio);
  }
  return { maxBeta, rearSlip, x: car.rootPos.x, speed: car.body.v.len() * 3.6 };
}
function w2rpm(car) { return car.wheels[2].omega * 60 / (2 * Math.PI) * car.powertrain.totalRatio(car.powertrain.gear); }

const rows = [];
for (const surface of Object.keys(GROUNDS)) {
  for (const keys of Object.keys(KEYS)) {
    for (const kmh of [90, 140, 190, 240, 290]) {
      for (const kick of [0, 50, -50]) rows.push({ surface, keys, kmh, kick, ...simulate(surface, kmh, keys, kick) });
    }
  }
}
const bad = rows.filter((r) => r.maxBeta > LIMIT);
for (const r of ALL ? rows : bad) {
  console.log(`${r.maxBeta > LIMIT ? '✗' : '  '} ${r.surface} ${r.keys} ${r.kmh} km/h${r.kick ? ` 被撞 ${r.kick}°/s` : ''}：最大側滑 ${r.maxBeta.toFixed(0)}°  後輪滑移 ${r.rearSlip.toFixed(2)}  末速 ${r.speed.toFixed(0)}`);
}
console.log(`${rows.length} 個情境，失控 ${bad.length} 個，最大側滑 ${Math.max(...rows.map((r) => r.maxBeta)).toFixed(0)}°`);
if (bad.length) { console.error('\n測試失敗：開著輔助仍會打轉'); process.exit(1); }
console.log('\n全部通過');
