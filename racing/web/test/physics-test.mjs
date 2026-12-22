// 用 Node 跑網頁版物理的離線測試（不需要瀏覽器）：
//   node racing/web/test/physics-test.mjs [對手數] [--track=spielberg]
// 1) 直線加速、極速、煞車、穩態過彎 G 值（和 Unity 版的模擬結果比較）
// 2) 用 track.json 產生賽道路面，讓 AI 跑一圈，檢查圈速與是否撞牆
import { V3 } from '../js/math.js';
import { Car } from '../js/physics/car.js';
import { Ground } from '../js/physics/ground.js';
import { SURFACES, surfaceForMesh } from '../js/physics/spec.js';
import { loadTrack, trackArg } from './util.mjs';
import { Race, DT, formatTime } from '../js/race.js';

const { id: TRACK, rest } = trackArg();
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

const HUBS = [new V3(-0.8, 0.36, 1.8), new V3(0.8, 0.36, 1.8), new V3(-0.78, 0.36, -1.8), new V3(0.78, 0.36, -1.8)];

function flatGround(size = 6000) {
  const s = size;
  return new Ground([{ positions: new Float32Array([-s, 0, -s, -s, 0, s, s, 0, s, -s, 0, -s, s, 0, s, s, 0, -s]), index: null, surface: SURFACES.asphalt }]);
}

const drive = (inp) => ({ getInput: () => ({ shiftUp: false, shiftDown: false, drs: false, ...inp }) });

function straightLine() {
  const ground = flatGround();
  const world = { ground, cars: [] };
  const car = new Car(world, HUBS);
  world.cars.push(car);
  car.resetTo(new V3(0, 0, 2500), new V3(0, 0, -1));
  car.driver = drive({ throttle: 1, brake: 0, steer: 0 });
  let t = 0, t100 = 0, t200 = 0, t300 = 0;
  for (; t < 70; t += DT) {
    car.step(DT);
    const k = car.speedKmh;
    if (!t100 && k >= 100) t100 = t;
    if (!t200 && k >= 200) t200 = t;
    if (!t300 && k >= 300) t300 = t;
  }
  check(t100 > 1.8 && t100 < 3.2, `0-100 ${t100.toFixed(2)} s 不在 1.8~3.2 s`);
  check(car.speedKmh > 300 && car.speedKmh < 360, `極速 ${car.speedKmh.toFixed(0)} km/h 不在 300~360`);
  check(Math.abs(car.rootPos.y) < 0.5, `車身高度異常 y=${car.rootPos.y}`);
  console.log(`0-100: ${t100.toFixed(2)}s  0-200: ${t200.toFixed(2)}s  0-300: ${t300.toFixed(2)}s  top(70s): ${car.speedKmh.toFixed(1)} km/h  y=${car.rootPos.y.toFixed(3)}`);
  // 煞車 300 → 0
  car.resetTo(new V3(0, 0, 2500), new V3(0, 0, -1));
  car.body.v = car.fwd.mul(300 / 3.6);
  for (const w of car.wheels) w.omega = 300 / 3.6 / car.spec.wheelRadius;
  car.driver = drive({ throttle: 0, brake: 1, steer: 0 });
  const p0 = car.rootPos.clone();
  let bt = 0;
  while (car.speedKmh > 1 && bt < 10) { car.step(DT); bt += DT; }
  check(bt > 2.5 && bt < 4.5, `300→0 煞車 ${bt.toFixed(2)} s 不在 2.5~4.5 s`);
  console.log(`brake 300->0: ${bt.toFixed(2)}s, ${car.rootPos.sub(p0).len().toFixed(0)} m`);
}

function skidpad(kmh) {
  // 穩態過彎：用固定速度與遞增轉向，記錄最大側向 G
  const ground = flatGround();
  const world = { ground, cars: [] };
  const car = new Car(world, HUBS);
  car.steeringAssist = false;
  world.cars.push(car);
  car.resetTo(new V3(0, 0, 0), new V3(0, 0, -1));
  car.body.v = car.fwd.mul(kmh / 3.6);
  for (const w of car.wheels) w.omega = kmh / 3.6 / car.spec.wheelRadius;
  let steer = 0, maxG = 0;
  car.driver = {
    getInput: (c) => {
      const err = kmh / 3.6 - c.forwardSpeed;
      return { throttle: Math.max(0, Math.min(1, err * 0.5 + 0.3)), brake: err < -2 ? 0.2 : 0, steer, shiftUp: false, shiftDown: false, drs: false };
    },
  };
  for (let t = 0; t < 12; t += DT) {
    steer = Math.min(1, t / 12) * 0.9;
    car.step(DT);
    if (t > 1) maxG = Math.max(maxG, Math.abs(car.lateralG));
  }
  check(maxG > (kmh > 200 ? 3 : 1.5) && maxG < 6.5, `${kmh} km/h 側向 ${maxG.toFixed(2)} g 不合理`);
  console.log(`max lateral @ ${kmh} km/h: ${maxG.toFixed(2)} g`);
}

// 賽道設施與建築絕不能變成地面碰撞（網頁端用 surfaceForMesh 決定哪些網格是地面）
for (const n of ['Prop_Billboard', 'Prop_SausageKerb', 'Grandstand_0', 'PitComplex', 'TimingTower', 'Arch']) {
  check(!surfaceForMesh(n), `surfaceForMesh('${n}') 應該是假值`);
}
check(surfaceForMesh('Road') === SURFACES.asphalt, "surfaceForMesh('Road') 是柏油");

function trackGround(track) {
  // 用中心線、護牆距離、傾斜度產生路面（近似 Blender 的路面網格）
  const n = track.count;
  const pos = [];
  const pt = (i, d) => {
    const c = track.center[i], l = track.left[i];
    const tb = Math.tan(track.bank[i]);
    return [c.x + l.x * d, c.y - d * tb, c.z + l.z * d];
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ds = [-track.wallRight[i] - 1, -7, 0, 7, track.wallLeft[i] + 1];
    const dsj = [-track.wallRight[j] - 1, -7, 0, 7, track.wallLeft[j] + 1];
    for (let k = 0; k < ds.length - 1; k++) {
      const a = pt(i, ds[k]), b = pt(j, dsj[k]), c = pt(j, dsj[k + 1]), d = pt(i, ds[k + 1]);
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return new Ground([{ positions: new Float32Array(pos), index: null, surface: SURFACES.asphalt }]);
}

function aiLap(aiCount) {
  const track = loadTrack(TRACK);
  const ground = trackGround(track);
  const settings = { timeTrial: false, laps: 3, aiCount, aiSkill: 0.95, tc: true, abs: true, autoGears: true, steerAssist: true, playerTeam: 0 };
  // 玩家也交給 AI 開，方便測試
  const race = new Race(track, ground, settings, HUBS, { length: 5.5, width: 2.0 }, null);
  for (const c of race.cars) if (!c.driver) c.driver = null;
  const { AIDriver } = awaitAI;
  race.player.driver = new AIDriver(race, race.player, 0.95, 0.5);
  race.beginCountdown();
  let wall = 0, resets = 0;
  const origReset = race.resetCarToTrack.bind(race);
  race.resetCarToTrack = (c) => { resets++; origReset(c); };
  const t0 = performance.now();
  let steps = 0;
  while (race.time < 400 && !(race.states.every((s) => s.lap >= 3))) {
    race.fixedStep();
    steps++;
    wall += race.collisions.events.filter((e) => !e.scrape && e.strength > 0.3).length;
  }
  const ms = performance.now() - t0;
  console.log(`AI x${race.cars.length}: sim ${race.time.toFixed(0)} s in ${(ms / 1000).toFixed(1)} s real (${(ms / steps * 1000 / race.cars.length).toFixed(1)} µs/car-step), contacts=${wall}, resets=${resets}`);
  check(race.states.every((s) => s.lap >= 3), '有車沒在 400 秒內跑完 2 圈');
  check(resets <= race.cars.length, `重置次數太多（${resets}）`);
  for (const st of race.states) {
    check(Number.isFinite(st.bestLap) && st.bestLap > 60 && st.bestLap < 85, `${st.car.driverName} 最快圈 ${formatTime(st.bestLap)} 不合理`);
    console.log(`  P${st.position} ${st.car.driverName.padEnd(12)} lap ${st.lap} best ${formatTime(st.bestLap)} laps ${st.lapsDone.map(formatTime).join(' ')}`);
  }
}

/** 單獨一台 AI 用不同實力跑：不翻車、不卡住、不用重置，而且實力越高越快 */
function aiSkills(skills, laps) {
  const { AIDriver } = awaitAI;
  const track = loadTrack(TRACK), ground = trackGround(track), avg = [];
  for (const skill of skills) {
    const race = new Race(track, ground, { timeTrial: true, laps, aiCount: 0, tc: true, abs: true, autoGears: true, steerAssist: true, playerTeam: 0 }, HUBS, { length: 5.5, width: 2.0 }, null);
    const car = race.player, st = race.states[0];
    car.driver = new AIDriver(race, car, skill, 0.5);
    race.beginCountdown();
    let resets = 0, minUp = 1, off = 0;
    const orig = race.resetCarToTrack.bind(race);
    race.resetCarToTrack = (c) => { resets++; orig(c); };
    while (race.time < 120 * laps && st.lapsDone.length < laps) {
      race.fixedStep();
      minUp = Math.min(minUp, car.body.q.rotate(new V3(0, 1, 0)).y);
      if (race.phase === 'racing' && Math.abs(st.lateral) > track.halfWidth + 1) off++;
    }
    const flying = st.lapsDone.slice(1);
    avg.push(flying.reduce((a, b) => a + b, 0) / flying.length);
    check(st.lapsDone.length === laps, `實力 ${skill}：只跑完 ${st.lapsDone.length}／${laps} 圈`);
    check(resets === 0, `實力 ${skill}：重置了 ${resets} 次`);
    check(minUp > 0.8, `實力 ${skill}：車身最多傾到 ${(Math.acos(minUp) * 180 / Math.PI).toFixed(0)} 度`);
    console.log(`實力 ${skill}：${st.lapsDone.map(formatTime).join(' ')}，出界 ${(off / 240).toFixed(1)} 秒，重置 ${resets}`);
  }
  check(avg.every((t, i) => !i || t < avg[i - 1]), `實力越高應該越快：${avg.map(formatTime).join(' ')}`);
  return avg;
}

const awaitAI = await import('../js/ai.js');
straightLine();
for (const k of [80, 150, 250]) skidpad(k);
aiLap(+(rest[0] ?? 3));
if (TRACK === 'spielberg') {
  const avg = aiSkills([0.88, 0.92, 0.95, 0.99], 3);
  check(avg[2] > 70 && avg[2] < 85, `職業級飛行圈 ${formatTime(avg[2])} 不在 70～85 秒`);
}

if (failures.length) {
  console.error('\n測試失敗：\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('\n全部通過');
