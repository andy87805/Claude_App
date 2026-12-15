// 穩態過彎平衡：固定速度、慢慢加大轉向，看前後輪誰先超過抓地力峰值（轉向不足／過度）
//   node racing/web/test/balance.mjs
import { V3 } from '../js/math.js';
import { Car } from '../js/physics/car.js';
import { Ground } from '../js/physics/ground.js';
import { SURFACES } from '../js/physics/spec.js';
import { HUBS } from './util.mjs';
const DT = 1 / 240;
const flat = () => new Ground([{ positions: new Float32Array([-9e3, 0, -9e3, -9e3, 0, 9e3, 9e3, 0, 9e3, -9e3, 0, -9e3, 9e3, 0, 9e3, 9e3, 0, -9e3]), index: null, surface: SURFACES.asphalt }]);
export function balance(kmh, verbose = true) {
  const world = { ground: flat(), cars: [] };
  const car = new Car(world, HUBS); car.steeringAssist = false; world.cars.push(car);
  car.resetTo(new V3(0, 0, 0), new V3(0, 0, -1));
  car.body.v = car.fwd.mul(kmh / 3.6);
  for (const w of car.wheels) w.omega = kmh / 3.6 / car.spec.wheelRadius;
  let steer = 0;
  car.driver = { getInput: (c) => { const e = kmh / 3.6 - c.forwardSpeed; return { throttle: Math.max(0, Math.min(1, e * 0.5 + 0.3)), brake: e < -2 ? 0.3 : 0, steer, shiftUp: false, shiftDown: false, drs: false }; } };
  const rows = [];
  for (let t = 0; t < 14; t += DT) {
    steer = Math.min(1, t / 14) * (kmh > 150 ? 0.45 : 0.9);
    car.step(DT);
    if (t > 1 && Math.round(t * 240) % 240 === 0) {
      const w = car.wheels, d = (x) => (Math.abs(x) * 180 / Math.PI).toFixed(1);
      const v = car.body.v; const beta = Math.atan2(v.dot(car.right), v.dot(car.fwd)) * 180 / Math.PI;
      rows.push(`  t=${t.toFixed(0)} steer=${steer.toFixed(2)} latG=${car.lateralG.toFixed(2)} v=${(v.len()*3.6).toFixed(0)} β=${beta.toFixed(1)} SAf=${d((w[0].tire.slipAngle + w[1].tire.slipAngle) / 2)} SAr=${d((w[2].tire.slipAngle + w[3].tire.slipAngle) / 2)} loads F=${(w[0].load+w[1].load).toFixed(0)} R=${(w[2].load+w[3].load).toFixed(0)}`);
    }
  }
  if (verbose) console.log(`${kmh} km/h\n` + rows.join('\n'));
}
balance(+(process.argv[2] ?? 200));
